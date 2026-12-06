// Radar meteorológico (aba "Radar e sensores"): enxerga o tempo "verdade" (tempo.js) a partir da posição,
// altitude e rumo verdadeiro da aeronave. Didático, não fiel: o feixe tem largura e inclinação (tilt), sobe com a
// curvatura da Terra, atravessa as células de chuva (refletividade em dBZ), perde intensidade acima da isoterma de
// 0 °C, é atenuado atrás de células fortes ("sombra") e gera eco de solo quando toca o terreno (mar reflete pouco).
// A imagem é refeita a cada varredura (≈ 4 s), então acompanha o movimento da aeronave.
(function () {
  const sim = Painel.sim, tempo = Painel.tempo;
  const NM_FT = 6076.12, D2R = Math.PI / 180;
  const R_EFF = (4 / 3) * 20.9e6;            // raio efetivo da Terra para propagação de rádio (ft)
  const BEAM = 3.5;                          // largura do feixe (graus)
  const RANGES = [10, 20, 40, 80, 160, 320];
  const W5 = [0.25, 0.6, 1, 0.6, 0.25], WSUM = 2.7; // diagrama da antena: bordas do feixe pesam menos

  const st = { mode: 'WX', range: 40, tilt: 2, gain: 0, profAz: 0 };

  // Converte um ponto no referencial da aeronave (x = NM à direita, y = NM à frente) em latitude/longitude.
  function pontoGeo(s, x, y) {
    const h = (s.heading + s.varMag) * D2R, e = y * Math.sin(h) + x * Math.cos(h), n = y * Math.cos(h) - x * Math.sin(h);
    const lat = s.lat + n / 60;
    return [lat, s.lon + e / 60 / Math.max(0.2, Math.cos(lat * D2R))];
  }

  function beamAt(s, rNm, tilt) {
    const r = rNm * NM_FT;
    return { hc: s.altitude + r * Math.sin(tilt * D2R) + r * r / (2 * R_EFF), hw: r * Math.tan(BEAM / 2 * D2R) };
  }

  // Varre o setor de ±60° e devolve o dBZ "medido" por azimute × célula de alcance.
  function scan(s = sim.state, o = st) {
    const N = 150, out = [], dr = o.range / N;
    const turb = o.mode === 'TURB', map = o.mode === 'MAP';
    const maxR = turb ? Math.min(o.range, 40) : o.range;
    for (let az = -60; az <= 60; az++) {
      const sa = Math.sin(az * D2R), ca = Math.cos(az * D2R);
      const row = new Float32Array(N).fill(-99), tb = new Uint8Array(N);
      let att = 0;
      for (let i = 0; i < N; i++) {
        const r = (i + 0.5) * dr;
        if (r > maxR) break;
        const [lat, lon] = pontoGeo(s, r * sa, r * ca), { hc, hw } = beamAt(s, r, o.tilt);
        const solo = tempo.relevo(lat, lon), mar = tempo.agua(lat, lon);
        let zsum = 0, wmax = -99;
        for (let k = -2; k <= 2; k++) {
          const h = hc + k / 2 * hw, wk = W5[k + 2];
          if (h < solo) zsum += wk * Math.pow(10, (mar ? (map ? 5 : 10) : (map ? 44 : 40)) / 10);
          else { const w = tempo.dbz(lat, lon, h); if (w > -99) { zsum += wk * Math.pow(10, w / 10); wmax = Math.max(wmax, w); } }
        }
        const meas = zsum > 0 ? 10 * Math.log10(zsum / WSUM) : -99;
        row[i] = meas - att + o.gain + (map ? 6 : 0);
        if (wmax > 30) att += (wmax - 30) * 0.12 * dr;              // atenuação em ida e volta
        if (turb && wmax >= 47 && r <= 40) tb[i] = 1;               // núcleos fortes = turbulência provável
      }
      out.push({ az, row, tb });
    }
    return { out, dr };
  }

  const WX_COL = v => v >= 50 ? '#e020e0' : v >= 40 ? '#e02020' : v >= 30 ? '#e8e020' : v >= 20 ? '#1fbf3a' : null;
  const MAP_COL = v => v >= 45 ? '#e020e0' : v >= 35 ? '#e8e020' : v >= 25 ? '#2fb7d6' : v >= 15 ? '#1d6f8c' : null;

  Painel.radar = { st, scan, WX_COL, MAP_COL, pontoGeo };

  // ---------- Tela ----------
  if (typeof document === 'undefined') return; // testes no Node: só o cálculo
  const $ = id => document.getElementById(id);
  const imgC = $('wx-img'), ovlC = $('wx-ovl'), profC = $('wx-prof');
  if (!imgC) return;
  const off = document.createElement('canvas');
  let geo = null, sweep = -60, dir = 1, dirty = true, fresh = true;

  document.querySelectorAll('#wx-mode .btn').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#wx-mode .btn').forEach(x => x.classList.toggle('on', x === b));
    st.mode = b.dataset.v; dirty = true; fresh = true;
  }));
  const setRange = d => { const i = Math.max(0, Math.min(RANGES.length - 1, RANGES.indexOf(st.range) + d)); st.range = RANGES[i]; $('wx-rng').textContent = st.range; dirty = true; fresh = true; };
  $('wx-rng-dn').addEventListener('click', () => setRange(-1));
  $('wx-rng-up').addEventListener('click', () => setRange(1));
  const fmt = v => (v > 0 ? '+' : '') + v.toFixed(1).replace('.', ',');
  $('wx-tilt').addEventListener('input', e => { st.tilt = +e.target.value; $('wx-tilt-v').textContent = fmt(st.tilt) + '° ' + (st.tilt > 0 ? '↑' : st.tilt < 0 ? '↓' : ''); dirty = true; });
  $('wx-gain').addEventListener('input', e => { st.gain = +e.target.value; $('wx-gain-v').textContent = st.gain === 0 ? 'CAL' : fmt(st.gain) + ' dB'; dirty = true; });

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
    dirty = true; fresh = true;
  }
  const scr = a => (a - 90) * D2R; // azimute (0 = nariz) → ângulo do canvas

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

  function drawOverlay(s) {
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
    g.strokeStyle = 'rgba(255,177,43,.6)'; g.setLineDash([2 * d, 4 * d]); // azimute da vista lateral
    g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R * Math.cos(scr(st.profAz)), cy + R * Math.sin(scr(st.profAz))); g.stroke(); g.setLineDash([]);
    if (st.mode !== 'STBY') {
      g.strokeStyle = 'rgba(160,255,190,.55)'; g.lineWidth = 2 * d;
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + R * Math.cos(scr(sweep)), cy + R * Math.sin(scr(sweep))); g.stroke();
    }
    g.fillStyle = '#ffb12b';
    g.beginPath(); g.moveTo(cx, cy - 12 * d); g.lineTo(cx - 7 * d, cy + 4 * d); g.lineTo(cx + 7 * d, cy + 4 * d); g.closePath(); g.fill();
    g.font = `bold ${Math.round(14 * d)}px Consolas, monospace`; g.fillStyle = '#7fd69a';
    g.fillText(st.mode, 10 * d, 20 * d);
    g.textAlign = 'right'; g.fillText(st.range + ' NM', ovlC.width - 10 * d, 20 * d);
    g.font = `${Math.round(12 * d)}px Consolas, monospace`;
    g.fillText('TILT ' + fmt(st.tilt) + '°', ovlC.width - 10 * d, ovlC.height - 26 * d);
    g.fillText('GANHO ' + (st.gain ? fmt(st.gain) + ' dB' : 'CAL'), ovlC.width - 10 * d, ovlC.height - 10 * d);
    g.textAlign = 'left'; g.fillStyle = '#ffb12b';
    g.fillText(`RUMO ${String(Math.round(s.ind ? s.ind.hdg : s.heading) || 360).padStart(3, '0')}  ALT ${Math.round(s.altitude / 100) * 100} FT`, 10 * d, ovlC.height - 10 * d);
  }

  // Vista lateral num azimuto: a "verdade" das células, o relevo e o cone do feixe.
  function drawProfile(s) {
    const g = sizeCanvas(profC), W = profC.width, H = profC.height, d = devicePixelRatio || 1;
    const top = 50000, padL = 46 * d, padB = 16 * d, pw = W - padL - 6 * d, ph = H - padB - 6 * d;
    const X = r => padL + r / st.range * pw, Y = h => 6 * d + ph * (1 - h / top);
    g.clearRect(0, 0, W, H);
    const PS = Math.sin(st.profAz * D2R), PC = Math.cos(st.profAz * D2R), frz = tempo.isoterma0();
    const cols = Math.min(240, Math.round(pw / (2 * d))), rows = 50;
    for (let i = 0; i < cols; i++) {
      const r = (i + 0.5) / cols * st.range, [lat, lon] = pontoGeo(s, r * PS, r * PC);
      for (let j = 0; j < rows; j++) {
        const h = (j + 0.5) / rows * top, c = WX_COL(tempo.dbz(lat, lon, h));
        if (c) { g.fillStyle = c; g.globalAlpha = 0.75; g.fillRect(X(i / cols * st.range), Y((j + 1) / rows * top), pw / cols + 1, ph / rows + 1); }
      }
      g.globalAlpha = 1;
      const solo = tempo.relevo(lat, lon);
      g.fillStyle = tempo.agua(lat, lon) ? '#1d4e7a' : '#5a3d22';
      g.fillRect(X(i / cols * st.range), Y(solo) - 2 * d, pw / cols + 1, Y(0) - Y(solo) + 3 * d);
    }
    g.strokeStyle = '#4cc8f0'; g.setLineDash([5 * d, 4 * d]); g.lineWidth = 1 * d;
    g.beginPath(); g.moveTo(padL, Y(frz)); g.lineTo(W, Y(frz)); g.stroke(); g.setLineDash([]);
    g.fillStyle = 'rgba(160,255,190,.18)'; g.strokeStyle = 'rgba(160,255,190,.7)';
    g.beginPath();
    for (let i = 0; i <= 60; i++) { const r = i / 60 * st.range, b = beamAt(s, r, st.tilt); g.lineTo(X(r), Y(Math.max(-2000, b.hc + b.hw))); }
    for (let i = 60; i >= 0; i--) { const r = i / 60 * st.range, b = beamAt(s, r, st.tilt); g.lineTo(X(r), Y(Math.max(-2000, b.hc - b.hw))); }
    g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#ffb12b'; g.beginPath(); g.arc(X(0), Y(s.altitude), 4 * d, 0, 7); g.fill();
    g.fillStyle = '#9aa0a6'; g.font = `${Math.round(10 * d)}px Arial`; g.textAlign = 'right';
    for (const h of [0, 10000, 20000, 30000, 40000]) g.fillText(h / 1000 + 'k ft', padL - 4 * d, Y(h) + 3 * d);
    g.textAlign = 'left'; g.fillStyle = '#4cc8f0'; g.fillText('0 °C', padL + 4 * d, Y(frz) - 4 * d);
    g.fillStyle = '#9aa0a6';
    const azTxt = st.profAz === 0 ? 'NO NARIZ' : `NO AZIMUTE ${Math.abs(st.profAz)}° ${st.profAz > 0 ? 'À DIREITA' : 'À ESQUERDA'}`;
    g.fillText(`VISTA LATERAL ${azTxt} (verdade) · cone = feixe do radar · clique no radar para mudar`, padL + 50 * d, 16 * d);
    g.textAlign = 'right'; g.fillText(st.range + ' NM', W - 6 * d, H - 3 * d);
  }

  // Chamado pelo laço principal só com a aba visível.
  let tPerfil = 0;
  function update(dt) {
    const s = sim.state;
    if (!geo || imgC.width !== Math.round(imgC.getBoundingClientRect().width * (devicePixelRatio || 1))) layout();
    if (dirty) { renderOff(); drawProfile(s); dirty = false; tPerfil = 0; }
    if (fresh) { imgC.getContext('2d').drawImage(off, 0, 0); fresh = false; }
    const prev = sweep;
    sweep += dir * 30 * dt; // 30°/s: ≈ 4 s por varredura
    if (sweep > 60 || sweep < -60) { sweep = clamp60(sweep); dir = -dir; dirty = true; } // nova imagem a cada varredura
    revealWedge(prev, sweep);
    drawOverlay(s);
    tPerfil += dt; if (tPerfil > 2) { tPerfil = 0; drawProfile(s); }
  }
  const clamp60 = v => Math.max(-60, Math.min(60, v));
  ovlC.addEventListener('click', ev => {
    if (!geo) return;
    const b = ovlC.getBoundingClientRect(), d = geo.d;
    const x = (ev.clientX - b.left) * d - geo.cx, y = geo.cy - (ev.clientY - b.top) * d;
    if (y <= 0) return;
    st.profAz = clamp60(Math.round(Math.atan2(x, y) * 180 / Math.PI));
    drawProfile(sim.state);
  });
  addEventListener('resize', () => { geo = null; });

  Object.assign(Painel.radar, { update });
})();
