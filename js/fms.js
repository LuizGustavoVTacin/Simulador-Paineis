// FMS (sistema de gerenciamento de voo): plano de voo, ativação (MOD/EXEC), direto-para, sequenciamento e orientação;
// procedimentos (SID/STAR/aproximação), aerovias, descontinuidades e espera (etapa F2 do PLANO.md).
// A tela/teclado (CDU) fica em cdu.js. A orientação calculada aqui alimenta o HSI (fonte FMS) e o modo LNAV do piloto
// automático (ap.js). Desempenho e mensagens: fms-perf.js.
//
// s.fms = {
//   plano:  { orig, dest, wps, restr, via, proc, espera, coords, procs }   → rota ativa
//           wps:    [ids] na ordem de voo; 'DISC' = descontinuidade (não há perna até o ponto seguinte)
//           restr:  { id: { tipo 'A'|'B'|'@'|'W', a1, a2, vel } }  restrições de altitude/velocidade
//           via:    { id: aerovia ou procedimento pela qual se chega ao ponto }
//           viaRota: { id: aerovia } a aerovia digitada até o ponto, guardada mesmo depois que ele vira início de STAR
//           proc:   { id: 'SID' | 'STAR' | 'APP' | 'MA' (aproximação perdida) }
//           espera: { id: { crs (magnético, de aproximação), lado 'D'|'E', min } }
//           coords: { id: [lat, lon] } pontos que não estão na base (cabeceiras "RW10L", condicionais "(6000)")
//           procs:  { pistaDep, sid, sidTrans, pistaArr, star, starTrans, app } escolhas da página DEP/ARR
//   mod:    cópia provisória do plano, aguardando EXEC (null = nenhuma)
//   ativo:  a rota está ativa (foi executada)
//   pontos: lista resolvida (cada um com id, lat, lon, tipo e, quando houver, disc, alt, via, proc, espera)
//   idx:    índice do ponto "PARA" em pontos; de: ponto "DE" (início da perna ativa)
//   disc:   true = parado numa descontinuidade (sem orientação: o piloto automático mantém a trajetória)
//   hold:   espera em andamento { id, fase 'AFASTA'|'APROX', t, sair }
//   arremetida: true depois da arremetida (libera o sequenciamento da aproximação perdida)
//   out:    { valid, toId, dtk (magnético), xtk (NM, + = aeronave à direita), dist, ete (min), distDest, nmPorPonto, … }
// }
(function () {
  const db = Painel.navdb;
  const { angDiff, mod } = Painel.util;
  const D2R = Math.PI / 180;

  const planoVazio = () => ({ orig: null, dest: null, wps: [], restr: {}, via: {}, viaRota: {}, proc: {}, espera: {}, coords: {}, procs: {} });
  // init (entradas de inicialização e desempenho) e msgs (fila de mensagens) são tratados em fms-perf.js.
  function novo() {
    return { plano: planoVazio(), rota2: planoVazio(), editando: 1, mod: null, ativo: false, pontos: [], idx: 1, de: null, disc: false, hold: null, arremetida: false,
      out: { valid: false }, init: Painel.fmsPerf ? Painel.fmsPerf.novoInit() : null, msgs: { lista: [], apagadas: {} } };
  }
  // Cópia profunda; planos antigos (só orig/dest/wps) ganham os campos que faltam.
  function copia(p) {
    const c = Object.assign(planoVazio(), JSON.parse(JSON.stringify(p)));
    delete c.direto; delete c.troca;
    return c;
  }
  function resolve(p) {
    p = Object.assign(planoVazio(), p);
    const pts = []; let disc = false;
    // Com aproximação carregada, a cabeceira faz o papel do destino (e a perdida vem depois dela).
    const ids = [p.orig, ...p.wps, p.procs && p.procs.app ? null : p.dest];
    for (const id of ids) {
      if (!id) continue;
      if (id === 'DISC') { disc = true; continue; }
      const c = p.coords && p.coords[id], x = c ? { id, lat: c[0], lon: c[1], tipo: /^RW/.test(id) ? 'RWY' : 'PT' } : db.buscar(id);
      if (!x) continue;
      const pt = { id: x.id, lat: x.lat, lon: x.lon, tipo: x.tipo };
      if (disc && pts.length) pt.disc = true;
      if (p.restr[id]) pt.alt = p.restr[id];
      if (p.via[id]) pt.via = p.via[id];
      if (p.proc[id]) pt.proc = p.proc[id];
      if (p.espera[id]) pt.espera = p.espera[id];
      pts.push(pt); disc = false;
    }
    return pts;
  }

  // Edição: toda alteração vai para "mod" (provisória). Só EXEC a torna ativa.
  // Rota secundária (RTE 2): inativa, editada direto (sem MOD/EXEC), quando f.editando === 2 (o CDU escolhe).
  function editar(f, fn) {
    if (f.editando === 2) { if (!f.rota2) f.rota2 = planoVazio(); fn(f.rota2); return f.rota2; }
    if (!f.mod) f.mod = copia(f.plano);
    fn(f.mod);
    return f.mod;
  }
  function cancelar(f) { f.mod = null; }

  // EXEC: a rota provisória passa a valer. Se a aeronave já voava a rota, continua para o mesmo ponto.
  function executar(f, s) {
    if (!f.mod) return false;
    const proxId = f.ativo && f.pontos[f.idx] ? f.pontos[f.idx].id : null;
    const direto = f.mod.direto;
    if (f.mod.troca) f.rota2 = copia(f.plano);       // ativou a rota 2: a antiga ativa fica como secundária
    f.plano = copia(f.mod); f.mod = null;
    delete f.plano.troca;
    f.pontos = resolve(f.plano);
    f.disc = false;
    if (f.hold && !f.plano.espera[f.hold.id]) f.hold = null;
    if (f.pontos.length < 2 && !direto) { f.ativo = false; return true; }
    f.ativo = true;
    const ppos = () => ({ id: 'PPOS', lat: posicao(s).lat, lon: posicao(s).lon });
    if (direto) {
      f.idx = f.pontos.findIndex(p => p.id === direto);
      f.de = ppos();
    } else {
      const i = proxId ? f.pontos.findIndex((p, k) => k > 0 && p.id === proxId) : -1;
      f.idx = i > 0 ? i : 1;
      f.de = f.idx > 1 || i > 0 ? ppos() : f.pontos[0];
      if (f.pontos[f.idx] && f.pontos[f.idx].disc) f.disc = true;
    }
    return true;
  }

  // Direto para: voa de onde está (PPOS) até o ponto; se ele não estiver na rota, entra antes do próximo ponto.
  // Uma descontinuidade logo antes do ponto deixa de existir (agora há perna até ele).
  function diretoPara(f, s, id) {
    const x = db.buscar(id) || (plano(f).coords[id] && { id });
    if (!x) return false;
    editar(f, m => {
      const lista = [m.orig, ...m.wps, m.dest];
      if (!lista.includes(x.id)) {
        const prox = f.ativo && f.pontos[f.idx] ? f.pontos[f.idx].id : null;
        const k = prox ? m.wps.indexOf(prox) : -1;
        if (k >= 0) m.wps.splice(k, 0, x.id); else if (prox === m.dest || !m.dest) m.wps.push(x.id); else m.wps.unshift(x.id);
      }
      const k = m.wps.indexOf(x.id);
      if (k > 0 && m.wps[k - 1] === 'DISC') m.wps.splice(k - 1, 1);
      m.direto = x.id;
    });
    return true;
  }
  const plano = f => (f.editando === 2 ? f.rota2 || (f.rota2 = planoVazio()) : f.mod || f.plano);

  // ---------- Edição de pernas (página LEGS) ----------
  // Apaga um item da lista de pontos (fixo ou descontinuidade): o anterior passa a ligar direto no seguinte.
  function apagar(f, k) {
    editar(f, m => {
      const id = m.wps[k]; if (id == null) return;
      m.wps.splice(k, 1);
      if (id !== 'DISC' && !m.wps.includes(id)) for (const t of ['restr', 'via', 'proc', 'espera', 'coords']) delete m[t][id];
    });
  }
  // Fecha a descontinuidade (ou "puxa" um ponto da frente): o fixo digitado na linha k, se já estiver mais adiante
  // na rota, apaga tudo entre a linha k e ele. Se não estiver, é inserido na linha k.
  function inserirEm(f, k, id) {
    const x = db.buscar(id); if (!x) return 'NÃO CONSTA NA BASE';
    editar(f, m => {
      const adiante = m.wps.indexOf(x.id, k);
      if (adiante >= 0) m.wps.splice(k, adiante - k);
      else if (m.wps[k] === 'DISC') m.wps[k] = x.id;
      else m.wps.splice(k, 0, x.id);
    });
    return null;
  }
  // Restrição digitada na linha (ex.: "250/", "/FL100", "/5000A", "/5000B", "210/6000").
  function restringir(f, k, txt) {
    const r = /^(\d{3})?\/?(FL)?(\d{3,5})?([AB])?$/.exec(String(txt).toUpperCase().replace(/\s/g, ''));
    if (!r || (!r[1] && !r[3])) return 'ENTRADA INVÁLIDA';
    const m0 = plano(f), id = m0.wps[k]; if (!id || id === 'DISC') return 'ENTRADA INVÁLIDA';
    editar(f, m => {
      const atual = m.restr[id] || {};
      const novo = Object.assign({}, atual);
      if (r[1]) novo.vel = +r[1];
      if (r[3]) { const v = r[2] || +r[3] < 1000 ? +r[3] * 100 : +r[3]; Object.assign(novo, { tipo: r[4] || '@', a1: v, a2: null }); }
      m.restr[id] = novo;
    });
    return null;
  }

  // ---------- Aerovias (página RTE) ----------
  // Insere os fixos de uma aerovia entre o último ponto da rota em rota (antes da STAR/aproximação) e o fixo "para".
  function viaAerovia(f, nome, para) {
    const e = trechoEm(plano(f), nome, para, true);
    if (e) return e;
    editar(f, m => trechoEm(m, nome, para));
    return null;
  }
  // Insere (ou só confere, com "testar") os fixos da aerovia no plano m. Devolve a mensagem de erro ou null.
  function trechoEm(m, nome, para, testar) {
    nome = String(nome).toUpperCase();
    const k = posicaoEmRota(m), de = k > 0 ? m.wps[k - 1] : m.orig;
    if (!de || de === 'DISC') return 'INÍCIO DA AEROVIA?';
    const t = db.trechoAerovia(nome, de, para);
    if (!t) return db.aerovias()[nome] ? 'FIXO FORA DA AEROVIA' : 'AEROVIA NÃO CONSTA';
    if (testar) return null;
    m.wps.splice(k, 0, ...t.map(p => p.id));
    t.forEach(p => { m.via[p.id] = nome; if (!db.buscar(p.id)) m.coords[p.id] = [p.lat, p.lon]; });
    return null;
  }
  // Onde termina a parte "em rota" (antes da STAR/aproximação) da lista.
  function posicaoEmRota(m) {
    const k = m.wps.findIndex(id => m.proc[id] === 'STAR' || m.proc[id] === 'APP' || m.proc[id] === 'MA');
    return k < 0 ? m.wps.length : (m.wps[k - 1] === 'DISC' ? k - 1 : k);
  }

  // ---------- Procedimentos (página DEP/ARR) ----------
  const PROC = () => Painel.PROCEDIMENTOS || {};
  const procedimentos = apt => PROC()[apt] || { sid: [], star: [], app: [] };
  const pistas = apt => { const a = db.buscar(apt); return a && a.pistas ? Object.keys(a.pistas) : []; };
  function coordPista(apt, rwy) { const a = db.buscar(apt); const p = a && a.pistas && a.pistas[rwy]; return p ? [p[0], p[1]] : null; }

  // Monta as pernas de um procedimento: ids, restrições, coordenadas de cabeceiras e pontos condicionais.
  function pernasDe(lista, apt, tag, nome, out) {
    for (const p of lista || []) {
      if (p === 'DISC') { out.ids.push('DISC'); continue; }
      if (Array.isArray(p)) {
        const [id, tipo, a1, a2, vel, rf] = p; // rf = 'RF': chega-se a este ponto por um arco de raio constante
        out.ids.push(id); out.proc[id] = tag; out.via[id] = nome;
        if (/^RW/.test(id)) { const c = coordPista(apt, id.slice(2)); if (c) out.coords[id] = c; }
        if (tipo || vel || rf) out.restr[id] = { tipo: tipo || null, a1: a1 != null ? a1 : null, a2: a2 != null ? a2 : null, vel: vel || null, ...(rf === 'RF' ? { rf: true } : {}) };
      } else { // pseudo-ponto no rumo publicado a partir de outro
        const base = out.coords[p.de] || (db.buscar(p.de) && [db.buscar(p.de).lat, db.buscar(p.de).lon]);
        if (!base) continue;
        const d = db.destino(base[0], base[1], p.rumo + db.varMag(base[0], base[1]), p.nm);
        out.ids.push(p.id); out.coords[p.id] = [d[0], d[1]]; out.proc[p.id] = tag; out.via[p.id] = nome;
        out.restr[p.id] = { tipo: p.tipo, a1: p.a1, a2: null, vel: null };
      }
    }
  }
  // Reconstrói a lista de pontos com os procedimentos escolhidos, juntando-os à parte em rota:
  //  - SID → rota: se o primeiro ponto em rota é o fim da SID, emenda; senão, descontinuidade;
  //  - STAR → aproximação: se a aproximação começa num ponto da STAR, a STAR é cortada ali; senão, descontinuidade.
  function montar(m) {
    const P = m.procs, emRota = m.wps.filter(id => !m.proc[id]);
    while (emRota[0] === 'DISC') emRota.shift();
    while (emRota[emRota.length - 1] === 'DISC') emRota.pop();
    m.viaRota = m.viaRota || {};
    for (const id of emRota) if (m.via[id] && db.aerovias()[m.via[id]]) m.viaRota[id] = m.via[id];
    for (const t of ['restr', 'via', 'coords', 'espera']) for (const id of Object.keys(m[t])) if (m.proc[id]) delete m[t][id];
    m.proc = {};
    const o = { ids: [], restr: m.restr, via: m.via, proc: m.proc, coords: m.coords };
    const D = procedimentos(m.orig), A = procedimentos(m.dest);
    // Saída
    const sid = P.sid && D.sid.find(x => x.nome === P.sid);
    const partida = [];
    if (P.pistaDep) { const c = coordPista(m.orig, P.pistaDep); if (c) { const id = 'RW' + P.pistaDep; partida.push(id); m.coords[id] = c; m.proc[id] = 'SID'; } }
    if (sid) { const t = { ...o, ids: partida }; pernasDe(sid.pernas, m.orig, 'SID', sid.nome, t); pernasDe(P.sidTrans && sid.trans[P.sidTrans], m.orig, 'SID', sid.nome, t); }
    // Chegada
    const star = P.star && A.star.find(x => x.nome === P.star), app = P.app && A.app.find(x => x.nome === P.app);
    const chegada = { ...o, ids: [] }, aprox = { ...o, ids: [] };
    if (star) { pernasDe(P.starTrans && star.trans && star.trans[P.starTrans], m.dest, 'STAR', star.nome, chegada); pernasDe(star.pernas, m.dest, 'STAR', star.nome, chegada); }
    if (app) {
      pernasDe(app.pernas, m.dest, 'APP', app.rotulo, aprox);
      pernasDe(app.perdida, m.dest, 'MA', app.rotulo, aprox);
      for (const [id, e] of Object.entries(app.esperaPerdida || {})) m.espera[id] = { min: 1, ...e };
      const k = chegada.ids.indexOf(aprox.ids[0]);
      if (k >= 0) chegada.ids.splice(k + 1);       // a STAR termina onde a aproximação começa
    }
    // Junta tudo
    // Emenda sem descontinuidade: mesmo fixo, ou os dois são vizinhos numa aerovia (a do ponto ou a do anterior).
    const liga = (x, y) => [m.via[y], m.via[x], m.viaRota[y]].some(v => v && db.aerovias()[v] && (db.trechoAerovia(v, x, y) || []).length === 1);
    const juntar = (a, b) => {
      if (!a.length) return b.slice();
      if (!b.length) return a.slice();
      if (a[a.length - 1] === b[0]) return a.concat(b.slice(1));
      if (liga(a[a.length - 1], b[0])) return a.concat(b);
      return a.concat('DISC', b);
    };
    // Sem rota entre a saída e a chegada: descontinuidade, salvo se o fim da SID e o início da chegada forem o
    // mesmo fixo ou vizinhos na aerovia digitada (rota de um ponto só, que virou o início da STAR).
    let lista = juntar(partida, emRota);
    const fim = juntar(chegada.ids, aprox.ids);
    lista = fim.length && lista.length ? juntar(lista, fim) : lista.concat(fim);
    // Fim da SID sem transição e sem rota: descontinuidade antes do destino (sem procedimento de chegada).
    m.wps = lista.filter((id, i, l) => !(id === 'DISC' && (i === 0 || l[i - 1] === 'DISC')));
    if (P.pistaArr == null && app) P.pistaArr = app.pista;
  }
  // Escolhas da página DEP/ARR (vão para "mod"; EXEC ativa). valor null = remover.
  function escolher(f, campo, valor) {
    editar(f, m => {
      Object.assign(m.procs, { [campo]: valor });
      if (campo === 'pistaDep') { const s = m.procs.sid && procedimentos(m.orig).sid.find(x => x.nome === m.procs.sid); if (s && valor && !s.pistas.includes(valor)) Object.assign(m.procs, { sid: null, sidTrans: null }); }
      if (campo === 'sid') m.procs.sidTrans = null;
      if (campo === 'star') m.procs.starTrans = null;
      if (campo === 'app') m.procs.pistaArr = valor ? (procedimentos(m.dest).app.find(x => x.nome === valor) || {}).pista : null;
      montar(m);
    });
  }

  // ---------- Rotas da companhia (CO ROUTE) e rota secundária ----------
  const ROTAS_CIA = () => Painel.ROTAS_CIA || {};
  // Monta o plano completo de uma rota da companhia: saída, trechos de aerovia, chegada e aproximação.
  function planoDaCia(id) {
    const r = ROTAS_CIA()[String(id).toUpperCase()];
    if (!r) return null;
    const m = planoVazio();
    Object.assign(m, { orig: r.orig, dest: r.dest, cia: String(id).toUpperCase() });
    Object.assign(m.procs, { pistaDep: r.pistaDep || null, sid: r.sid || null, sidTrans: r.sidTrans || null });
    montar(m);
    for (const passo of r.rota || []) {
      if (Array.isArray(passo)) { if (trechoEm(m, passo[0], passo[1])) return null; }
      else m.wps.splice(posicaoEmRota(m), 0, passo);
    }
    Object.assign(m.procs, { star: r.star || null, starTrans: r.starTrans || null, app: r.app || null });
    montar(m);
    return m;
  }
  function rotaDaCia(f, id) {
    const m = planoDaCia(id);
    if (!m) return 'ROTA NÃO CONSTA';
    editar(f, x => { for (const k of Object.keys(x)) delete x[k]; Object.assign(x, m); });
    return null;
  }
  // ATIVAR a rota 2: ela vira a provisória (MOD); no EXEC, a rota 1 antiga passa a ser a secundária.
  function ativarRota2(f) {
    if (!f.rota2 || (!f.rota2.orig && !f.rota2.wps.length)) return 'ROTA 2 VAZIA';
    f.mod = Object.assign(copia(f.rota2), { troca: true });
    return null;
  }

  // ---------- Espera ----------
  // Programa uma espera no fixo (curso de aproximação magnético, lado da curva, minutos por perna).
  function programarEspera(f, id, crs, lado = 'D', min = 1) {
    if (!plano(f).wps.includes(id) && plano(f).dest !== id) return 'FIXO FORA DA ROTA';
    if (!(crs >= 0 && crs <= 360) || !['D', 'E'].includes(lado) || !(min >= 0.5 && min <= 5)) return 'ENTRADA INVÁLIDA';
    editar(f, m => { m.espera[id] = { crs: mod(crs, 360), lado, min }; });
    return null;
  }
  function cancelarEspera(f, id) { editar(f, m => { delete m.espera[id]; }); }
  // SAIR DA ESPERA: completa a volta e, ao cruzar o fixo, segue a rota.
  function sairEspera(f) { if (f.hold) f.hold.sair = true; }
  // Esperas publicadas (cartas) para um fixo, de qualquer procedimento dos aeroportos da rota.
  function esperaPublicada(f, id) {
    const p = plano(f);
    for (const apt of [p.orig, p.dest]) for (const tipo of ['sid', 'star', 'app']) for (const x of procedimentos(apt)[tipo] || []) {
      const e = (x.esperas && x.esperas[id]) || (x.esperaPerdida && x.esperaPerdida[id]); if (e) return e;
    }
    return null;
  }
  // Arremetida: libera o sequenciamento para a aproximação perdida.
  function arremeter(f) { f.arremetida = true; }

  // Posição que o FMS conhece: a estimada pela fusão de sensores (sensores.js); sem ela, a verdadeira.
  const posicao = s => s.posFms || s;
  // Desvio lateral de uma posição em relação a uma reta que passa por (lat, lon) no curso verdadeiro "c".
  function desvio(lat, lon, c, s) {
    const r = db.distRumo(lat, lon, s.lat, s.lon);
    return Math.asin(Math.sin(r.d / db.R_NM) * Math.sin((r.b - c) * D2R)) * db.R_NM;
  }
  // Raio de curva (NM) com 25° de inclinação, na velocidade verdadeira.
  const raio = tas => Math.max(1, tas) ** 2 / (11.26 * Math.tan(25 * D2R) * 6076);

  // ---------- Perna em arco (RF) ----------
  // Arco de raio constante de "de" até "para". Com os dois pontos e uma tangente, o centro e o raio ficam
  // determinados: usa-se a tangente de SAÍDA (o curso da perna seguinte, para a aeronave terminar o arco alinhada,
  // como na final de uma aproximação); sem perna seguinte, a de chegada (o curso da perna anterior). Devolve null se
  // a perna não é RF ou a geometria não fecha (pontos quase alinhados ou curva de mais de 200°): aí é voada reta.
  function arcoRF(ant, de, para, prox) {
    if (!de || !para || de.disc || !(para.alt && para.alt.rf)) return null;
    const ch = db.distRumo(de.lat, de.lon, para.lat, para.lon);
    const saida = prox && !prox.disc && prox.proc !== 'MA' ? db.distRumo(para.lat, para.lon, prox.lat, prox.lon).b : null;
    if (saida == null && (!ant || ant.disc)) return null;
    const a = saida != null ? angDiff(ch.b, saida) : angDiff(db.distRumo(ant.lat, ant.lon, de.lat, de.lon).b, ch.b), aa = Math.abs(a);
    if (aa < 3 || aa > 100) return null;
    const r = ch.d / (2 * Math.sin(aa * D2R)), sent = a > 0 ? 1 : -1; // sent: +1 = curva à direita
    const cursoIni = mod(ch.b - a, 360), cursoFim = mod(ch.b + a, 360);
    const c = db.destino(de.lat, de.lon, cursoIni + 90 * sent, r);
    return { lat: c[0], lon: c[1], r, sent, ang: 2 * aa, comp: r * 2 * aa * D2R, cursoIni, cursoFim };
  }
  // Arco da perna que chega a f.pontos[i] (null se for reta) e os pontos dele para desenhar (sem as pontas).
  const arcoDaPerna = (f, i) => (i >= 1 ? arcoRF(f.pontos[i - 2], f.pontos[i - 1], f.pontos[i], f.pontos[i + 1]) : null);
  function pontosDoArco(f, i) {
    const A = arcoDaPerna(f, i); if (!A) return [];
    const n = Math.max(2, Math.ceil(A.ang / 6)), ini = A.cursoIni - 90 * A.sent, out = [];
    for (let k = 1; k < n; k++) out.push(db.destino(A.lat, A.lon, ini + A.sent * A.ang * k / n, A.r));
    return out;
  }

  // Orientação ao longo da perna DE → PARA (fórmulas de círculo máximo), a partir da posição ESTIMADA.
  function update(f, s0) {
    const p = posicao(s0), s = { lat: p.lat, lon: p.lon, varMag: s0.varMag, gs: s0.gs };
    const out = f.out = { valid: false };
    // FMS que guia o piloto automático em pane (FMS duplo, fms-sis.js): sem orientação até trocar a fonte.
    if (Painel.fmsSis && Painel.fmsSis.inop(s0)) { out.inop = true; return; }
    if (!f.ativo || !f.pontos[f.idx]) return;
    let para = f.pontos[f.idx];
    // Parado numa descontinuidade: sem orientação até o piloto ligar os pontos (ou fazer direto-para).
    if (para.disc && f.disc) { Object.assign(out, { disc: true, toId: 'DISC' }); return; }
    if (f.hold && f.hold.id === para.id) return esperar(f, s0, s, para, out);
    const de = f.de || f.pontos[f.idx - 1];
    const perna = db.distRumo(de.lat, de.lon, para.lat, para.lon);
    const ac = db.distRumo(s.lat, s.lon, para.lat, para.lon);
    // Offset lateral (F4): voa paralelo à rota; termina antes da aproximação, da perdida e de uma descontinuidade.
    const off = offsetNaPerna(f, de, para);
    if (f.offset && off == null) { f.offset = null; if (Painel.fmsPerf) Painel.fmsPerf.evento(f, 'offFim'); }
    // Desvio lateral (cross-track): positivo = aeronave à direita da perna (com offset, da trajetória paralela).
    let xtk = desvio(de.lat, de.lon, perna.b, s) - (off || 0), cursoV = perna.b;
    // Sequenciamento: passou do ponto (ele ficou para trás) ou chegou a menos de 0,3 NM.
    let passou = Math.abs(angDiff(perna.b, ac.b)) > 90 && ac.d < 5 + Math.abs(off || 0);
    // Perna em arco (RF): o curso é a tangente ao círculo aqui e o desvio é a diferença para o raio.
    const rf = de === f.pontos[f.idx - 1] ? arcoDaPerna(f, f.idx) : null;
    if (rf) {
      const rc = db.distRumo(rf.lat, rf.lon, s.lat, s.lon);
      cursoV = mod(rc.b + 90 * rf.sent, 360); xtk = rf.sent * (rf.r - rc.d);
      passou = Math.abs(angDiff(rf.cursoFim, ac.b)) > 90 && ac.d < 5;
    }
    if (ac.d < 0.3 || passou) {
      const prox = f.pontos[f.idx + 1];
      if (para.espera && !(f.hold && f.hold.feita === para.id)) { // chegou ao fixo de espera: entra na espera
        f.hold = entradaEspera(para, s0);
        return esperar(f, s0, s, para, out);
      }
      if (prox && prox.proc === 'MA' && !f.arremetida) f.fim = true;       // perdida só depois da arremetida
      else if (prox) {
        f.de = para; f.idx++;
        if (prox.disc) { f.disc = true; return update(f, s0); }
        return update(f, s0);
      } else f.fim = true;
    }
    Object.assign(out, guia(f, s, para, de.id, cursoV, xtk, ac), { offset: off || 0 });
    // Inclinação que mantém o arco nesta velocidade (o piloto automático soma à correção do desvio).
    if (rf) out.rf = { r: rf.r, sent: rf.sent, bank: rf.sent * Math.atan(Math.pow(Math.max(s.gs || 0, 80) * 0.5144, 2) / (9.81 * rf.r * 1852)) / D2R };
  }
  // ---------- Offset lateral ----------
  // f.offset = { lado: 'E' | 'D', nm }: deslocamento paralelo, à esquerda ou à direita da rota (1 a 20 NM).
  // Vale nas pernas em rota, SID e STAR; não na aproximação, na perdida, saindo de uma pista nem numa descontinuidade.
  const pernaComOffset = (de, para) => !!de && !!para && !para.disc && !['APP', 'MA'].includes(para.proc) && de.tipo !== 'RWY' && para.tipo !== 'RWY' && para.tipo !== 'APT';
  function offsetNaPerna(f, de, para) {
    if (!f.offset || !pernaComOffset(de, para) || (f.hold && f.hold.id === para.id)) return null;
    return f.offset.lado === 'D' ? f.offset.nm : -f.offset.nm;
  }
  // "L5", "R12", "E5", "D12" (lado + NM) ou DELETE.
  function setOffset(f, txt) {
    if (txt === 'DELETE') { f.offset = null; return null; }
    const m = /^([LREDl])(\d{1,2}(?:\.\d)?)$/.exec(String(txt).toUpperCase());
    if (!m) return 'FORMATO: E5 OU D10';
    const nm = +m[2]; if (!(nm >= 1 && nm <= 20)) return 'FORA DA FAIXA';
    if (!f.ativo || !f.pontos[f.idx]) return 'SEM ROTA ATIVA';
    const de = f.de || f.pontos[f.idx - 1];
    if (!pernaComOffset(de, f.pontos[f.idx])) return 'OFFSET NÃO PERMITIDO AQUI';
    f.offset = { lado: m[1] === 'L' || m[1] === 'E' ? 'E' : 'D', nm };
    return null;
  }
  function guia(f, s, para, deId, cursoV, xtk, ac) {
    let distDest = ac.d;
    for (let k = f.idx; k < f.pontos.length - 1; k++) {
      if (f.pontos[k + 1].proc === 'MA') break;
      distDest += db.distRumo(f.pontos[k].lat, f.pontos[k].lon, f.pontos[k + 1].lat, f.pontos[k + 1].lon).d;
    }
    const pertoDeAeroporto = (p) => p && (p.tipo === 'APT' || p.tipo === 'RWY') && db.distRumo(s.lat, s.lon, p.lat, p.lon).d < 30;
    const ultimo = f.pontos.filter(p => p.proc !== 'MA').pop();
    const terminal = pertoDeAeroporto(f.pontos[0]) || pertoDeAeroporto(ultimo);
    return {
      valid: true, toId: para.id, deId,
      dtkV: cursoV, dtk: mod(cursoV - s.varMag, 360), rumoPara: mod(ac.b - s.varMag, 360), // DTK = curso da perna; rumoPara = marcação direta ao ponto
      xtk, dist: ac.d, ete: s.gs > 30 ? ac.d / s.gs * 60 : null, distDest,
      eteDest: s.gs > 30 ? distDest / s.gs * 60 : null,
      // Escala do HSI: 1 NM por ponto em rota; 0,5 NM por ponto em área terminal (perto da origem/destino).
      nmPorPonto: terminal ? 0.5 : 1, terminal,
    };
  }

  // ---------- Espera (circuito "hipódromo") ----------
  // Entrada pelos setores padrão (AIM 5-3-8 / ICAO Doc 8168), pela trajetória ao cruzar o fixo, medida a partir do
  // curso de aproximação e espelhada nas esperas à esquerda:
  //   direta    (180°): curva para o lado da espera e já entra na perna de afastamento;
  //   gota      ( 70°): afasta 30° para o lado da espera pelo tempo da perna e curva para interceptar a aproximação;
  //   paralela  (110°): afasta pelo lado de fora, paralela à aproximação, e curva mais de 180° de volta ao fixo.
  const sinal = E => (E.lado === 'E' ? -1 : 1);
  function tipoEntrada(trkV, cinV, E) {
    const x = mod((trkV - cinV) * sinal(E), 360);
    return x >= 110 && x < 180 ? 'GOTA' : x >= 180 && x < 290 ? 'PARALELA' : 'DIRETA';
  }
  function entradaEspera(fix, s0) {
    const E = fix.espera || { crs: 0, lado: 'D', min: 1 };
    const cin = mod(E.crs + (s0.varMag || 0), 360);
    const ent = tipoEntrada(s0.trk != null ? s0.trk : cin, cin, E);
    const x = mod(((s0.trk != null ? s0.trk : cin) - cin) * sinal(E), 360);
    // Direta vindo do lado de fora (x ≥ 290°): primeiro uma curva para o lado da espera (senão a curva mais curta
    // seria para o lado errado).
    const fase = ent === 'GOTA' ? 'GOTA' : ent === 'PARALELA' ? 'PARALELA' : (x >= 290 ? 'CURVA' : 'AFASTA');
    return { id: fix.id, entrada: ent, fase, t0: null, t: 0, sair: false };
  }
  const ROTULO_FASE = { CURVA: 'ENTRADA DIRETA', GOTA: 'ENTRADA EM GOTA', PARALELA: 'ENTRADA PARALELA', VOLTA: 'ENTRADA: CURVA DE VOLTA',
    AFASTA: 'AFASTAMENTO', APROX: 'APROXIMAÇÃO' };
  // Perna de afastamento: paralela, deslocada de um diâmetro de curva para o lado da espera; o tempo conta do través
  // do fixo (trajetória já alinhada com o afastamento). Depois, a perna de aproximação até o fixo.
  function esperar(f, s0, s, fix, out) {
    const H = f.hold, E = fix.espera || { crs: 0, lado: 'D', min: 1 }, sg = sinal(E);
    const cin = mod(E.crs + s.varMag, 360), cout = mod(cin + 180, 360);
    const tas = s0.tas || s0.gs || 200, d = 2 * raio(tas);
    const lado = db.destino(fix.lat, fix.lon, mod(cin + 90 * sg, 360), d);
    const min = E.min || (s0.altitude > 14000 ? 1.5 : 1);
    const trk = s0.trk != null ? s0.trk : cout;
    const ac = db.distRumo(s.lat, s.lon, fix.lat, fix.lon);
    // Tempo pelo relógio da simulação (o update também roda entre os passos da física, para os mostradores).
    const agora = s0.sens ? s0.sens.t : (H.t || 0) + 1 / 60;
    if (H.t0 == null) H.t0 = agora;
    H.t = agora - H.t0;
    const fase = (nova) => { H.fase = nova; H.t0 = agora; H.t = 0; H.tTravés = null; H.direto = false; };
    const linha = (la, lo, c) => Object.assign(out, guia(f, s, fix, fix.id, c, desvio(la, lo, c, s), ac));
    const rumo = c => Object.assign(out, guia(f, s, fix, fix.id, c, 0, ac));   // só trajetória (sem linha)
    if (H.fase === 'CURVA') {
      const alvo = mod(cin + 90 * sg, 360);
      rumo(alvo);
      if (Math.abs(angDiff(trk, alvo)) < 30) fase('AFASTA');
    } else if (H.fase === 'GOTA' || H.fase === 'PARALELA') {
      linha(fix.lat, fix.lon, H.fase === 'GOTA' ? mod(cout - 30 * sg, 360) : cout);
      if (H.t > min * 60) fase('VOLTA');
    } else if (H.fase === 'VOLTA') {
      // Gota: curva para o lado da espera; paralela: curva para o lado da espera, mais de 180°, de volta ao fixo.
      const alvo = mod(H.entrada === 'GOTA' ? cout + 90 * sg : cin + 45 * sg, 360);
      rumo(alvo);
      if (Math.abs(angDiff(trk, alvo)) < 20) { fase('APROX'); H.direto = true; } // depois, rumo direto ao fixo
    } else if (H.fase === 'AFASTA') {
      linha(lado[0], lado[1], cout);
      if (H.tTravés == null && Math.abs(angDiff(trk, cout)) < 15) H.tTravés = H.t;
      if (H.tTravés != null && H.t - H.tTravés > min * 60) fase('APROX');
    } else {
      // Depois da gota/paralela: rumo direto ao fixo, recalculado a cada passo; senão, a linha de aproximação.
      if (H.direto) rumo(ac.b); else linha(fix.lat, fix.lon, cin);
      const passou = Math.abs(angDiff(H.direto ? trk : cin, ac.b)) > 90 && ac.d < 3;
      if (H.t > 30 && (ac.d < 0.3 || passou)) {
        if (H.sair) { f.hold = { id: null, feita: fix.id }; f.de = fix; if (f.idx < f.pontos.length - 1) f.idx++; }
        else fase(mod((trk - cin) * sg, 360) >= 290 ? 'CURVA' : 'AFASTA'); // chegando de fora: curva pelo lado certo
      }
    }
    Object.assign(out, { toId: fix.id, emEspera: true, espera: H.sair && H.fase === 'APROX' ? 'SAINDO' : ROTULO_FASE[H.fase] });
  }
  if (Painel.sim) Painel.sim.state.fms = novo();

  Painel.fms = { novo, editar, cancelar, executar, diretoPara, update, resolve, copia, apagar, inserirEm, restringir,
    viaAerovia, posicaoEmRota, procedimentos, pistas, escolher, montar, programarEspera, cancelarEspera, sairEspera,
    esperaPublicada, arremeter, planoVazio, tipoEntrada, rotaDaCia, planoDaCia, ativarRota2, setOffset, pernaComOffset, arcoRF, arcoDaPerna, pontosDoArco };
})();
