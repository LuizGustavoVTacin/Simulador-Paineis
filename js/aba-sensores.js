// Aba "Radar e sensores": mostra o que cada sensor mede (sensores.js) e a fusão do FMS, com figuras ao vivo,
// e trata os botões das unidades (seletor do IRS, modo e SLEW do AHRS). O radar fica em radar.js.
(function () {
  const sim = Painel.sim, s0 = () => sim.state, sens = Painel.sensores, db = Painel.navdb;
  const { el } = Painel.svg;
  const { mod } = Painel.util;
  const $ = id => document.getElementById(id);
  const aba = $('tab-sensores');
  if (!aba) return;

  const nf = (v, d = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pad3 = v => String(Math.round(mod(v, 360)) || 360).padStart(3, '0');
  const setText = (e, v) => { if (e && e.textContent !== v) e.textContent = v; };
  const setHtml = (e, v) => { if (e && e.innerHTML !== v) e.innerHTML = v; };
  const setCls = (e, cls, on) => { if (e && e.classList.contains(cls) !== on) e.classList.toggle(cls, on); };
  const lamp = (e, cor) => ['g', 'w', 'a', 'r', 'pisca-w'].forEach(c => setCls(e, c, c === cor));
  // Coordenada no formato de cabine: S 23°25,8′ / W 046°28,2′.
  const gm = (v, pos, neg, w) => { const a = Math.abs(v), g = Math.floor(a), m = (a - g) * 60; return `${v < 0 ? neg : pos} ${String(g).padStart(w, '0')}°${nf(m, 1).padStart(4, '0')}′`; };
  const coord = (lat, lon) => `${gm(lat, 'N', 'S', 2)}<br>${gm(lon, 'E', 'W', 3)}`;
  const hm = seg => `${Math.floor(seg / 3600)} h ${String(Math.floor(seg % 3600 / 60)).padStart(2, '0')}`;
  const pol = (cx, cy, r, deg) => [cx + r * Math.sin(deg * Math.PI / 180), cy - r * Math.cos(deg * Math.PI / 180)];
  const limpar = g => { while (g.firstChild) g.removeChild(g.firstChild); };
  const t = (p, x, y, str, cls, anchor) => { const e = el('text', { x, y, class: cls, 'text-anchor': anchor || 'start' }, p); e.textContent = str; return e; };

  // ---------- Botões ----------
  aba.addEventListener('click', ev => {
    const s = s0(), i = ev.target.closest('[data-irs]'), a = ev.target.closest('[data-ahrs]'), sl = ev.target.closest('[data-slew]');
    if (i) sens.irsKnob(s, i.dataset.irs);
    if (a) sens.ahrsModo(s, a.dataset.ahrs);
    if (sl) sens.slew(s, +sl.dataset.slew);
    desenhar();
  });

  // ---------- Figuras ----------
  const sky = $('gps-sky'), gSky = el('g', {}, sky);
  [45, 30, 15].forEach(r => el('circle', { cx: 50, cy: 50, r, class: 'sk-ring' }, sky));
  t(sky, 50, 4, 'N', 'sk-lbl', 'middle');
  function desenharCeu(G) {
    limpar(gSky);
    G.sats.forEach(x => {
      const [cx, cy] = pol(50, 50, 45 * (1 - x.el / 90), x.az);
      el('circle', { cx, cy, r: 4.5, class: x.usado ? 'sat' : 'sat-x' }, gSky);
      t(gSky, cx, cy + 1.6, x.prn, 'sat-t', 'middle');
    });
  }

  // TACAN: só o círculo de distância (as estações civis não têm azimute TACAN).
  const tac = $('tacan-fig'), gTac = el('g', {}, tac);
  el('circle', { cx: 50, cy: 50, r: 42, class: 'sk-ring' }, tac);
  for (let a = 0; a < 360; a += 30) { const [x1, y1] = pol(50, 50, 38, a), [x2, y2] = pol(50, 50, 42, a); el('line', { x1, y1, x2, y2, class: 'ln' }, tac); }
  t(tac, 50, 15, 'N', 'sk-lbl', 'middle');
  el('circle', { cx: 50, cy: 50, r: 2.5, class: 'st' }, tac);
  function desenharTacan(T) {
    limpar(gTac);
    if (T.dme == null) { t(gTac, 50, 72, 'SEM DME', 'sk-lbl', 'middle'); return; }
    el('circle', { cx: 50, cy: 50, r: 30, class: 'ln2' }, gTac);
    t(gTac, 50, 72, `${nf(T.dme, 1)} NM`, 'sk-lbl', 'middle');
  }

  // VOR/DME: estação no centro (norte para cima), radial até a aeronave e o leque de ±1° de erro.
  const vd = $('vordme-fig'), gVd = el('g', {}, vd);
  t(vd, 50, 7, 'N ↑', 'sk-lbl', 'middle');
  function desenharVorDme(V, s) {
    limpar(gVd);
    if (!V.valid) { t(gVd, 50, 54, 'SEM ESTAÇÃO', 'sk-lbl', 'middle'); return; }
    const st = db.buscar(V.id), bV = mod(V.radial + (st ? st.decl : 0), 360), R = 36, C = [50, 54];
    const [x0, y0] = pol(...C, R, bV - 6), [x1, y1] = pol(...C, R, bV + 6), [ax, ay] = pol(...C, R, bV);
    el('path', { d: `M${C[0]} ${C[1]} L${x0} ${y0} A${R} ${R} 0 0 1 ${x1} ${y1} Z`, class: 'err' }, gVd);
    el('line', { x1: C[0], y1: C[1], x2: ax, y2: ay, class: 'ln', 'stroke-width': 1.4 }, gVd);
    el('circle', { cx: C[0], cy: C[1], r: 3.5, class: 'st' }, gVd);
    el('circle', { cx: ax, cy: ay, r: 3, class: 'ac' }, gVd);
    t(gVd, C[0] + 5, C[1] + 11, V.id, 'sk-lbl');
  }

  // DME/DME: aeronave no centro; estações e círculos de distância numa escala que cabe na figura.
  const dd = $('dmedme-fig'), gDd = el('g', {}, dd);
  function desenharDmeDme(D) {
    limpar(gDd);
    if (!D.est.length) { t(gDd, 50, 54, 'SEM DME AO ALCANCE', 'sk-lbl', 'middle'); return; }
    const k = 40 / Math.max(...D.est.map(e => e.dist));  // só as estações ouvidas
    D.est.forEach(e => {
      const usado = D.par && D.par.includes(e.id), [x, y] = pol(50, 50, e.dist * k, e.brg);
      el('circle', { cx: x, cy: y, r: e.dist * k, class: 'ln2', opacity: usado ? 0.9 : 0.3 }, gDd);
      el('line', { x1: 50, y1: 50, x2: x, y2: y, class: 'ln', opacity: usado ? 0.7 : 0.25 }, gDd);
      el('circle', { cx: x, cy: y, r: 3.2, class: 'st' }, gDd);
      t(gDd, x + 4, y + 2, e.id, 'sk-lbl');
    });
    el('circle', { cx: 50, cy: 50, r: 3, class: 'ac' }, gDd);
  }

  // ---------- Atualização ----------
  const chips = [...document.querySelectorAll('.fus-row [data-f]')];
  // GPS, DME/DME e VOR/DME: clicar inibe/habilita a fonte no FMS (o mesmo que <INIBIR no POS REF do CDU).
  const CHAVE = { GPS: 'GPS', 'DME/DME': 'DMEDME', 'VOR/DME': 'VORDME' };
  chips.forEach(c => {
    if (!CHAVE[c.dataset.f]) return;
    c.classList.add('inib-btn'); c.setAttribute('role', 'button'); c.tabIndex = 0;
    c.title = 'Clique para inibir ou habilitar esta fonte no FMS (o mesmo que INIBIR no POS REF do CDU)';
    const ir = () => { Painel.fmsNav.inibir(s0().fms, CHAVE[c.dataset.f]); desenhar(); };
    c.addEventListener('click', ir);
    c.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ir(); } });
  });
  function desenhar() {
    const s = s0(), S = s.sens, G = S.gps, I = S.irs, A = S.ahrs, F = S.fusao;
    // GPS
    desenharCeu(G);
    setText($('gps-st'), G.valid ? 'GNSS · L1 · NAV' : 'SEM POSIÇÃO');
    setHtml($('gps-pos'), G.valid ? coord(s.lat + G.err.n / 60, s.lon + G.err.e / 60) : '—<br>—');
    setText($('gps-sats'), `${G.nUsados} / ${G.sats.filter(x => x.el > 5).length}`);
    setText($('gps-hdop'), G.hdop ? nf(G.hdop, 1) : '—');
    lamp($('gps-raim'), G.raim ? 'g' : G.valid ? 'a' : '');
    // IRS
    document.querySelectorAll('#irs-knob [data-irs]').forEach(e => setCls(e, 'sel', e.dataset.irs === I.knob));
    const lat = s.lat + I.err.n / 60, lon = s.lon + I.err.e / 60 / Math.cos(s.lat * Math.PI / 180);
    setHtml($('irs-pos'), I.valid ? coord(lat, lon) : '—<br>—');
    setText($('irs-hdg'), I.valid || I.estado === 'ATT' ? pad3(s.heading + s.varMag) + '°' : '—');
    setText($('irs-t'), I.valid ? hm(I.tNav) : I.estado === 'ALIGN' && I.alinh < 1 ? `${Math.round(I.alinh * 100)} %` : '—');
    setText($('irs-dif'), F.gpsIrs != null ? `${nf(F.gpsIrs, 2)} NM` : '—');
    setText($('irs-vento'), I.valid && s.windSpd >= 1 ? `${pad3(s.windDir)}°/${Math.round(s.windSpd)}` : I.valid ? 'CALMO' : '—');
    lamp($('irs-align'), I.estado === 'ALIGN' ? (I.alinh < 1 ? 'pisca-w' : 'w') : I.estado === 'SEM ALINH.' ? 'a' : '');
    lamp($('irs-nav'), I.estado === 'NAV' ? 'g' : I.estado === 'ALIGN' && I.alinh >= 1 ? 'w' : '');
    lamp($('irs-fault'), I.estado === 'FAULT' ? 'a' : '');
    // AHRS
    document.querySelectorAll('#ahrs-modo [data-ahrs]').forEach(e => setCls(e, 'sel', e.dataset.ahrs === A.modo));
    setText($('ahrs-hdg'), A.ok ? pad3(s.ind.hdg) + '°' : '—');
    setText($('ahrs-pit'), A.ok ? `${s.pitch >= 0 ? '+' : '−'}${nf(Math.abs(s.pitch), 1)}°` : '—');
    setText($('ahrs-rol'), A.ok ? `${nf(Math.abs(s.roll), 1)}° ${s.roll > 0.5 ? 'D' : s.roll < -0.5 ? 'E' : ''}` : '—');
    setText($('ahrs-giro'), A.ok ? `${nf(s.turnRate, 1)} °/s` : '—');
    const magTxt = A.magOk ? 'MAG OK' : 'MAG FAIL';
    setText($('ahrs-mag'), magTxt); lamp($('ahrs-mag'), A.magOk ? (A.modo === 'ESCRAV' ? 'g' : '') : 'a');
    lamp($('ahrs-fail'), A.ok ? '' : 'a');
    // TACAN
    const T = S.tacan;
    setText($('tac-ch'), T.canal || '—'); setText($('tac-id'), T.id || '—');
    setText($('tac-d'), T.dme != null ? `${nf(T.dme, 1)} NM` : '—');
    desenharTacan(T);
    // VOR/DME
    const V = S.vordme;
    setText($('vd-nav'), V.valid ? `RHO-THETA · ${V.nav}` : 'RHO-THETA');
    setText($('vd-id'), V.valid ? `${V.id} ${nf(V.freq, 2)}` : '—');
    setText($('vd-rad'), V.valid ? pad3(V.radial) + '°' : '—');
    setText($('vd-dme'), V.valid ? `${nf(V.dme, 1)} NM` : '—');
    setText($('vd-anp'), V.valid ? `± ${nf(V.anp / 2, 2)} NM` : '—');
    desenharVorDme(V, s);
    // DME/DME
    const D = S.dmedme;
    const lista = (D.perto || []).slice(0, 6);
    setHtml($('dd-est'), lista.length ? lista.map(e => {
      const usado = D.par && D.par.includes(e.id), cls = usado ? 'par' : e.ouvida ? '' : 'fora';
      return `<div class="${cls}"><b>${e.id}</b><span>${nf(e.dist, 1)} NM</span><span>${pad3(e.brg)}°V</span><i>${usado ? 'PAR' : e.ouvida ? 'OUVE' : e.motivo}</i></div>`;
    }).join('') : '<div class="fora"><b>—</b></div>');
    setText($('dd-msg'), D.valid ? `${D.est.length} estação(ões) ao alcance · par ${D.par.join(' + ')}` : `Indisponível: ${D.motivo || '—'}`);
    setCls($('dd-msg'), 'ruim', !D.valid);
    setText($('dd-ang'), D.valid ? `${Math.round(D.ang)}° ✓` : D.est.length > 1 ? 'RUIM ✗' : '—');
    setText($('dd-anp'), D.valid ? `± ${nf(D.anp / 2, 2)} NM` : '—');
    desenharDmeDme(D);
    // Fusão
    const papel = {
      GPS: [G.valid, F.fonte.startsWith('GPS') ? 'primário' : G.valid ? (G.raim ? 'reserva' : 'sem integridade') : 'perdido'],
      IRS: [I.valid, I.valid ? (F.fonte === 'IRS' ? 'só ele' : 'suavização') : I.estado === 'FAULT' ? 'falha' : 'indisponível'],
      'DME/DME': [D.valid, F.fonte.startsWith('DME/DME') ? 'primário' : D.valid ? 'reserva' : 'indisponível'],
      'VOR/DME': [V.valid, F.fonte.startsWith('VOR/DME') ? 'primário' : V.valid ? 'reserva' : 'indisponível'],
      AHRS: [A.ok, A.ok ? 'atitude/rumo' : 'falha'],
    };
    const inib = (s.fms.nav && s.fms.nav.inib) || {};
    chips.forEach(c => {
      const p = papel[c.dataset.f]; if (!p) return;
      if (CHAVE[c.dataset.f] && inib[CHAVE[c.dataset.f]]) p[1] = 'INIBIDO';
      const usado = c.dataset.f === 'AHRS' ? A.ok : F.fonte.split(' + ').includes(c.dataset.f);
      setCls(c, 'use', usado); setCls(c, 'ok', p[0] && !usado); setCls(c, 'perdido', !p[0] && /perdido|falha/.test(p[1])); setCls(c, 'inibido', p[1] === 'INIBIDO');
      setText(c.querySelector('i'), p[1]);
    });
    const nomes = { ROTA: 'EM ROTA', TERM: 'TERMINAL', APCH: 'APROXIMAÇÃO', PILOTO: 'DO PILOTO' };
    setText($('fus-txt'), `ANP ${nf(F.anp, 2)} NM · RNP ${nf(F.rnp, F.rnp < 1 ? 1 : 0)} NM (${nomes[F.fase]})`);
    const bar = $('fus-bar'); bar.style.width = Math.min(100, F.anp / F.rnp * 100).toFixed(0) + '%'; setCls(bar, 'ruim', F.unable);
    setText($('fus-fonte'), F.fonte);
    lamp($('fus-unable'), F.unable ? 'a' : '');
  }

  // Redesenha 4 vezes por segundo, só com a aba visível (o radar anima a cada quadro).
  let tt = 0;
  function update(dt) {
    if (!aba.classList.contains('active')) return;
    Painel.radar.update(dt);
    tt += dt; if (tt > 0.25) { tt = 0; desenhar(); }
  }

  Painel.abaSensores = { update, desenhar };
})();
