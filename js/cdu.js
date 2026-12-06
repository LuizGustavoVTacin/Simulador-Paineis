// CDU do FMS: tela de 13 linhas × 24 colunas, teclas laterais (LSK), teclas de página, teclado e EXEC.
// Páginas simuladas: RTE (rota), LEGS (pernas), DIR (direto para), PROG (progresso) e NAV RAD (rádios).
// Digitação: pelos botões da tela ou pelo teclado físico depois de clicar no CDU (Esc ou clique fora solta).
(function () {
  const sim = Painel.sim, s = sim.state, db = Painel.navdb, fms = Painel.fms;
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
  const titulo = (t, pag) => L(lr(' '.repeat(Math.max(0, (W - t.length) >> 1) - (pag ? 2 : 0)) + t, pag || ''), 'c');
  const pad3 = v => String(Math.round(mod(v, 360)) || 360).padStart(3, '0');
  const nf = (v, d = 0) => v.toFixed(d).replace('.', ',');
  const hhmm = min => min == null ? '--:--' : `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')}`;
  const coord = (v, ns) => { const a = Math.abs(v), g = Math.floor(a); return `${v < 0 ? ns[1] : ns[0]}${String(g).padStart(ns[0] === 'N' ? 2 : 3, '0')}°${(((a - g) * 60).toFixed(1)).padStart(4, '0')}`; };

  const C = { pagina: 'PROG', sub: 0, rascunho: '', msg: '', foco: false };
  const f = () => s.fms;
  const plano = () => f().mod || f().plano;
  const aviso = m => { C.msg = m; };

  // ---------- Páginas ----------
  function paginaRTE() {
    const p = plano(), F = f(), por = 3, nPag = Math.floor(p.wps.length / por) + 1;
    C.sub = Math.min(C.sub, nPag - 1);
    const t = 'ROTA 1' + (F.mod ? ' MOD' : F.ativo ? ' ATIVA' : '');
    const linhas = [titulo(t, `${C.sub + 1}/${nPag}`),
      L(lr(' ORIGEM', 'DESTINO '), 's'), L(lr(' ' + (p.orig || '□□□□'), (p.dest || '□□□□') + ' '))];
    for (let n = 0; n < por; n++) {
      const i = C.sub * por + n, wp = p.wps[i];
      if (wp) linhas.push(L(lr(' VIA', 'PARA '), 's'), L(lr(' DCT', wp + ' ')));
      else if (i === p.wps.length) linhas.push(L(lr(' VIA', 'PARA '), 's'), L(lr(' -----', '----- ')));
      else linhas.push('', '');
    }
    linhas.push('', L(lr(F.mod ? '<CANCELAR' : '', 'LEGS>'), 'c'));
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
  function paginaLEGS() {
    const F = f(), { pts, i, de } = pontosLegs();
    const linhas = [titulo('LEGS ROTA 1' + (F.mod ? ' MOD' : ''), '1/1')];
    if (!pts.length || !pts[i]) { linhas.push('', L(' SEM ROTA ATIVA', 's'), L(' crie em RTE e use EXEC', 's')); }
    let ant = de;
    for (let k = i; k < Math.min(pts.length, i + 5); k++) {
      const p = pts[k], r = db.distRumo(ant.lat, ant.lon, p.lat, p.lon);
      const curso = pad3(r.b - db.varMag(p.lat, p.lon)) + '°';
      const dist = k === i && F.ativo && !F.mod && F.out.valid ? F.out.dist : r.d;
      linhas.push(L(lr(' ' + curso, nf(dist, dist < 10 ? 1 : 0) + ' NM '), 's'), L(' ' + p.id, k === i ? 'm' : null));
      ant = p;
    }
    while (linhas.length < 11) linhas.push('');
    linhas.length = 11;
    if (F.mod) linhas[10] = L(lr('<CANCELAR', 'RTE>'), 'c'); else linhas[10] = L(lr('', 'RTE>'), 'c');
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
  const pf = () => s.posFms || s; // posição estimada pela fusão de sensores
  function paginaPROG() {
    const F = f(), o = F.out || {};
    const comb = min => min == null ? '----' : String(Math.max(0, Math.round((s.fuelQty - s.fuelFlow * min / 60) / 10) * 10));
    const ok = F.ativo && o.valid;
    return [titulo('PROGRESSO', '1/1'),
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
  const idOu = (r, k) => (r && (r.valid || r.dmeValid) ? r.id : '---').padEnd(k);
  function paginaNAVRAD() {
    const R = s.radios;
    return [titulo('RÁDIOS DE NAVEGAÇÃO', ''),
      L(lr(' VOR/ILS 1', 'VOR/ILS 2 '), 's'),
      lr(` ${R.nav1.a.toFixed(2)} ${idOu(s.nav1, 3)}`, `${idOu(s.nav2, 3)} ${R.nav2.a.toFixed(2)} `),
      L(lr(' CRS', 'CRS '), 's'), lr(' ' + pad3(s.sel.crs1), pad3(s.sel.crs2) + ' '),
      L(lr(' ADF 1', 'ADF 2 '), 's'),
      lr(` ${R.adf1.a} ${idOu(s.adf1, 3)}`, `${idOu(s.adf2, 3)} ${R.adf2.a} `),
      '', L(' digite frequência OU', 's'), L(' identificação (ex.: IUC)', 's'), ''];
  }
  const PAGINAS = { RTE: paginaRTE, LEGS: paginaLEGS, DIR: paginaDIR, PROG: paginaPROG, 'NAV RAD': paginaNAVRAD };

  function render() {
    const fn = PAGINAS[C.pagina];
    let linhas = fn ? fn() : [titulo(C.pagina, ''), '', L(' PÁGINA NÃO SIMULADA', 's'), L(' NESTE SIMULADOR', 's')];
    while (linhas.length < 11) linhas.push('');
    linhas = linhas.slice(0, 11);
    linhas.push('-'.repeat(W), C.msg ? L(C.msg, 'm') : esc(C.rascunho));
    const html = linhas.join('\n');
    if (screen.innerHTML !== html) screen.innerHTML = html;
    keyEl('EXEC').classList.toggle('lit', !!f().mod);
  }

  // ---------- Entradas ----------
  const ehAeroporto = id => { const x = db.buscar(id); return x && x.tipo === 'APT'; };
  function inserirRota(lado, n) {
    const rp = C.rascunho, F = f();
    if (lado === 'L' && n === 5 && F.mod) { fms.cancelar(F); return; }
    if (lado === 'R' && n === 5) { C.pagina = 'LEGS'; return; }
    if (!rp) return;
    if (n === 1) {
      if (!ehAeroporto(rp)) return aviso(db.buscar(rp) ? 'NÃO É AEROPORTO' : 'NÃO CONSTA NA BASE');
      fms.editar(F, m => { m[lado === 'L' ? 'orig' : 'dest'] = rp; });
      C.rascunho = ''; return;
    }
    if (lado === 'R' && n >= 2 && n <= 4) {
      const i = C.sub * 3 + (n - 2), p = plano();
      if (i > p.wps.length) return aviso('ENTRADA INVÁLIDA');
      if (rp === 'DELETE') { if (i < p.wps.length) fms.editar(F, m => { m.wps.splice(i, 1); }); C.rascunho = ''; return; }
      if (!db.buscar(rp)) return aviso('NÃO CONSTA NA BASE');
      fms.editar(F, m => { m.wps[i] = rp; });
      C.rascunho = ''; return;
    }
    aviso('ENTRADA INVÁLIDA');
  }
  function inserirDireto(lado, n) {
    const F = f();
    if (lado === 'L' && n === 5 && F.mod) { fms.cancelar(F); return; }
    if (C.pagina === 'LEGS' && lado === 'R' && n === 5) { C.pagina = 'RTE'; return; }
    if (lado !== 'L') return;
    let alvo = null;
    if (n === 1 && C.rascunho) alvo = C.rascunho;
    else if (C.pagina === 'DIR' && n >= 2) { const { pts, i } = pontosLegs(); alvo = pts[i + n - 2] && pts[i + n - 2].id; }
    if (!alvo) return;
    if (!F.ativo && !F.plano.orig) return aviso('SEM ROTA ATIVA');
    if (!fms.diretoPara(F, s, alvo)) return aviso('NÃO CONSTA NA BASE');
    C.rascunho = '';
  }
  // NAV RAD: aceita frequência (110.70 / 240) ou identificação (sintoniza a estação mais próxima com esse nome).
  function sintonizar(lado, n) {
    const rp = C.rascunho; if (!rp) return;
    const R = s.radios, perto = lista => lista.filter(x => x.id === rp).sort((a, b) => db.distRumo(s.lat, s.lon, a.lat, a.lon).d - db.distRumo(s.lat, s.lon, b.lat, b.lon).d)[0];
    if (n === 1) {
      let fq = +rp.replace(',', '.');
      if (!(fq >= 108 && fq <= 117.95)) { const st = perto([...db.vor, ...db.ils, ...db.dmeSo]); if (!st) return aviso('NÃO CONSTA NA BASE'); fq = st.freq; }
      R[lado === 'L' ? 'nav1' : 'nav2'].a = Math.round(fq * 100) / 100;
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
  function lsk(lado, n) {
    C.msg = '';
    if (C.pagina === 'RTE') inserirRota(lado, n);
    else if (C.pagina === 'LEGS' || C.pagina === 'DIR') inserirDireto(lado, n);
    else if (C.pagina === 'NAV RAD') sintonizar(lado, n);
    render();
  }
  function tecla(nome) {
    if (nome === 'CLR') { if (C.msg) C.msg = ''; else if (C.rascunho) C.rascunho = C.rascunho.slice(0, -1); else C.rascunho = 'DELETE'; }
    else if (nome === 'EXEC') { if (f().mod) { fms.executar(f(), s); C.pagina = C.pagina === 'DIR' ? 'LEGS' : C.pagina; } }
    else if (nome === 'NEXT') C.sub++;
    else if (nome === 'PREV') C.sub = Math.max(0, C.sub - 1);
    else { C.pagina = nome; C.sub = 0; }
    render();
  }
  function digitar(ch) {
    C.msg = '';
    if (C.rascunho === 'DELETE') C.rascunho = '';
    if (C.rascunho.length < 12) C.rascunho += ch;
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
  // Alerta UNABLE RNP: aparece no rascunho quando a ANP passa do RNP exigido (CLR apaga).
  let unableAnt = false;
  function update(dt) {
    const u = !!(s.sens && s.sens.fusao.unable);
    if (u && !unableAnt) { C.msg = 'UNABLE RNP'; render(); }
    unableAnt = u;
    t += dt; if (t > 0.4 && cdu.offsetParent) { t = 0; render(); }
  }
  render();

  Painel.cdu = Object.assign(C, { update, render, lsk, tecla, digitar });
})();
