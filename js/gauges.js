// Instrumentos analógicos em SVG, com o visual do protótipo estático.
// Cada fábrica recebe o contêiner (elemento ou id), desenha o instrumento UMA vez e devolve { update(state, dt) },
// que só move ponteiros e troca textos. Os instrumentos leem apenas o estado (Painel.sim.state).
// Campos que só existirão em fases futuras (s.nav1, s.rmi, s.fd) são opcionais: sem eles o instrumento
// mostra o comportamento real "sem sinal" (bandeira NAV, ponteiros do RMI estacionados, barras do FD recolhidas).
(function () {
  const { el, polar: P, arcPath: AP, interp, range, text } = Painel.svg;
  const { clamp, mod, angDiff, smooth } = Painel.util;
  const polar = (r, deg) => P(100, 100, r, deg);
  const arcPath = (r, a0, a1) => AP(100, 100, r, a0, a1);
  const txt = (p, x, y, s, size, cls) => text(p, x, y, String(s), size, cls);
  const rot = a => `rotate(${(+a).toFixed(2)} 100 100)`;
  const setRot = (g, a) => g.setAttribute('transform', rot(a));
  const show = (e, on) => { e.style.display = on ? '' : 'none'; };
  const pad3 = v => String(Math.round(mod(v, 360)) || 360).padStart(3, '0');
  const host = c => (typeof c === 'string' ? document.getElementById(c) : c);
  const smoothAng = (cur, alvo, dt, k) => (cur === undefined ? alvo : mod(cur + angDiff(cur, alvo) * Math.min(1, dt * k), 360));
  let uid = 0;

  // Texto que só toca o DOM quando o valor muda.
  function live(t) { let last; return v => { if (v !== last) t.textContent = last = v; }; }

  // ---------- Peças comuns ----------
  function face(container, opt = {}) {
    const svg = el('svg', { viewBox: '0 0 200 200' });
    host(container).prepend(svg);
    el('rect', { x: 1, y: 1, width: 198, height: 198, rx: 12, class: 'plate' }, svg);
    if (!opt.noScrews) [[12, 12], [188, 12], [12, 188], [188, 188]].forEach(([x, y], i) => {
      if (opt.knob && i === 2) return; // o botão de ajuste ocupa o canto inferior esquerdo
      el('circle', { cx: x, cy: y, r: 4.5, class: 'screw' }, svg);
      el('line', { x1: x - 3, y1: y, x2: x + 3, y2: y, class: 'slot', transform: `rotate(${i * 50 + 20} ${x} ${y})` }, svg);
    });
    el('circle', { cx: 100, cy: 100, r: 95, class: 'ring' }, svg);
    el('circle', { cx: 100, cy: 100, r: 89, class: 'dialface' }, svg);
    if (opt.knob) knob(svg, 17, 183, opt.knob);
    return svg;
  }
  // Botão de ajuste no canto do instrumento (QNH, DH). A interação fica em controls.js, via data-knob.
  function knob(svg, x, y, key) {
    const g = el('g', { class: 'sknob', 'data-knob': key }, svg);
    el('circle', { cx: x, cy: y, r: 13, class: 'sknob-b' }, g);
    el('line', { x1: x, y1: y - 11, x2: x, y2: y - 5, class: 'sknob-m' }, g);
  }
  function tick(p, a, r0, r1, w, cls) {
    const [x0, y0] = polar(r0, a), [x1, y1] = polar(r1, a);
    el('line', { x1: x0, y1: y0, x2: x1, y2: y1, 'stroke-width': w, class: cls || 'tick' }, p);
  }
  function needle(p, type, label) {
    const g = el('g', {}, p);
    if (type === 'short') el('path', { d: 'M100 42 L106 56 L104.5 114 L95.5 114 L94 56 Z', class: 'nd' }, g);
    else if (type === 'sec') el('line', { x1: 100, y1: 118, x2: 100, y2: 16, class: 'nd-red' }, g);
    else el('path', { d: 'M100 17 L103.5 30 L103 114 L97 114 L96.5 30 Z', class: 'nd' }, g);
    if (label) { el('circle', { cx: 100, cy: 50, r: 7, class: 'nd-tag' }, g); txt(g, 100, 50, label, 9, 'nd-tag-t'); }
    return g;
  }
  const hub = p => el('circle', { cx: 100, cy: 100, r: 7, class: 'hub' }, p);
  function win(p, x, y, w, h, size) {
    el('rect', { x, y, width: w, height: h, rx: 2, class: 'win' }, p);
    return live(txt(p, x + w / 2, y + h / 2 + 0.5, '', size || 11, 'drum'));
  }

  // ---------- Mostrador genérico de ponteiro ----------
  // o.value(s) → número (ou lista de 2 números com o.dual); o.win(s, valorSuavizado) → texto da janela.
  function dial(container, o) {
    const svg = face(container, o);
    const map = v => interp(o.scale, v);
    (o.arcs || []).forEach(a => el('path', { d: arcPath(a.r || 83, map(a.from), map(a.to)), class: 'arc', stroke: a.c, 'stroke-width': a.w || 6 }, svg));
    (o.minor || []).forEach(v => tick(svg, map(v), 87, 80, 1.2));
    (o.major || []).forEach(v => tick(svg, map(v), 87, 73, 2.6));
    (o.red || []).forEach(v => tick(svg, map(v), 89, 70, 4, 'tick-red'));
    (o.labels || []).forEach(([v, t]) => { const [x, y] = polar(o.labelR || 60, map(v)); txt(svg, x, y, t, o.fs || 16); });
    if (o.title) txt(svg, 100, o.titleY || 148, o.title, o.titleFs || 10, 'title');
    if (o.unit) txt(svg, 100, o.unitY || 161, o.unit, 8, 'unit');
    const w = o.win ? win(svg, 100 - (o.winW || 44) / 2, o.winY || 116, o.winW || 44, 17, 11) : null;
    const extra = o.extra ? o.extra(svg, map) : null;
    const ns = o.dual ? [needle(svg, o.needle, '1'), needle(svg, o.needle, '2')] : [needle(svg, o.needle)];
    hub(svg);
    if (o.top) o.top(svg);
    const cur = [];
    return {
      update(s, dt) {
        const v = o.dual ? o.value(s) : [o.value(s)];
        v.forEach((x, i) => { cur[i] = smooth(cur[i], x, dt, o.k || 6); setRot(ns[i], map(cur[i])); });
        if (w) w(o.win(s, cur[0]));
        if (extra) extra(s, dt);
      },
    };
  }
  const engScale = (min, max) => [[min, -135], [max, 135]];

  // ---------- Velocímetro (com Mach, Vmo e marcadores) ----------
  function asi(c, opt = {}) {
    const small = !!opt.small;
    return dial(c, {
      scale: [[0, 0], [40, 12], [200, 200], [400, 345]],
      minor: range(40, 400, 10), major: range(40, 400, 20),
      labels: (small ? [40, 80, 120, 160, 200, 300, 400] : [40, 60, 80, 100, 120, 140, 160, 180, 200, 250, 300, 350, 400]).map(x => [x, String(x)]),
      fs: small ? 15 : 13, labelR: 62,
      arcs: [{ from: 90, to: 200, c: '#f4f4f4', r: 76, w: 5 }, { from: 120, to: 300, c: '#2fb344' }, { from: 300, to: 340, c: '#e8b10e' }],
      red: [340], title: small ? 'KT' : 'NÓS', titleY: 72, titleFs: 9,
      // O principal lê o pitot/estática principais (s.ind, com falhas); o de reserva tem tomadas próprias.
      value: s => small || !s.ind ? s.ias : s.ind.ias, k: 5,
      extra(svg, map) {
        if (small) return null;
        // Ponteiro listrado: velocidade máxima operacional (Vmo/Mmo), que recua com a altitude.
        const bp = el('g', {}, svg);
        el('line', { x1: 100, y1: 100, x2: 100, y2: 20, class: 'barber-w' }, bp);
        el('line', { x1: 100, y1: 100, x2: 100, y2: 20, class: 'barber-r' }, bp);
        const bugs = [0, 1].map(() => el('path', { d: 'M100 11 L95 3 L105 3 Z', class: 'bug' }, svg));
        // Marcas das velocidades de decolagem aceitas no FMS (V1, VR, V2), como os cursores de plástico do aro.
        const vbugs = ['1', 'R', '2'].map(r => { const g = el('g', { class: 'vbug' }, svg); el('path', { d: 'M100 12 L97 5 L103 5 Z' }, g); txt(g, 100, 21, r, 6); return g; });
        const mw = win(svg, 80, 120, 40, 17, 12);
        txt(svg, 100, 145, 'MACH', 7, 'unit');
        // Bandeira IAS: o ADC escolhido não tem dados (use o velocímetro de reserva).
        const iasF = el('g', {}, svg);
        el('rect', { x: 50, y: 60, width: 26, height: 12, rx: 1.5, class: 'flag' }, iasF);
        txt(iasF, 63, 66.5, 'IAS', 8, 'flag-t');
        let vmo;
        return (s, dt) => {
          show(iasF, !!(s.ind && s.ind.adcOk === false));
          vmo = smooth(vmo, Painel.sim.vmoAt(s.altitude), dt, 2);
          setRot(bp, map(vmo));
          setRot(bugs[0], map(s.sel.vref)); setRot(bugs[1], map(s.sel.ias));
          ['v1', 'vr', 'v2'].forEach((k, i) => { const v = s.sel[k]; vbugs[i].style.display = v == null ? 'none' : ''; if (v != null) setRot(vbugs[i], map(v)); });
          mw('.' + String(Math.round(clamp(s.mach, 0, 0.999) * 1000)).padStart(3, '0'));
        };
      },
    });
  }

  // ---------- Horizonte artificial (ADI) ----------
  function adi(c, opt = {}) {
    const svg = face(c);
    const cid = 'adiclip' + (uid++);
    el('circle', { cx: 100, cy: 100, r: 86 }, el('clipPath', { id: cid }, el('defs', {}, svg)));
    const clip = el('g', { 'clip-path': `url(#${cid})` }, svg);
    const PPD = 2.6;
    const hz = el('g', {}, clip);
    el('rect', { x: -300, y: -900, width: 800, height: 1000, class: 'sky' }, hz);
    el('rect', { x: -300, y: 100, width: 800, height: 1000, class: 'ground' }, hz);
    el('line', { x1: -300, y1: 100, x2: 500, y2: 100, class: 'hline' }, hz);
    for (let p = -90; p <= 90; p += 5) {
      if (!p) continue;
      const y = 100 - p * PPD, major = p % 10 === 0, h = major ? 22 : 10;
      el('line', { x1: 100 - h, y1: y, x2: 100 + h, y2: y, class: major ? 'ladder' : 'ladder-m' }, hz);
      if (major && !opt.std) { txt(hz, 100 - h - 10, y, Math.abs(p), 9, 'lbl-ai'); txt(hz, 100 + h + 10, y, Math.abs(p), 9, 'lbl-ai'); }
    }
    const bk = el('g', {}, clip);
    el('path', { d: 'M100 24 L94.5 35 L105.5 35 Z', class: 'ai-ptr' }, bk);
    [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60].forEach(a => { const l = Math.abs(a) % 30 === 0; tick(svg, a, 88, l ? 76 : 81, l ? 2.6 : 1.8); });
    el('path', { d: 'M100 21 L94 11 L106 11 Z', class: 'ai-idx' }, svg);
    let fdP, fdR, loc, gs, ball, dhR, dhT, attF;
    if (!opt.std) {
      // Diretor de voo (ap.js): barras recolhidas com o FD desligado.
      fdP = el('line', { x1: 62, y1: 100, x2: 138, y2: 100, class: 'fd' }, svg);
      fdR = el('line', { x1: 100, y1: 62, x2: 100, y2: 138, class: 'fd' }, svg);
    }
    el('path', { d: 'M46 100 L80 100 L88 108 M154 100 L120 100 L112 108', class: 'ai-sym' }, svg);
    el('circle', { cx: 100, cy: 100, r: 3.5, class: 'ai-dot' }, svg);
    if (!opt.std) {
      // Localizador (embaixo) e rampa (direita): só aparecem com um ILS válido sintonizado.
      [-36, -18, 18, 36].forEach(d => { el('circle', { cx: 100 + d, cy: 158, r: 3, class: 'devdot' }, svg); el('circle', { cx: 172, cy: 100 + d, r: 3, class: 'devdot' }, svg); });
      loc = el('path', { d: 'M100 151 L106 158 L100 165 L94 158 Z', class: 'diamond' }, svg);
      gs = el('path', { d: 'M172 93 L178 100 L172 107 L166 100 Z', class: 'diamond' }, svg);
      el('rect', { x: 80, y: 171, width: 40, height: 11, rx: 5.5, class: 'tube' }, svg);
      el('line', { x1: 94.5, y1: 171, x2: 94.5, y2: 182, class: 'tube-mark' }, svg);
      el('line', { x1: 105.5, y1: 171, x2: 105.5, y2: 182, class: 'tube-mark' }, svg);
      ball = el('circle', { cx: 100, cy: 176.5, r: 4.5, class: 'ball' }, svg);
      dhR = el('rect', { x: 26, y: 36, width: 20, height: 12, rx: 2, class: 'dh-off' }, svg);
      dhT = txt(svg, 36, 42.5, 'DH', 8, 'dh-off-t');
      // Bandeira ATT: o AHRS falhou; a atitude mostrada não vale (use o horizonte de reserva).
      attF = el('g', {}, svg);
      el('rect', { x: 150, y: 36, width: 26, height: 12, rx: 1.5, class: 'flag' }, attF);
      txt(attF, 163, 42.5, 'ATT', 8, 'flag-t');
    }
    let pitch, roll, slip;
    return {
      update(s, dt) {
        const falhou = !opt.std && s.ind && !s.ind.attOk;
        if (attF) show(attF, falhou);
        // Sem AHRS o horizonte principal tomba devagar e fica parado num ângulo sem sentido.
        if (falhou) { pitch = smooth(pitch, -12, dt, 0.3); roll = smooth(roll, 35, dt, 0.3); }
        else { pitch = smooth(pitch, s.pitch, dt, 8); roll = smooth(roll, s.roll, dt, 8); }
        hz.setAttribute('transform', `rotate(${(-roll).toFixed(2)} 100 100) translate(0 ${(pitch * PPD).toFixed(2)})`);
        setRot(bk, -roll);
        if (opt.std) return;
        const fd = s.fd;
        show(fdP, fd && fd.on); show(fdR, fd && fd.on);
        if (fd && fd.on) {
          fdP.setAttribute('transform', `translate(0 ${(-clamp(fd.pitch, -15, 15) * PPD).toFixed(2)})`);
          fdR.setAttribute('transform', `translate(${(clamp(fd.roll, -15, 15) * 2).toFixed(2)} 0)`);
        }
        const nav = s.hsi, ils = !!(nav && nav.valid && nav.ils);
        show(loc, ils); show(gs, ils && nav.gsValid);
        if (ils) {
          loc.setAttribute('transform', `translate(${(clamp(nav.dev, -2.3, 2.3) * 18).toFixed(2)} 0)`);
          if (nav.gsValid) gs.setAttribute('transform', `translate(0 ${(-clamp(nav.gsDev, -2.3, 2.3) * 18).toFixed(2)})`);
        }
        slip = smooth(slip, s.slip, dt, 3);
        ball.setAttribute('cx', (100 + clamp(slip, -1, 1) * 14).toFixed(2));
        const dh = s.ra > 0 && s.ra <= s.sel.dh;
        dhR.setAttribute('class', dh ? 'dh-on' : 'dh-off'); dhT.setAttribute('class', dh ? 'dh-on-t' : 'dh-off-t');
      },
    };
  }

  // ---------- Altímetro servo (tambor + ponteiro de centenas) ----------
  function altimeter(c, opt = {}) {
    const stby = !!opt.stby;
    const svg = face(c, { knob: stby ? 'qnhStby' : 'qnh' });
    for (let i = 0; i < 50; i++) tick(svg, i * 7.2, 87, i % 5 ? 80 : 73, i % 5 ? 1.2 : 2.6);
    for (let d = 0; d < 10; d++) { const [x, y] = polar(61, d * 36); txt(svg, x, y, d, 19); }
    el('rect', { x: 62, y: 64, width: 76, height: 26, rx: 2, class: 'win' }, svg);
    const th = live(txt(svg, 84, 77.5, '', 19, 'drum')), hu = live(txt(svg, 116, 78.5, '', 13, 'drum'));
    const q = win(svg, 68, 124, 64, 17, 10);
    if (!opt.small) txt(svg, 100, 150, 'ALT  FT', 7, 'unit');
    const n = needle(svg, 'long');
    hub(svg);
    // Bandeira ALT (só o principal, que é servo: depende do ADC escolhido).
    let altF = null;
    if (!stby) { altF = el('g', {}, svg); el('rect', { x: 124, y: 36, width: 26, height: 12, rx: 1.5, class: 'flag' }, altF); txt(altF, 137, 42.5, 'ALT', 8, 'flag-t'); }
    let cur;
    return {
      update(s, dt) {
        if (altF) show(altF, !!(s.ind && s.ind.adcOk === false));
        cur = smooth(cur, stby ? s.altIndStby : s.altInd, dt, 6);
        setRot(n, mod(cur, 1000) / 1000 * 360);
        const v = Math.round(Math.abs(cur) / 20) * 20, neg = cur < -10;
        th((neg ? '-' : '') + String(Math.floor(v / 1000)).padStart(neg ? 1 : 2, '0'));
        hu(String(v % 1000).padStart(3, '0'));
        q(`${Math.round(stby ? s.sel.qnhStby : s.sel.std ? 1013 : s.sel.qnh)} HPA`);
      },
    };
  }

  // ---------- Rosa dos ventos (HSI e RMI) ----------
  function card(svg, labelR) {
    const g = el('g', {}, svg);
    for (let a = 0; a < 360; a += 5) tick(g, a, 87, a % 10 ? 81 : 76, a % 10 ? 1.2 : 2);
    const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
    for (let a = 0; a < 360; a += 30) {
      const t = txt(g, 100, 100 - labelR, names[a] || a / 10, names[a] ? 16 : 13, 'lbl');
      t.setAttribute('transform', rot(a));
    }
    return g;
  }
  // Janela de canto. Com "acao", vira um seletor clicável (data-src), tratado em controls.js.
  function cornerWin(svg, x, y, label, acao) {
    const g = el('g', acao ? { class: 'seletor', 'data-src': acao } : {}, svg);
    el('rect', { x, y, width: 46, height: 22, rx: 3, class: 'win' }, g);
    txt(g, x + 23, y + 7, label, 6.5, 'cwin-l');
    return live(txt(g, x + 23, y + 16, '', 9, 'cwin-t'));
  }
  function topPlane(svg, sc) {
    el('path', { d: 'M100 70 L103 78 L103 94 L130 105 L130 109 L103 104 L102 120 L111 126 L111 129 L100 127 L89 129 L89 126 L98 120 L97 104 L70 109 L70 105 L97 94 L97 78 Z',
      class: 'plane-top', transform: `translate(100 100) scale(${sc}) translate(-100 -100)` }, svg);
  }

  // Bandeira HDG: rumo do AHRS inválido (a rosa para; use a bússola).
  function flagHdg(svg) {
    const g = el('g', {}, svg);
    el('rect', { x: 52, y: 70, width: 26, height: 12, rx: 1.5, class: 'flag' }, g);
    txt(g, 65, 76.5, 'HDG', 8, 'flag-t');
    return g;
  }

  function hsi(c) {
    const svg = face(c, { noScrews: true });
    const cg0 = card(svg, 66);
    const bug = el('path', { d: 'M93 10 L93 14 L97 14 L100 18 L103 14 L107 14 L107 10 Z', class: 'bug' }, cg0);
    [45, 135, 225, 315].forEach(a => el('path', { d: 'M100 10 L96 4 L104 4 Z', class: 'lubber', transform: rot(a) }, svg));
    el('path', { d: 'M100 20 L96.5 6 L103.5 6 Z', class: 'lubber' }, svg);
    const cg = el('g', {}, svg);
    [-32, -16, 16, 32].forEach(d => el('circle', { cx: 100 + d, cy: 100, r: 3, class: 'devdot' }, cg));
    el('path', { d: 'M100 28 L94 42 L98 42 L98 60 L102 60 L102 42 L106 42 Z', class: 'crs' }, cg);
    el('rect', { x: 98, y: 140, width: 4, height: 32, class: 'crs' }, cg);
    const cdi = el('rect', { x: 98, y: 63, width: 4, height: 74, class: 'cdi' }, cg);
    const tf = el('path', { d: 'M100 70 L94 79 L106 79 Z', class: 'to-flag' }, cg);
    // Bandeira NAV: aparece quando o receptor não tem sinal válido (o desvio não deve ser usado).
    const flag = el('g', {}, svg);
    el('rect', { x: 122, y: 70, width: 26, height: 12, rx: 1.5, class: 'flag' }, flag);
    txt(flag, 135, 76.5, 'NAV', 8, 'flag-t');
    topPlane(svg, 0.5);
    [-32, -16, 16, 32].forEach(d => el('circle', { cx: 176, cy: 100 + d, r: 2.6, class: 'devdot' }, svg));
    const gsd = el('path', { d: 'M176 94 L181 100 L176 106 L171 100 Z', class: 'diamond' }, svg);
    const wDme = cornerWin(svg, 2, 2, 'DME NM'), wCrs = cornerWin(svg, 152, 2, 'CRS');
    const wSrc = cornerWin(svg, 2, 176, 'FONTE', 'hsi'), wGs = cornerWin(svg, 152, 176, 'GS KT');
    const hdgF = flagHdg(svg);
    let h, dev;
    return {
      update(s, dt) {
        const hOk = !s.ind || s.ind.hdgOk;
        show(hdgF, !hOk);
        if (hOk || h === undefined) h = smoothAng(h, s.ind ? s.ind.hdg : s.heading, dt, 6); // rumo vem do AHRS (com o erro dele)
        setRot(cg0, -h);
        setRot(bug, s.sel.hdg);
        const nav = s.hsi, crs = nav && nav.crs != null ? nav.crs : s.sel.crs1;
        setRot(cg, crs - h);
        const ok = !!(nav && nav.valid);
        dev = smooth(dev, ok ? clamp(nav.dev, -2.5, 2.5) : 0, dt, 5);
        cdi.setAttribute('x', (98 + dev * 16).toFixed(2));
        show(flag, !ok); show(tf, ok);
        if (ok) tf.setAttribute('transform', nav.from ? 'rotate(180 100 100)' : '');
        show(gsd, ok && nav.ils && nav.gsValid);
        if (ok && nav.ils && nav.gsValid) gsd.setAttribute('transform', `translate(0 ${(-clamp(nav.gsDev, -2.3, 2.3) * 16).toFixed(2)})`);
        wDme(nav && nav.dme != null ? (nav.dme < 100 ? nav.dme.toFixed(1) : String(Math.round(nav.dme))) : '---');
        wCrs(pad3(crs));
        wSrc((nav && nav.fonte) || 'NAV1');
        wGs(String(Math.round(s.gs)));
      },
    };
  }

  function rmi(c) {
    const svg = face(c, { noScrews: true });
    const cg = card(svg, 66);
    el('path', { d: 'M100 20 L96.5 6 L103.5 6 Z', class: 'lubber' }, svg);
    const g2 = el('g', {}, svg);
    el('line', { x1: 96.5, y1: 40, x2: 96.5, y2: 172, class: 'rmi2' }, g2);
    el('line', { x1: 103.5, y1: 40, x2: 103.5, y2: 172, class: 'rmi2' }, g2);
    el('path', { d: 'M100 22 L109 40 L91 40 Z', class: 'rmi2h' }, g2);
    const g1 = el('g', {}, svg);
    el('line', { x1: 100, y1: 32, x2: 100, y2: 172, class: 'rmi1' }, g1);
    el('path', { d: 'M100 18 L106 34 L94 34 Z', class: 'rmi1h' }, g1);
    topPlane(svg, 0.4); hub(svg);
    const w1 = cornerWin(svg, 2, 176, 'PONT. 1', 'rmi1'), w2 = cornerWin(svg, 152, 176, 'PONT. 2', 'rmi2');
    const hdgF = flagHdg(svg);
    let h; const rel = [];
    return {
      update(s, dt) {
        const hOk = !s.ind || s.ind.hdgOk;
        show(hdgF, !hOk);
        if (hOk || h === undefined) h = smoothAng(h, s.ind ? s.ind.hdg : s.heading, dt, 6);
        setRot(cg, -h);
        // Os ponteiros mostram a marcação RELATIVA medida pelo receptor (independe do rumo do AHRS);
        // a rosa vem do AHRS. Com erro de rumo, a ponta cai na marcação errada da rosa.
        // Sem estação válida, o ponteiro estaciona apontando para as 3 horas (90° relativos).
        [g1, g2].forEach((g, i) => {
          const p = s.rmi && s.rmi[i], alvo = p && p.valid ? angDiff(s.heading, p.brg) : 90;
          rel[i] = rel[i] === undefined ? alvo : rel[i] + angDiff(rel[i], alvo) * Math.min(1, dt * 3);
          setRot(g, rel[i]);
        });
        w1((s.rmi && s.rmi[0] && s.rmi[0].fonte) || 'ADF1');
        w2((s.rmi && s.rmi[1] && s.rmi[1].fonte) || 'VOR2');
      },
    };
  }

  // ---------- Variômetro instantâneo ----------
  function ivsi(c) {
    const lbl = [[0, '0'], [500, '.5'], [1000, '1'], [1500, '1.5'], [2000, '2'], [4000, '4'], [6000, '6']];
    return dial(c, {
      scale: [[-6000, -260], [-2000, -210], [-1000, -180], [0, -90], [1000, 0], [2000, 30], [6000, 80]],
      minor: [...range(-2000, 2000, 100), ...range(-6000, -2500, 500), ...range(2500, 6000, 500)],
      major: [0, 500, 1000, 1500, 2000, 4000, 6000, -500, -1000, -1500, -2000, -4000, -6000],
      labels: [...lbl, ...lbl.filter(([x]) => x).map(([x, t]) => [-x, t])], fs: 14, labelR: 62,
      title: 'IVSI', titleY: 122, titleFs: 9, unit: '×1000 FT/MIN', unitY: 133,
      value: s => s.ind ? s.ind.vs : s.vs, k: 3,
      extra(svg) { txt(svg, 130, 70, 'SOBE', 7, 'unit'); txt(svg, 130, 152, 'DESCE', 7, 'unit'); return null; },
    });
  }

  // ---------- Rádio-altímetro (0 a 2.500 ft; acima disso o ponteiro fica atrás da máscara) ----------
  function radAlt(c) {
    return dial(c, {
      knob: 'dh',
      scale: [[0, -150], [500, -10], [1000, 60], [2500, 150], [2700, 172]],
      minor: [...range(0, 500, 50), ...range(600, 1000, 100), ...range(1250, 2500, 250)],
      major: [...range(0, 500, 100), 1000, 1500, 2000, 2500],
      labels: [[0, '0'], [100, '1'], [200, '2'], [300, '3'], [400, '4'], [500, '5'], [1000, '10'], [1500, '15'], [2000, '20'], [2500, '25']],
      fs: 13, labelR: 62, title: 'RAD ALT', titleY: 128, titleFs: 9, unit: 'FT ×100', unitY: 140,
      value: s => Math.min(s.ra, 2700), k: 5,
      // Máscara entre 2.500 e 0 (setor de baixo), onde o ponteiro se esconde acima de 2.500 ft.
      top(svg) {
        const [a, b] = [polar(90, 157), polar(90, 203)], [c2, d] = [polar(22, 203), polar(22, 157)];
        el('path', { d: `M${a.join(' ')} A90 90 0 0 1 ${b.join(' ')} L${c2.join(' ')} A22 22 0 0 0 ${d.join(' ')} Z`, class: 'ra-mask' }, svg);
      },
      extra(svg, map) {
        const b = el('path', { d: 'M100 11 L95 3 L105 3 Z', class: 'bug' }, svg);
        return s => setRot(b, map(s.sel.dh));
      },
    });
  }

  // ---------- Relógio (UTC do computador) ----------
  function clock(c) {
    const svg = face(c);
    for (let i = 0; i < 60; i++) tick(svg, i * 6, 87, i % 5 ? 81 : 74, i % 5 ? 1.2 : 2.6);
    for (let h = 1; h <= 12; h++) { const [x, y] = polar(62, h * 30); txt(svg, x, y, h, 15); }
    txt(svg, 100, 135, 'UTC', 9, 'title');
    const nh = needle(svg, 'short'), nm = needle(svg, 'long'), ns = needle(svg, 'sec');
    hub(svg);
    return {
      update() {
        const d = new Date(), sec = d.getUTCSeconds(), min = d.getUTCMinutes() + sec / 60;
        setRot(ns, sec * 6); setRot(nm, min * 6); setRot(nh, ((d.getUTCHours() % 12) + min / 60) * 30);
      },
    };
  }

  // ---------- Bússola magnética (com atraso de leitura) ----------
  function compass(c) {
    const svg = face(c);
    el('rect', { x: 28, y: 70, width: 144, height: 60, rx: 6, class: 'compass-bg' }, svg);
    const cid = 'cp' + (uid++);
    el('rect', { x: 28, y: 70, width: 144, height: 60, rx: 6 }, el('clipPath', { id: cid }, el('defs', {}, svg)));
    const strip = el('g', {}, el('g', { 'clip-path': `url(#${cid})` }, svg));
    const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
    for (let d = -40; d <= 400; d += 5) {
      const x = 100 + d * 2.6, dd = mod(d, 360);
      el('line', { x1: x, y1: 112, x2: x, y2: dd % 10 ? 118 : 122, class: 'compass-tick', 'stroke-width': 1.4 }, strip);
      if (dd % 30 === 0) txt(strip, x, 92, names[dd] || dd / 10, 18, 'compass-t');
    }
    el('line', { x1: 100, y1: 72, x2: 100, y2: 128, stroke: '#e33', 'stroke-width': 2 }, svg);
    let h;
    return {
      update(s, dt) {
        h = smoothAng(h, s.heading, dt, 1.2);
        strip.setAttribute('transform', `translate(${(-h * 2.6).toFixed(2)} 0)`);
      },
    };
  }

  // ---------- Motores e sistemas ----------
  const eng = (o) => (c) => dial(c, Object.assign({ titleY: 150, unitY: 162, winY: 112 }, o));
  const pctLabels = [0, 20, 40, 60, 80, 100].map(x => [x, String(x / 10)]);
  const n1 = (c, i) => eng({ scale: engScale(0, 110), minor: range(0, 110, 5), major: range(0, 110, 10), labels: pctLabels,
    arcs: [{ from: 20, to: 100, c: '#2fb344' }], red: [104], title: 'N1 %', k: 4,
    value: s => s.eng[i].n1, win: (s, v) => v.toFixed(1) })(c);
  const egt = (c, i) => eng({ scale: engScale(0, 1000), minor: range(0, 1000, 50), major: range(0, 1000, 100),
    labels: [0, 200, 400, 600, 800, 1000].map(x => [x, String(x / 100)]),
    arcs: [{ from: 300, to: 850, c: '#2fb344' }, { from: 850, to: 900, c: '#e8b10e' }], red: [900], title: 'EGT °C', k: 3,
    value: s => s.eng[i].egt, win: (s, v) => String(Math.round(v)) })(c);
  const n2 = (c, i) => eng({ scale: engScale(0, 110), minor: range(0, 110, 5), major: range(0, 110, 10), labels: pctLabels,
    arcs: [{ from: 50, to: 102, c: '#2fb344' }], red: [105], title: 'N2 %', k: 4,
    value: s => s.eng[i].n2, win: (s, v) => v.toFixed(1) })(c);
  const ff = (c, i) => eng({ scale: engScale(0, 3000), minor: range(0, 3000, 100), major: range(0, 3000, 500),
    labels: [0, 1000, 2000, 3000].map(x => [x, String(x / 1000)]), title: 'FF KG/H', k: 3,
    value: s => s.eng[i].ff, win: (s, v) => String(Math.round(v / 10) * 10) })(c);
  const both = key => s => [s.eng[0][key], s.eng[1][key]];
  const oilP = c => eng({ scale: engScale(0, 100), minor: range(0, 100, 5), major: range(0, 100, 10), labels: [0, 20, 40, 60, 80, 100].map(x => [x, String(x)]), fs: 13,
    arcs: [{ from: 15, to: 25, c: '#e8b10e' }, { from: 25, to: 90, c: '#2fb344' }], red: [15, 95], unit: 'PSI', dual: true, value: both('oilP'), k: 3 })(c);
  const oilT = c => eng({ scale: engScale(0, 160), minor: range(0, 160, 10), major: range(0, 160, 20), labels: [0, 40, 80, 120, 160].map(x => [x, String(x)]), fs: 13,
    arcs: [{ from: 50, to: 130, c: '#2fb344' }, { from: 130, to: 150, c: '#e8b10e' }], red: [150], unit: '°C', dual: true, value: both('oilT'), k: 2 })(c);
  const oilQ = c => eng({ scale: engScale(0, 24), minor: range(0, 24, 1), major: range(0, 24, 4), labels: [0, 8, 16, 24].map(x => [x, String(x)]),
    arcs: [{ from: 0, to: 6, c: '#e8b10e' }], unit: 'QT', dual: true, value: both('oilQ'), k: 2 })(c);
  const vib = c => eng({ scale: engScale(0, 5), minor: range(0, 5, 0.25), major: range(0, 5, 1), labels: range(0, 5, 1).map(x => [x, String(x)]),
    arcs: [{ from: 4, to: 5, c: '#e8b10e' }], unit: 'UNID', dual: true, value: both('vib'), k: 3 })(c);
  const fuel = (c, tank) => eng({ scale: engScale(0, 6000), minor: range(0, 6000, 250), major: range(0, 6000, 1000),
    labels: range(0, 6000, 1000).map(x => [x, String(x / 1000)]), arcs: [{ from: 0, to: 500, c: '#e8b10e' }], title: 'KG ×1000', k: 2,
    value: s => s.tanks[tank], win: (s, v) => String(Math.round(v)) })(c);
  const flaps = c => dial(c, { scale: [[0, -110], [30, 110]], minor: range(0, 30, 5), major: range(0, 30, 10),
    labels: [[0, 'UP'], [10, '10'], [20, '20'], [30, '30']], fs: 14, title: 'FLAPS', titleFs: 12, unit: 'GRAUS', value: s => s.flaps, k: 6 });

  Painel.gauges = { asi, adi, altimeter, hsi, rmi, ivsi, radAlt, clock, compass, n1, egt, n2, ff, oilP, oilT, oilQ, vib, fuel, flaps };
})();
