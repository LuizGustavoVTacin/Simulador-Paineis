// Instrumentos analógicos em SVG. Cada fábrica recebe um contêiner e devolve { update(state, dt) }.
(function () {
  const { el, polar, arcPath, interp, range, text } = Painel.svg;
  const { clamp, mod, angDiff, smooth } = Painel.util;
  let uid = 0;

  // ---------- Peças comuns ----------

  function frame(container, size) {
    const wrap = document.createElement('div');
    wrap.className = 'instrument ' + (size || 'big');
    const svg = el('svg', { viewBox: '0 0 200 200' });
    wrap.appendChild(svg);
    container.appendChild(wrap);
    el('rect', { x: 1, y: 1, width: 198, height: 198, rx: 14, class: 'bezel-plate' }, svg);
    [[14, 14, 20], [186, 14, 70], [14, 186, 130], [186, 186, 160]].forEach(([x, y, a]) => {
      el('circle', { cx: x, cy: y, r: 5, class: 'screw' }, svg);
      el('line', { x1: x - 3.5, y1: y, x2: x + 3.5, y2: y, class: 'screw-slot',
        transform: `rotate(${a} ${x} ${y})` }, svg);
    });
    el('circle', { cx: 100, cy: 100, r: 95, class: 'bezel-ring' }, svg);
    el('circle', { cx: 100, cy: 100, r: 89, class: 'face' }, svg);
    return svg;
  }

  function tick(parent, a, r0, r1, w, cls) {
    const [x0, y0] = polar(100, 100, r0, a);
    const [x1, y1] = polar(100, 100, r1, a);
    el('line', { x1: x0, y1: y0, x2: x1, y2: y1, 'stroke-width': w, class: cls || 'tick' }, parent);
  }

  function needle(parent, type) {
    const g = el('g', {}, parent);
    if (type === 'short') {
      el('path', { d: 'M100 42 L106 56 L104.5 114 L95.5 114 L94 56 Z', class: 'needle-w' }, g);
    } else if (type === 'thin') {
      el('line', { x1: 100, y1: 112, x2: 100, y2: 22, class: 'needle-thin' }, g);
      el('path', { d: 'M100 12 L105 24 L95 24 Z', class: 'needle-w' }, g);
    } else if (type === 'second') {
      el('line', { x1: 100, y1: 118, x2: 100, y2: 16, class: 'needle-red' }, g);
    } else {
      el('path', { d: 'M100 17 L103.5 30 L103 114 L97 114 L96.5 30 Z', class: 'needle-w' }, g);
    }
    return g;
  }

  const hub = svg => el('circle', { cx: 100, cy: 100, r: 7, class: 'hub' }, svg);
  const rot = (g, a) => g.setAttribute('transform', `rotate(${a.toFixed(2)} 100 100)`);

  // ---------- Mostrador genérico de ponteiro ----------

  function dial(container, o) {
    const svg = frame(container, o.size);
    const map = v => interp(o.scale, v);
    (o.arcs || []).forEach(a => {
      el('path', { d: arcPath(100, 100, a.r || 83, map(a.from), map(a.to)), class: 'arc',
        stroke: a.color, 'stroke-width': a.w || 6 }, svg);
    });
    (o.minor || []).forEach(v => tick(svg, map(v), 87, 80, 1.2));
    (o.major || []).forEach(v => tick(svg, map(v), 87, 73, 2.6));
    (o.redlines || []).forEach(v => tick(svg, map(v), 89, 70, 4, 'tick-red'));
    (o.labels || []).forEach(([v, t]) => {
      const [x, y] = polar(100, 100, o.labelR || 60, map(v));
      text(svg, x, y, t, o.fs || 16, 'lbl');
    });
    if (o.title) text(svg, 100, o.titleY || 148, o.title, o.titleFs || 10, 'title');
    if (o.unit) text(svg, 100, o.unitY || 161, o.unit, 8, 'unit');
    const extra = o.extra ? o.extra(svg, map) : null;
    const n = needle(svg, o.needle);
    hub(svg);
    let cur;
    return {
      update(s, dt) {
        cur = smooth(cur, o.value(s), dt, o.k || 6);
        rot(n, map(cur));
        if (extra) extra.update(s, dt);
      },
    };
  }

  // Escala de motor padrão: de 7h30 a 4h30 (270°).
  const engScale = (min, max) => [[min, -135], [max, 135]];

  // ---------- Instrumentos de voo ----------

  function airspeed(container) {
    return dial(container, {
      scale: [[0, 0], [40, 12], [200, 200], [400, 345]],
      minor: range(40, 400, 10), major: range(40, 400, 20),
      labels: [40, 60, 80, 100, 120, 140, 160, 180, 200, 250, 300, 350, 400].map(v => [v, String(v)]),
      fs: 13, labelR: 62,
      arcs: [
        { from: 90, to: 200, color: '#f4f4f4', r: 76, w: 5 },
        { from: 120, to: 300, color: '#2fb344' },
        { from: 300, to: 340, color: '#e8b10e' },
      ],
      redlines: [340],
      title: 'VELOCIDADE', titleY: 128, unit: 'NÓS', unitY: 140,
      value: s => s.ias, k: 5,
      // Ponteiro "barber pole": velocidade máxima operacional, cai com a altitude (Mmo).
      extra(svg, map) {
        const g = el('g', {}, svg);
        el('line', { x1: 100, y1: 100, x2: 100, y2: 20, class: 'barber-base' }, g);
        el('line', { x1: 100, y1: 100, x2: 100, y2: 20, class: 'barber-stripe' }, g);
        let cur;
        return { update(s, dt) { cur = smooth(cur, Painel.sim.vmoAt(s.altitude), dt, 2); rot(g, map(cur)); } };
      },
    });
  }

  function attitude(container) {
    const svg = frame(container, 'big');
    const id = 'aiclip' + (uid++);
    const cp = el('clipPath', { id }, el('defs', {}, svg));
    el('circle', { cx: 100, cy: 100, r: 88 }, cp);
    const clip = el('g', { 'clip-path': `url(#${id})` }, svg);
    const PPD = 2.6; // pixels por grau de arfagem
    const horizon = el('g', {}, clip);
    el('rect', { x: -300, y: -700, width: 800, height: 800, class: 'sky' }, horizon);
    el('rect', { x: -300, y: 100, width: 800, height: 800, class: 'ground' }, horizon);
    el('line', { x1: -300, y1: 100, x2: 500, y2: 100, class: 'horizon-line' }, horizon);
    for (let p = -90; p <= 90; p += 5) {
      if (p === 0) continue;
      const y = 100 - p * PPD;
      const major = p % 10 === 0;
      const half = major ? 22 : 10;
      el('line', { x1: 100 - half, y1: y, x2: 100 + half, y2: y, class: major ? 'ladder' : 'ladder-minor' }, horizon);
      if (major) {
        text(horizon, 100 - half - 10, y, String(Math.abs(p)), 9, 'lbl-ai');
        text(horizon, 100 + half + 10, y, String(Math.abs(p)), 9, 'lbl-ai');
      }
    }
    // Ponteiro de inclinação (gira com o horizonte).
    const bank = el('g', {}, clip);
    el('path', { d: 'M100 24 L94.5 35 L105.5 35 Z', class: 'ai-pointer' }, bank);
    // Escala de inclinação fixa.
    [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60].forEach(a => {
      const long = Math.abs(a) === 30 || Math.abs(a) === 60;
      tick(svg, a, 88, long ? 76 : 81, long ? 2.6 : 1.8);
    });
    el('path', { d: 'M100 21 L94 11 L106 11 Z', class: 'ai-index' }, svg);
    // Símbolo da aeronave (fixo).
    el('path', { d: 'M46 100 L80 100 L88 108 M154 100 L120 100 L112 108', class: 'ai-symbol' }, svg);
    el('circle', { cx: 100, cy: 100, r: 3.5, class: 'ai-dot' }, svg);
    let pitch, roll;
    return {
      update(s, dt) {
        pitch = smooth(pitch, s.pitch, dt, 8);
        roll = smooth(roll, s.roll, dt, 8);
        horizon.setAttribute('transform', `rotate(${(-roll).toFixed(2)} 100 100) translate(0 ${(pitch * PPD).toFixed(2)})`);
        rot(bank, -roll);
      },
    };
  }

  function altimeter(container) {
    const svg = frame(container, 'big');
    for (let i = 0; i < 50; i++) tick(svg, i * 7.2, 87, i % 5 === 0 ? 73 : 80, i % 5 === 0 ? 2.6 : 1.2);
    for (let d = 0; d < 10; d++) {
      const [x, y] = polar(100, 100, 61, d * 36);
      text(svg, x, y, String(d), 19, 'lbl');
    }
    text(svg, 100, 68, 'ALTITUDE', 8, 'title');
    text(svg, 100, 78, 'PÉS', 7, 'unit');
    el('rect', { x: 74, y: 124, width: 52, height: 17, rx: 2, class: 'window' }, svg);
    const qnhTxt = text(svg, 100, 133, '1013 hPa', 10, 'drum');
    const n10k = needle(svg, 'thin');
    const n1k = needle(svg, 'short');
    const n100 = needle(svg, 'long');
    hub(svg);
    let cur;
    return {
      update(s, dt) {
        const indicated = s.altitude + (s.qnh - 1013.25) * 27; // ~27 pés por hPa
        cur = smooth(cur, indicated, dt, 6);
        rot(n100, mod(cur, 1000) / 1000 * 360);
        rot(n1k, mod(cur, 10000) / 10000 * 360);
        rot(n10k, mod(cur, 100000) / 100000 * 360);
        qnhTxt.textContent = `${Math.round(s.qnh)} hPa`;
      },
    };
  }

  function turnCoordinator(container) {
    const svg = frame(container, 'big');
    // Marcas de asa nivelada (270/90) e de curva padrão 3°/s (250/110).
    [270, 90, 250, 110].forEach(a => tick(svg, a, 87, 72, 4));
    let [x, y] = polar(100, 100, 66, 238); text(svg, x, y, 'E', 13, 'lbl');
    [x, y] = polar(100, 100, 66, 122); text(svg, x, y, 'D', 13, 'lbl');
    text(svg, 100, 50, 'COORDENADOR', 8, 'title');
    text(svg, 100, 60, 'DE CURVA', 8, 'title');
    text(svg, 100, 128, '2 MIN', 7, 'unit');
    // Inclinômetro (bola).
    el('path', { d: 'M62 142 Q100 182 138 142', class: 'tube' }, svg);
    el('line', { x1: 93, y1: 150, x2: 93, y2: 170, class: 'tube-mark' }, svg);
    el('line', { x1: 107, y1: 150, x2: 107, y2: 170, class: 'tube-mark' }, svg);
    const ball = el('circle', { cx: 100, cy: 162, r: 6.5, class: 'ball' }, svg);
    // Aeronave vista de trás (genérica).
    const plane = el('g', {}, svg);
    el('path', { d: 'M36 99 L164 99 L164 103 L36 103 Z', class: 'tc-plane' }, plane);
    el('path', { d: 'M86 88 L114 88 L114 91 L86 91 Z', class: 'tc-plane' }, plane);
    el('path', { d: 'M98.5 78 L101.5 78 L101.5 92 L98.5 92 Z', class: 'tc-plane' }, plane);
    el('circle', { cx: 100, cy: 101, r: 8, class: 'tc-plane' }, plane);
    let turn, slip;
    return {
      update(s, dt) {
        turn = smooth(turn, s.turnRate, dt, 4);
        slip = smooth(slip, s.slip, dt, 3);
        rot(plane, clamp(turn / 3 * 20, -35, 35));
        const t = (clamp(slip, -1, 1) + 1) / 2; // 0..1 ao longo do tubo
        ball.setAttribute('cx', (62 + 76 * t).toFixed(2));
        ball.setAttribute('cy', (142 + 80 * t * (1 - t)).toFixed(2));
      },
    };
  }

  function heading(container) {
    const svg = frame(container, 'big');
    const card = el('g', {}, svg);
    for (let a = 0; a < 360; a += 5) tick(card, a, 87, a % 10 === 0 ? 76 : 81, a % 10 === 0 ? 2 : 1.2);
    const names = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
    for (let a = 0; a < 360; a += 30) {
      const t = text(card, 100, 36, names[a] || String(a / 10), names[a] ? 18 : 14, names[a] ? 'lbl cardinal' : 'lbl');
      t.setAttribute('transform', `rotate(${a} 100 100)`);
    }
    [45, 135, 225, 315].forEach(a => {
      const g = el('g', { transform: `rotate(${a} 100 100)` }, svg);
      el('path', { d: 'M100 9 L96 3 L104 3 Z', class: 'tick-fill' }, g);
    });
    el('path', { d: 'M100 24 L95 8 L105 8 Z', class: 'lubber' }, svg);
    el('path', {
      d: 'M100 70 L103 78 L103 94 L130 105 L130 109 L103 104 L102 120 L111 126 L111 129 L100 127 L89 129 L89 126 L98 120 L97 104 L70 109 L70 105 L97 94 L97 78 Z',
      class: 'hdg-plane',
    }, svg);
    let cur;
    return {
      update(s, dt) {
        cur = cur === undefined ? s.heading : cur + angDiff(cur, s.heading) * Math.min(1, dt * 5);
        cur = mod(cur, 360);
        rot(card, -cur);
      },
    };
  }

  function vsi(container) {
    const pts = [[-6000, -260], [-2000, -210], [-1000, -180], [0, -90], [1000, 0], [2000, 30], [6000, 80]];
    const lbl = [[0, '0'], [500, '.5'], [1000, '1'], [1500, '1.5'], [2000, '2'], [4000, '4'], [6000, '6']];
    return dial(container, {
      scale: pts,
      minor: [...range(-2000, 2000, 100), ...range(-6000, -2500, 500), ...range(2500, 6000, 500)],
      major: [0, 500, 1000, 1500, 2000, 4000, 6000, -500, -1000, -1500, -2000, -4000, -6000],
      labels: [...lbl, ...lbl.filter(([v]) => v).map(([v, t]) => [-v, t])],
      fs: 14, labelR: 62,
      title: 'VELOC. VERTICAL', titleY: 122, titleFs: 8, unit: '×1000 PÉS/MIN', unitY: 133,
      value: s => s.vs, k: 1.5,
      extra(svg) {
        text(svg, 128, 72, 'SOBE', 7, 'unit');
        text(svg, 128, 150, 'DESCE', 7, 'unit');
        return null;
      },
    });
  }

  // ---------- Motor e sistemas ----------

  const n1 = c => dial(c, {
    size: 'small', scale: engScale(0, 110), minor: range(0, 110, 5), major: range(0, 110, 10),
    labels: [0, 20, 40, 60, 80, 100].map(v => [v, String(v / 10)]),
    arcs: [{ from: 20, to: 100, color: '#2fb344' }], redlines: [104],
    title: 'N1', titleFs: 13, unit: '% ×10', value: s => s.n1, k: 4,
  });

  const egt = c => dial(c, {
    size: 'small', scale: engScale(0, 1000), minor: range(0, 1000, 50), major: range(0, 1000, 100),
    labels: [0, 200, 400, 600, 800, 1000].map(v => [v, String(v / 100)]),
    arcs: [{ from: 300, to: 850, color: '#2fb344' }, { from: 850, to: 900, color: '#e8b10e' }], redlines: [900],
    title: 'EGT', titleFs: 13, unit: '°C ×100', value: s => s.egt, k: 3,
  });

  const fuelFlow = c => dial(c, {
    size: 'small', scale: engScale(0, 3000), minor: range(0, 3000, 100), major: range(0, 3000, 500),
    labels: [0, 1000, 2000, 3000].map(v => [v, String(v / 1000)]),
    title: 'FLUXO COMB.', unit: 'KG/H ×1000', value: s => s.fuelFlow, k: 3,
  });

  const oilPress = c => dial(c, {
    size: 'small', scale: engScale(0, 100), minor: range(0, 100, 5), major: range(0, 100, 10),
    labels: [0, 20, 40, 60, 80, 100].map(v => [v, String(v)]), fs: 14,
    arcs: [{ from: 15, to: 25, color: '#e8b10e' }, { from: 25, to: 90, color: '#2fb344' }], redlines: [15, 95],
    title: 'PRESSÃO ÓLEO', unit: 'PSI', value: s => s.oilPress, k: 3,
  });

  const oilTemp = c => dial(c, {
    size: 'small', scale: engScale(0, 160), minor: range(0, 160, 10), major: range(0, 160, 20),
    labels: [0, 40, 80, 120, 160].map(v => [v, String(v)]), fs: 14,
    arcs: [{ from: 50, to: 130, color: '#2fb344' }, { from: 130, to: 150, color: '#e8b10e' }], redlines: [150],
    title: 'TEMP. ÓLEO', unit: '°C', value: s => s.oilTemp, k: 2,
  });

  const fuelQty = c => dial(c, {
    size: 'small', scale: engScale(0, 6000), minor: range(0, 6000, 250), major: range(0, 6000, 1000),
    labels: range(0, 6000, 1000).map(v => [v, String(v / 1000)]),
    arcs: [{ from: 0, to: 500, color: '#e8b10e' }],
    title: 'COMBUSTÍVEL', unit: 'KG ×1000', value: s => s.fuelQty, k: 2,
  });

  const gMeter = c => dial(c, {
    size: 'small', scale: engScale(-2, 4), minor: range(-2, 4, 0.25), major: range(-2, 4, 1),
    labels: range(-2, 4, 1).map(v => [v, String(v)]),
    arcs: [{ from: -1, to: 2.5, color: '#2fb344' }], redlines: [-1, 2.5],
    title: 'FATOR DE CARGA', titleFs: 9, unit: 'G', value: s => s.gLoad, k: 5,
  });

  const flaps = c => dial(c, {
    size: 'small', scale: [[0, -110], [30, 110]], minor: range(0, 30, 5), major: range(0, 30, 10),
    labels: [[0, 'UP'], [10, '10'], [20, '20'], [30, '30']], fs: 14,
    title: 'FLAPS', titleFs: 13, unit: 'GRAUS', value: s => s.flaps, k: 6,
  });

  function clock(container) {
    const svg = frame(container, 'small');
    for (let i = 0; i < 60; i++) tick(svg, i * 6, 87, i % 5 === 0 ? 74 : 81, i % 5 === 0 ? 2.6 : 1.2);
    for (let h = 1; h <= 12; h++) {
      const [x, y] = polar(100, 100, 62, h * 30);
      text(svg, x, y, String(h), 15, 'lbl');
    }
    text(svg, 100, 135, 'RELÓGIO', 9, 'title');
    const nh = needle(svg, 'short'), nm = needle(svg, 'long'), ns = needle(svg, 'second');
    hub(svg);
    return {
      update() {
        const d = new Date();
        const sec = d.getSeconds() + d.getMilliseconds() / 1000;
        const min = d.getMinutes() + sec / 60;
        rot(ns, sec * 6);
        rot(nm, min * 6);
        rot(nh, ((d.getHours() % 12) + min / 60) * 30);
      },
    };
  }

  Painel.gauges = {
    airspeed, attitude, altimeter, turnCoordinator, heading, vsi,
    n1, egt, fuelFlow, oilPress, oilTemp, fuelQty, gMeter, flaps, clock,
  };
})();
