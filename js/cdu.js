// CDU do FMS: tela de 13 linhas × 24 colunas, teclas laterais (LSK), teclas de página, teclado e EXEC.
// Páginas simuladas: INIT/REF (índice), IDENT, POS INIT, PERF INIT (2 páginas), TAKEOFF REF, APPROACH REF,
// RTE (rota, com aerovias), LEGS (pernas: restrições, descontinuidades), DEP/ARR (SID, STAR, aproximação), ESPERA,
// DIR (direto para), PROG (progresso, combustível e offset), NAV RAD (rádios, sintonia automática), VNAV (SUBIDA,
// CRUZEIRO e DESCIDA, vnav.js), FIX INFO e, no índice 2/2, POS REF (sensores), ALTERNADO e MOTOR INOP (fms-nav.js).
// Tecla ATC: CPDLC e ADS-C (cpdlc.js) — índice, LOGON/STATUS, MENSAGEM, PEDIDOS e REGISTRO. Tecla CIA: datalink da companhia.
// O rascunho mostra, nesta ordem: erro da última entrada, mensagem do FMS (fms-perf.js; CLR apaga) e o que foi digitado.
// Digitação: pelos botões da tela ou pelo teclado físico depois de clicar no CDU (Esc ou clique fora solta).
(function () {
  const sim = Painel.sim, s = sim.state, db = Painel.navdb, fms = Painel.fms, perf = Painel.fmsPerf;
  const { mod } = Painel.util;
  const cdu = document.querySelector('.cdu');
  if (!cdu) return;
  const screen = cdu.querySelector('.screen');
  const [lskL, lskR] = cdu.querySelectorAll('.lsk');
  const keyEl = nome => [...cdu.querySelectorAll('.keys span')].find(k => k.textContent.trim() === nome);

  const W = 24;
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const L = (t, cls) => (cls ? `<span class="${cls}">${esc(t)}</span>` : esc(t));
  const lr = (l, r) => l + ' '.repeat(Math.max(1, W - l.length - r.length)) + r;
  // Linha com classes diferentes à esquerda e à direita (ex.: valor calculado em letra pequena).
  const lrc = (l, r, cl, cr) => L(l, cl) + ' '.repeat(Math.max(1, W - l.length - r.length)) + L(r, cr);
  const titulo = (t, pag) => L(lr(' '.repeat(Math.max(0, (W - t.length) >> 1) - (pag ? 2 : 0)) + t, pag || ''), 'c');
  const pad3 = v => String(Math.round(mod(v, 360)) || 360).padStart(3, '0');
  const nf = (v, d = 0) => v.toFixed(d).replace('.', ',');
  const hhmm = min => min == null ? '--:--' : `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;
  const coord = (v, ns) => { const a = Math.abs(v), g = Math.floor(a); return `${v < 0 ? ns[1] : ns[0]}${String(g).padStart(ns[0] === 'N' ? 2 : 3, '0')}°${(((a - g) * 60).toFixed(1)).padStart(4, '0')}`; };

  const C = { pagina: 'PROG', sub: 0, rascunho: '', msg: '', foco: false, rota: 1, num: 1 }; // rota: 1 (ativa) ou 2 (secundária)
  // Dois CDUs (F5): a mesma tela física alterna entre o CDU 1 (esquerdo, FMS 1) e o CDU 2 (direito, FMS 2). Cada um tem
  // a sua página e o seu rascunho; os dois editam os mesmos dados (FMS sincronizados). C é sempre o CDU mostrado.
  const CAMPOS = ['pagina', 'sub', 'rascunho', 'msg', 'rota', 'atcId'];
  const guardado = { 2: { pagina: 'PROG', sub: 0, rascunho: '', msg: '', rota: 1 } };
  const seletor = [...cdu.querySelectorAll('[data-cdu]')];
  function trocarCdu(n) {
    if (n === C.num) return;
    guardado[C.num] = Object.fromEntries(CAMPOS.map(k => [k, C[k]]));
    Object.assign(C, guardado[n], { num: n });
    seletor.forEach(e => e.classList.toggle('on', +e.dataset.cdu === n));
    render();
  }
  seletor.forEach(e => e.addEventListener('click', () => trocarCdu(+e.dataset.cdu)));
  seletor.forEach(e => e.classList.toggle('on', +e.dataset.cdu === 1));
  const semEnergia = () => !!(Painel.energia && !Painel.energia.ok(s));
  const emPane = () => semEnergia() || (Painel.fmsSis && Painel.fmsSis.falhou(s, C.num));
  const f = () => s.fms;
  // FMS independentes (fms-sis.js): este CDU trabalha com o FMS do seu lado; s.fms é trocado enquanto a página roda.
  const noLado = fn => (...a) => (Painel.fmsSis ? Painel.fmsSis.comLado(s, C.num, () => fn(...a)) : fn(...a));
  const render = noLado(() => render0()), lsk = noLado((l, n) => lsk0(l, n)), tecla = noLado(k => tecla0(k)), digitar = noLado(ch => digitar0(ch));
  const plano = () => (C.rota === 2 ? f().rota2 || (f().rota2 = fms.planoVazio()) : f().mod || f().plano);
  const aviso = m => { C.msg = m; };

  // ---------- Páginas de inicialização (F1) ----------
  const I = () => f().init || (f().init = perf.novoInit());
  const kg = v => v == null ? '-----' : String(Math.round(v));
  const fl = ft => 'FL' + String(Math.round(ft / 100)).padStart(3, '0');
  const caixas = n => '□'.repeat(n);
  const noSolo = () => s.altitude <= s.env.terrain + 1;
  const perfOk = () => ['zfw', 'reserva', 'ci', 'crz'].every(k => I()[k] != null);
  const toOk = () => s.sel.v1 != null && s.sel.vr != null && s.sel.v2 != null;
  function estadoIrs() {
    const R = s.sens && s.sens.irs; if (!R) return '';
    if (R.estado === 'ALIGN') return R.alinh >= 1 && !R.posOk ? 'ENTRE POS' : `ALINH ${Math.round(R.alinh * 100)}%`;
    return R.estado;
  }
  function paginaINDEX() {
    C.sub = Math.min(C.sub, 1);
    if (C.sub === 1) {
      const linhas = [titulo('INIT/REF ÍNDICE', '2/2')];
      const FS = Painel.fmsSis, ind = FS.indep(s);
      const dir = [ind ? 'DUAL>' : 'INDEPENDENTE>', ind ? `COPIAR P/ ${3 - C.num}>` : '', '', ''];
      const rot = [' FMS 1 E 2', ind ? (FS.diferentes(s) ? ' DADOS DIFERENTES' : ' dados iguais') : '', '', ''];
      ['<POS REF', '<ALTERNADO', '<MOTOR INOP', '<DATALINK'].forEach((n, i) => linhas.push(L(lr('', rot[i] ? rot[i].trim() + ' ' : ''), i === 1 && ind && FS.diferentes(s) ? 'm' : 's'), L(lr(n, dir[i]))));
      linhas.push(L(lr(' SISTEMA', 'FONTE DO AP '), 's'), lr(' ' + FS.modo(s), 'FMS ' + FS.sis(s).fonte + ' '));
      return linhas;
    }
    const venc = perf.baseVencida(f());
    const st = [venc ? 'VENCIDA' : 'OK', estadoIrs(), perfOk() ? 'OK' : 'PENDENTE', toOk() ? 'OK' : 'PENDENTE', I().app.vref ? 'OK' : '--'];
    const nomes = ['<IDENT', '<POS INIT', '<PERF INIT', '<TAKEOFF REF', '<APPROACH REF'];
    const linhas = [titulo('INIT/REF ÍNDICE', '1/2')];
    nomes.forEach((n, i) => linhas.push('', lrc(n, st[i] + ' ', null, st[i] === 'OK' ? 's' : 'm')));
    return linhas;
  }
  function paginaIDENT() {
    const b = perf.base(f()), a = perf.ciclo(b.ativa), p = perf.ciclo(b.prox), venc = perf.baseVencida(f());
    return [titulo('IDENT', '1/1'),
      L(lr(' MODELO', 'MOTORES '), 's'), lr(' BIMOTOR GENÉRICO', 'GEN-2 '),
      lrc(' BASE NAV ATIVA', venc ? 'VENCIDA ' : '', 's', 'm'), ' BR' + a.id + ' ' + a.texto,
      L(' PRÓXIMA (troca no solo)', 's'), L('<BR' + p.id + ' ' + p.texto),
      L(lr(' PROGRAMA', 'UTC '), 's'), lr(' FMS-SIM 1.0', new Date().toISOString().slice(11, 16) + 'Z '),
      '', L(lr('<ÍNDICE', 'POS INIT>'), 'c')];
  }
  const refApt = () => { const id = C.refApt || plano().orig; const x = id && db.buscar(id); return x && x.tipo === 'APT' ? x : null; };
  function posGps() {
    const G = s.sens && s.sens.gps; if (!G || !G.valid) return null;
    return { lat: s.lat + G.err.n / 60, lon: s.lon + G.err.e / 60 / Math.cos(s.lat * Math.PI / 180) };
  }
  function paginaPOS() {
    const a = refApt(), g = posGps(), R = s.sens && s.sens.irs;
    const irsTxt = R && R.posOk && R.estado !== 'OFF' ? perf.fmtCoord(s.lat + R.err0.n / 60, s.lon + R.err0.e / 60 / Math.cos(s.lat * Math.PI / 180)) : caixas(15);
    return [titulo('POS INIT', '1/1'),
      L(' REF AEROPORTO', 's'),
      lr(' ' + (a ? a.id : caixas(4)), a ? perf.fmtCoord(a.lat, a.lon) : '') ,
      L(lr('', 'POS GPS '), 's'), lr('', g ? perf.fmtCoord(g.lat, g.lon) : 'GPS INVÁLIDO '),
      L(lr(' IRS ' + estadoIrs(), 'SET POS IRS '), 's'), lr('', irsTxt + (R && R.posOk ? '' : '>')),
      L(' LSK direita copia a posição', 's'), L(' para o rascunho', 's'),
      '', L(lr('<ÍNDICE', 'ROTA>'), 'c')];
  }
  function paginaPERF() {
    const F = f(), gw = perf.gwFms(F, s), X = I();
    if (C.sub > 1) C.sub = 1;
    if (C.sub === 0) {
      const alts = gw != null ? perf.altitudes(gw) : null;
      return [titulo('PERF INIT', '1/2'),
        L(lr(' PESO BRUTO', 'NÍVEL CRZ '), 's'), lr(' ' + (gw != null ? kg(gw) : caixas(5)), (X.crz != null ? fl(X.crz) : caixas(5)) + ' '),
        L(lr(' COMB (SENSOR)', 'COST INDEX '), 's'), lr(' ' + kg(s.fuelQty) + ' KG', (X.ci != null ? String(X.ci) : caixas(3)) + ' '),
        L(lr(' ZFW', 'RESERVAS '), 's'), lr(' ' + (X.zfw != null ? kg(X.zfw) : caixas(5)), (X.reserva != null ? kg(X.reserva) : caixas(4)) + ' '),
        L(lr(' ALT ÓTIMA', 'MÁXIMA '), 's'), alts ? lr(' ' + fl(alts.opt), fl(alts.max) + ' ') : ' -----',
        '', L(lr('<ÍNDICE', 'TAKEOFF>'), 'c')];
    }
    const E = perf.econ(X.ci), p = perf.previsao(F, s), d2 = m => '.' + String(Math.round(m * 100)).padStart(2, '0');
    return [titulo('PERF INIT', '2/2'),
      L(lr(' ECON SUBIDA', 'CRUZEIRO '), 's'), lr(` ${E.clbIas}/${d2(E.clbMach)}`, d2(E.crzMach) + ' '),
      L(' ECON DESCIDA', 's'), ` ${d2(E.desMach)}/${E.desIas}`,
      L(lr(' DESTINO  DIST', 'TEMPO COMB '), 's'),
      p ? lr(' ' + String(plano().dest || '----').padEnd(5) + nf(p.dist, 0).padStart(5), hhmm(p.min) + ' ' + kg(p.efob).padStart(5) + ' ') : L(' sem rota ou sem ZFW', 's'),
      L(lr(' PESO POUSO', 'RESERVA '), 's'), p ? lr(' ' + kg(p.gwPouso), kg(X.reserva) + ' ') : '',
      '', L(lr('<ÍNDICE', 'TAKEOFF>'), 'c')];
  }
  function paginaTAKEOFF() {
    const F = f(), X = I(), gw = perf.gwFms(F, s);
    const pista = perf.pistaDecolagem(F), calc = gw != null && X.to.flaps ? perf.vDecolagem(X.to.flaps, gw, pista) : null;
    const v = k => s.sel[k] != null ? [String(s.sel[k]) + ' ', null] : calc ? [String(calc[k]) + ' ', 's'] : ['--- ', null];
    const linha = (esq, k) => { const [txt, cl] = v(k); return lrc(esq, txt, null, cl); };
    return [titulo('TAKEOFF REF', '1/1'),
      L(lr(' FLAPS', 'V1 '), 's'), linha(' ' + (X.to.flaps ? X.to.flaps + '°' : caixas(2)), 'v1'),
      L(lr(' OAT', 'VR '), 's'), linha(' ' + Math.round(s.sat) + '°C', 'vr'),
      L(lr(' PESO DECOLAGEM', 'V2 '), 's'), linha(' ' + (gw != null ? kg(gw) + ' KG' : '-----'), 'v2'),
      L(pista ? lr(` RW${pista.rw} ${pista.m}M`, calc ? `A-P ${calc.asd}M ` : '') : ' PISTA: ESCOLHA EM DEP', calc && calc.curta ? 'm' : 's'), lr(calc && calc.curta ? ' PISTA CURTA' : calc && s.sel.v1 != null && s.sel.v1 > calc.v1 ? ' V1 ALTA P/ PISTA' : calc && calc.limitada ? ' V1 PELA PISTA' : ' ', calc && !toOk() ? 'ACEITAR TODAS>' : ''),
      L(' letra pequena = calculada', 's'), L(lr('<ÍNDICE', 'APPROACH>'), 'c')];
  }
  function paginaAPPROACH() {
    const F = f(), X = I(), p = perf.previsao(F, s), gw = p ? p.gwPouso : perf.gwFms(F, s);
    const linha = (fl, esq = '') => gw != null ? lrc(esq, `${fl}°   ${perf.vref(fl, gw)}KT `, null, X.app.flaps === fl ? null : 's') : lr(esq, `${fl}°   ---KT `);
    // Temperatura do destino: correção de frio nas altitudes da aproximação (fms-sis.js); exemplo a 1.000 ft AAL.
    const t = X.app.temp, FS = Painel.fmsSis, dest = db.buscar(plano().dest || ''), el = dest && dest.elev != null ? dest.elev : 0;
    const corr = t != null ? FS.correcaoFrio(1000, t, el) : null;
    return [titulo('APPROACH REF', '1/1'),
      L(lr(' PESO POUSO', 'FLAPS  VREF '), 's'), lr(' ' + (gw != null ? kg(gw) + ' KG' : '-----'), ''),
      L(' TEMP DESTINO', 's'), linha(20, ' ' + (t != null ? (t < 0 ? '-' : '+') + Math.abs(t) + '°C' : '---°C')),
      L(' CORR FRIO 1000FT', 's'), linha(30, ' ' + (corr != null ? (corr ? '+' + corr + ' FT' : 'NENHUMA') : '---')),
      L(lr(' VREF SELECIONADA', 'VAPP '), 's'),
      X.app.vref ? lr(` ${X.app.vref} KT FLAPS ${X.app.flaps}`, X.app.vref + 5 + ' KT ') : ' ---',
      '', L(lr('<ÍNDICE', 'TAKEOFF>'), 'c')];
  }

  // ---------- Páginas ----------
  // ---------- RTE: grupos "VIA → PARA" (DCT, aerovia ou procedimento) ----------
  function grupos(p) {
    const g = [];
    p.wps.forEach((id, k) => {
      if (id === 'DISC') return;
      const via = p.via[id] || 'DCT', ult = g[g.length - 1];
      if (ult && via !== 'DCT' && ult.via === via) { ult.para = id; ult.ks.push(k); }
      else g.push({ via, para: id, ks: [k] });
    });
    return g;
  }
  // Página 1: origem/destino, rota da companhia e 2 trechos; páginas seguintes: 4 trechos cada.
  const grupoDaLinha = n => (C.sub === 0 ? (n >= 3 ? n - 3 : -1) : 2 + (C.sub - 1) * 4 + (n - 1));
  function paginaRTE() {
    const p = plano(), F = f(), G = grupos(p), nPag = 1 + Math.ceil(Math.max(0, G.length - 1) / 4);
    C.sub = Math.min(C.sub, nPag - 1);
    const t = 'ROTA ' + C.rota + (C.rota === 2 ? '' : F.mod ? ' MOD' : F.ativo ? ' ATIVA' : '');
    const linhas = [titulo(t, `${C.sub + 1}/${nPag}`)];
    if (C.sub === 0) {
      const cods = Object.keys(Painel.ROTAS_CIA || {}).filter(k => !p.orig || Painel.ROTAS_CIA[k].orig === p.orig);
      linhas.push(L(lr(' ORIGEM', 'DESTINO '), 's'), L(lr(' ' + (p.orig || '□□□□'), (p.dest || '□□□□') + ' ')),
        L(lr(' ROTA DA CIA', 'NA BASE '), 's'), lrc(' ' + (p.cia || '----------'), cods.slice(0, 2).join(' ') + ' ', null, 's'));
    }
    for (let n = C.sub === 0 ? 3 : 1; n <= 4; n++) {
      const i = grupoDaLinha(n), gr = G[i];
      if (gr) linhas.push(L(lr(' VIA', 'PARA '), 's'), L(lr(' ' + gr.via, gr.para + ' ')));
      else if (i === G.length) linhas.push(L(lr(' VIA', 'PARA '), 's'), L(lr(' ' + (C.viaPend || '-----'), '----- ')));
      else linhas.push('', '');
    }
    linhas.push('', L(lr(F.mod && C.rota === 1 ? '<CANCELAR' : C.rota === 1 ? '<ROTA 2' : '<ROTA 1', C.rota === 2 ? 'ATIVAR>' : 'LEGS>'), 'c'));
    return linhas;
  }
  function pontosLegs() {
    const F = f();
    if (F.mod) {
      const pts = fms.resolve(F.mod), alvo = F.mod.direto || (F.ativo && F.pontos[F.idx] && F.pontos[F.idx].id);
      const i = Math.max(1, pts.findIndex(p => p.id === alvo));
      return { pts, i, de: F.mod.direto ? { lat: s.lat, lon: s.lon } : pts[i - 1] };
    }
    if (!F.ativo) return { pts: [], i: 0 };
    return { pts: F.pontos, i: F.idx, de: F.de || F.pontos[F.idx - 1] };
  }
  // ---------- LEGS: lista editável (fixos, descontinuidades, restrições, esperas) ----------
  const POR_LEGS = 4;
  // Itens da lista a partir do ponto ativo: { k (índice em wps; -1 = destino), id }.
  function itensLegs() {
    const F0 = f(), p = plano(), r2 = C.rota === 2;
    const F = r2 ? { ativo: false, mod: null } : F0;
    const ativo = F.ativo && F.pontos[F.idx] ? F.pontos[F.idx].id : null;
    let k0 = 0;
    if (ativo) { const k = p.wps.indexOf(ativo); if (k >= 0) k0 = k; else if (ativo === p.dest) k0 = p.wps.length; }
    if (F.mod && F.mod.direto) k0 = Math.max(0, p.wps.indexOf(F.mod.direto));
    const lista = p.wps.slice(k0).map((id, n) => ({ k: k0 + n, id }));
    if (p.dest && !(p.procs && p.procs.app)) lista.push({ k: -1, id: p.dest });
    return { lista, ativoK: F.ativo && !F.mod ? k0 : (F.mod && F.mod.direto ? k0 : -2) };
  }
  const coordDe = id => { const p = plano(); const c = p.coords && p.coords[id]; if (c) return { lat: c[0], lon: c[1] }; const x = db.buscar(id); return x && { lat: x.lat, lon: x.lon }; };
  function textoRestr(r) {
    if (!r) return '';
    const alt = v => v >= 10000 ? 'FL' + Math.round(v / 100) : String(v);
    let a = '';
    if (r.tipo === 'W') a = `${alt(r.a1)}B ${alt(r.a2)}A`;
    else if (r.a1 != null) a = alt(r.a1) + (r.tipo === 'A' ? 'A' : r.tipo === 'B' ? 'B' : '');
    return (r.vel ? r.vel + '/' : '') + a;
  }
  function paginaLEGS() {
    const F = C.rota === 2 ? { ativo: false, mod: null, out: {} } : f(), p = plano(), { lista, ativoK } = itensLegs();
    const nPag = Math.max(1, Math.ceil(lista.length / POR_LEGS));
    C.sub = Math.min(C.sub, nPag - 1);
    const linhas = [titulo('LEGS ROTA ' + C.rota + (F.mod ? ' MOD' : ''), `${C.sub + 1}/${nPag}`)];
    if (!lista.length) linhas.push('', L(' SEM ROTA', 's'), L(' crie em RTE ou DEP/ARR', 's'));
    const pag = lista.slice(C.sub * POR_LEGS, C.sub * POR_LEGS + POR_LEGS);
    const V = C.rota === 1 && !F.mod && F.ativo && Painel.vnav.estado(s), prev = V && Object.fromEntries(V.prev.map(x => [x.id, x.alt]));
    // Ponto anterior ao primeiro da página (para curso e distância).
    const iPrim = C.sub * POR_LEGS;
    let ant = iPrim > 0 ? coordDe(lista[iPrim - 1].id) : (F.ativo && !F.mod && F.out.valid ? null : coordDe(p.wps[lista[0] ? lista[0].k - 1 : -1] || p.orig));
    if (iPrim === 0 && F.ativo && !F.mod) ant = F.de ? { lat: F.de.lat, lon: F.de.lon } : ant;
    for (const it of pag) {
      if (it.id === 'DISC') { linhas.push('', L(' □□□□□ DISCONTINUIDADE', 'm')); ant = null; continue; }
      const c = coordDe(it.id);
      let rot = '';
      if (ant && c) {
        const r = db.distRumo(ant.lat, ant.lon, c.lat, c.lon);
        const dist = it.k === ativoK && F.ativo && !F.mod && F.out.valid ? F.out.dist : r.d;
        rot = ' ' + pad3(r.b - db.varMag(c.lat, c.lon)) + '° ' + nf(dist, dist < 10 ? 1 : 0) + ' NM';
      }
      const esp = p.espera[it.id] ? (F.hold && F.hold.id === it.id ? 'EM ESPERA ' : 'ESPERA ') : '';
      // Sem restrição: a altitude prevista pelo VNAV, em letra pequena (só na rota ativa, sem alteração pendente).
      // Com temperatura fria digitada, as altitudes da aproximação aparecem corrigidas, marcadas com "*".
      const pt = C.rota === 1 && F.ativo && !F.mod ? F.pontos.find(x => x.id === it.id) : null;
      const rc = pt ? Painel.fmsSis.restrCorrigida(F, p.restr[it.id], pt) : p.restr[it.id];
      const rt = textoRestr(rc) + (rc && rc.frio ? '*' : ''), pv = !rt && prev && prev[it.id];
      linhas.push(L(lr(rot, esp), 's'), lrc(' ' + it.id, (rt || (pv != null ? altTxt(pv) : '')) + ' ', it.k === ativoK ? 'm' : null, rt ? 'c' : 's'));
      ant = c;
    }
    while (linhas.length < 10) linhas.push('');
    linhas.length = 10;
    linhas.push(L(lr(F.mod ? '<CANCELAR' : '<ESPERA', 'RTE>'), 'c'));
    return linhas;
  }
  function paginaDIR() {
    const F = f(), { pts, i } = pontosLegs();
    const linhas = [titulo('DIRETO PARA', ''), L(' PONTO (digite e insira)', 's'), L(' <□□□□□')];
    pts.slice(i, i + 4).forEach(p => linhas.push(L(' ou um ponto da rota', 's'), L(' <' + p.id)));
    while (linhas.length < 11) linhas.push('');
    linhas.length = 11;
    if (F.mod) linhas[10] = L('<CANCELAR', 'c');
    return linhas;
  }
  // ---------- VNAV (F3): SUBIDA 1/3, CRUZEIRO 2/3, DESCIDA 3/3 ----------
  const VN = Painel.vnav;
  const d2 = m => '.' + String(Math.round(m * 100)).padStart(2, '0');
  const altTxt = v => v == null ? '-----' : v >= 10000 ? fl(v) : String(Math.round(v));
  // Distância e hora prevista de um ponto à frente (d em NM).
  const distHora = d => d == null || d < 0 ? '---' : nf(d, d < 10 ? 1 : 0) + 'NM ' + VN.fmtHora(VN.hora(s) + d / Math.max(100, s.gs) * 3600).slice(0, 4);
  const proxRestr = (V, des) => V && V.L.find(p => p.r && (p.r.a1 != null || p.r.vel) && !!p.des === des);
  function paginaVNAV() {
    const X = I(), V = VN.estado(s), E = perf.econ(X.ci);
    C.sub = Math.min(C.sub, 2);
    const pg = `${C.sub + 1}/3`, sel = k => X[k] != null;
    const semRota = !V ? L(' sem rota ativa', 's') : '';
    if (C.sub === 0) {
      const r = proxRestr(V, false);
      return [titulo(`SUBIDA ${sel('vclb') ? 'SEL' : 'ECON'}`, pg),
        L(lr(' NÍVEL CRZ', 'PRÓX RESTRIÇÃO '), 's'), lr(' ' + (X.crz != null ? fl(X.crz) : caixas(5)), r ? `${r.id} ${textoRestr(r.r)} ` : '----- '),
        L(lr(' VEL ' + (sel('vclb') ? 'SEL' : 'ECON'), 'T/C '), 's'),
        lrc(' ' + (sel('vclb') ? String(X.vclb) : `${E.clbIas}/${d2(E.clbMach)}`), (V && V.tc ? distHora(V.dTC) : '---') + ' ', null, 's'),
        L(lr(' LIMITE VEL', 'VEL FMS '), 's'), lr(` ${VN.P.LIM_VEL}/${VN.P.LIM_ALT}`, (V ? V.ias + 'KT' : '---') + ' '),
        L(lr('', 'FASE '), 's'), lr('', (V ? { SUB: 'SUBIDA', CRZ: 'CRUZEIRO', DES: 'DESCIDA' }[V.fase] : '---') + ' '),
        semRota, L(sel('vclb') ? '<ECON' : '', 'c')];
    }
    if (C.sub === 1) {
      const alts = perf.gwFms(f(), s) != null ? perf.altitudes(perf.gwFms(f(), s)) : null, R = V && V.rta, cfg = X.rta;
      const w = X.ventoCrz, wm = perf.ventoMedido(s);
      return [titulo(`CRUZEIRO ${sel('vcrz') ? 'SEL' : 'ECON'}`, pg),
        L(lr(' NÍVEL CRZ', 'ÓTIMA/MÁX '), 's'), lr(' ' + (X.crz != null ? fl(X.crz) : caixas(5)), alts ? `${fl(alts.opt)}/${fl(alts.max)} ` : '----- '),
        L(lr(' VEL ' + (sel('vcrz') ? 'SEL' : 'ECON'), 'T/D '), 's'),
        lrc(' ' + (sel('vcrz') ? String(X.vcrz) : `${X.crz != null ? Math.round(perf.iasCruzeiro(X.crz, X.ci)) : '---'}/${d2(E.crzMach)}`), (V && V.td ? distHora(V.dTD) : '---') + ' ', null, 's'),
        L(lr(wm ? ` VENTO (MED ${pad3(wm.dir)}/${Math.round(wm.vel)})` : ' VENTO CRZ', 'UTC '), 's'), lr(' ' + (w ? `${pad3(w.dir)}/${w.vel}` : '---/--'), VN.fmtHora(VN.hora(s), true) + ' '),
        L(lr(' RTA FIXO', 'HORA RTA '), 's'), lr(' ' + (cfg ? cfg.fix : caixas(5)), (cfg && cfg.t != null ? VN.fmtHora(cfg.t) : caixas(4)) + ' '),
        L(lr(' ETA  ERRO', 'VEL RTA '), 's'),
        R && !R.passou ? lrc(` ${VN.fmtHora(R.eta).slice(0, 4)} ${R.erro >= 0 ? '+' : '-'}${Math.abs(R.erro) < 600 ? Math.round(Math.abs(R.erro)) + 'S' : Math.round(Math.abs(R.erro) / 60) + 'MIN'}`, (R.impossivel ? 'IMPOSSÍVEL' : R.ias != null ? R.ias + 'KT' : '---') + ' ', null, R.impossivel ? 'm' : null)
          : L(R && R.passou ? ' fixo fora da rota' : ' -----', 's')];
    }
    const r = proxRestr(V, true), W = X.ventosDes || [];
    const vtxt = k => W[k] ? `${altTxt(W[k].alt)} ${pad3(W[k].dir)}/${W[k].vel}` : '-----';
    const ult = V && V.L[V.L.length - 1];
    return [titulo(`DESCIDA ${sel('vdes') ? 'SEL' : 'ECON'}`, pg),
      L(lr(' FIM DESCIDA', 'VDEV '), 's'),
      lr(' ' + (ult ? `${ult.id} ${altTxt(V.altFim)}` : '-----'), (V && V.fase === 'DES' ? `${V.vdev >= 0 ? '+' : '-'}${Math.round(Math.abs(V.vdev) / 10) * 10}FT` : '---') + ' '),
      L(lr(' VEL ' + (sel('vdes') ? 'SEL' : 'ECON'), 'T/D '), 's'),
      lrc(' ' + (sel('vdes') ? String(X.vdes) : `${d2(E.desMach)}/${E.desIas}`), (V && V.td ? distHora(V.dTD) : V && V.fase === 'DES' ? 'PASSOU' : '---') + ' ', null, 's'),
      L(lr(' PRÓX RESTRIÇÃO', 'RAZÃO TRAJ '), 's'), lr(' ' + (r ? `${r.id} ${textoRestr(r.r)}` : '-----'), (V && V.fase === 'DES' ? Math.round(V.vsPath / 10) * 10 + 'FPM' : '---') + ' '),
      L(lr(' VENTO DES 1', 'VENTO DES 2 '), 's'), lr(' ' + vtxt(0), vtxt(1) + ' '),
      L(lr(' VENTO DES 3', 'LIMITE VEL '), 's'), lr(' ' + vtxt(2), `${VN.P.LIM_VEL}/${VN.P.LIM_ALT} `)];
  }
  function inserirVnav(lado, n) {
    const rp = C.rascunho, F = f(), k = lado + n;
    const vel = ['vclb', 'vcrz', 'vdes'][C.sub];
    if (C.sub === 0 && k === 'L5') return aplicar(VN.setVel(F, 'vclb', 'DELETE'));
    if (!rp) return;
    if (C.sub < 2 && k === 'L1') return aplicar(perf.setCrz(F, rp));
    if (k === 'L2') return aplicar(VN.setVel(F, vel, rp));
    if (C.sub === 1) {
      if (k === 'L3') return aplicar(VN.setVentoCrz(F, rp));
      if (k === 'L4') return aplicar(VN.setRtaFix(F, rp));
      if (k === 'R4') return aplicar(VN.setRtaHora(F, rp));
    }
    if (C.sub === 2) {
      const camada = { L4: 0, R4: 1, L5: 2 }[k];
      if (camada != null) return aplicar(VN.setVentoDes(F, camada, rp));
    }
    aviso('ENTRADA INVÁLIDA');
  }

  const pf = () => s.posFms || s; // posição estimada pela fusão de sensores
  function paginaPROG() {
    const F = f(), o = F.out || {};
    const comb = min => min == null ? '----' : String(Math.max(0, Math.round((s.fuelQty - s.fuelFlow * min / 60) / 10) * 10));
    const ok = F.ativo && o.valid;
    C.sub = Math.min(C.sub, 2);
    if (C.sub === 1) return paginaCOMB();
    if (C.sub === 2) return paginaOFFSET();
    return [titulo('PROGRESSO', '1/3'),
      L(lr(' PARA     DIST', 'ETE  COMB '), 's'),
      ok ? lr(' ' + o.toId.padEnd(6) + nf(o.dist, o.dist < 10 ? 1 : 0).padStart(6), hhmm(o.ete) + ' ' + comb(o.ete).padStart(4) + ' ') : ' -----',
      L(lr(' DESTINO  DIST', 'ETE  COMB '), 's'),
      ok ? lr(' ' + String(plano().dest || '----').padEnd(6) + nf(o.distDest, 0).padStart(6), hhmm(o.eteDest) + ' ' + comb(o.eteDest).padStart(4) + ' ') : ' ----',
      L(lr(' DTK  DESVIO LATERAL', 'VEL SOLO '), 's'),
      ok ? lr(' ' + pad3(o.dtk) + '° ' + nf(Math.abs(o.xtk), 2) + (o.xtk >= 0 ? 'D' : 'E'), Math.round(s.gs) + 'KT ') : lr(' ---', Math.round(s.gs) + 'KT '),
      L(lr(' POSIÇÃO FMS', s.sens ? 'ANP ' + nf(s.sens.fusao.anp, 2) + ' ' : ''), 's'),
      ' ' + coord(pf().lat, 'NS') + ' ' + coord(pf().lon, 'EW'),
      L(lr(' COMB A BORDO', 'FLUXO '), 's'),
      lr(' ' + Math.round(s.fuelQty) + ' KG', Math.round(s.fuelFlow) + ' KG/H ')];
  }
  // PROGRESSO 2/3: combustível — totalizador (medido nos tanques) × calculado (inicial − queimado pelos motores).
  function paginaCOMB() {
    const F = f(), c = FN.comb(s, F), p = perf.previsao(F, s), a = FN.alternado(s, F), X = I();
    const dif = c.dif, alerta = dif < -FN.P.DISC_KG;
    return [titulo('COMBUSTÍVEL', '2/3'),
      L(lr(' TOTALIZADOR', 'CALCULADO '), 's'), lr(' ' + kg(c.tot), kg(c.calc) + ' '),
      L(lr(' QUEIMADO', 'DIFERENÇA '), 's'), lrc(' ' + kg(c.usado), (dif >= 0 ? '+' : '-') + kg(Math.abs(dif)) + ' ', null, alerta ? 'm' : null),
      L(lr(' NO DESTINO', 'RESERVA '), 's'), lr(' ' + (p ? kg(p.efob) : '-----'), (X.reserva != null ? kg(X.reserva) : '-----') + ' '),
      L(lr(' ALTERNADO', 'NO ALTERNADO '), 's'), lr(' ' + (a ? a.id : '----'), (a && a.efob != null ? kg(a.efob) : '-----') + ' '),
      L(lr(' FLUXO TOTAL', 'AUTONOMIA '), 's'), lr(' ' + Math.round(s.fuelFlow) + ' KG/H', (s.fuelFlow > 1 ? hhmm(s.fuelQty / s.fuelFlow * 60) : '--:--') + ' ')];
  }
  // PROGRESSO 3/3: offset lateral (paralelo à rota).
  function paginaOFFSET() {
    const F = f(), O = F.offset;
    return [titulo('OFFSET LATERAL', '3/3'),
      L(lr(' OFFSET', 'SITUAÇÃO '), 's'), lr(' ' + (O ? (O.lado === 'E' ? 'E' : 'D') + nf(O.nm, O.nm % 1 ? 1 : 0) + ' NM' : caixas(3)), (O ? 'ATIVO' : 'SEM OFFSET') + ' '),
      L(' E5 = 5 NM à esquerda', 's'), L(' D10 = 10 NM à direita', 's'),
      L(' termina antes da aproxima-', 's'), L(' ção, da perdida e de uma', 's'), L(' descontinuidade (DELETE', 's'), L(' apaga)', 's'),
      '', O ? L('<CANCELAR OFFSET', 'c') : ''];
  }

  // ---------- F4: POS REF, ALTERNADO, MOTOR INOP, FIX INFO ----------
  const FN = Painel.fmsNav;
  const coordCurta = p => p ? coord(p.lat, 'NS').replace('°', '') + coord(p.lon, 'EW').replace('°', '') : '-----';
  const posFonte = e => e && e.valid ? { lat: s.lat + e.err.n / 60, lon: s.lon + e.err.e / 60 / Math.max(0.2, Math.cos(s.lat * Math.PI / 180)) } : null;
  // Por que o DME/DME está inválido, em poucas letras (a linha do CDU é curta).
  const motivoCurto = m => !m ? '' : /nenhuma/.test(m) ? '0 EST' : /só 1/.test(m) ? '1 EST' : /alinhadas/.test(m) ? 'GEOM' : '';
  function paginaPOSREF() {
    const S = s.sens, Fu = S.fusao, N = FN.nav(f());
    C.sub = Math.min(C.sub, 1);
    if (C.sub === 0) {
      const linha = (nome, chave, e, extra) => [
        L(lr(` ${nome}${N.inib[chave] ? ' INIBIDO' : ''}${extra ? ' ' + extra : ''}`, e && e.valid ? 'ANP ' + nf(e.anp, 2) + ' ' : 'INVÁLIDO '), N.inib[chave] ? 'm' : 's'),
        lrc(N.inib[chave] ? '<HABILITAR' : '<INIBIR', e && e.valid && !N.inib[chave] ? 'ATUALIZAR> ' : '', 'c', 'c')];
      return [titulo('POS REF', '1/2'),
        L(lr(' POS FMS ' + Fu.fonte, 'RNP/ANP '), 's'),
        lrc(' ' + coordCurta(pf()), `${nf(Fu.rnp, Fu.rnp < 1 ? 2 : 1)}/${nf(Fu.anp, 2)} `, null, Fu.unable ? 'm' : (N.rnp != null ? null : 's')),
        ...linha('GPS', 'GPS', S.gps), ...linha('DME/DME', 'DMEDME', S.dmedme, S.dmedme.valid ? S.dmedme.par.join('/') : motivoCurto(S.dmedme.motivo)),
        ...linha('VOR/DME', 'VORDME', S.vordme, S.vordme.valid ? S.vordme.id : ''),
        L(lr('', 'RNP: DIGITE 0.3 '), 's'), L(lr('', 'POS REF 2> '), 'c')];
    }
    const est = k => N.inibEst[k] || '-----';
    return [titulo('POS REF', '2/2'),
      L(' ESTAÇÕES INIBIDAS', 's'), lr(' ' + est(0), est(1) + ' '),
      L(' (DME/DME, VOR/DME e', 's'), L(' sintonia automática)', 's'),
      L(' SOBREVOO DE FIXO', 's'), L(' <' + caixas(5)),
      L(' digite o fixo ao passar', 's'), L(' sobre ele: o FMS vai para lá', 's'),
      '', L('<POS REF 1', 'c')];
  }
  function inserirPosRef(lado, n) {
    const rp = C.rascunho, F = f(), k = lado + n;
    if (C.sub === 0) {
      const fonte = { 2: 'GPS', 3: 'DMEDME', 4: 'VORDME' }[n];
      if (fonte && lado === 'L') return aplicar(FN.inibir(F, fonte));
      if (fonte && lado === 'R') return aplicar(FN.atualizarPos(s, fonte));
      if (k === 'R1') { if (!rp) return; return aplicar(FN.setRnp(F, rp)); }
      if (k === 'R5') { C.sub = 1; return; }
      return;
    }
    if (n === 1) { if (!rp) return; return aplicar(FN.inibirEstacao(F, lado === 'L' ? 0 : 1, rp)); }
    if (k === 'L3') { if (!rp) return; return aplicar(FN.sobrevoo(s, rp)); }
    if (k === 'L5') C.sub = 0;
  }
  function paginaALTN() {
    const F = f(), a = FN.alternado(s, F), lista = FN.maisProximos(s, F, 3);
    C.proximos = lista.map(x => x.id);
    const linhas = [titulo('ALTERNADO', ''),
      L(lr(' ALTERNADO  DIST', 'COMB CHEG '), 's'),
      lrc(' ' + (a ? (a.id + ' ' + (a.d != null ? nf(a.d, 0) + 'NM' : '')) : caixas(4)), (a && a.efob != null ? kg(a.efob) : '') + (a ? ' DESVIAR>' : ' '), null, a && a.efob != null && I().reserva != null && a.efob < I().reserva ? 'm' : 'c')];
    lista.forEach((x, i) => linhas.push(L(lr(i ? '' : ' MAIS PRÓXIMOS (DIRETO)', ''), 's'),
      lrc(`<${x.id} ${pad3(x.rumo)}° ${nf(x.d, 0)}NM`, `${kg(x.efob)} DESVIAR> `, null, 'c')));
    while (linhas.length < 9) linhas.push('');
    linhas.length = 9;
    linhas.push(L(' < = ALTN · DESVIAR = EXEC', 's'), L('<ÍNDICE', 'c'));
    return linhas;
  }
  function inserirAltn(lado, n) {
    const rp = C.rascunho, F = f();
    if (n === 5 && lado === 'L') return ir('INDEX', 1);
    if (n === 1) {
      if (lado === 'L') { if (!rp) return; return aplicar(FN.setAltn(F, rp)); }
      if (F.altn) { aplicar(FN.desviar(F, s, F.altn)); return ir('LEGS'); }
      return;
    }
    const id = (C.proximos || [])[n - 2]; if (!id) return;
    if (lado === 'L') return aplicar(FN.setAltn(F, id));
    aplicar(FN.desviar(F, s, id)); ir('LEGS');
  }
  function paginaMOTOR() {
    const F = f(), gw = perf.gwFms(F, s) || s.gw, inop = FN.motorInop(s), t1 = FN.teto1(gw), vdd = FN.vDriftDown(gw);
    return [titulo('MOTOR INOP', ''),
      L(lr(' MOTORES', 'PESO '), 's'), lrc(' ' + (inop ? '1 INOPERANTE' : 'NORMAIS'), kg(gw) + ' ', inop ? 'm' : null, null),
      L(lr(' TETO 1 MOTOR', 'VEL DRIFT DOWN '), 's'), lr(' ' + fl(t1), vdd + 'KT '),
      L(lr(' NÍVEL CRZ', 'ALTITUDE '), 's'), lr(' ' + (I().crz != null ? fl(I().crz) : '-----'), Math.round(s.altitude / 100) * 100 + 'FT '),
      L(' aceitar: o VNAV desce para', 's'), L(' o teto na velocidade de', 's'),
      L(' drift down (baixe o painel)', 's'), L(lr('<ÍNDICE', inop ? 'ACEITAR DRIFT DOWN>' : ''), 'c')];
  }
  function inserirMotor(lado, n) {
    if (n !== 5) return;
    if (lado === 'L') return ir('INDEX', 1);
    if (FN.motorInop(s)) { aplicar(FN.driftDown(f(), s)); ir('VNAV', 1); }
  }
  function paginaFIX() {
    const F = f(), X = FN.nav(F).fix, info = FN.fixInfo(s, F);
    const cruza = c => c ? `${nf(c.d, 0)}NM ${Painel.vnav.fmtHora(c.eta).slice(0, 4)} ${c.alt != null ? fl(c.alt) : ''}` : '---';
    return [titulo('FIX INFO', ''),
      L(lr(' FIXO', 'RAD/DIST AGORA '), 's'), lr(' ' + (X ? X.id : caixas(5)), info ? `${pad3(info.radialAtual)}/${nf(info.distAtual, 0)} ` : '--- '),
      L(lr(' RADIAL', 'DIST  HORA  ALT '), 's'), lr(' ' + (X && X.radial != null ? pad3(X.radial) : '---'), cruza(info && info.cruzaRadial) + ' '),
      L(lr(' DISTÂNCIA', ''), 's'), lr(' ' + (X && X.dist != null ? X.dist + ' NM' : '---'), cruza(info && info.cruzaDist) + ' '),
      L(lr(' TRAVÉS (DO FIXO)', ''), 's'), lr(' ' + (info && info.traves ? nf(info.traves.dFix, 1) + 'NM' : '---'), cruza(info && info.traves) + ' '),
      L(' cruzamentos pela rota ativa', 's'), L(' (no ND e no mapa, em verde)', 's')];
  }
  function inserirFix(lado, n) {
    const rp = C.rascunho; if (!rp || lado !== 'L') return;
    const campo = { 1: 'fix', 2: 'radial', 3: 'dist' }[n]; if (!campo) return;
    aplicar(FN.setFix(f(), campo, rp));
  }

  // ---------- F5: DATALINK (companhia, conceitual) ----------
  function paginaDATALINK() {
    const F = f(), FS = Painel.fmsSis, D = FS.dl(F);
    const est = tipo => { const q = D.pedidos[tipo]; return q ? `AGUARDANDO ${Math.max(0, Math.ceil(FS.P.DL_ATRASO - (s.sens.t - q.t)))}S` : ''; };
    const r = D.rota, v = D.ventos;
    return [titulo('DATALINK CIA', ''),
      L(lr(' ENLACE', FS.linkOk(s) ? 'DISPONÍVEL ' : 'SEM ENLACE '), FS.linkOk(s) ? 's' : 'm'),
      lrc('<PEDIR ROTA', est('rota') + ' ', 'c', 's'),
      L(lr(' ROTA RECEBIDA', ''), 's'),
      r ? lrc(r.erro ? ' ' + r.erro : ` ${r.codigo} ${r.orig}-${r.dest}`, (r.erro ? 'APAGAR' : 'CARREGAR') + '> ', r.erro ? 'm' : null, 'c') : ' -----',
      '', lrc('<PEDIR VENTOS', est('ventos') + ' ', 'c', 's'),
      L(lr(' VENTOS RECEBIDOS', ''), 's'),
      v ? lrc(` CRZ ${pad3(v.crz.dir)}/${v.crz.vel} +${v.des.length} CAMADAS`, 'ACEITAR> ', null, 'c') : ' -----',
      L(' ' + (D.log[0] || ''), 's'), L('<ÍNDICE', 'c')];
  }
  function inserirDatalink(lado, n) {
    const F = f(), FS = Painel.fmsSis;
    if (lado === 'L') {
      if (n === 1) return aplicar(FS.pedir(F, s, 'rota'));
      if (n === 3) return aplicar(FS.pedir(F, s, 'ventos'));
      if (n === 5) return ir('INDEX', 1);
      return;
    }
    if (n === 2) { const e = FS.aceitarRota(F, s); if (e) return aviso(e); if (F.mod) ir('LEGS'); return; }
    if (n === 4) return aplicar(FS.aceitarVentos(F));
  }

  // ---------- ATC: CPDLC e ADS-C (cpdlc.js) ----------
  const K = Painel.cpdlc, X = () => K.estado(s);
  // Quebra um texto em linhas de até n colunas, sem partir palavras.
  function quebrar(txt, n, max) {
    const out = []; let l = '';
    for (const w of String(txt).split(' ')) { if ((l + ' ' + w).trim().length > n) { out.push(l); l = w; } else l = (l + ' ' + w).trim(); }
    if (l) out.push(l);
    while (out.length < max) out.push('');
    return out.slice(0, max);
  }
  const nomeEnlace = () => ({ VHF: 'VHF', SAT: 'SATÉLITE' }[X().enlace] || 'SEM ENLACE');
  const ESTADO_LOGON = { OFF: 'SEM CONEXÃO', ENVIADO: 'LOGON ENVIADO', ATIVO: 'CONECTADO', REJEITADO: 'SEM RESPOSTA' };
  function paginaATC() {
    const x = X(), n = K.abertas(s).length, lg = x.logon;
    return [titulo('ATC ÍNDICE', ''),
      L(lr('', (lg.centro || '----') + ' '), 's'), lrc('<LOGON/STATUS', ESTADO_LOGON[lg.estado] + ' ', 'c', lg.estado === 'ATIVO' ? null : 's'),
      '', lrc('<MENSAGENS', n ? `${n} ABERTA${n > 1 ? 'S' : ''} ` : 'NENHUMA ABERTA ', 'c', n ? 'm' : 's'),
      '', L('<PEDIDOS', 'c'),
      '', lrc('<REGISTRO', 'RELATAR POSIÇÃO> ', 'c', 'c'),
      L(lr(' ENLACE ' + nomeEnlace(), 'ADS-C ' + (x.adsc.ativo ? 'ATIVO' : x.adsc.on ? 'ARMADO' : 'DESL') + ' '), x.enlace ? 's' : 'm'),
      x.selcal ? L(' CHAMADA DE VOZ: SELCAL', 'm') : ''];
  }
  function paginaATCLOGON() {
    const x = X(), lg = x.logon, c = lg.estado === 'OFF' || lg.estado === 'REJEITADO' ? C.atcCentro || lg.centro : lg.centro;
    const cur = lg.estado === 'ATIVO' ? `${lg.centro} ${K.CENTROS[lg.centro].nome}` : '----';
    return [titulo('ATC LOGON/STATUS', ''),
      L(lr(' LOGON PARA', 'VOO '), 's'), lr(' ' + (c || caixas(4)), (x.voo || caixas(6)) + ' '),
      L(' ESTADO', 's'), lrc(' ' + ESTADO_LOGON[lg.estado], lg.estado === 'ATIVO' ? '' : 'ENVIAR> ', lg.estado === 'REJEITADO' ? 'm' : null, 'c'),
      L(lr(' ATC ATUAL', 'PRÓXIMO '), 's'), lr(' ' + cur, (x.prox || '----') + ' '),
      L(lr(' ENLACE', 'ADS-C '), 's'), lrc(' ' + nomeEnlace(), (x.adsc.ativo ? 'ATIVO' : x.adsc.on ? 'ARMADO' : 'DESLIGADO') + '> ', x.enlace ? null : 'm', 'c'),
      L(x.adsc.ult ? ` ÚLT. RELATÓRIO ${x.adsc.ult.hora} (${x.adsc.n})` : '', 's'),
      lrc('<ÍNDICE', lg.estado === 'OFF' ? '' : 'ENCERRAR> ', 'c', 'c')];
  }
  const SETA = { U: '↓', D: '↑' };
  function paginaATCLOG() {
    const l = X().msgs, np = Math.max(1, Math.ceil(l.length / 5));
    C.sub = Math.min(C.sub, np - 1);
    const linhas = [titulo('ATC REGISTRO', `${C.sub + 1}/${np}`)];
    for (const m of l.slice(C.sub * 5, C.sub * 5 + 5)) {
      const aberta = m.dir === 'U' && ['ABERTA', 'STANDBY'].includes(m.estado);
      linhas.push(L(lr(` ${m.hora} ${SETA[m.dir]} ${m.via === 'VOZ' ? 'VOZ' : ''}`, m.estado + (m.cumprida ? ' ✓' : '') + ' '), aberta ? 'm' : 's'), L('<' + m.txt.slice(0, W - 1)));
    }
    if (!l.length) linhas.push('', L(' SEM MENSAGENS', 's'));
    return linhas;
  }
  function paginaATCMSG() {
    const m = K.msg(s, C.atcId) || K.abertas(s)[K.abertas(s).length - 1] || X().msgs[0];
    if (!m) return [titulo('ATC MENSAGEM', ''), '', L(' SEM MENSAGENS', 's'), '', '', '', '', '', '', '', L('<ÍNDICE', 'c')];
    C.atcId = m.id;
    const aberta = m.dir === 'U' && ['ABERTA', 'STANDBY'].includes(m.estado), centro = X().logon.centro || 'ATC';
    const t = quebrar(m.txt, W - 1, 3), pt = quebrar(m.pt, W - 1, 3);
    const linhas = [titulo('ATC MENSAGEM', ''),
      L(lr(` ${m.hora} ${m.dir === 'U' ? 'DE' : 'PARA'} ${m.via === 'VOZ' ? 'VOZ' : centro}`, m.estado + ' '), aberta ? 'm' : 's'),
      ...t.map(x => L(' ' + x)), ...pt.map(x => L(' ' + x, 's'))];
    if (aberta && m.resp === 'WU') linhas.push(lrc(m.estado === 'STANDBY' ? '' : '<STANDBY', m.carregavel ? 'CARREGAR> ' : '', 'c', 'c'), '', lrc('<UNABLE', 'WILCO> ', 'c', 'c'));
    else if (aberta) linhas.push(lrc(m.estado === 'STANDBY' ? '' : '<STANDBY', '', 'c'), '', lrc('', 'ROGER> ', null, 'c'));
    else linhas.push(lrc('', m.carregavel && m.estado === 'WILCO' ? 'CARREGAR> ' : '', null, 'c'), L(m.cumprida ? ' INSTRUÇÃO CUMPRIDA' : '', 's'), L('<REGISTRO', 'c'));
    return linhas;
  }
  const REQ = () => C.atcReq || (C.atcReq = {});
  function paginaATCREQ() {
    const r = REQ(), tx = r.txt || '';
    return [titulo('ATC PEDIDOS', ''),
      L(lr(' NÍVEL', 'DIRETO PARA '), 's'), lr(' ' + (r.alt ? fl(r.alt) : '-----'), (r.fix || '-----') + ' '),
      L(lr(' DESVIO TEMPO', 'VELOCIDADE '), 's'), lr(' ' + (r.desvio ? `${r.desvio.nm}NM ${r.desvio.lado === 'E' ? 'ESQ' : 'DIR'}` : '---'), (r.vel ? r.vel + 'KT' : '---') + ' '),
      L(' TEXTO LIVRE', 's'), ' ' + (tx.slice(0, W - 1) || '-'.repeat(W - 2)),
      L(' desvio: E10 ou D15', 's'), '',
      L(K.conectado(s) ? '' : ' SEM CONEXÃO ATC', 'm'), lrc('<ÍNDICE', 'ENVIAR> ', 'c', 'c')];
  }
  function inserirAtc(lado, n) {
    const rp = C.rascunho, x = X(), p = C.pagina;
    if (p === 'ATC') {
      if (lado === 'L') { const d = ['ATCLOGON', 'ATCMSG', 'ATCREQ', 'ATCLOG'][n - 1]; if (d) { if (d === 'ATCMSG') C.atcId = null; ir(d); } }
      else if (n === 4) aplicar(K.pedir(s, 'POS'));
      return;
    }
    if (p === 'ATCLOGON') {
      if (lado === 'L' && n === 5) return ir('ATC');
      if (lado === 'L' && n === 1) { if (!rp) return; if (!K.CENTROS[rp]) return aviso('CENTRO DESCONHECIDO'); C.atcCentro = rp; C.rascunho = ''; return; }
      if (lado !== 'R') return;
      if (n === 1) { if (rp) aplicar(K.setVoo(s, rp)); return; }
      if (n === 2) { if (x.logon.estado !== 'ATIVO') aplicar(K.logon(s, C.atcCentro || x.logon.centro || '')); return; }
      if (n === 4) return K.armarAdsc(s);
      if (n === 5) { K.logoff(s); C.atcCentro = null; }
      return;
    }
    if (p === 'ATCLOG') {
      if (lado !== 'L') return;
      const m = x.msgs[C.sub * 5 + n - 1]; if (m) { C.atcId = m.id; ir('ATCMSG'); }
      return;
    }
    if (p === 'ATCMSG') {
      const m = K.msg(s, C.atcId); if (!m) return ir('ATC');
      const aberta = m.dir === 'U' && ['ABERTA', 'STANDBY'].includes(m.estado);
      if (!aberta) { if (lado === 'L' && n === 5) ir('ATCLOG'); else if (lado === 'R' && n === 4 && m.carregavel && m.estado === 'WILCO') carregarAtc(m); return; }
      if (lado === 'L' && n === 4 && m.estado !== 'STANDBY') return aplicar(K.responder(s, m.id, 'STANDBY'));
      if (lado === 'L' && n === 5 && m.resp === 'WU') return aplicar(K.responder(s, m.id, 'UNABLE'));
      if (lado === 'R' && n === 4 && m.carregavel) return carregarAtc(m);
      if (lado === 'R' && n === 5) return aplicar(K.responder(s, m.id, m.resp === 'WU' ? 'WILCO' : 'ROGER'));
      return;
    }
    if (p === 'ATCREQ') {
      const r = REQ();
      if (n === 5) {
        if (lado === 'L') return ir('ATC');
        const lista = [r.alt && ['NIVEL', { alt: r.alt }], r.fix && ['DIRETO', { fix: r.fix }], r.desvio && ['DESVIO', r.desvio], r.vel && ['VEL', { ias: r.vel }], r.txt && ['TEXTO', { txt: r.txt }]].filter(Boolean);
        if (!lista.length) return aviso('NADA A ENVIAR');
        for (const [t, d] of lista) { const e = K.pedir(s, t, d); if (e) return aviso(e); }
        C.atcReq = {}; ir('ATCLOG'); return;
      }
      if (!rp) return;
      const apaga = rp === 'DELETE';
      if (lado === 'L' && n === 1) { const ft = apaga ? null : perf.lerAltitude(rp); if (!apaga && (ft == null || ft < 1000 || ft > 45000)) return aviso('FORA DA FAIXA'); r.alt = ft; }
      else if (lado === 'R' && n === 1) { if (!apaga && !db.buscar(rp)) return aviso('NÃO CONSTA NA BASE'); r.fix = apaga ? null : rp; }
      else if (lado === 'L' && n === 2) { const m = /^([ED])(\d{1,2})$/.exec(rp); if (!apaga && (!m || +m[2] < 1 || +m[2] > 50)) return aviso('FORMATO: E10 OU D15'); r.desvio = apaga ? null : { lado: m[1], nm: +m[2] }; }
      else if (lado === 'R' && n === 2) { const v = +rp; if (!apaga && !(v >= 100 && v <= 340)) return aviso('FORA DA FAIXA'); r.vel = apaga ? null : Math.round(v); }
      else if (lado === 'L' && n === 3) r.txt = apaga ? '' : rp;
      else return;
      C.rascunho = '';
    }
  }
  // CARREGAR: o conteúdo da autorização vai para o FMS; rota e direto ficam pendentes (EXEC) e a LEGS abre para conferir.
  function carregarAtc(m) {
    const e = K.carregar(s, m.id); if (e) return aviso(e);
    if (f().mod) ir('LEGS'); else aviso('CARREGADO NO FMS');
  }

  const idOu = (r, k) => (r && (r.valid || r.dmeValid) ? r.id : '---').padEnd(k);
  function paginaNAVRAD() {
    const R = s.radios, A = FN.nav(f()).auto;
    return [titulo('RÁDIOS DE NAVEGAÇÃO', ''),
      L(lr(' VOR/ILS 1', 'VOR/ILS 2 '), 's'),
      lr(` ${R.nav1.a.toFixed(2)} ${idOu(s.nav1, 3)}`, `${idOu(s.nav2, 3)} ${R.nav2.a.toFixed(2)} `),
      L(lr(' CRS', 'CRS '), 's'), lr(' ' + pad3(s.sel.crs1), pad3(s.sel.crs2) + ' '),
      L(lr(' ADF 1', 'ADF 2 '), 's'),
      lr(` ${R.adf1.a} ${idOu(s.adf1, 3)}`, `${idOu(s.adf2, 3)} ${R.adf2.a} `),
      L(lr(' SINTONIA NAV 1', 'NAV 2 '), 's'),
      lrc(' ' + (A.nav1 ? 'AUTO' : 'MAN') + ' <', '> ' + (A.nav2 ? 'AUTO' : 'MAN') + ' ', A.nav1 ? 'm' : null, A.nav2 ? 'm' : null),
      L(' digite frequência OU', 's'), L(' identificação (ex.: IUC)', 's')];
  }
  const PAGINAS = { INDEX: paginaINDEX, IDENT: paginaIDENT, POS: paginaPOS, PERF: paginaPERF, TAKEOFF: paginaTAKEOFF, APPROACH: paginaAPPROACH,
    RTE: paginaRTE, LEGS: paginaLEGS, DIR: paginaDIR, PROG: paginaPROG, 'NAV RAD': paginaNAVRAD,
    DEPARR: paginaDEPARR, DEP: paginaDEP, ARR: paginaARR, HOLD: paginaHOLD, VNAV: paginaVNAV,
    POSREF: paginaPOSREF, ALTN: paginaALTN, MOTOR: paginaMOTOR, FIX: paginaFIX, DATALINK: paginaDATALINK,
    ATC: paginaATC, ATCLOGON: paginaATCLOGON, ATCLOG: paginaATCLOG, ATCMSG: paginaATCMSG, ATCREQ: paginaATCREQ };
  // Teclas de função que abrem páginas com outro nome.
  const TECLA_PAGINA = { INIT: 'INDEX', 'DEP ARR': 'DEPARR', PERF: 'PERF', CIA: 'DATALINK' };

  function render0() {
    if (semEnergia()) { if (screen.innerHTML) screen.innerHTML = ''; keyEl('EXEC').classList.remove('lit'); return; }
    if (emPane()) { // FMS deste lado em pane: CDU sem dados
      const o = 3 - C.num, html = [titulo('FMS ' + C.num, ''), '', L(' FMS ' + C.num + ' INOPERANTE', 'm'), '', L(' use o CDU ' + o + ' (FMS ' + o + ')', 's'),
        L(' e a fonte FMS ' + o + ' no painel', 's'), L(' do piloto automático', 's')].concat(Array(6).fill('')).join('\n');
      if (screen.innerHTML !== html) screen.innerHTML = html;
      return;
    }
    const fn = PAGINAS[C.pagina];
    f().editando = C.rota;
    let linhas;
    try { linhas = fn ? fn() : [titulo(C.pagina, ''), '', L(' PÁGINA NÃO SIMULADA', 's'), L(' NESTE SIMULADOR', 's')]; }
    finally { f().editando = 1; }
    while (linhas.length < 11) linhas.push('');
    linhas = linhas.slice(0, 11);
    const mf = !C.rascunho && perf.msgAtual(f());
    linhas.push('-'.repeat(W), C.msg ? L(C.msg, 'm') : mf ? L(mf.texto, 'c') : esc(C.rascunho));
    const html = linhas.join('\n');
    if (screen.innerHTML !== html) screen.innerHTML = html;
    keyEl('EXEC').classList.toggle('lit', !!f().mod);
  }

  // ---------- Entradas ----------
  const ehAeroporto = id => { const x = db.buscar(id); return x && x.tipo === 'APT'; };
  function inserirRota(lado, n) {
    const rp = C.rascunho, F = f();
    if (lado === 'L' && n === 5) {
      if (F.mod && C.rota === 1) fms.cancelar(F); else { C.rota = 3 - C.rota; C.sub = 0; F.editando = C.rota; }
      return;
    }
    if (lado === 'R' && n === 5) {
      if (C.rota === 2) { F.editando = 1; const e = fms.ativarRota2(F); if (e) return aviso(e); C.rota = 1; C.sub = 0; return; }
      C.pagina = 'LEGS'; C.sub = 0; return;
    }
    if (!rp) return;
    if (C.sub === 0 && n === 1) {
      if (!ehAeroporto(rp)) return aviso(db.buscar(rp) ? 'NÃO É AEROPORTO' : 'NÃO CONSTA NA BASE');
      fms.editar(F, m => { m[lado === 'L' ? 'orig' : 'dest'] = rp; delete m.cia; });
      C.rascunho = ''; return;
    }
    if (C.sub === 0 && n === 2) { // rota da companhia: substitui a rota inteira (saída, aerovias, chegada)
      if (lado !== 'L') return aviso('ENTRADA INVÁLIDA');
      return aplicar(fms.rotaDaCia(F, rp));
    }
    const p = plano(), G = grupos(p), i = grupoDaLinha(n), gr = G[i];
    if (i < 0 || i > G.length) return aviso('ENTRADA INVÁLIDA');
    if (lado === 'L') { // VIA: aerovia (o PARA vem depois, na direita)
      if (gr) return aviso('ENTRADA INVÁLIDA');
      if (!db.aerovias()[rp]) return aviso('AEROVIA NÃO CONSTA');
      C.viaPend = rp; C.rascunho = ''; return;
    }
    if (rp === 'DELETE') {
      if (gr) fms.editar(F, m => { [...gr.ks].reverse().forEach(k => m.wps.splice(k, 1)); });
      C.rascunho = ''; return;
    }
    if (!db.buscar(rp)) return aviso('NÃO CONSTA NA BASE');
    if (!gr && C.viaPend) { // VIA aerovia + PARA fixo
      const e = fms.viaAerovia(F, C.viaPend, rp); if (e) return aviso(e);
      C.viaPend = null; C.rascunho = ''; return;
    }
    if (gr) { // troca o PARA de um trecho direto
      if (gr.via !== 'DCT') return aviso('ENTRADA INVÁLIDA');
      fms.editar(F, m => { m.wps[gr.ks[0]] = rp; });
    } else fms.editar(F, m => { m.wps.splice(fms.posicaoEmRota(m), 0, rp); }); // novo trecho direto no fim da rota
    C.rascunho = '';
  }
  function inserirLegs(lado, n) {
    const F = f(), rp = C.rascunho;
    if (n === 5) {
      if (lado === 'R') { C.pagina = 'RTE'; C.sub = 0; return; }
      if (F.mod) fms.cancelar(F); else { C.pagina = 'HOLD'; C.sub = 0; }
      return;
    }
    const { lista, ativoK } = itensLegs(), it = lista[C.sub * POR_LEGS + n - 1];
    if (!it) return;
    if (lado === 'R') { // restrição de velocidade/altitude
      if (!rp || it.k < 0) return;
      if (rp === 'DELETE') { fms.editar(F, m => { delete m.restr[it.id]; }); C.rascunho = ''; return; }
      return aplicar(fms.restringir(F, it.k, rp));
    }
    if (!rp) { if (it.id !== 'DISC') C.rascunho = it.id; return; } // copia o fixo para o rascunho
    if (rp === 'DELETE') {
      if (it.k < 0) return aviso('ENTRADA INVÁLIDA');
      if (it.k === ativoK && F.ativo && !F.mod) return aviso('PONTO ATIVO');
      fms.apagar(F, it.k); C.rascunho = ''; return;
    }
    if (!db.buscar(rp) && !plano().coords[rp]) return aviso('NÃO CONSTA NA BASE');
    if (!F.ativo && !F.plano.orig && !F.mod) return aviso('SEM ROTA');
    if (it.k === ativoK && F.ativo) { fms.diretoPara(F, s, rp); C.rascunho = ''; return; } // linha ativa: direto para
    aplicar(fms.inserirEm(F, it.k < 0 ? plano().wps.length : it.k, rp));
  }
  function inserirDireto(lado, n) {
    const F = f();
    if (lado === 'L' && n === 5 && F.mod) { fms.cancelar(F); return; }
    if (lado !== 'L') return;
    let alvo = null;
    if (n === 1 && C.rascunho) alvo = C.rascunho;
    else if (n >= 2) { const { pts, i } = pontosLegs(); alvo = pts[i + n - 2] && pts[i + n - 2].id; }
    if (!alvo) return;
    if (!F.ativo && !F.plano.orig) return aviso('SEM ROTA ATIVA');
    if (!fms.diretoPara(F, s, alvo)) return aviso('NÃO CONSTA NA BASE');
    C.rascunho = '';
  }

  // ---------- DEP/ARR ----------
  const marca = sel => sel ? ' <SEL>' : '';
  function paginaDEPARR() {
    const p = plano();
    return [titulo('DEP/ARR ÍNDICE' + (C.rota === 2 ? ' ROTA 2' : ''), ''),
      L(lr(' SAÍDA', 'CHEGADA '), 's'), L(lr('<DEP ' + (p.orig || '----'), (p.dest || '----') + ' ARR>')),
      '', L(' procedimentos da base:', 's'),
      L(' ' + [p.orig, p.dest].filter(Boolean).map(a => `${a} ${['sid', 'star', 'app'].map(k => fms.procedimentos(a)[k].length).join('/')}`).join('  '), 's'),
      L(' (SID/STAR/APROX.)', 's'), '', '', '', L(lr('<ROTA', 'LEGS>'), 'c')];
  }
  // Colunas: esquerda = procedimentos (ou transições do escolhido), direita = pistas/aproximações.
  function colunas(esq, dir) {
    const linhas = [];
    for (let n = 0; n < 4; n++) {
      const a = esq[C.sub * 4 + n], b = dir[n];
      linhas.push(L(lr(n === 0 ? esq.rot || '' : '', n === 0 ? (dir.rot || '') + ' ' : ''), 's'),
        L(lr(a ? '<' + a.t + marca(a.sel) : '', b ? (b.sel ? '<SEL> ' : '') + b.t + '>' : '')));
    }
    return linhas;
  }
  function listaEsq(proc, selNome, selTrans, rot, filtro) {
    const P = (proc || []).filter(filtro || (() => true));
    if (!selNome) return Object.assign(P.map(x => ({ t: x.rotulo || x.nome, v: x.nome })), { rot });
    const x = P.find(y => y.nome === selNome) || (proc || []).find(y => y.nome === selNome);
    const trans = x && x.trans ? Object.keys(x.trans) : [];
    return Object.assign([{ t: selNome, v: selNome, sel: true }, ...trans.map(k => ({ t: k, v: k, trans: true, sel: k === selTrans }))], { rot: rot + ' / TRANS' });
  }
  function paginaDEP() {
    const p = plano(), P = p.procs || {}, D = fms.procedimentos(p.orig);
    if (!p.orig) return [titulo('SAÍDA', ''), '', L(' SEM ORIGEM NA ROTA', 's')];
    const esq = listaEsq(D.sid, P.sid, P.sidTrans, 'SID', x => !P.pistaDep || x.pistas.includes(P.pistaDep));
    const pistas = fms.pistas(p.orig).filter(r => !P.sid || (D.sid.find(x => x.nome === P.sid) || { pistas: [] }).pistas.includes(r) || r === P.pistaDep);
    const dir = Object.assign(pistas.slice(0, 4).map(r => ({ t: r, v: r, sel: r === P.pistaDep })), { rot: 'PISTAS' });
    return [titulo('SAÍDA ' + p.orig + (f().mod ? ' MOD' : ''), ''), ...colunas(esq, dir), L(lr('<ÍNDICE', 'ROTA>'), 'c')];
  }
  function paginaARR() {
    const p = plano(), P = p.procs || {}, A = fms.procedimentos(p.dest);
    if (!p.dest) return [titulo('CHEGADA', ''), '', L(' SEM DESTINO NA ROTA', 's')];
    const esq = listaEsq(A.star, P.star, P.starTrans, 'STAR', x => !P.pistaArr || x.pistas.includes(P.pistaArr));
    const dir = Object.assign(A.app.slice(0, 4).map(x => ({ t: x.rotulo, v: x.nome, sel: x.nome === P.app })), { rot: 'APROX.' });
    return [titulo('CHEGADA ' + p.dest + (f().mod ? ' MOD' : ''), ''), ...colunas(esq, dir), L(lr('<ÍNDICE', 'ROTA>'), 'c')];
  }
  function inserirProc(lado, n) {
    const F = f(), p = plano(), P = p.procs || {};
    if (n === 5) { if (lado === 'L') C.pagina = C.pagina === 'DEPARR' ? 'RTE' : 'DEPARR'; else { C.pagina = C.pagina === 'DEPARR' ? 'LEGS' : 'RTE'; } C.sub = 0; return; }
    if (C.pagina === 'DEPARR') { if (n === 1) C.pagina = lado === 'L' ? 'DEP' : 'ARR'; C.sub = 0; return; }
    const dep = C.pagina === 'DEP', T = dep ? fms.procedimentos(p.orig) : fms.procedimentos(p.dest);
    if (lado === 'L') {
      const esq = dep ? listaEsq(T.sid, P.sid, P.sidTrans, '', x => !P.pistaDep || x.pistas.includes(P.pistaDep))
        : listaEsq(T.star, P.star, P.starTrans, '', x => !P.pistaArr || x.pistas.includes(P.pistaArr));
      const it = esq[C.sub * 4 + n - 1]; if (!it) return;
      const campo = it.trans ? (dep ? 'sidTrans' : 'starTrans') : (dep ? 'sid' : 'star');
      fms.escolher(F, campo, it.sel ? null : it.v);
    } else {
      if (dep) { const r = fms.pistas(p.orig)[n - 1]; if (r) fms.escolher(F, 'pistaDep', r === P.pistaDep ? null : r); }
      else { const x = T.app[n - 1]; if (x) fms.escolher(F, 'app', x.nome === P.app ? null : x.nome); }
    }
  }

  // ---------- ESPERA ----------
  function paginaHOLD() {
    const F = f(), p = plano(), id = C.holdFix && p.espera[C.holdFix] ? C.holdFix : Object.keys(p.espera)[0];
    const E = id && p.espera[id], H = F.hold && F.hold.id;
    const linhas = [titulo('ESPERA' + (F.mod ? ' MOD' : ''), ''),
      L(lr(' FIXO', 'CURVA '), 's'), lr(' ' + (id || caixas(5)), E ? (E.lado === 'E' ? 'ESQUERDA ' : 'DIREITA ') : ''),
      L(lr(' CURSO DE APROXIMAÇÃO', ''), 's'), ' ' + (E ? pad3(E.crs) + '°' : '---'),
      L(lr(' TEMPO DA PERNA', 'ENTRADA '), 's'), lr(' ' + (E ? nf(E.min || 1, 1) + ' MIN' : '---'), (H ? F.hold.entrada : entradaPrevista(p, id, E) || '') + ' '),
      L(' ' + (H ? 'EM ESPERA: ' + ((F.out && F.out.espera) || '') : id ? 'PROGRAMADA (EXEC ATIVA)' : 'digite o fixo da rota'), 's'),
      L(H ? lr('', F.hold.sair ? 'SAINDO… ' : 'SAIR DA ESPERA>') : (E ? '<APAGAR ESPERA' : '')),
      '', L(lr('<LEGS', ''), 'c')];
    return linhas;
  }
  // Entrada prevista pela trajetória da perna que chega ao fixo (o FMS decide de novo ao cruzá-lo).
  function entradaPrevista(p, id, E) {
    if (!E) return null;
    const k = p.wps.indexOf(id), a = coordDe(k > 0 ? p.wps[k - 1] : p.orig), b = coordDe(id);
    if (!a || !b || a.lat === b.lat && a.lon === b.lon) return null;
    const chegada = mod(db.distRumo(b.lat, b.lon, a.lat, a.lon).b + 180, 360);
    return fms.tipoEntrada(chegada, mod(E.crs + db.varMag(b.lat, b.lon), 360), E);
  }
  function inserirHold(lado, n) {
    const F = f(), rp = C.rascunho, p = plano();
    const id = C.holdFix && p.espera[C.holdFix] ? C.holdFix : Object.keys(p.espera)[0], E = id && p.espera[id];
    if (n === 5) { if (lado === 'L') { C.pagina = 'LEGS'; C.sub = 0; } return; }
    if (n === 4) {
      if (lado === 'R' && F.hold && F.hold.id) { fms.sairEspera(F); return; }
      if (lado === 'L' && E && !(F.hold && F.hold.id === id)) { fms.cancelarEspera(F, id); C.holdFix = null; }
      return;
    }
    if (n === 1 && lado === 'L') {
      if (!rp) return;
      // Curso padrão: o publicado (carta) ou o da perna que chega ao fixo.
      const pub = fms.esperaPublicada(F, rp);
      let crs = pub ? pub.crs : null;
      if (crs == null) { const k = p.wps.indexOf(rp), a = coordDe(k > 0 ? p.wps[k - 1] : p.orig), b = coordDe(rp); crs = a && b ? Math.round(mod(db.distRumo(a.lat, a.lon, b.lat, b.lon).b - db.varMag(b.lat, b.lon), 360)) : 0; }
      const e = fms.programarEspera(F, rp, crs, pub ? pub.lado : 'D', 1);
      if (e) return aviso(e);
      C.holdFix = rp; C.rascunho = ''; return;
    }
    if (!E || !rp) return;
    if (n === 1 && lado === 'R') return aplicar(['D', 'E'].includes(rp) ? fms.programarEspera(F, id, E.crs, rp, E.min) : 'D OU E');
    if (n === 2 && lado === 'L') return aplicar(fms.programarEspera(F, id, +rp, E.lado, E.min));
    if (n === 3 && lado === 'L') return aplicar(fms.programarEspera(F, id, E.crs, E.lado, +rp));
  }
  // NAV RAD: aceita frequência (110.70 / 240) ou identificação (sintoniza a estação mais próxima com esse nome).
  function sintonizar(lado, n) {
    if (n === 4) return FN.setAuto(f(), s, lado === 'L' ? 'nav1' : 'nav2'); // AUTO ↔ MAN
    const rp = C.rascunho; if (!rp) return;
    const R = s.radios, perto = lista => lista.filter(x => x.id === rp).sort((a, b) => db.distRumo(s.lat, s.lon, a.lat, a.lon).d - db.distRumo(s.lat, s.lon, b.lat, b.lon).d)[0];
    if (n === 1) {
      let fq = +rp.replace(',', '.');
      if (!(fq >= 108 && fq <= 117.95)) { const st = perto([...db.vor, ...db.ils, ...db.dmeSo]); if (!st) return aviso('NÃO CONSTA NA BASE'); fq = st.freq; }
      R[lado === 'L' ? 'nav1' : 'nav2'].a = Math.round(fq * 100) / 100;
      FN.setAuto(f(), s, lado === 'L' ? 'nav1' : 'nav2', false); // digitada: manual
    } else if (n === 2) {
      const c = +rp; if (!(c >= 0 && c <= 360) || !/^\d{1,3}$/.test(rp)) return aviso('ENTRADA INVÁLIDA');
      s.sel[lado === 'L' ? 'crs1' : 'crs2'] = c % 360;
    } else if (n === 3) {
      let k = +rp;
      if (!(k >= 190 && k <= 1750)) { const st = perto(db.ndb); if (!st) return aviso('NÃO CONSTA NA BASE'); k = st.khz; }
      R[lado === 'L' ? 'adf1' : 'adf2'].a = Math.round(k);
    } else return;
    C.rascunho = '';
  }
  // ---------- Entradas das páginas de inicialização ----------
  const ir = (p, sub = 0) => { C.pagina = p; C.sub = sub; };
  const num = t => /^\d+(\.\d+)?$/.test(t) ? +t : NaN;
  function aplicar(erro) { if (erro) aviso(erro); else C.rascunho = ''; }
  function inserirInit(lado, n) {
    const rp = C.rascunho, F = f(), X = I();
    const p = C.pagina;
    if (p === 'INDEX' && C.sub && lado === 'R') { // modo dos dois FMS
      const FS = Painel.fmsSis;
      if (n === 1) aplicar(FS.independente(s, !FS.indep(s)));
      else if (n === 2 && FS.indep(s)) aplicar(FS.copiar(s, C.num));
      return;
    }
    if (p === 'INDEX') { if (lado === 'L') { const d = (C.sub ? ['POSREF', 'ALTN', 'MOTOR', 'DATALINK'] : ['IDENT', 'POS', 'PERF', 'TAKEOFF', 'APPROACH'])[n - 1]; if (d) ir(d); } return; }
    if (n === 5) { // rodapé: <ÍNDICE e a próxima página
      if (lado === 'L') return ir('INDEX');
      return ir({ IDENT: 'POS', POS: 'RTE', PERF: 'TAKEOFF', TAKEOFF: 'APPROACH', APPROACH: 'TAKEOFF' }[p]);
    }
    if (p === 'IDENT') { if (lado === 'L' && n === 3) aplicar(perf.trocarBase(F, s)); return; }
    if (p === 'POS') {
      if (lado === 'L' && n === 1) { // aeroporto de referência
        if (!rp) return; if (!ehAeroporto(rp)) return aviso('NÃO É AEROPORTO');
        C.refApt = rp; C.rascunho = ''; return;
      }
      if (lado !== 'R') return;
      if ((n === 1 || n === 2) && !rp) { // copia a posição para o rascunho
        const x = n === 1 ? refApt() : posGps(); if (x) C.rascunho = perf.fmtCoord(x.lat, x.lon); return;
      }
      if (n === 3) {
        if (!rp) return;
        const c = perf.lerCoord(rp); if (!c) return aviso('FORMATO: S2326.1W04628.4');
        return aplicar(Painel.sensores.irsPosicao(s, c.lat, c.lon));
      }
      return;
    }
    if (p === 'PERF') {
      if (C.sub !== 0 || !rp) return;
      const v = num(rp);
      if (lado === 'L' && n === 1) return aplicar(isNaN(v) ? 'ENTRADA INVÁLIDA' : perf.setGw(F, s, v));
      if (lado === 'L' && n === 3) return aplicar(isNaN(v) ? 'ENTRADA INVÁLIDA' : perf.setZfw(F, s, v));
      if (lado === 'R' && n === 1) return aplicar(perf.setCrz(F, rp));
      if (lado === 'R' && n === 2) return aplicar(isNaN(v) ? 'ENTRADA INVÁLIDA' : perf.setCi(F, v));
      if (lado === 'R' && n === 3) return aplicar(isNaN(v) ? 'ENTRADA INVÁLIDA' : perf.setReserva(F, v));
      return;
    }
    if (p === 'TAKEOFF') {
      if (lado === 'L' && n === 1) { if (!rp) return; return aplicar(perf.setFlapsDecolagem(F, s, num(rp))); }
      if (lado === 'R' && n <= 3) {
        const k = ['v1', 'vr', 'v2'][n - 1];
        if (rp === 'DELETE') { s.sel[k] = null; C.rascunho = ''; return; }
        return aplicar(perf.aceitarVelocidade(F, s, k, rp ? num(rp) : null));
      }
      if (lado === 'R' && n === 4) {
        for (const k of ['vr', 'v1', 'v2']) { const e = perf.aceitarVelocidade(F, s, k, null); if (e) return aviso(e); }
      }
      return;
    }
    if (p === 'APPROACH' && lado === 'R' && (n === 2 || n === 3)) aplicar(perf.aceitarVref(F, s, n === 2 ? 20 : 30));
    if (p === 'APPROACH' && lado === 'L' && n === 2 && rp) aplicar(Painel.fmsSis.setTemp(F, rp));
  }
  function inserirProg(lado, n) {
    if (C.sub !== 2) return;
    const rp = C.rascunho, F = f();
    if (n === 1 && lado === 'L') { if (!rp) return; return aplicar(fms.setOffset(F, rp)); }
    if (n === 5 && lado === 'L' && F.offset) F.offset = null;
  }
  const PAG_INIT = ['INDEX', 'IDENT', 'POS', 'PERF', 'TAKEOFF', 'APPROACH'];

  function lsk0(lado, n) {
    if (emPane()) return;
    C.msg = '';
    f().editando = C.rota;
    if (PAG_INIT.includes(C.pagina)) inserirInit(lado, n);
    else if (C.pagina === 'RTE') inserirRota(lado, n);
    else if (C.pagina === 'LEGS') inserirLegs(lado, n);
    else if (C.pagina === 'DIR') inserirDireto(lado, n);
    else if (['DEPARR', 'DEP', 'ARR'].includes(C.pagina)) inserirProc(lado, n);
    else if (C.pagina === 'HOLD') inserirHold(lado, n);
    else if (C.pagina === 'NAV RAD') sintonizar(lado, n);
    else if (C.pagina === 'VNAV') inserirVnav(lado, n);
    else if (C.pagina === 'POSREF') inserirPosRef(lado, n);
    else if (C.pagina === 'ALTN') inserirAltn(lado, n);
    else if (C.pagina === 'MOTOR') inserirMotor(lado, n);
    else if (C.pagina === 'FIX') inserirFix(lado, n);
    else if (C.pagina === 'DATALINK') inserirDatalink(lado, n);
    else if (/^ATC/.test(C.pagina)) inserirAtc(lado, n);
    else if (C.pagina === 'PROG') inserirProg(lado, n);
    f().editando = 1;
    render();
  }
  function tecla0(nome) {
    if (emPane()) return;
    if (nome === 'CLR') {
      if (C.msg) C.msg = '';
      else if (C.rascunho) C.rascunho = C.rascunho.slice(0, -1);
      else if (perf.msgAtual(f())) perf.apagarMsg(f());
      else C.rascunho = 'DELETE';
    }
    else if (nome === 'EXEC') { if (f().mod) { fms.executar(f(), s); C.pagina = C.pagina === 'DIR' ? 'LEGS' : C.pagina; } }
    else if (nome === 'NEXT') C.sub++;
    else if (nome === 'PREV') C.sub = Math.max(0, C.sub - 1);
    else if (nome === 'VNAV') { // abre na página da fase do voo
      const V = Painel.vnav.estado(s); C.pagina = 'VNAV'; C.rota = 1; C.sub = V ? { SUB: 0, CRZ: 1, DES: 2 }[V.fase] : 0;
    }
    else { C.pagina = TECLA_PAGINA[nome] || nome; C.sub = 0; if (nome !== 'DEP ARR') C.rota = 1; } // DEP ARR segue a rota da página
    render();
  }
  function digitar0(ch) {
    if (emPane()) return;
    C.msg = '';
    if (C.rascunho === 'DELETE') C.rascunho = '';
    if (C.rascunho.length < 20) C.rascunho += ch;
    render();
  }

  lskL.querySelectorAll('span').forEach((el, i) => el.addEventListener('click', () => lsk('L', i + 1)));
  lskR.querySelectorAll('span').forEach((el, i) => el.addEventListener('click', () => lsk('R', i + 1)));
  cdu.querySelectorAll('.keys span').forEach(k => k.addEventListener('click', () => tecla(k.textContent.trim())));
  cdu.querySelectorAll('.alpha span').forEach(k => k.addEventListener('click', () => {
    const ch = k.textContent.trim();
    if (ch === 'DEL') { C.msg = ''; C.rascunho = 'DELETE'; render(); }
    else if (ch && ch !== '±') digitar(ch);
  }));

  // Foco para digitar pelo teclado físico (enquanto focado, as teclas de voo ficam desligadas).
  const setFoco = on => { C.foco = on; cdu.classList.toggle('foco', on); };
  document.addEventListener('pointerdown', ev => setFoco(!!ev.target.closest('.cdu')), true);
  addEventListener('keydown', ev => {
    if (!C.foco || ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const k = ev.key;
    if (k === 'Escape') setFoco(false);
    else if (k === 'Backspace') tecla('CLR');
    else if (k === 'Enter') tecla('EXEC');
    else if (/^[a-z0-9.\/]$/i.test(k)) digitar(k.toUpperCase());
    else return;
    ev.preventDefault(); ev.stopImmediatePropagation();
  }, true);

  // Páginas com dados ao vivo são atualizadas algumas vezes por segundo.
  let t = 0;
  // As mensagens do FMS (UNABLE RNP, ENTRE POSIÇÃO DO IRS…) vêm de fms-perf.js e aparecem no próximo desenho.
  function update(dt) {
    t += dt; if (t > 0.4 && cdu.offsetParent) { t = 0; render(); }
  }
  render();

  Painel.cdu = Object.assign(C, { update, render, lsk, tecla, digitar, trocarCdu });
})();
