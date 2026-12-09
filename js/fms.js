// FMS (sistema de gerenciamento de voo) simplificado: plano de voo, ativação, direto-para, sequenciamento e orientação.
// A tela/teclado (CDU) fica em cdu.js. A orientação calculada aqui alimenta o HSI (fonte FMS) e o modo LNAV do piloto automático (ap.js).
//
// s.fms = {
//   plano:  { orig, dest, wps: [ids] }     → rota ativa
//   mod:    { orig, dest, wps } | null     → alteração provisória, aguardando EXEC
//   ativo:  a rota está ativa (foi executada)
//   pontos: lista resolvida [orig, ...wps, dest] (cada um com id, lat, lon)
//   idx:    índice do ponto "PARA" (próximo) em pontos; de: ponto "DE" (início da perna ativa)
//   out:    { valid, toId, dtk (magnético), xtk (NM, + = aeronave à direita), dist, ete (min), distDest, nmPorPonto }
// }
(function () {
  const db = Painel.navdb;
  const { angDiff, mod } = Painel.util;
  const D2R = Math.PI / 180;

  // init (entradas de inicialização e desempenho) e msgs (fila de mensagens) são tratados em fms-perf.js.
  function novo() {
    return { plano: { orig: null, dest: null, wps: [] }, mod: null, ativo: false, pontos: [], idx: 1, de: null, out: { valid: false },
      init: Painel.fmsPerf ? Painel.fmsPerf.novoInit() : null, msgs: { lista: [], apagadas: {} } };
  }
  const copia = p => ({ orig: p.orig, dest: p.dest, wps: [...p.wps] });
  const resolve = p => [p.orig, ...p.wps, p.dest].filter(Boolean).map(id => { const x = db.buscar(id); return x && { id: x.id, lat: x.lat, lon: x.lon, tipo: x.tipo }; });

  // Edição: toda alteração vai para "mod" (provisória). Só EXEC a torna ativa.
  function editar(f, fn) {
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
    f.plano = copia(f.mod); f.mod = null;
    f.pontos = resolve(f.plano);
    if (f.pontos.length < 2 && !direto) { f.ativo = false; return true; }
    f.ativo = true;
    if (direto) {
      f.idx = f.pontos.findIndex(p => p.id === direto);
      f.de = { id: 'PPOS', lat: posicao(s).lat, lon: posicao(s).lon };
    } else {
      const i = proxId ? f.pontos.findIndex((p, k) => k > 0 && p.id === proxId) : -1;
      f.idx = i > 0 ? i : 1;
      f.de = f.idx > 1 || i > 0 ? { id: 'PPOS', lat: posicao(s).lat, lon: posicao(s).lon } : f.pontos[0];
    }
    return true;
  }

  // Direto para: voa de onde está (PPOS) até o ponto; se ele não estiver na rota, entra antes do próximo ponto.
  function diretoPara(f, s, id) {
    const x = db.buscar(id); if (!x) return false;
    editar(f, m => {
      const lista = [m.orig, ...m.wps, m.dest];
      if (!lista.includes(x.id)) {
        const prox = f.ativo && f.pontos[f.idx] ? f.pontos[f.idx].id : null;
        const k = prox ? m.wps.indexOf(prox) : -1;
        if (k >= 0) m.wps.splice(k, 0, x.id); else if (prox === m.dest || !m.dest) m.wps.push(x.id); else m.wps.unshift(x.id);
      }
      m.direto = x.id;
    });
    return true;
  }

  // Posição que o FMS conhece: a estimada pela fusão de sensores (sensores.js); sem ela, a verdadeira.
  const posicao = s => s.posFms || s;

  // Orientação ao longo da perna DE → PARA (fórmulas de círculo máximo), a partir da posição ESTIMADA.
  function update(f, s0) {
    const p = posicao(s0), s = { lat: p.lat, lon: p.lon, varMag: s0.varMag, gs: s0.gs };
    const out = f.out = { valid: false };
    if (!f.ativo || !f.pontos[f.idx]) return;
    let para = f.pontos[f.idx];
    const de = f.de || f.pontos[f.idx - 1];
    const perna = db.distRumo(de.lat, de.lon, para.lat, para.lon);
    const ac = db.distRumo(s.lat, s.lon, para.lat, para.lon);
    const daOrigem = db.distRumo(de.lat, de.lon, s.lat, s.lon);
    // Desvio lateral (cross-track): positivo = aeronave à direita da perna.
    const xtk = Math.asin(Math.sin(daOrigem.d / db.R_NM) * Math.sin((daOrigem.b - perna.b) * D2R)) * db.R_NM;
    // Sequenciamento: passou do ponto (ele ficou para trás) ou chegou a menos de 0,3 NM.
    const passou = Math.abs(angDiff(perna.b, ac.b)) > 90 && ac.d < 5;
    if (ac.d < 0.3 || passou) {
      if (f.idx < f.pontos.length - 1) { f.de = para; f.idx++; return update(f, s0); }
      f.fim = true;
    }
    let distDest = ac.d;
    for (let k = f.idx; k < f.pontos.length - 1; k++) distDest += db.distRumo(f.pontos[k].lat, f.pontos[k].lon, f.pontos[k + 1].lat, f.pontos[k + 1].lon).d;
    const pertoDeAeroporto = (p) => p && p.tipo === 'APT' && db.distRumo(s.lat, s.lon, p.lat, p.lon).d < 30;
    const terminal = pertoDeAeroporto(f.pontos[0]) || pertoDeAeroporto(f.pontos[f.pontos.length - 1]);
    Object.assign(out, {
      valid: true, toId: para.id, deId: de.id,
      dtkV: perna.b, dtk: mod(perna.b - s.varMag, 360), rumoPara: mod(ac.b - s.varMag, 360), // DTK = curso da perna; rumoPara = marcação direta ao ponto
      xtk, dist: ac.d, ete: s.gs > 30 ? ac.d / s.gs * 60 : null, distDest,
      eteDest: s.gs > 30 ? distDest / s.gs * 60 : null,
      // Escala do HSI: 1 NM por ponto em rota; 0,5 NM por ponto em área terminal (perto da origem/destino).
      nmPorPonto: terminal ? 0.5 : 1, terminal,
    });
  }

  if (Painel.sim) Painel.sim.state.fms = novo();

  Painel.fms = { novo, editar, cancelar, executar, diretoPara, update, resolve };
})();
