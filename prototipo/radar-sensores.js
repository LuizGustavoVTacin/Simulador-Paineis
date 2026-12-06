// Aba "Radar e sensores": radar meteorológico simulado (dados de exemplo) e figuras dos sensores.
// O radar é didático, não fiel: o feixe tem largura e inclinação (tilt), sobe com a curvatura da Terra,
// atravessa células de chuva (refletividade em dBZ), perde intensidade acima da isoterma de 0 °C,
// é atenuado atrás de células fortes ("sombra") e gera eco de solo quando toca o terreno.
(function () {
  const NM_FT = 6076.12;
  const R_EFF = (4 / 3) * 20.9e6;            // raio efetivo da Terra para propagação de rádio (ft)
  const BEAM = 3.5;                          // largura do feixe (graus)
  const FREEZE = 15000;                      // isoterma de 0 °C (ft), típica de clima quente
  const RANGES = [10, 20, 40, 80, 160, 320];
  const alt = (typeof V !== 'undefined' && V.alt) || 2000;   // altitude da "fotografia" do protótipo

  // Células de exemplo no referencial da aeronave: x = NM à direita, y = NM à frente.
  const CELLS = [
    { x: 8, y: 26, r: 4.5, dbz: 57, top: 42000 },   // célula forte à direita do nariz
    { x: 13, y: 39, r: 5, dbz: 49, top: 36000 },    // atrás dela: aparece "apagada" pela atenuação
    { x: -22, y: 52, r: 6, dbz: 42, top: 30000 },   // linha de instabilidade à esquerda
    { x: -12, y: 58, r: 6, dbz: 46, top: 33000 },
    { x: -3, y: 63, r: 5.5, dbz: 40, top: 29000 },
    { x: -16, y: 17, r: 9, dbz: 29, top: 17000 },   // chuva fraca e rasa
    { x: 34, y: 118, r: 9, dbz: 53, top: 45000 },
    { x: -70, y: 210, r: 14, dbz: 47, top: 40000 },
    { x: 60, y: 260, r: 16, dbz: 44, top: 38000 },
  ];
  const isWater = (x, y) => y > 72 + 0.25 * x;     // litoral à frente (~70 NM)

  function weatherDbz(x, y, h) {
    let best = -99;
    for (const c of CELLS) {
      const d = Math.hypot(x - c.x, y - c.y);
      if (d > c.r || h > c.top) continue;
      let z = c.dbz - 25 * (d / c.r) ** 2;
      if (h > FREEZE) z -= 12 + 12 * (h - FREEZE) / (c.top - FREEZE);   // gelo reflete muito menos que água
      if (z > best) best = z;
    }
    return best;
  }

  // ---------- Estado e controles ----------
  const st = window.RadarSim = { mode: 'WX', range: 40, tilt: 2, gain: 0, profAz: 17 };
  const W5 = [0.25, 0.6, 1, 0.6, 0.25], WSUM = 2.7;   // diagrama da antena: bordas do feixe pesam menos
  Object.assign(st, { scan: o => scan(o), WX_COL: v => WX_COL(v) });   // usado pelo ND do glass cockpit
  const $ = id => document.getElementById(id);
  const imgC = $('wx-img'), ovlC = $('wx-ovl'), profC = $('wx-prof');
  if (!imgC) return;
  const off = document.createElement('canvas');
  let geo = null, sweep = -60, dir = 1, last = performance.now(), dirty = true, fresh = true;

  document.querySelectorAll('#wx-mode .btn').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#wx-mode .btn').forEach(x => x.classList.toggle('on', x === b));
    st.mode = b.dataset.v; dirty = true;
  }));
  const setRange = d => { const i = Math.max(0, Math.min(RANGES.length - 1, RANGES.indexOf(st.range) + d)); st.range = RANGES[i]; $('wx-rng').textContent = st.range; dirty = true; };
  $('wx-rng-dn').addEventListener('click', () => setRange(-1));
  $('wx-rng-up').addEventListener('click', () => setRange(1));
  const fmt = v => (v > 0 ? '+' : '') + v.toFixed(1).replace('.', ',');
  $('wx-tilt').addEventListener('input', e => { st.tilt = +e.target.value; $('wx-tilt-v').textContent = fmt(st.tilt) + '° ' + (st.tilt > 0 ? '↑' : st.tilt < 0 ? '↓' : ''); dirty = true; });
  $('wx-gain').addEventListener('input', e => { st.gain = +e.target.value; $('wx-gain-v').textContent = st.gain === 0 ? 'CAL' : fmt(st.gain) + ' dB'; dirty = true; });

  // ---------- Física do feixe ----------
  function beamAt(rNm, tilt) {
    const r = rNm * NM_FT;
    return { hc: alt + r * Math.sin(tilt * Math.PI / 180) + r * r / (2 * R_EFF), hw: r * Math.tan(BEAM / 2 * Math.PI / 180) };
  }

  // Varre o setor e devolve dBZ "medido" por azimute × célula de alcance.
  function scan(o = st) {
    const N = 150, out = [], dr = o.range / N;
    const turb = o.mode === 'TURB', map = o.mode === 'MAP';
    const maxR = turb ? Math.min(o.range, 40) : o.range;
    for (let az = -60; az <= 60; az++) {
      const s = Math.sin(az * Math.PI / 180), c = Math.cos(az * Math.PI / 180);
      const row = new Float32Array(N).fill(-99), tb = new Uint8Array(N);
      let att = 0;
      for (let i = 0; i < N; i++) {
        const r = (i + 0.5) * dr;
        if (r > maxR) break;
        const x = r * s, y = r * c, { hc, hw } = beamAt(r, o.tilt);
        let zsum = 0, wmax = -99;
        for (let k = -2; k <= 2; k++) {
          const h = hc + k / 2 * hw, wk = W5[k + 2];
          if (h < 0) zsum += wk * Math.pow(10, (isWater(x, y) ? (map ? 5 : 10) : (map ? 44 : 40)) / 10);
          else { const w = weatherDbz(x, y, h); if (w > -99) { zsum += wk * Math.pow(10, w / 10); wmax = Math.max(wmax, w); } }
        }
        const meas = zsum > 0 ? 10 * Math.log10(zsum / WSUM) : -99;
        row[i] = meas - att + o.gain + (map ? 6 : 0);
        if (wmax > 30) att += (wmax - 30) * 0.12 * dr;                 // atenuação em ida e volta
        if (turb && wmax >= 47 && r <= 40) tb[i] = 1;                  // núcleos fortes = turbulência provável
      }
      out.push({ az, row, tb });
    }
    return { out, dr };
  }

  const WX_COL = v => v >= 50 ? '#e020e0' : v >= 40 ? '#e02020' : v >= 30 ? '#e8e020' : v >= 20 ? '#1fbf3a' : null;
  const MAP_COL = v => v >= 45 ? '#e020e0' : v >= 35 ? '#e8e020' : v >= 25 ? '#2fb7d6' : v >= 15 ? '#1d6f8c' : null;

  // ---------- Desenho ----------
  function sizeCanvas(c) {
    const r = c.getBoundingClientRect(), d = devicePixelRatio || 1;
    c.width = Math.max(1, Math.round(r.width * d)); c.height = Math.max(1, Math.round(r.height * d));
    return c.getContext('2d');
  }
  function layout() {
    sizeCanvas(imgC); sizeCanvas(ovlC); off.width = imgC.width; off.height = imgC.height;
    const W = imgC.width, H = imgC.height, pad = 0.06 * H;
    const R = Math.min(H - 2 * pad, (W / 2 - pad) / Math.sin(Math.PI / 3));
    geo = { cx: W / 2, cy: H - pad, R, d: devicePixelRatio || 1 };
    imgC.getContext('2d').clearRect(0, 0, W, H);
    dirty = true; fresh = true;   // após redimensionar, mostra a imagem inteira de uma vez
  }
  const scr = a => (a - 90) * Math.PI / 180;   // azimute (0 = nariz) → ângulo do canvas

  function renderOff() {
    const g = off.getContext('2d'), { cx, cy, R } = geo;
    g.clearRect(0, 0, off.width, off.height);
    if (st.mode === 'STBY') return;
    if (st.mode === 'TEST') {
      ['#1fbf3a', '#e8e020', '#e02020', '#e020e0'].forEach((col, i) => {
        g.beginPath(); g.arc(cx, cy, R * (i + 1) / 4.4, scr(-60), scr(60)); g.arc(cx, cy, R * (i + 0.4) / 4.4, scr(60), scr(-60), true);
        g.fillStyle = col; g.fill();
      });
      return;
    }
    const { out, dr } = scan(), k = R / st.range, col = st.mode === 'MAP' ? MAP_COL : WX_COL;
    for (const { az, row, tb } of out) {
      const a0 = scr(az - 0.5), a1 = scr(az + 0.5);
      for (let i = 0; i < row.length; i++) {
        const c = tb[i] ? '#ff40ff' : col(row[i]);
        if (!c) continue;
        g.beginPath(); g.arc(cx, cy, i * dr * k, a0, a1); g.arc(cx, cy, (i + 1) * dr * k, a1, a0, true);
        g.fillStyle = c; g.fill();
      }
    }
  }

  function revealWedge(from, to) {
    const g = imgC.getContext('2d'), { cx, cy, R } = geo;
    const a0 = Math.min(from, to) - 0.6, a1 = Math.max(from, to) + 0.6;
    g.save(); g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, R + 2, scr(a0), scr(a1)); g.closePath(); g.clip();
    g.clearRect(0, 0, imgC.width, imgC.height); g.drawImage(off, 0, 0); g.restore();
  }

  function drawOverlay() {
    const g = ovlC.getContext('2d'), { cx, cy, R, d } = geo;
    g.clearRect(0, 0, ovlC.width, ovlC.height);
    g.strokeStyle = '#3f8f5a'; g.fillStyle = '#7fd69a'; g.lineWidth = 1 * d;
    g.font = `${Math.round(11 * d)}px Consolas, monospace`; g.textAlign = 'left';
    for (let i = 1; i <= 4; i++) {
      g.beginPath(); g.arc(cx, cy, R * i / 4, scr(-60), scr(60)); g.stroke();
      const v = st.range * i / 4;
      g.fillText(v % 1 ? v.toFixed(1) : String(v), cx + 4 * d, cy - R * i / 4 + 12 * d);
    }
    for (const a of [-60, -30, 0, 30, 60]) {
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R * Math.cos(scr(a)), cy + R * Math.sin(scr(a)));
      g.setLineDash(a ? [4 * d, 6 * d] : []); g.stroke(); g.setLineDash([]);
    }
    g.strokeStyle = 'rgba(255,177,43,.6)'; g.setLineDash([2 * d, 4 * d]);   // azimute da vista lateral
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R * Math.cos(scr(st.profAz)), cy + R * Math.sin(scr(st.profAz))); g.stroke(); g.setLineDash([]);
    if (st.mode !== 'STBY') {   // linha de varredura
      g.strokeStyle = 'rgba(160,255,190,.55)'; g.lineWidth = 2 * d;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R * Math.cos(scr(sweep)), cy + R * Math.sin(scr(sweep))); g.stroke();
    }
    g.fillStyle = '#ffb12b';      // símbolo da aeronave
    g.beginPath(); g.moveTo(cx, cy - 12 * d); g.lineTo(cx - 7 * d, cy + 4 * d); g.lineTo(cx + 7 * d, cy + 4 * d); g.closePath(); g.fill();
    g.font = `bold ${Math.round(14 * d)}px Consolas, monospace`; g.fillStyle = '#7fd69a';
    g.fillText(st.mode === 'STBY' ? 'STBY' : st.mode, 10 * d, 20 * d);
    g.textAlign = 'right'; g.fillText(st.range + ' NM', ovlC.width - 10 * d, 20 * d);
    g.font = `${Math.round(12 * d)}px Consolas, monospace`;
    g.fillText('TILT ' + fmt(st.tilt) + '°', ovlC.width - 10 * d, ovlC.height - 26 * d);
    g.fillText('GANHO ' + (st.gain ? fmt(st.gain) + ' dB' : 'CAL'), ovlC.width - 10 * d, ovlC.height - 10 * d);
    g.textAlign = 'left'; g.fillStyle = '#ffb12b';
    g.fillText('DADOS DE EXEMPLO', 10 * d, ovlC.height - 10 * d);
  }

  // Vista lateral ao longo do nariz: a "verdade" das células e o cone do feixe.
  function drawProfile() {
    const g = sizeCanvas(profC), W = profC.width, H = profC.height, d = devicePixelRatio || 1;
    const top = 50000, padL = 46 * d, padB = 16 * d, pw = W - padL - 6 * d, ph = H - padB - 6 * d;
    const X = r => padL + r / st.range * pw, Y = h => 6 * d + ph * (1 - h / top);
    g.clearRect(0, 0, W, H);
    const PS = Math.sin(st.profAz * Math.PI / 180), PC = Math.cos(st.profAz * Math.PI / 180);
    const cols = Math.min(240, Math.round(pw / (2 * d))), rows = 50;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const r = (i + 0.5) / cols * st.range, h = (j + 0.5) / rows * top, v = weatherDbz(r * PS, r * PC, h), c = WX_COL(v);
      if (c) { g.fillStyle = c; g.globalAlpha = 0.75; g.fillRect(X(i / cols * st.range), Y((j + 1) / rows * top), pw / cols + 1, ph / rows + 1); }
    }
    g.globalAlpha = 1;
    for (let i = 0; i < cols; i++) {          // terreno / mar
      const r = i / cols * st.range;
      g.fillStyle = isWater(r * PS, r * PC) ? '#1d4e7a' : '#5a3d22';
      g.fillRect(X(r), Y(0) - 3 * d, pw / cols + 1, 3 * d);
    }
    g.strokeStyle = '#4cc8f0'; g.setLineDash([5 * d, 4 * d]); g.lineWidth = 1 * d;
    g.beginPath(); g.moveTo(padL, Y(FREEZE)); g.lineTo(W, Y(FREEZE)); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(160,255,190,.18)'; g.strokeStyle = 'rgba(160,255,190,.7)';
    g.beginPath();                            // cone do feixe
    for (let i = 0; i <= 60; i++) { const r = i / 60 * st.range, b = beamAt(r, st.tilt); g.lineTo(X(r), Y(Math.max(-2000, b.hc + b.hw))); }
    for (let i = 60; i >= 0; i--) { const r = i / 60 * st.range, b = beamAt(r, st.tilt); g.lineTo(X(r), Y(Math.max(-2000, b.hc - b.hw))); }
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#ffb12b'; g.beginPath(); g.arc(X(0), Y(alt), 4 * d, 0, 7); g.fill();
    g.fillStyle = '#9aa0a6'; g.font = `${Math.round(10 * d)}px Arial`; g.textAlign = 'right';
    for (const h of [0, 10000, 20000, 30000, 40000]) g.fillText(h / 1000 + 'k ft', padL - 4 * d, Y(h) + 3 * d);
    g.textAlign = 'left'; g.fillStyle = '#4cc8f0'; g.fillText('0 °C', padL + 4 * d, Y(FREEZE) - 4 * d);
    g.fillStyle = '#9aa0a6'; const azTxt = st.profAz === 0 ? 'NO NARIZ' : `NO AZIMUTE ${Math.abs(st.profAz)}° ${st.profAz > 0 ? 'À DIREITA' : 'À ESQUERDA'}`;
    g.fillText(`VISTA LATERAL ${azTxt} (verdade) · cone = feixe do radar · clique no radar para mudar`, padL + 50 * d, 16 * d);
    g.textAlign = 'right'; g.fillText(st.range + ' NM', W - 6 * d, H - 3 * d);
  }

  function frame(t) {
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    if (document.getElementById('tab-sensores').classList.contains('active')) {
      if (!geo || imgC.width !== Math.round(imgC.getBoundingClientRect().width * (devicePixelRatio || 1))) layout();
      if (dirty) { renderOff(); drawProfile(); dirty = false; }
      if (fresh) { imgC.getContext('2d').drawImage(off, 0, 0); fresh = false; }
      const prev = sweep;
      sweep += dir * 30 * dt;                 // 30°/s: ~4 s por varredura
      if (sweep > 60) { sweep = 60; dir = -1; } else if (sweep < -60) { sweep = -60; dir = 1; }
      revealWedge(prev, sweep);
      drawOverlay();
    }
    requestAnimationFrame(frame);
  }
  ovlC.addEventListener('click', ev => {
    if (!geo) return;
    const b = ovlC.getBoundingClientRect(), d = geo.d;
    const x = (ev.clientX - b.left) * d - geo.cx, y = geo.cy - (ev.clientY - b.top) * d;
    if (y <= 0) return;
    st.profAz = Math.max(-60, Math.min(60, Math.round(Math.atan2(x, y) * 180 / Math.PI)));
    drawProfile();
  });
  addEventListener('resize', () => { geo = null; });
  requestAnimationFrame(frame);

  // ---------- Figuras estáticas dos sensores ----------
  const NS = 'http://www.w3.org/2000/svg';
  const mk = (p, tag, a, txt) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; p.appendChild(e); return e; };
  const pol = (cx, cy, r, deg) => [cx + r * Math.sin(deg * Math.PI / 180), cy - r * Math.cos(deg * Math.PI / 180)];

  // Céu do GPS: centro = zênite, anel externo = horizonte.
  const sky = $('gps-sky');
  if (sky) {
    [45, 30, 15].forEach(r => mk(sky, 'circle', { cx: 50, cy: 50, r, class: 'sk-ring' }));
    mk(sky, 'text', { x: 50, y: 4, 'text-anchor': 'middle', class: 'sk-lbl' }, 'N');
    [[3, 40, 62, 1], [7, 115, 35, 1], [11, 200, 70, 1], [14, 260, 20, 1], [17, 300, 48, 1], [19, 5, 15, 1], [22, 150, 12, 0], [28, 75, 80, 1], [30, 230, 40, 1]]
      .forEach(([prn, az, el, used]) => {
        const [x, y] = pol(50, 50, 45 * (1 - el / 90), az);
        mk(sky, 'circle', { cx: x, cy: y, r: 4.5, class: used ? 'sat' : 'sat-x' });
        mk(sky, 'text', { x, y: y + 1.6, 'text-anchor': 'middle', class: 'sat-t' }, prn);
      });
  }
  // Marcação do TACAN (norte para cima).
  const tb = $('tacan-brg');
  if (tb) {
    mk(tb, 'circle', { cx: 50, cy: 50, r: 42, class: 'sk-ring' });
    for (let a = 0; a < 360; a += 30) { const [x1, y1] = pol(50, 50, 38, a), [x2, y2] = pol(50, 50, 42, a); mk(tb, 'line', { x1, y1, x2, y2, class: 'ln' }); }
    mk(tb, 'text', { x: 50, y: 15, 'text-anchor': 'middle', class: 'sk-lbl' }, 'N');
    const [x, y] = pol(50, 50, 34, 140);
    mk(tb, 'line', { x1: 50, y1: 50, x2: x, y2: y, stroke: '#ffb12b', 'stroke-width': 2.5 });
    mk(tb, 'circle', { cx: x, cy: y, r: 4, class: 'st' });
    mk(tb, 'circle', { cx: 50, cy: 50, r: 2.5, class: 'ac' });
  }
  // VOR/DME: estação, radial 320° e arco de 18,6 NM (largura do erro angular exagerada para visualização).
  const vd = $('vordme-fig');
  if (vd) {
    const S = [66, 66], R = 40;
    const arc = (a0, a1) => { const [x0, y0] = pol(...S, R, a0), [x1, y1] = pol(...S, R, a1); return `M${x0} ${y0} A${R} ${R} 0 0 1 ${x1} ${y1}`; };
    mk(vd, 'path', { d: arc(295, 345), class: 'ln2' });
    [317, 323].forEach(a => { const [x, y] = pol(...S, R + 8, a); mk(vd, 'line', { x1: S[0], y1: S[1], x2: x, y2: y, class: 'ln', opacity: .5 }); });
    const [ax, ay] = pol(...S, R, 320);
    mk(vd, 'line', { x1: S[0], y1: S[1], x2: ax, y2: ay, class: 'ln', 'stroke-width': 1.6 });
    mk(vd, 'circle', { cx: S[0], cy: S[1], r: 4, class: 'st' });
    mk(vd, 'circle', { cx: ax, cy: ay, r: 3, class: 'ac' });
    mk(vd, 'text', { x: S[0] + 6, y: S[1] + 12, class: 'sk-lbl' }, 'VRD');
    mk(vd, 'text', { x: 50, y: 7, 'text-anchor': 'middle', class: 'sk-lbl' }, 'N ↑');
  }
  // DME/DME: aeronave no centro, três estações e seus círculos de distância.
  const dd = $('dmedme-fig');
  if (dd) {
    const A = [50, 50], k = 1.25;
    [['VRD', 140, 18.6], ['PQS', 224, 24.3], ['LMT', 20, 31.0]].forEach(([id, brg, dist]) => {
      const [x, y] = pol(...A, dist * k, brg);
      mk(dd, 'circle', { cx: x, cy: y, r: dist * k, class: 'ln2', opacity: .8 });
      mk(dd, 'line', { x1: A[0], y1: A[1], x2: x, y2: y, class: 'ln', opacity: .6 });
      mk(dd, 'circle', { cx: x, cy: y, r: 3.5, class: 'st' });
      mk(dd, 'text', { x: x + 5, y: y + 2, class: 'sk-lbl' }, id);
    });
    mk(dd, 'circle', { cx: A[0], cy: A[1], r: 3, class: 'ac' });
  }
})();
