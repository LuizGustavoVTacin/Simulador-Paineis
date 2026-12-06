// Cabine glass (genérica, layout próprio): PFD, ND/MFD com radar e TCAS, EICAS, sinóticos e reserva integrada.
// Usa os mesmos valores ilustrativos (V) da cabine analógica e o radar simulado (window.RadarSim).
// Convenção de cores genérica da indústria: branco = medido, verde = ativo/normal, ciano = selecionado,
// magenta = comandado/rota do FMS, âmbar = atenção, vermelho = alerta.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const v = (typeof V !== 'undefined') ? V : {};
  const mk = (p, tag, a = {}, txt) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; p.appendChild(e); return e; };
  const T = (p, x, y, s, cls = 'g-w', size = 12, anchor = 'middle', extra = {}) =>
    mk(p, 'text', Object.assign({ x, y, class: cls, 'font-size': size, 'text-anchor': anchor, 'dominant-baseline': 'central' }, extra), s);
  const pol = (cx, cy, r, deg) => [cx + r * Math.sin(deg * Math.PI / 180), cy - r * Math.cos(deg * Math.PI / 180)];
  const clear = s => { while (s.firstChild) s.removeChild(s.firstChild); };
  const $ = id => document.getElementById(id);
  const nf = (n, d = 0) => n.toFixed(d).replace('.', ',');
  let uid = 0;

  const st = { src: 'NAV1', ndPage: 'map', wx: true, tfc: true, ndRange: 40, syn: 'fuel' };
  const RANGES = [10, 20, 40, 80];

  // ======================= PFD =======================
  function pfd(svg) {
    clear(svg);
    mk(svg, 'rect', { width: 400, height: 500, fill: '#000' });
    const C = [200, 190], PPD = 6;
    // --- FMA (anunciador de modos) ---
    const fma = mk(svg, 'g', { 'data-edu': 'piloto-automatico' });
    mk(fma, 'rect', { x: 2, y: 2, width: 396, height: 30, fill: '#000', stroke: '#444' });
    [100, 200, 300].forEach(x => mk(fma, 'line', { x1: x, y1: 4, x2: x, y2: 30, class: 'gs-d' }));
    T(fma, 50, 12, 'MAN THR', 'g-w', 11); T(fma, 150, 12, 'LOC', 'g-g', 13); T(fma, 250, 12, 'GS', 'g-g', 13); T(fma, 350, 12, 'AP  YD', 'g-g', 12);
    T(fma, 150, 25, 'curso capturado', 'g-d', 8); T(fma, 250, 25, 'rampa capturada', 'g-d', 8);

    // --- Horizonte ---
    const id = 'adi' + (++uid);
    mk(mk(svg, 'defs'), 'clipPath', { id }).appendChild(mk(svg, 'rect', { x: 95, y: 45, width: 210, height: 290, rx: 14 }));
    const clip = mk(svg, 'g', { 'clip-path': `url(#${id})` });
    const hz = mk(clip, 'g', { transform: `rotate(${-(v.roll || 0)} ${C[0]} ${C[1]}) translate(0 ${(v.pitch || 0) * PPD})` });
    mk(hz, 'rect', { x: -200, y: -1000, width: 800, height: 1190, fill: '#2a6fc9' });
    mk(hz, 'rect', { x: -200, y: 190, width: 800, height: 1000, fill: '#7b4a1e' });
    mk(hz, 'line', { x1: -200, y1: 190, x2: 600, y2: 190, stroke: '#fff', 'stroke-width': 2 });
    for (let p = -30; p <= 30; p += 2.5) {
      if (!p) continue;
      const y = 190 - p * PPD, w = p % 10 === 0 ? 34 : p % 5 === 0 ? 20 : 9;
      mk(hz, 'line', { x1: 200 - w, y1: y, x2: 200 + w, y2: y, stroke: '#fff', 'stroke-width': 1.6 });
      if (p % 10 === 0) { T(hz, 200 - w - 12, y, Math.abs(p), 'g-w', 11); T(hz, 200 + w + 12, y, Math.abs(p), 'g-w', 11); }
    }
    // escala de inclinação
    [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60].forEach(a => {
      const [x1, y1] = pol(...C, 118, a), [x2, y2] = pol(...C, Math.abs(a) % 30 === 0 ? 130 : 125, a);
      mk(svg, 'line', { x1, y1, x2, y2, stroke: '#fff', 'stroke-width': 2 });
    });
    mk(svg, 'path', { d: 'M200 70 L194 59 L206 59 Z', fill: '#fff' });
    mk(svg, 'path', { d: 'M200 74 L194 85 L206 85 Z', fill: '#fff', transform: `rotate(${v.roll || 0} 200 190)` });
    // diretor de voo
    const fd = v.fd || { p: 0, r: 0 };
    mk(svg, 'line', { x1: 155, y1: 190 - fd.p * PPD, x2: 245, y2: 190 - fd.p * PPD, stroke: '#f050f0', 'stroke-width': 3.5 });
    mk(svg, 'line', { x1: 200 + fd.r * 6, y1: 145, x2: 200 + fd.r * 6, y2: 235, stroke: '#f050f0', 'stroke-width': 3.5 });
    // símbolo da aeronave
    const ac = { fill: '#000', stroke: '#ffd200', 'stroke-width': 2.5 };
    mk(svg, 'path', Object.assign({ d: 'M135 186 L180 186 L180 200 L172 200 L172 194 L135 194 Z' }, ac));
    mk(svg, 'path', Object.assign({ d: 'M265 186 L220 186 L220 200 L228 200 L228 194 L265 194 Z' }, ac));
    mk(svg, 'rect', Object.assign({ x: 195, y: 185, width: 10, height: 10 }, ac));
    // rádio-altímetro e mínimos
    T(svg, 200, 312, String(v.ra || ''), 'g-w', 18, 'middle', { 'font-weight': 700 });
    T(svg, 285, 56, 'RA MIN ' + (v.dh || ''), 'g-c', 10);
    // desvios ILS
    const nav = navInfo();
    for (const d of [-40, -20, 20, 40]) {
      mk(svg, 'circle', { cx: 200 + d, cy: 345, r: 3.5, class: 'gs-w' });
      mk(svg, 'circle', { cx: 316, cy: 190 + d, r: 3.5, class: 'gs-w' });
    }
    if (nav.ils) {
      const lx = 200 + nav.dev * 20;
      mk(svg, 'path', { d: `M${lx} 338 L${lx + 7} 345 L${lx} 352 L${lx - 7} 345 Z`, fill: '#f050f0' });
      const gy = 190 + (v.gsAbove || 0) * 20;
      mk(svg, 'path', { d: `M309 ${gy} L316 ${gy - 7} L323 ${gy} L316 ${gy + 7} Z`, fill: '#f050f0' });
    }

    // --- Fita de velocidade ---
    const ias = v.ias || 0, K = 3.2, sy = s => 190 - (s - ias) * K;
    const sid = 'spd' + uid;
    mk(svg.querySelector('defs'), 'clipPath', { id: sid }).appendChild(mk(svg, 'rect', { x: 18, y: 45, width: 66, height: 290 }));
    const sp = mk(svg, 'g', { 'clip-path': `url(#${sid})`, 'data-edu': 'asi' });
    mk(sp, 'rect', { x: 18, y: 45, width: 66, height: 290, fill: '#30343a' });
    mk(sp, 'rect', { x: 78, y: sy(124), width: 6, height: (124 - 112) * K, fill: '#ffb020' });
    for (let k = 0; k < 20; k++) mk(sp, 'rect', { x: 78, y: sy(112) + k * 12, width: 6, height: 6, fill: '#ff3030' });
    for (let s = Math.floor((ias - 50) / 10) * 10; s <= ias + 50; s += 10) {
      mk(sp, 'line', { x1: 70, y1: sy(s), x2: 84, y2: sy(s), stroke: '#fff', 'stroke-width': 1.5 });
      if (s % 20 === 0 && s >= 0) T(sp, 64, sy(s), s, 'g-w', 14, 'end');
    }
    mk(sp, 'path', { d: `M84 ${sy(160) - 7} L76 ${sy(160) - 7} L76 ${sy(160) + 7} L84 ${sy(160) + 7}`, class: 'gs-c', 'stroke-width': 2 });
    mk(svg, 'path', { d: 'M18 174 L74 174 L74 182 L84 190 L74 198 L74 206 L18 206 Z', fill: '#000', stroke: '#fff', 'stroke-width': 1.5 });
    T(svg, 46, 190, ias, 'g-w', 21, 'middle', { 'font-weight': 700 });
    T(svg, 51, 40, '160', 'g-c', 13);
    // --- Fita de altitude ---
    const alt = v.alt || 0, KA = 0.24, ay = h => 190 - (h - alt) * KA;
    const aid = 'alt' + uid;
    mk(svg.querySelector('defs'), 'clipPath', { id: aid }).appendChild(mk(svg, 'rect', { x: 316, y: 45, width: 58, height: 290 }));
    const at = mk(svg, 'g', { 'clip-path': `url(#${aid})`, 'data-edu': 'alt' });
    mk(at, 'rect', { x: 316, y: 45, width: 58, height: 290, fill: '#30343a' });
    for (let h = Math.floor((alt - 700) / 100) * 100; h <= alt + 700; h += 100) {
      mk(at, 'line', { x1: 316, y1: ay(h), x2: h % 500 === 0 ? 330 : 324, y2: ay(h), stroke: '#fff', 'stroke-width': 1.5 });
      if (h % 200 === 0) T(at, 334, ay(h), h, 'g-w', 12, 'start');
    }
    mk(svg, 'path', { d: 'M316 190 L326 180 L374 180 L374 200 L326 200 Z', fill: '#000', stroke: '#fff', 'stroke-width': 1.5 });
    T(svg, 371, 190, alt, 'g-w', 17, 'end', { 'font-weight': 700 });
    T(svg, 345, 40, '3000', 'g-c', 13);
    T(svg, 345, 347, 'QNH ' + (v.qnh || 1013), 'g-c', 12);
    // --- Variômetro ---
    const vs = v.vs || 0, f = x => { const a = Math.abs(x); return Math.sign(x) * (a <= 1000 ? a / 1000 * 70 : 70 + (Math.min(a, 6000) - 1000) / 5000 * 45); };
    const vg = mk(svg, 'g', { 'data-edu': 'ivsi' });
    mk(vg, 'rect', { x: 377, y: 70, width: 21, height: 240, fill: '#1c1f23' });
    for (const t of [-6000, -2000, -1000, -500, 500, 1000, 2000, 6000]) mk(vg, 'line', { x1: 377, y1: 190 - f(t), x2: 383, y2: 190 - f(t), stroke: '#fff' });
    mk(vg, 'line', { x1: 398, y1: 190, x2: 380, y2: 190 - f(vs), stroke: '#fff', 'stroke-width': 2.5 });
    if (Math.abs(vs) >= 400) T(vg, 388, vs > 0 ? 62 : 318, Math.round(Math.abs(vs) / 50) * 50, 'g-w', 10);

    // --- Rosa de rumo (HSI) ---
    const H = v.hdg || 0, RC = [200, 470], RR = 100;
    const hid = 'hsi' + uid;
    mk(svg.querySelector('defs'), 'clipPath', { id: hid }).appendChild(mk(svg, 'rect', { x: 0, y: 360, width: 400, height: 140 }));
    const hs = mk(svg, 'g', { 'clip-path': `url(#${hid})`, 'data-edu': 'hsi' });
    mk(hs, 'circle', { cx: RC[0], cy: RC[1], r: RR, fill: '#111418' });
    const rose = mk(hs, 'g', { transform: `rotate(${-H} ${RC[0]} ${RC[1]})` });
    for (let a = 0; a < 360; a += 5) {
      const [x1, y1] = pol(...RC, RR, a), [x2, y2] = pol(...RC, RR - (a % 10 ? 6 : 11), a);
      mk(rose, 'line', { x1, y1, x2, y2, stroke: '#fff', 'stroke-width': 1.4 });
      if (a % 30 === 0) { const [x, y] = pol(...RC, RR - 22, a); T(rose, x, y, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[a] || a / 10, 'g-w', 12, 'middle', { transform: `rotate(${a} ${x} ${y})` }); }
    }
    const [bx, by] = pol(...RC, RR, (v.hdgBug || H) - H);
    mk(hs, 'path', { d: `M${bx - 6} ${by - 5} L${bx + 6} ${by - 5} L${bx + 6} ${by + 2} L${bx} ${by - 2} L${bx - 6} ${by + 2} Z`, fill: '#44d4f4' });
    const cg = mk(hs, 'g', { transform: `rotate(${nav.crs - H} ${RC[0]} ${RC[1]})` });
    const col = nav.color;
    mk(cg, 'path', { d: `M200 ${RC[1] - RR + 14} L194 ${RC[1] - RR + 28} L198 ${RC[1] - RR + 28} L198 ${RC[1] - 34} L202 ${RC[1] - 34} L202 ${RC[1] - RR + 28} L206 ${RC[1] - RR + 28} Z`, fill: col });
    [-36, -18, 18, 36].forEach(d => mk(cg, 'circle', { cx: 200 + d, cy: RC[1], r: 3, class: 'gs-w' }));
    mk(cg, 'rect', { x: 198 + nav.dev * 18, y: RC[1] - 30, width: 4, height: 60, fill: col });
    mk(hs, 'path', { d: `M200 ${RC[1] - 8} L206 ${RC[1] + 8} L194 ${RC[1] + 8} Z`, fill: '#fff' });
    mk(svg, 'rect', { x: 180, y: 357, width: 40, height: 20, fill: '#000', stroke: '#fff' });
    T(svg, 200, 367, String(Math.round(H)).padStart(3, '0'), 'g-w', 14, 'middle', { 'font-weight': 700 });
    // informações da fonte de navegação
    const ni = mk(svg, 'g', { 'data-edu': nav.edu });
    T(ni, 12, 392, nav.name, nav.cls, 14, 'start', { 'font-weight': 700 });
    T(ni, 12, 410, nav.freq, nav.cls, 12, 'start');
    T(ni, 12, 428, 'CRS ' + String(nav.crs).padStart(3, '0'), 'g-c', 12, 'start');
    T(ni, 12, 446, nav.dist, 'g-w', 12, 'start');
    T(svg, 388, 392, 'BRG 2', 'g-c', 11, 'end'); T(svg, 388, 408, 'VRD 18,6', 'g-c', 12, 'end');
    T(svg, 388, 446, 'GS ' + (v.gspd || ''), 'g-w', 12, 'end');
  }
  function navInfo() {
    if (st.src === 'NAV2') return { name: 'VOR 2', freq: '116,10 VRD', crs: v.crs || 95, dev: 1.6, ils: false, color: '#3fe05a', cls: 'g-g', dist: 'DME 18,6 NM', edu: 'vhfnav' };
    if (st.src === 'FMS') return { name: 'FMS', freq: 'LNAV · RW09', crs: v.crs || 95, dev: 0.1, ils: false, color: '#f050f0', cls: 'g-m', dist: 'DIST 5,8 NM', edu: 'fms' };
    return { name: 'ILS 1', freq: '110,30 ILS', crs: v.crs || 95, dev: v.loc || 0, ils: true, color: '#3fe05a', cls: 'g-g', dist: 'DME ' + String(v.dme || '').replace('.', ','), edu: 'ils' };
  }

  // ======================= ND / MFD =======================
  const ND = { C: [200, 440], R: 330 };
  function nd(svg, canvas) {
    clear(svg);
    const g = canvas.getContext('2d');
    const b = canvas.getBoundingClientRect(), d = devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(b.width * d)); canvas.height = Math.max(1, Math.round(b.height * d));
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (st.ndPage === 'sens') return sensPage(svg);
    const { C, R } = ND, H = v.hdg || 0, rng = st.ndRange, k = R / rng;
    const at = (relDeg, nm) => pol(C[0], C[1], nm * k, relDeg);
    // radar meteorológico (mesma simulação da aba Radar e sensores)
    if (st.wx && window.RadarSim && RadarSim.scan) {
      const sc = canvas.width / 400, rs = RadarSim, res = rs.scan({ mode: 'WX', range: rng, tilt: rs.tilt, gain: rs.gain });
      g.save(); g.beginPath(); g.arc(C[0] * sc, C[1] * sc, R * sc, 0, 7); g.clip(); g.globalAlpha = 0.85;
      for (const { az, row } of res.out) {
        const a0 = (az - 0.5 - 90) * Math.PI / 180, a1 = (az + 0.5 - 90) * Math.PI / 180;
        for (let i = 0; i < row.length; i++) {
          const c = rs.WX_COL(row[i]); if (!c) continue;
          g.beginPath(); g.arc(C[0] * sc, C[1] * sc, i * res.dr * k * sc, a0, a1); g.arc(C[0] * sc, C[1] * sc, (i + 1) * res.dr * k * sc, a1, a0, true);
          g.fillStyle = c; g.fill();
        }
      }
      g.restore();
    }
    const id = 'ndc' + (++uid);
    mk(mk(svg, 'defs'), 'clipPath', { id }).appendChild(mk(svg, 'circle', { cx: C[0], cy: C[1], r: R }));
    const map = mk(svg, 'g', { 'clip-path': `url(#${id})` });
    // anel de meio alcance
    mk(map, 'circle', { cx: C[0], cy: C[1], r: R / 2, stroke: '#fff', 'stroke-width': 1, fill: 'none', 'stroke-dasharray': '6 8', opacity: .6 });
    T(svg, ...pol(C[0], C[1], R / 2 + 10, -38), String(rng / 2).replace('.', ','), 'g-w', 11);
    // rota do FMS e pista
    const [rx, ry] = at(0.8, 5.8);
    mk(map, 'line', { x1: C[0], y1: C[1], x2: rx, y2: ry, stroke: '#f050f0', 'stroke-width': 2.5 });
    const [rx2, ry2] = at(0.5, 7.4);
    mk(map, 'line', { x1: rx, y1: ry, x2: rx2, y2: ry2, stroke: '#fff', 'stroke-width': 5 });
    T(map, rx + 16, ry, 'RW09', 'g-w', 12, 'start');
    const [vx, vy] = at(140 - H, 18.6);
    mk(map, 'path', { d: `M${rx2} ${ry2} L${vx} ${vy}`, stroke: '#44d4f4', 'stroke-width': 1.6, 'stroke-dasharray': '6 5', fill: 'none' });
    // estações
    [['VRD', 140, 18.6], ['LMT', 20, 31], ['PQS', 224, 24.3]].forEach(([n, brg, dist]) => {
      if (dist > rng) return;
      const [x, y] = at(brg - H, dist);
      mk(map, 'path', { d: `M${x - 6} ${y} L${x - 3} ${y - 5} L${x + 3} ${y - 5} L${x + 6} ${y} L${x + 3} ${y + 5} L${x - 3} ${y + 5} Z`, class: 'gs-c', 'stroke-width': 1.6, 'data-edu': 'vordme' });
      T(map, x + 9, y + 10, n, 'g-c', 11, 'start');
    });
    // tráfego (TCAS)
    if (st.tfc) {
      const tg = mk(map, 'g', { 'data-edu': 'tcas' });
      [[38, 9, '+12', '↓', true], [-40, 14, '−08', '', false], [10, 17, '+25', '↑', false]].forEach(([rel, dist, alt, arr, prox]) => {
        if (dist > rng) return;
        const [x, y] = at(rel, dist);
        mk(tg, 'path', { d: `M${x} ${y - 7} L${x + 7} ${y} L${x} ${y + 7} L${x - 7} ${y} Z`, fill: prox ? '#fff' : 'none', stroke: '#fff', 'stroke-width': 1.5 });
        T(tg, x, y - 15, alt, 'g-w', 11); if (arr) T(tg, x + 12, y, arr, 'g-w', 13);
      });
    }
    // arco de rumo
    const rose = mk(svg, 'g', { transform: `rotate(${-H} ${C[0]} ${C[1]})` });
    mk(svg, 'circle', { cx: C[0], cy: C[1], r: R, class: 'gs-w', 'stroke-width': 1.5 });
    for (let a = 0; a < 360; a += 5) {
      const [x1, y1] = pol(...C, R, a), [x2, y2] = pol(...C, R - (a % 10 ? 7 : 13), a);
      mk(rose, 'line', { x1, y1, x2, y2, stroke: '#fff', 'stroke-width': 1.4 });
      if (a % 30 === 0) { const [x, y] = pol(...C, R - 26, a); T(rose, x, y, a / 10, 'g-w', 14, 'middle', { transform: `rotate(${a} ${x} ${y})` }); }
    }
    mk(svg, 'rect', { x: 0, y: 0, width: 400, height: 92, fill: '#000' });
    mk(svg, 'rect', { x: 178, y: 92, width: 44, height: 22, fill: '#000', stroke: '#fff' });
    T(svg, 200, 103, String(Math.round(H)).padStart(3, '0'), 'g-w', 15, 'middle', { 'font-weight': 700 });
    T(svg, 160, 103, 'MAG', 'g-g', 10, 'end');
    // aeronave
    mk(svg, 'path', { d: `M200 ${C[1] - 14} L208 ${C[1] + 8} L200 ${C[1] + 3} L192 ${C[1] + 8} Z`, fill: '#fff' });
    // cabeçalho de dados
    T(svg, 10, 16, `GS ${v.gspd || ''}  TAS 164`, 'g-w', 13, 'start');
    T(svg, 10, 36, '120°/12', 'g-w', 13, 'start');
    mk(svg, 'path', { d: 'M78 28 L78 48 M72 42 L78 48 L84 42', stroke: '#fff', 'stroke-width': 2, fill: 'none', transform: `rotate(${120 + 180 - H} 78 38)` });
    T(svg, 390, 16, 'RW09', 'g-m', 14, 'end', { 'font-weight': 700 });
    T(svg, 390, 36, '5,8 NM', 'g-w', 13, 'end');
    T(svg, 390, 56, '14:35z', 'g-w', 13, 'end');
    // rodapé: estados de camadas
    const foot = mk(svg, 'g');
    if (st.wx) T(mk(foot, 'g', { 'data-edu': 'radar-meteo' }), 10, 470, `WX ${RadarSim && RadarSim.tilt > 0 ? '+' : ''}${nf(window.RadarSim ? RadarSim.tilt : 0, 1)}°`, 'g-g', 13, 'start');
    if (st.tfc) T(mk(foot, 'g', { 'data-edu': 'tcas' }), 10, 488, 'TFC', 'g-c', 13, 'start');
    T(svg, 390, 488, `${rng} NM`, 'g-w', 13, 'end');
  }

  function sensPage(svg) {
    mk(svg, 'rect', { width: 400, height: 500, fill: '#000' });
    T(svg, 200, 20, 'NAVEGAÇÃO — SENSORES', 'g-w', 15, 'middle', { 'font-weight': 700 });
    const rows = [
      ['GPS', 'EM USO', 'g-g', '8/9 SAT · HDOP 0,9 · RAIM OK', 'gnss'],
      ['IRS 1', 'NAV', 'g-g', 'DERIVA 0,4 NM · 1 h 12', 'irs'],
      ['AHRS', 'ESCRAV.', 'g-g', 'MAG OK · ATITUDE VÁLIDA', 'ahrs'],
      ['DME/DME', 'DISPON.', 'g-w', 'VRD PQS LMT · ÂNG 84°', 'dmedme'],
      ['VOR/DME', 'DISPON.', 'g-w', 'VRD R320 / 18,6 NM', 'vordme'],
      ['TACAN', 'N/D', 'g-d', 'USO MILITAR', 'tacan'],
      ['SBAS', 'INDISP.', 'g-a', 'SEM SERVIÇO NA REGIÃO', 'lpv'],
    ];
    T(svg, 14, 48, 'SENSOR', 'g-c', 11, 'start'); T(svg, 112, 48, 'ESTADO', 'g-c', 11, 'start'); T(svg, 186, 48, 'DETALHE', 'g-c', 11, 'start');
    mk(svg, 'line', { x1: 10, y1: 58, x2: 390, y2: 58, class: 'gs-d' });
    rows.forEach(([n, s, c, det, edu], i) => {
      const g = mk(svg, 'g', { 'data-edu': edu }), y = 76 + i * 26;
      mk(g, 'rect', { x: 8, y: y - 12, width: 384, height: 24, fill: '#000' });
      T(g, 14, y, n, 'g-w', 13, 'start'); T(g, 112, y, s, c, 13, 'start', { 'font-weight': 700 }); T(g, 186, y, det, 'g-w', 11, 'start');
    });
    const fg = mk(svg, 'g', { 'data-edu': 'fusao' });
    T(fg, 14, 278, 'ANP 0,05 NM', 'g-g', 14, 'start', { 'font-weight': 700 }); T(fg, 386, 278, 'RNP 0,30 NM (APCH)', 'g-w', 13, 'end');
    mk(fg, 'rect', { x: 14, y: 290, width: 372, height: 12, fill: 'none', stroke: '#888' });
    mk(fg, 'rect', { x: 15, y: 291, width: 372 * 0.05 / 0.3 - 2, height: 10, fill: '#3fe05a' });
    T(fg, 14, 322, 'POS FMS  S 15°47,2′  W 047°55,8′', 'g-w', 12, 'start');
    T(fg, 14, 340, 'GPS × IRS  0,4 NM', 'g-a', 12, 'start');
    const sk = mk(svg, 'g', { 'data-edu': 'gnss' }), SC = [290, 420];
    [70, 47, 23].forEach(r => mk(sk, 'circle', { cx: SC[0], cy: SC[1], r, class: 'gs-d' }));
    T(sk, SC[0], SC[1] - 78, 'N', 'g-g', 10);
    [[3, 40, 62], [7, 115, 35], [11, 200, 70], [14, 260, 20], [17, 300, 48], [19, 5, 15], [22, 150, 12], [28, 75, 80], [30, 230, 40]].forEach(([prn, az, el], i) => {
      const [x, y] = pol(...SC, 70 * (1 - el / 90), az);
      mk(sk, 'circle', { cx: x, cy: y, r: 7, fill: i === 6 ? '#555' : '#3fe05a' }); T(sk, x, y, prn, 'g-w', 8, 'middle', { fill: '#000' });
    });
    T(svg, 14, 380, 'CÉU DO GPS →', 'g-d', 11, 'start'); T(svg, 14, 398, 'cinza = satélite', 'g-d', 11, 'start'); T(svg, 14, 414, 'visto mas não usado', 'g-d', 11, 'start');
  }

  // ======================= EICAS =======================
  function arcGauge(p, cx, cy, r, min, max, val, red, label, digits) {
    const a = x => -135 + (Math.min(max, Math.max(min, x)) - min) / (max - min) * 210;
    const arc = (a0, a1, rr) => { const [x0, y0] = pol(cx, cy, rr, a0), [x1, y1] = pol(cx, cy, rr, a1); return `M${x0} ${y0} A${rr} ${rr} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
    const [vx, vy] = pol(cx, cy, r, a(val));
    const [sx, sy] = pol(cx, cy, r, -135);
    mk(p, 'path', { d: `M${cx} ${cy} L${sx} ${sy} A${r} ${r} 0 ${a(val) + 135 > 180 ? 1 : 0} 1 ${vx} ${vy} Z`, fill: '#3a3f46' });
    mk(p, 'path', { d: arc(-135, 75, r), stroke: '#fff', 'stroke-width': 2, fill: 'none' });
    const [r1x, r1y] = pol(cx, cy, r - 6, a(red)), [r2x, r2y] = pol(cx, cy, r + 6, a(red));
    mk(p, 'line', { x1: r1x, y1: r1y, x2: r2x, y2: r2y, stroke: '#ff3030', 'stroke-width': 3 });
    mk(p, 'line', { x1: cx, y1: cy, x2: vx, y2: vy, stroke: '#fff', 'stroke-width': 3 });
    mk(p, 'rect', { x: cx + 4, y: cy + 4, width: r * 1.1, height: 22, fill: '#000', stroke: '#888' });
    T(p, cx + 4 + r * 1.05, cy + 15, nf(val, digits), 'g-g', 16, 'end', { 'font-weight': 700 });
  }
  function eicas(svg, full) {
    clear(svg);
    mk(svg, 'rect', { width: 400, height: 500, fill: '#000' });
    const e = v.eng || [{}, {}];
    const g1 = mk(svg, 'g', { 'data-edu': 'turbofan' });
    arcGauge(g1, 110, 80, 55, 0, 110, e[0].n1, 104, 'N1', 1); arcGauge(g1, 290, 80, 55, 0, 110, e[1].n1, 104, 'N1', 1);
    T(g1, 200, 70, 'N1', 'g-c', 15, 'middle', { 'font-weight': 700 }); T(g1, 200, 88, '%', 'g-c', 11);
    const g2 = mk(svg, 'g', { 'data-edu': 'egt' });
    arcGauge(g2, 110, 190, 42, 0, 1000, e[0].egt, 950, 'EGT', 0); arcGauge(g2, 290, 190, 42, 0, 1000, e[1].egt, 950, 'EGT', 0);
    T(g2, 200, 182, 'EGT', 'g-c', 15, 'middle', { 'font-weight': 700 }); T(g2, 200, 200, '°C', 'g-c', 11);
    const rows = [['N2 %', nf(e[0].n2, 1), nf(e[1].n2, 1), 'turbofan'], ['FF KG/H', e[0].ff, e[1].ff, 'combustivel'], ['ÓLEO PSI', v.oilP[0], v.oilP[1], 'oleo'],
      ['ÓLEO °C', v.oilT[0], v.oilT[1], 'oleo'], ['VIB', nf(v.vib[0], 1), nf(v.vib[1], 1), 'vibracao']];
    if (full) rows.push(['ÓLEO QT', v.oilQ[0], v.oilQ[1], 'oleo']);
    rows.forEach(([l, a, b, edu], i) => {
      const g = mk(svg, 'g', { 'data-edu': edu }), y = 262 + i * 22;
      T(g, 200, y, l, 'g-c', 12); T(g, 130, y, a, 'g-g', 15, 'end', { 'font-weight': 700 }); T(g, 270, y, b, 'g-g', 15, 'start', { 'font-weight': 700 });
    });
    const yF = full ? 404 : 382;
    const fg = mk(svg, 'g', { 'data-edu': 'combustivel' }), fu = v.fuel || { l: 0, c: 0, r: 0 };
    T(fg, 200, yF, 'COMB KG', 'g-c', 12);
    T(fg, 130, yF, fu.l, 'g-g', 15, 'end'); T(fg, 270, yF, fu.r, 'g-g', 15, 'start');
    T(fg, 200, yF + 18, `CTR ${fu.c} · TOTAL ${fu.l + fu.c + fu.r}`, 'g-w', 12);
    if (!full) {
      const fl = mk(svg, 'g', { 'data-edu': 'flaps' });
      T(fl, 60, 428, 'FLAP', 'g-c', 12); mk(fl, 'rect', { x: 30, y: 438, width: 60, height: 22, fill: '#000', stroke: '#888' }); T(fl, 60, 449, v.flaps, 'g-g', 15);
      const gr = mk(svg, 'g', { 'data-edu': 'trem' });
      T(gr, 160, 428, 'TREM', 'g-c', 12);
      [[160, 445], [128, 466], [192, 466]].forEach(([x, y]) => { mk(gr, 'rect', { x: x - 17, y: y - 8, width: 34, height: 16, fill: '#000', stroke: '#3fe05a' }); T(gr, x, y, 'DN', 'g-g', 11); });
    }
    const cas = mk(svg, 'g', { 'data-edu': 'alertas' });
    const cy = full ? 436 : 420, cx = full ? 20 : 220, cw = full ? 360 : 170, ch = full ? 58 : 70, dy = full ? 0.8 : 1;
    mk(cas, 'rect', { x: cx, y: cy, width: cw, height: ch, fill: '#000', stroke: '#555' });
    T(cas, cx + 8, cy + 12, 'CAS', 'g-d', 10, 'start');
    T(cas, cx + 8, cy + 30 * dy + 2, 'ANTI-GELO DESLIG', 'g-w', 12, 'start');
    T(cas, cx + 8, cy + 48 * dy + 4, 'AP ENGAJADO', 'g-g', 12, 'start');
  }

  // ======================= Sinóticos =======================
  function syn(svg) {
    clear(svg);
    mk(svg, 'rect', { width: 400, height: 500, fill: '#000' });
    const box = (p, x, y, w, h, label, val, c = 'g-g') => { mk(p, 'rect', { x, y, width: w, height: h, fill: '#000', stroke: '#fff', 'stroke-width': 1.5 }); T(p, x + w / 2, y + 14, label, 'g-c', 11); if (val != null) T(p, x + w / 2, y + h - 14, val, c, 15, 'middle', { 'font-weight': 700 }); };
    const line = (p, d, c = '#3fe05a') => mk(p, 'path', { d, stroke: c, 'stroke-width': 3, fill: 'none' });
    if (st.syn === 'fuel') {
      T(svg, 200, 20, 'COMBUSTÍVEL', 'g-w', 15, 'middle', { 'font-weight': 700 });
      const f = v.fuel || {};
      box(svg, 20, 70, 140, 80, 'ASA ESQ', f.l + ' KG'); box(svg, 240, 70, 140, 80, 'ASA DIR', f.r + ' KG'); box(svg, 150, 170, 100, 70, 'CENTRAL', f.c + ' KG', 'g-w');
      [[90, 166, true], [310, 166, true], [200, 256, false]].forEach(([x, y, on]) => { mk(svg, 'circle', { cx: x, cy: y, r: 9, fill: on ? '#3fe05a' : '#000', stroke: '#fff' }); });
      T(svg, 200, 276, 'BOMBA CENTRAL DESLIG (VAZIO)', 'g-d', 10); T(svg, 30, 166, 'BOMBA', 'g-d', 9, 'start');
      line(svg, 'M90 175 L90 300 L90 380'); line(svg, 'M310 175 L310 300 L310 380'); line(svg, 'M90 150 L90 157'); line(svg, 'M310 150 L310 157');
      line(svg, 'M90 300 L180 300', '#555'); line(svg, 'M220 300 L310 300', '#555');
      mk(svg, 'circle', { cx: 200, cy: 300, r: 16, fill: '#000', stroke: '#fff', 'stroke-width': 2 });
      mk(svg, 'line', { x1: 200, y1: 286, x2: 200, y2: 314, stroke: '#fff', 'stroke-width': 3 });
      T(svg, 200, 328, 'ALIMENTAÇÃO CRUZADA FECHADA', 'g-w', 10);
      box(svg, 40, 380, 100, 50, 'MOTOR 1', (v.eng[0].ff) + ' KG/H'); box(svg, 260, 380, 100, 50, 'MOTOR 2', (v.eng[1].ff) + ' KG/H');
      T(svg, 200, 460, `TOTAL ${f.l + f.c + f.r} KG · TEMP 18 °C`, 'g-w', 13);
      T(svg, 200, 480, 'linha verde = combustível fluindo', 'g-d', 10);
    } else if (st.syn === 'elec') {
      T(svg, 200, 20, 'ELÉTRICO', 'g-w', 15, 'middle', { 'font-weight': 700 });
      box(svg, 20, 50, 110, 60, 'GER 1', '115V 400Hz'); box(svg, 270, 50, 110, 60, 'GER 2', '115V 400Hz'); box(svg, 145, 50, 110, 60, 'GER APU', 'DESLIG', 'g-d');
      line(svg, 'M75 110 L75 160'); line(svg, 'M325 110 L325 160'); line(svg, 'M200 110 L200 160', '#555');
      box(svg, 20, 160, 110, 50, 'BARRA CA 1', null); box(svg, 270, 160, 110, 50, 'BARRA CA 2', null);
      line(svg, 'M75 210 L75 260'); line(svg, 'M325 210 L325 260');
      box(svg, 20, 260, 110, 50, 'RETIF. 1', '28V 60A'); box(svg, 270, 260, 110, 50, 'RETIF. 2', '28V 58A');
      line(svg, 'M75 310 L75 360'); line(svg, 'M325 310 L325 360');
      box(svg, 20, 360, 110, 50, 'BARRA CC 1', null); box(svg, 270, 360, 110, 50, 'BARRA CC 2', null);
      line(svg, 'M130 385 L150 385 L150 440 L250 440 L250 385 L270 385'); box(svg, 160, 420, 80, 50, 'BATERIA', '27V', 'g-g');
      T(svg, 200, 488, 'CA alimenta CC por retificadores; bateria é a reserva', 'g-d', 10);
    } else if (st.syn === 'hyd') {
      T(svg, 200, 20, 'HIDRÁULICO', 'g-w', 15, 'middle', { 'font-weight': 700 });
      [[20, 'SISTEMA 1', 'BOMBA MOTOR 1'], [210, 'SISTEMA 2', 'BOMBA MOTOR 2']].forEach(([x, n, pump]) => {
        T(svg, x + 85, 55, n, 'g-c', 13, 'middle', { 'font-weight': 700 });
        box(svg, x, 70, 170, 50, 'RESERVATÓRIO', '92 %'); line(svg, `M${x + 85} 120 L${x + 85} 150`);
        box(svg, x, 150, 170, 50, pump, 'LIG'); line(svg, `M${x + 85} 200 L${x + 85} 230`);
        box(svg, x, 230, 170, 50, 'PRESSÃO', '3000 PSI'); line(svg, `M${x + 85} 280 L${x + 85} 310`);
      });
      box(svg, 20, 310, 360, 120, 'CONSUMIDORES', null);
      T(svg, 200, 352, 'FLAPS · TREM · FREIOS · SPOILERS', 'g-w', 13); T(svg, 200, 378, 'COMANDOS DE VOO (ambos os sistemas)', 'g-w', 13);
      T(svg, 200, 410, 'redundância: cada superfície recebe 2 sistemas', 'g-d', 11);
    } else {
      T(svg, 200, 20, 'STATUS', 'g-w', 15, 'middle', { 'font-weight': 700 });
      [['ÓLEO QTD (QT)', `${v.oilQ[0]} / ${v.oilQ[1]}`], ['VIBRAÇÃO', `${nf(v.vib[0], 1)} / ${nf(v.vib[1], 1)}`], ['APU', 'DESLIGADA'], ['ALT. CABINE', '1.800 FT'],
        ['TEMP. CABINE', '22 °C'], ['PORTAS', 'FECHADAS'], ['OXIGÊNIO TRIP.', '1.750 PSI'], ['FREIOS TEMP.', '2 / 2']].forEach(([a, b], i) => {
        T(svg, 30, 70 + i * 34, a, 'g-c', 14, 'start'); T(svg, 370, 70 + i * 34, b, 'g-g', 15, 'end', { 'font-weight': 700 });
      });
      T(svg, 200, 470, 'página de manutenção: valores que não precisam ficar sempre na tela', 'g-d', 10);
    }
  }

  // ======================= Reserva integrada =======================
  function isi(svg) {
    clear(svg);
    mk(svg, 'rect', { width: 200, height: 250, fill: '#000' });
    const id = 'isi' + (++uid);
    mk(mk(svg, 'defs'), 'clipPath', { id }).appendChild(mk(svg, 'rect', { x: 50, y: 30, width: 100, height: 160, rx: 6 }));
    const g = mk(svg, 'g', { 'clip-path': `url(#${id})` });
    const hz = mk(g, 'g', { transform: `rotate(${-(v.roll || 0)} 100 110) translate(0 ${(v.pitch || 0) * 3})` });
    mk(hz, 'rect', { x: -100, y: -400, width: 400, height: 510, fill: '#2a6fc9' }); mk(hz, 'rect', { x: -100, y: 110, width: 400, height: 400, fill: '#7b4a1e' });
    for (const p of [-20, -10, 10, 20]) mk(hz, 'line', { x1: 85, y1: 110 - p * 3, x2: 115, y2: 110 - p * 3, stroke: '#fff' });
    mk(svg, 'path', { d: 'M70 110 L92 110 L92 116 M130 110 L108 110 L108 116', stroke: '#ffd200', 'stroke-width': 3, fill: 'none' });
    mk(svg, 'rect', { x: 4, y: 96, width: 42, height: 28, fill: '#000', stroke: '#fff' }); T(svg, 25, 110, v.ias, 'g-w', 15, 'middle', { 'font-weight': 700 });
    mk(svg, 'rect', { x: 152, y: 96, width: 46, height: 28, fill: '#000', stroke: '#fff' }); T(svg, 175, 110, v.alt, 'g-w', 13, 'middle', { 'font-weight': 700 });
    T(svg, 25, 84, 'KT', 'g-d', 10); T(svg, 175, 84, 'FT', 'g-d', 10); T(svg, 175, 136, v.qnh, 'g-c', 11);
    T(svg, 100, 14, 'RESERVA', 'g-d', 10); T(svg, 100, 212, 'HDG ' + String(v.hdg).padStart(3, '0'), 'g-w', 14, 'middle', { 'font-weight': 700 });
    T(svg, 100, 236, 'bateria própria', 'g-d', 9);
  }

  // ======================= Montagem e interação =======================
  function drawAll() {
    if (!document.body.classList.contains('glass')) return;
    pfd($('g-pfd')); isi($('g-isi')); eicas($('g-eicas'), false); eicas($('g-eicas2'), true); syn($('g-syn'));
    drawND();
  }
  const drawND = () => document.body.classList.contains('glass') && nd($('g-nd'), $('g-nd-wx'));

  $('pfd-bezel').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    st.src = b.dataset.src; $('pfd-bezel').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); pfd($('g-pfd'));
  });
  $('nd-bezel').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.p) { st.ndPage = b.dataset.p; $('nd-bezel').querySelectorAll('[data-p]').forEach(x => x.classList.toggle('on', x === b)); }
    if (b.dataset.t) { st[b.dataset.t] = !st[b.dataset.t]; b.classList.toggle('on', st[b.dataset.t]); }
    if (b.dataset.r) st.ndRange = RANGES[Math.max(0, Math.min(RANGES.length - 1, RANGES.indexOf(st.ndRange) + +b.dataset.r))];
    drawND();
  });
  $('syn-bezel').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    st.syn = b.dataset.s; $('syn-bezel').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); syn($('g-syn'));
  });
  const tg = $('glass-toggle');
  tg.addEventListener('click', () => {
    const on = document.body.classList.toggle('glass');
    tg.setAttribute('aria-pressed', on); tg.textContent = on ? 'Cabine: glass' : 'Cabine: analógica';
    requestAnimationFrame(drawAll);
  });
  // Redesenha o ND quando o tamanho muda, ao trocar de aba e quando o tilt do radar muda.
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(drawND, 150); });
  document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => requestAnimationFrame(drawND)));
  ['wx-tilt', 'wx-gain'].forEach(id => $(id) && $(id).addEventListener('change', drawND));
  window.Glass = { st, drawAll };
})();
