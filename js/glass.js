// Cabine glass (genérica, layout próprio): PFD, ND/MFD com mapa, radar e TCAS, EICAS com alertas (CAS),
// sinóticos e reserva integrada, todos lendo o estado da simulação (os mesmos dados da cabine analógica).
// Convenção de cores genérica da indústria: branco = medido, verde = ativo/normal, ciano = selecionado,
// magenta = comandado/rota do FMS, âmbar = atenção, vermelho = alerta.
// PFD, ND, EICAS e sinóticos leem os valores INDICADOS (s.ind, com falhas); a reserva integrada lê a verdade
// (tem sensores próprios), como os instrumentos de reserva da cabine analógica.
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const sim = Painel.sim, db = Painel.navdb, { clamp, mod, angDiff } = Painel.util;
  const D2R = Math.PI / 180;
  const mk = (p, tag, a = {}, txt) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; p.appendChild(e); return e; };
  const T = (p, x, y, s, cls = 'g-w', size = 12, anchor = 'middle', extra = {}) =>
    mk(p, 'text', Object.assign({ x, y, class: cls, 'font-size': size, 'text-anchor': anchor, 'dominant-baseline': 'central' }, extra), s);
  const pol = (cx, cy, r, deg) => [cx + r * Math.sin(deg * D2R), cy - r * Math.cos(deg * D2R)];
  const clear = s => { while (s.firstChild) s.removeChild(s.firstChild); };
  const $ = id => document.getElementById(id);
  const nf = (n, d = 0) => (+n).toFixed(d).replace('.', ',');
  const pad3 = h => String(Math.round(mod(h, 360)) % 360).padStart(3, '0');
  const B = { 'font-weight': 700 };
  let uid = 0;
  const clipRect = (svg, x, y, w, h, extra = {}) => {
    const id = 'gc' + (++uid);
    mk(mk(svg, 'defs'), 'clipPath', { id }).appendChild(mk(svg, 'rect', Object.assign({ x, y, width: w, height: h }, extra)));
    return mk(svg, 'g', { 'clip-path': `url(#${id})` });
  };

  const st = { ndPage: 'map', ndModo: 'ARCO', arpt: true, sta: true, wpt: false, wx: true, terr: false, tfc: true, ndRange: 40, syn: 'fuel', iasAnt: null, tend: 0 };
  const RANGES = [5, 10, 20, 40, 80, 160];

  // ======================= PFD =======================
  const NOME_LAT = { ROL: 'ROL', HDG: 'HDG', VOR: 'VOR', LOC: 'LOC', BC: 'BC', LNAV: 'LNAV' };
  function fma(svg, s) {
    const a = s.ap || {};
    const g = mk(svg, 'g');
    mk(g, 'rect', { x: 2, y: 2, width: 396, height: 30, fill: '#000', stroke: '#444' });
    [100, 200, 300].forEach(x => mk(g, 'line', { x1: x, y1: 4, x2: x, y2: 30, class: 'gs-d' }));
    if (a.at && a.atModo) { T(g, 50, 12, a.atModo, 'g-g', 12, 'middle', B); T(g, 50, 25, 'A/T', 'g-w', 10); }
    else T(g, 50, 12, 'POT MANUAL', 'g-w', 10); // autoacelerador desligado: a potência é do piloto
    if (a.ap || a.fd) {
      T(g, 150, 12, NOME_LAT[a.lat] || '', 'g-g', 13, 'middle', B);
      T(g, 150, 25, a.latArm ? NOME_LAT[a.latArm] || a.latArm : '', 'g-w', 10);
      T(g, 250, 12, a.vert === 'ALTS' ? 'ALT*' : a.vert === 'VNAV' ? 'VNAV ' + (a.vnavSub || '') : a.vert || '', 'g-g', 13, 'middle', B);
      const arm = [a.altsArm && 'ALT', a.gsArm && 'GS', a.vnavArm && 'VNAV'].filter(Boolean).join(' ');
      T(g, 250, 25, arm, 'g-w', 10);
    }
    const pisca = (performance.now() / 400 | 0) % 2;
    if (a.aviso > 0) { if (pisca) T(g, 350, 12, 'AP', 'g-a', 14, 'middle', B); }
    else T(g, 350, 12, [a.ap && 'AP', a.yd && 'YD'].filter(Boolean).join('  ') || (a.fd ? 'FD' : ''), 'g-g', 13, 'middle', B);
    if (a.ap && a.fd) T(g, 350, 25, 'FD', 'g-w', 10);
  }

  function pfd(svg, s) {
    clear(svg);
    mk(svg, 'rect', { width: 400, height: 500, fill: '#000' });
    const I = s.ind, C = [200, 190], PPD = 6;
    fma(svg, s);
    // --- Horizonte ---
    const clip = clipRect(svg, 95, 45, 210, 290, { rx: 14 });
    if (I.attOk) {
      const hz = mk(clip, 'g', { transform: `rotate(${-I.roll} ${C[0]} ${C[1]}) translate(0 ${I.pitch * PPD})` });
      mk(hz, 'rect', { x: -200, y: -1000, width: 800, height: 1190, fill: '#2a6fc9' });
      mk(hz, 'rect', { x: -200, y: 190, width: 800, height: 1000, fill: '#7b4a1e' });
      mk(hz, 'line', { x1: -200, y1: 190, x2: 600, y2: 190, stroke: '#fff', 'stroke-width': 2 });
      for (let p = -30; p <= 30; p += 2.5) {
        if (!p) continue;
        const y = 190 - p * PPD, w = p % 10 === 0 ? 34 : p % 5 === 0 ? 20 : 9;
        mk(hz, 'line', { x1: 200 - w, y1: y, x2: 200 + w, y2: y, stroke: '#fff', 'stroke-width': 1.6 });
        if (p % 10 === 0) { T(hz, 200 - w - 12, y, Math.abs(p), 'g-w', 11); T(hz, 200 + w + 12, y, Math.abs(p), 'g-w', 11); }
      }
      [-60, -45, -30, -20, -10, 10, 20, 30, 45, 60].forEach(a => {
        const [x1, y1] = pol(...C, 118, a), [x2, y2] = pol(...C, Math.abs(a) % 30 === 0 ? 130 : 125, a);
        mk(svg, 'line', { x1, y1, x2, y2, stroke: '#fff', 'stroke-width': 2 });
      });
      mk(svg, 'path', { d: 'M200 70 L194 59 L206 59 Z', fill: '#fff' });
      // Índice de inclinação com a barra de derrapagem (a "bola" do glass).
      const ig = mk(svg, 'g', { transform: `rotate(${I.roll} 200 190)` });
      mk(ig, 'path', { d: 'M200 74 L194 85 L206 85 Z', fill: '#fff' });
      const sl = clamp(s.slip || 0, -1, 1) * 12;
      mk(ig, 'rect', { x: 193 + sl, y: 87, width: 14, height: 4, fill: '#fff' });
      // Diretor de voo (barras: diferença entre o comando e a atitude atual).
      const fd = s.fd || {};
      if (fd.on) {
        const fp = clamp(fd.pitch, -12, 12), fr = clamp(fd.roll, -25, 25);
        mk(svg, 'line', { x1: 155, y1: 190 - fp * PPD, x2: 245, y2: 190 - fp * PPD, stroke: '#f050f0', 'stroke-width': 3.5 });
        mk(svg, 'line', { x1: 200 + fr * 2, y1: 145, x2: 200 + fr * 2, y2: 235, stroke: '#f050f0', 'stroke-width': 3.5 });
      }
    } else {
      mk(clip, 'rect', { x: 95, y: 45, width: 210, height: 290, fill: '#111' });
      mk(svg, 'rect', { x: 170, y: 120, width: 60, height: 26, fill: '#000', stroke: '#ff3030', 'stroke-width': 2 });
      T(svg, 200, 133, 'ATT', 'g-r', 18, 'middle', B);
    }
    const ac = { fill: '#000', stroke: '#ffd200', 'stroke-width': 2.5 };
    mk(svg, 'path', Object.assign({ d: 'M135 186 L180 186 L180 200 L172 200 L172 194 L135 194 Z' }, ac));
    mk(svg, 'path', Object.assign({ d: 'M265 186 L220 186 L220 200 L228 200 L228 194 L265 194 Z' }, ac));
    mk(svg, 'rect', Object.assign({ x: 195, y: 185, width: 10, height: 10 }, ac));
    // TCAS RA: ordem vertical em vermelho no horizonte.
    const tc = s.tcas;
    if (tc && tc.ra && I.attOk) {
      mk(svg, 'rect', { x: 140, y: 100, width: 120, height: 24, fill: '#000', stroke: '#ff3030', 'stroke-width': 2 });
      T(svg, 200, 112, tc.sentido > 0 ? 'SUBA' : 'DESÇA', 'g-r', 16, 'middle', B);
    }
    // Rádio-altímetro (até 2.500 ft) e mínimos.
    // Mínimos: RA (altura do rádio-altímetro, DH) ou BARO (altitude do altímetro, DA/MDA), escolhidos no painel EFIS.
    const baro = s.sel.minModo === 'BARO', noAr = s.altitude > s.env.terrain + 5;
    const minimo = noAr && (baro ? s.altInd <= s.sel.da && s.ra < 2500 : s.ra <= s.sel.dh && s.ra < 2500);
    if (s.ra < 2500) T(svg, 200, 312, Math.round(s.ra / (s.ra < 200 ? 5 : 10)) * (s.ra < 200 ? 5 : 10), minimo ? 'g-a' : 'g-w', 18, 'middle', B);
    T(svg, 298, 54, (baro ? 'BARO ' + s.sel.da : 'RA ' + s.sel.dh), 'g-c', 10, 'end');
    if (minimo) T(svg, 140, 312, 'MIN', 'g-a', 16, 'middle', B);
    // Reversão de fonte: lado 2 em uso, em âmbar no canto do horizonte.
    [s.sel.adc === 2 && 'ADC 2', s.sel.ahrs === 2 && 'AHRS 2'].filter(Boolean).forEach((t, i) => T(svg, 104, 60 + i * 14, t, 'g-a', 11, 'start', B));
    // TAWS: mensagem no centro do horizonte (vermelho = aviso, âmbar = atenção).
    const tw = s.taws;
    if (tw && tw.msg) {
      const w = tw.msg.length * 10 + 20, cor = tw.nivel === 'w' ? '#ff3b2b' : '#ffb12b';
      mk(svg, 'rect', { x: 200 - w / 2, y: 236, width: w, height: 26, fill: '#000', stroke: cor, 'stroke-width': 2 });
      T(svg, 200, 249, tw.msg, tw.nivel === 'w' ? 'g-r' : 'g-a', 17, 'middle', B);
    }
    // Marcadores do ILS.
    const mkk = s.markers || {}, mkr = mkk.o ? ['OM', '#44d4f4'] : mkk.m ? ['MM', '#ffb020'] : mkk.i ? ['IM', '#fff'] : null;
    if (mkr) { mk(svg, 'rect', { x: 268, y: 290, width: 32, height: 18, fill: 'none', stroke: mkr[1], 'stroke-width': 2 }); T(svg, 284, 299, mkr[0], 'g-w', 12, 'middle', { fill: mkr[1], 'font-weight': 700 }); }
    // Desvios do ILS (só com ILS sintonizado na fonte do HSI).
    const h = s.hsi || {};
    for (const d of [-40, -20, 20, 40]) {
      mk(svg, 'circle', { cx: 200 + d, cy: 345, r: 3.5, class: 'gs-w' });
      mk(svg, 'circle', { cx: 316 - 8, cy: 190 + d, r: 3.5, class: 'gs-w' });
    }
    // VDEV: na descida VNAV (sem ILS na fonte), o losango magenta mostra a trajetória (escala ±400 ft por 2 pontos).
    const V = !(h.ils && h.valid) && s.ap && s.ap.vert === 'VNAV' && Painel.vnav && Painel.vnav.estado(s);
    if (V && V.fase === 'DES') {
      const gy = 190 + clamp(V.vdev / 200, -2.4, 2.4) * 20;
      mk(svg, 'rect', { x: 302, y: gy - 6, width: 12, height: 12, fill: 'none', stroke: '#f050f0', 'stroke-width': 2, transform: `rotate(45 308 ${gy})` });
      T(svg, 308, 60, 'VDEV', 'g-m', 9, 'middle');
    }
    if (h.ils && h.valid) {
      const lx = 200 + clamp(h.dev, -2.4, 2.4) * 20;
      mk(svg, 'path', { d: `M${lx} 338 L${lx + 7} 345 L${lx} 352 L${lx - 7} 345 Z`, fill: '#f050f0' });
      if (h.gsValid) {
        const gy = 190 - clamp(h.gsDev, -2.4, 2.4) * 20;
        mk(svg, 'path', { d: `M301 ${gy} L308 ${gy - 7} L315 ${gy} L308 ${gy + 7} Z`, fill: '#f050f0' });
      }
    }
    fitaVelocidade(svg, s);
    fitaAltitude(svg, s);
    variometro(svg, s);
    rosaPfd(svg, s);
    // ADC escolhido sem dados (pane ou sem energia): fitas cobertas pelas bandeiras vermelhas IAS e ALT.
    if (I.adcOk === false) {
      for (const [x, w, t] of [[14, 76, 'IAS'], [316, 62, 'ALT']]) {
        mk(svg, 'rect', { x, y: 45, width: w, height: 290, fill: '#111' });
        mk(svg, 'rect', { x: x + w / 2 - 20, y: 178, width: 40, height: 22, fill: 'none', stroke: '#ff3b2b', 'stroke-width': 2 });
        T(svg, x + w / 2, 190, t, 'g-r', 15, 'middle', B);
      }
    }
  }

  function fitaVelocidade(svg, s) {
    const ias = s.ind.ias, K = 3.2, sy = v => 190 - (v - ias) * K;
    const sp = clipRect(svg, 18, 45, 66, 290);
    mk(sp, 'rect', { x: 18, y: 45, width: 66, height: 290, fill: '#30343a' });
    // Faixas: vermelha abaixo do estol, âmbar até 1,13 × estol (margem de manobra), vermelha acima da Vmo/Mmo.
    const vs = sim.vEstol(s.flaps, s.ind.attOk ? s.roll : 0), vmo = sim.vmoAt(s.altitude);
    if (s.altitude > s.env.terrain + 20) {
      mk(sp, 'rect', { x: 78, y: sy(vs * 1.13), width: 6, height: vs * 0.13 * K, fill: '#ffb020' });
      for (let k = 0; k < 30; k++) mk(sp, 'rect', { x: 78, y: sy(vs) + k * 12, width: 6, height: 6, fill: '#ff3030' });
    }
    for (let k = 0; k < 30; k++) mk(sp, 'rect', { x: 78, y: sy(vmo) - 6 - k * 12, width: 6, height: 6, fill: '#ff3030' });
    for (let v = Math.max(0, Math.floor((ias - 50) / 10) * 10); v <= ias + 50; v += 10) {
      mk(sp, 'line', { x1: 70, y1: sy(v), x2: 84, y2: sy(v), stroke: '#fff', 'stroke-width': 1.5 });
      if (v % 20 === 0) T(sp, 64, sy(v), v, 'g-w', 14, 'end');
    }
    // Vref (marcador verde "REF") e velocidade selecionada (bug ciano).
    T(sp, 92, sy(s.sel.vref), 'REF', 'g-g', 11, 'start'); mk(sp, 'line', { x1: 84, y1: sy(s.sel.vref), x2: 90, y2: sy(s.sel.vref), stroke: '#3fe05a', 'stroke-width': 2 });
    // Velocidades de decolagem aceitas no FMS (TAKEOFF REF): só no solo e logo depois da decolagem.
    if (s.ra < 1500) for (const [k, rot] of [['v1', '1'], ['vr', 'R'], ['v2', '2']]) {
      const v = s.sel[k]; if (v == null) continue;
      mk(sp, 'line', { x1: 84, y1: sy(v), x2: 90, y2: sy(v), stroke: '#44c8f0', 'stroke-width': 2 });
      T(sp, 92, sy(v), rot, 'g-c', 11, 'start');
    }
    // No solo, com as marcas ainda fora da fita, os valores aparecem escritos no pé da fita.
    if (s.ra < 5 && s.sel.v1 != null && s.sel.v1 > ias + 45)
      [['V1', s.sel.v1], ['VR', s.sel.vr], ['V2', s.sel.v2]].forEach(([n, v], i) => { if (v != null) T(sp, 24, 282 + i * 16, `${n} ${v}`, 'g-c', 12, 'start'); });
    // Alvo de velocidade: o selecionado (ciano) ou, com o VNAV comandando, o do FMS (magenta).
    const a = s.ap || {}, vfms = a.vert === 'VNAV' && (a.ap || a.fd) && a.vnavIas, alvo = vfms || s.sel.ias;
    const yb = clamp(sy(alvo), 45, 335);
    mk(sp, 'path', { d: `M84 ${yb - 7} L76 ${yb - 7} L76 ${yb + 7} L84 ${yb + 7}`, class: vfms ? 'gs-m' : 'gs-c', 'stroke-width': 2 });
    // Tendência: onde a velocidade estará em 10 s (seta verde).
    if (Math.abs(st.tend) > 2) {
      const y1 = sy(ias + clamp(st.tend, -40, 40));
      mk(svg, 'line', { x1: 86, y1: 190, x2: 86, y2: y1, stroke: '#3fe05a', 'stroke-width': 2 });
      mk(svg, 'path', { d: `M82 ${y1 + (st.tend > 0 ? 6 : -6)} L86 ${y1} L90 ${y1 + (st.tend > 0 ? 6 : -6)}`, stroke: '#3fe05a', 'stroke-width': 2, fill: 'none' });
    }
    mk(svg, 'path', { d: 'M18 174 L74 174 L74 182 L84 190 L74 198 L74 206 L18 206 Z', fill: '#000', stroke: '#fff', 'stroke-width': 1.5 });
    T(svg, 46, 190, Math.round(ias), ias > vmo || (ias < vs * 1.05 && s.altitude > s.env.terrain + 20) ? 'g-r' : 'g-w', 21, 'middle', B);
    T(svg, 51, 38, alvo, vfms ? 'g-m' : 'g-c', 13);
    if (s.mach >= 0.4) T(svg, 51, 347, 'M ' + nf(s.mach, 3).slice(1), 'g-w', 13);
  }

  function fitaAltitude(svg, s) {
    const alt = s.altInd, KA = 0.24, ay = h => 190 - (h - alt) * KA;
    const at = clipRect(svg, 320, 45, 54, 290);
    mk(at, 'rect', { x: 320, y: 45, width: 54, height: 290, fill: '#30343a' });
    for (let h = Math.floor((alt - 700) / 100) * 100; h <= alt + 700; h += 100) {
      mk(at, 'line', { x1: 320, y1: ay(h), x2: h % 500 === 0 ? 332 : 326, y2: ay(h), stroke: '#fff', 'stroke-width': 1.5 });
      if (h % 200 === 0) T(at, 336, ay(h), h, 'g-w', 11, 'start');
    }
    // Solo (faixa marrom abaixo da elevação do terreno, pelo rádio-altímetro) e altitude selecionada (bug ciano).
    if (s.ra < 2500) { const yg = ay(alt - s.ra); mk(at, 'rect', { x: 320, y: yg, width: 54, height: 400, fill: '#7b4a1e', opacity: 0.8 }); }
    const yb = clamp(ay(s.sel.alt), 45, 335);
    mk(at, 'path', { d: `M320 ${yb - 8} L326 ${yb - 8} L326 ${yb - 3} L321 ${yb} L326 ${yb + 3} L326 ${yb + 8} L320 ${yb + 8}`, class: 'gs-c', 'stroke-width': 2 });
    mk(svg, 'path', { d: 'M320 190 L328 180 L376 180 L376 200 L328 200 Z', fill: '#000', stroke: '#fff', 'stroke-width': 1.5 });
    T(svg, 373, 190, Math.round(alt / 20) * 20, 'g-w', 16, 'end', B);
    // Aviso de altitude: perto (dentro de 1.000 ft) da selecionada, a janela fica destacada.
    const falta = Math.abs(s.sel.alt - alt);
    T(svg, 347, 38, s.sel.alt, falta < 1000 && falta > 200 ? 'g-a' : 'g-c', 13);
    if (s.sel.std) T(svg, 347, 347, 'STD', 'g-c', 13, 'middle', B); else T(svg, 347, 347, 'QNH ' + s.sel.qnh, 'g-c', 12);
  }

  function variometro(svg, s) {
    const vs = s.ind.vs, f = x => { const a = Math.abs(x); return Math.sign(x) * (a <= 1000 ? a / 1000 * 70 : 70 + (Math.min(a, 6000) - 1000) / 5000 * 45); };
    const vg = mk(svg, 'g');
    mk(vg, 'rect', { x: 378, y: 70, width: 20, height: 240, fill: '#1c1f23' });
    // TCAS RA: faixa verde (para onde ir) e vermelha (proibida) no variômetro.
    const tc = s.tcas;
    if (tc && tc.ra) {
      const ok = tc.sentido > 0 ? [1500, 6000] : [-6000, -1500];
      mk(vg, 'rect', { x: 378, y: 190 - f(Math.max(...ok)), width: 8, height: Math.abs(f(ok[1]) - f(ok[0])), fill: '#3fe05a' });
      const proib = tc.sentido > 0 ? [-6000, 1500] : [-1500, 6000];
      mk(vg, 'rect', { x: 378, y: 190 - f(Math.max(...proib)), width: 8, height: Math.abs(f(proib[1]) - f(proib[0])), fill: '#ff3030', opacity: 0.8 });
    }
    for (const t of [-6000, -2000, -1000, -500, 500, 1000, 2000, 6000]) mk(vg, 'line', { x1: 378, y1: 190 - f(t), x2: 384, y2: 190 - f(t), stroke: '#fff' });
    mk(vg, 'line', { x1: 398, y1: 190, x2: 381, y2: 190 - f(vs), stroke: '#fff', 'stroke-width': 2.5 });
    if ((s.ap || {}).vert === 'VS') { const y = 190 - f(s.sel.vs); mk(vg, 'rect', { x: 379, y: y - 2, width: 8, height: 4, fill: '#44d4f4' }); }
    if (Math.abs(vs) >= 400) T(vg, 388, vs > 0 ? 62 : 318, Math.round(Math.abs(vs) / 50) * 50, 'g-w', 10);
  }

  function rosaPfd(svg, s) {
    const I = s.ind, H = I.hdg, RC = [200, 470], RR = 100;
    const hs = clipRect(svg, 0, 360, 400, 140);
    mk(hs, 'circle', { cx: RC[0], cy: RC[1], r: RR, fill: '#111418' });
    if (!I.hdgOk) {
      mk(svg, 'rect', { x: 172, y: 400, width: 56, height: 24, fill: '#000', stroke: '#ff3030', 'stroke-width': 2 });
      T(svg, 200, 412, 'HDG', 'g-r', 16, 'middle', B);
    } else {
      const rose = mk(hs, 'g', { transform: `rotate(${-H} ${RC[0]} ${RC[1]})` });
      for (let a = 0; a < 360; a += 5) {
        const [x1, y1] = pol(...RC, RR, a), [x2, y2] = pol(...RC, RR - (a % 10 ? 6 : 11), a);
        mk(rose, 'line', { x1, y1, x2, y2, stroke: '#fff', 'stroke-width': 1.4 });
        if (a % 30 === 0) { const [x, y] = pol(...RC, RR - 22, a); T(rose, x, y, { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[a] || a / 10, 'g-w', 12, 'middle', { transform: `rotate(${a} ${x} ${y})` }); }
      }
      const [bx, by] = pol(...RC, RR, s.sel.hdg - H);
      mk(hs, 'path', { d: `M${bx - 6} ${by - 5} L${bx + 6} ${by - 5} L${bx + 6} ${by + 2} L${bx} ${by - 2} L${bx - 6} ${by + 2} Z`, fill: '#44d4f4', transform: `rotate(${s.sel.hdg - H} ${bx} ${by})` });
      // Ponteiro de curso e barra de desvio (como o HSI): verde = rádio, magenta = FMS.
      const h = s.hsi || {}, col = h.fonte === 'FMS' ? '#f050f0' : '#3fe05a';
      const cg = mk(hs, 'g', { transform: `rotate(${h.crs - H} ${RC[0]} ${RC[1]})` });
      mk(cg, 'path', { d: `M200 ${RC[1] - RR + 14} L194 ${RC[1] - RR + 28} L198 ${RC[1] - RR + 28} L198 ${RC[1] - 34} L202 ${RC[1] - 34} L202 ${RC[1] - RR + 28} L206 ${RC[1] - RR + 28} Z`, fill: col });
      [-36, -18, 18, 36].forEach(d => mk(cg, 'circle', { cx: 200 + d, cy: RC[1], r: 3, class: 'gs-w' }));
      if (h.valid) mk(cg, 'rect', { x: 198 + clamp(h.dev, -2.4, 2.4) * 18, y: RC[1] - 30, width: 4, height: 60, fill: col });
      mk(hs, 'path', { d: `M200 ${RC[1] - 8} L206 ${RC[1] + 8} L194 ${RC[1] + 8} Z`, fill: '#fff' });
      mk(svg, 'rect', { x: 180, y: 357, width: 40, height: 20, fill: '#000', stroke: '#fff' });
      T(svg, 200, 367, pad3(H), 'g-w', 14, 'middle', B);
    }
    // Informações da fonte de navegação.
    const h = s.hsi || {}, fms = h.fonte === 'FMS', cls = fms ? 'g-m' : 'g-g';
    const n = h.fonte === 'NAV2' ? s.nav2 : s.nav1, freq = h.fonte === 'NAV2' ? s.radios.nav2.a : s.radios.nav1.a;
    const nome = fms ? 'FMS' : `${h.ils ? 'ILS' : 'VOR'} ${h.fonte === 'NAV2' ? 2 : 1}`;
    T(svg, 12, 392, nome, h.valid ? cls : 'g-a', 14, 'start', B);
    T(svg, 12, 410, fms ? (h.valid ? h.id : 'SEM ROTA') : `${nf(freq, 2)} ${n && n.id ? n.id : ''}`, cls, 12, 'start');
    T(svg, 12, 428, (fms ? 'DTK ' : 'CRS ') + pad3(h.crs || 0), fms ? 'g-m' : 'g-c', 12, 'start');
    T(svg, 12, 446, h.dme != null ? `${fms ? 'DIST' : 'DME'} ${nf(h.dme, 1)} NM` : (fms ? '' : 'DME ---'), 'g-w', 12, 'start');
    if (!fms && n && n.falha) T(svg, 12, 464, 'FALHA', 'g-a', 12, 'start', B);
    T(svg, 388, 392, 'HDG ' + pad3(s.sel.hdg), 'g-c', 12, 'end');
    T(svg, 388, 428, 'TAS ' + Math.round(s.tas), 'g-w', 12, 'end');
    T(svg, 388, 446, 'GS ' + Math.round(s.gs), 'g-w', 12, 'end');
  }

  // ======================= ND / MFD =======================
  const ND = { C: [200, 440], R: 330 };
  // Geometria do ND: ARCO (avião embaixo, 90° à frente) ou ROSA (avião no centro, 360°).
  const geoNd = () => st.ndModo === 'ROSA' ? { C: [200, 290], R: 165 } : ND;
  let ndWxT = 99, ndWxKey = '';
  // Posição do mapa: a estimada pelo FMS (é ela que o ND conhece), orientada pelo rumo indicado.
  const centro = s => s.posFms || s;
  function nd(svg, canvas, s, dt) {
    clear(svg);
    const { C, R } = geoNd(), I = s.ind, H = I.hdgOk ? I.hdg : s.heading, HT = H + s.varMag, rng = st.ndRange, k = R / rng;
    const ref = centro(s);
    const at = (lat, lon) => { const { d, b } = db.distRumo(ref.lat, ref.lon, lat, lon); return { d, xy: pol(C[0], C[1], d * k, b - HT) }; };
    // Radar meteorológico: mesma simulação da aba Radar e sensores; a imagem se renova a cada ~2 s (uma varredura).
    ndWxT += dt;
    const key = [st.ndPage, st.ndModo, st.wx, st.terr, rng, canvas.clientWidth, canvas.clientHeight].join();
    if (key !== ndWxKey || ndWxT > 2) { ndWxT = 0; ndWxKey = key; radarNd(canvas, s); }
    if (st.ndPage === 'sens') return sensPage(svg, s);

    const map = mk(svg, 'g'); const cid = 'gc' + (++uid);
    mk(mk(svg, 'defs'), 'clipPath', { id: cid }).appendChild(mk(svg, 'circle', { cx: C[0], cy: C[1], r: R }));
    map.setAttribute('clip-path', `url(#${cid})`);
    mk(map, 'circle', { cx: C[0], cy: C[1], r: R / 2, stroke: '#fff', 'stroke-width': 1, fill: 'none', 'stroke-dasharray': '6 8', opacity: .6 });
    T(svg, ...pol(C[0], C[1], R / 2 + 12, -38), nf(rng / 2, rng < 10 ? 1 : 0), 'g-w', 11);
    const longe = d => d > rng * 1.4;
    // Aeroportos (círculo ciano) e radiofaróis (VOR = hexágono ciano, DME = quadrado).
    // Filtros do painel EFIS: ARPT (aeroportos), STA (estações), WPT (fixos das aerovias, até 80 NM de alcance).
    if (st.wpt && rng <= 80) {
      const fx = (Painel.NAVDB_ROTAS || { fixos: {} }).fixos, dg = rng * 1.4 / 60;
      for (const id in fx) {
        const [la, lo] = fx[id]; if (Math.abs(la - ref.lat) > dg || Math.abs(lo - ref.lon) > dg * 1.2) continue;
        const p = at(la, lo); if (longe(p.d)) continue;
        const [x, y] = p.xy;
        mk(map, 'path', { d: `M${x} ${y - 5} L${x + 5} ${y + 4} L${x - 5} ${y + 4} Z`, class: 'gs-c', 'stroke-width': 1.2 });
        T(map, x + 7, y + 9, id, 'g-c', 9, 'start');
      }
    }
    if (st.arpt) db.aeroportos.forEach(a => {
      const p = at(a.lat, a.lon); if (longe(p.d)) return;
      mk(map, 'circle', { cx: p.xy[0], cy: p.xy[1], r: 6, class: 'gs-c', 'stroke-width': 1.6 });
      T(map, p.xy[0] + 9, p.xy[1] + 10, a.id, 'g-c', 11, 'start');
    });
    if (st.sta) [...db.vor, ...db.dmeSo].forEach(v => {
      const p = at(v.lat, v.lon); if (longe(p.d)) return;
      const [x, y] = p.xy;
      if (v.tipo === 'VOR') mk(map, 'path', { d: `M${x - 6} ${y} L${x - 3} ${y - 5} L${x + 3} ${y - 5} L${x + 6} ${y} L${x + 3} ${y + 5} L${x - 3} ${y + 5} Z`, class: 'gs-c', 'stroke-width': 1.6 });
      else mk(map, 'rect', { x: x - 4, y: y - 4, width: 8, height: 8, class: 'gs-c', 'stroke-width': 1.6 });
      T(map, x + 9, y - 9, v.id, 'g-c', 10, 'start');
    });
    // Eixo do ILS sintonizado no NAV 1 (verde), 10 NM a partir da cabeceira.
    const il = s.nav1 && s.nav1.ils && db.ils.find(x => x.id === s.nav1.id);
    if (il) {
      const a = at(il.thr.lat, il.thr.lon), [fl, fo] = db.destino(il.thr.lat, il.thr.lon, il.cursoV + 180, 10), b = at(fl, fo);
      mk(map, 'line', { x1: a.xy[0], y1: a.xy[1], x2: b.xy[0], y2: b.xy[1], stroke: '#3fe05a', 'stroke-width': 1.5, 'stroke-dasharray': '8 5' });
    }
    // Rota do FMS: perna ativa magenta, as próximas brancas.
    const f = s.fms;
    if (f && f.ativo && f.pontos.length) {
      const de = f.de || f.pontos[f.idx - 1];
      const lista = [de, ...f.pontos.slice(f.idx)].filter(Boolean);
      for (let i = 0; i + 1 < lista.length; i++) {
        if (lista[i + 1].disc) continue; // descontinuidade: sem linha
        const a = at(lista[i].lat, lista[i].lon), b = at(lista[i + 1].lat, lista[i + 1].lon);
        // Perna em arco (RF): desenhada como curva (a ativa só se "de" for mesmo o ponto anterior da rota).
        const k = f.idx + i, arco = (i > 0 || de === f.pontos[f.idx - 1]) && Painel.fms.pontosDoArco ? Painel.fms.pontosDoArco(f, k).map(q => at(q[0], q[1]).xy) : [];
        mk(map, 'polyline', { points: [a.xy, ...arco, b.xy].map(p => p.join(',')).join(' '), fill: 'none', stroke: i === 0 ? '#f050f0' : '#fff', 'stroke-width': i === 0 ? 2.5 : 1.6 });
      }
      lista.slice(1).forEach((p, i) => {
        const q = at(p.lat, p.lon), [x, y] = q.xy, c = i === 0 ? '#f050f0' : '#fff';
        mk(map, 'path', { d: `M${x} ${y - 7} L${x + 2} ${y - 2} L${x + 7} ${y} L${x + 2} ${y + 2} L${x} ${y + 7} L${x - 2} ${y + 2} L${x - 7} ${y} L${x - 2} ${y - 2} Z`, fill: 'none', stroke: c, 'stroke-width': 1.5 });
        T(map, x + 10, y + 10, p.id, i === 0 ? 'g-m' : 'g-w', 11, 'start');
      });
      // Offset lateral: a trajetória paralela, tracejada em magenta.
      for (const [a0, b0] of Painel.fmsNav ? Painel.fmsNav.offsetSegmentos(s, f) : []) {
        const a = at(a0[0], a0[1]), b = at(b0[0], b0[1]);
        mk(map, 'line', { x1: a.xy[0], y1: a.xy[1], x2: b.xy[0], y2: b.xy[1], stroke: '#f050f0', 'stroke-width': 1.5, 'stroke-dasharray': '6 5' });
      }
      // T/C e T/D do VNAV: círculo verde com o nome.
      const V = Painel.vnav && Painel.vnav.estado(s);
      for (const [q, nome] of V ? [[V.tc, 'T/C'], [V.td, 'T/D']] : []) {
        if (!q || q.lat == null) continue;
        const [x, y] = at(q.lat, q.lon).xy;
        mk(map, 'circle', { cx: x, cy: y, r: 5, fill: 'none', stroke: '#3fe05a', 'stroke-width': 2 });
        T(map, x + 9, y + 4, nome, 'g-g', 11, 'start');
      }
    }
    // FIX INFO: círculo de distância e radial do fixo de referência (verde tracejado).
    const fx = s.fms && s.fms.nav && s.fms.nav.fix;
    if (fx) {
      const c = at(fx.lat, fx.lon), [cx, cy] = c.xy;
      if (fx.dist != null) { const e = at(...db.destino(fx.lat, fx.lon, 0, fx.dist)); mk(map, 'circle', { cx, cy, r: Math.hypot(e.xy[0] - cx, e.xy[1] - cy), fill: 'none', stroke: '#3fe05a', 'stroke-width': 1.2, 'stroke-dasharray': '5 5' }); }
      if (fx.radial != null) { const e = at(...db.destino(fx.lat, fx.lon, fx.radial + fx.decl, 400)); mk(map, 'line', { x1: cx, y1: cy, x2: e.xy[0], y2: e.xy[1], stroke: '#3fe05a', 'stroke-width': 1.2, 'stroke-dasharray': '5 5' }); }
      T(map, cx + 9, cy - 8, fx.id, 'g-g', 11, 'start');
    }
    // Linha de trajetória (para onde o avião está indo de fato, com o vento) e tráfego.
    const [tx, ty] = pol(C[0], C[1], R, s.trk - HT);
    mk(map, 'line', { x1: C[0], y1: C[1], x2: tx, y2: ty, stroke: '#fff', 'stroke-width': 1, 'stroke-dasharray': '3 6' });
    if (st.tfc && s.tcas && s.tcas.ligado !== false) tcasNd(map, s, at);
    // Arco de rumo.
    const rose = mk(svg, 'g', { transform: `rotate(${-H} ${C[0]} ${C[1]})` });
    mk(svg, 'circle', { cx: C[0], cy: C[1], r: R, class: 'gs-w', 'stroke-width': 1.5 });
    for (let a = 0; a < 360; a += 5) {
      const [x1, y1] = pol(...C, R, a), [x2, y2] = pol(...C, R - (a % 10 ? 7 : 13), a);
      mk(rose, 'line', { x1, y1, x2, y2, stroke: '#fff', 'stroke-width': 1.4 });
      if (a % 30 === 0) { const [x, y] = pol(...C, R - 26, a); T(rose, x, y, a / 10, 'g-w', 14, 'middle', { transform: `rotate(${a} ${x} ${y})` }); }
    }
    const [bx, by] = pol(...C, R, s.sel.hdg - H);
    mk(svg, 'path', { d: `M${bx - 7} ${by - 6} L${bx + 7} ${by - 6} L${bx + 7} ${by + 2} L${bx} ${by - 3} L${bx - 7} ${by + 2} Z`, fill: '#44d4f4', transform: `rotate(${s.sel.hdg - H} ${bx} ${by})` });
    mk(svg, 'rect', { x: 0, y: 0, width: 400, height: 92, fill: '#000' });
    mk(svg, 'rect', { x: 178, y: 92, width: 44, height: 22, fill: '#000', stroke: '#fff' });
    if (I.hdgOk) T(svg, 200, 103, pad3(H), 'g-w', 15, 'middle', B); else T(svg, 200, 103, 'HDG', 'g-r', 13, 'middle', B);
    T(svg, 160, 103, 'MAG', 'g-g', 10, 'end');
    mk(svg, 'path', { d: `M200 ${C[1] - 14} L208 ${C[1] + 8} L200 ${C[1] + 3} L192 ${C[1] + 8} Z`, fill: '#fff' });
    // Cabeçalho: velocidades, vento (de onde vem, magnético) e próximo ponto do FMS.
    T(svg, 10, 16, `GS ${Math.round(s.gs)}  TAS ${Math.round(s.tas)}`, 'g-w', 13, 'start');
    if (s.windSpd >= 2) {
      T(svg, 10, 36, `${pad3(s.windDir - s.varMag)}°/${Math.round(s.windSpd)}`, 'g-w', 13, 'start');
      mk(svg, 'path', { d: 'M88 28 L88 48 M82 42 L88 48 L94 42', stroke: '#fff', 'stroke-width': 2, fill: 'none', transform: `rotate(${s.windDir + 180 - HT + 180} 88 38)` });
    } else T(svg, 10, 36, 'VENTO CALMO', 'g-d', 11, 'start');
    const o = f && f.out;
    if (o && o.valid) {
      T(svg, 390, 16, o.toId, 'g-m', 14, 'end', B);
      T(svg, 390, 36, nf(o.dist, 1) + ' NM', 'g-w', 13, 'end');
      if (o.ete != null) { const d = new Date(Date.now() + o.ete * 60000); T(svg, 390, 56, `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}z`, 'g-w', 13, 'end'); }
    }
    const F = s.sens && s.sens.fusao;
    if (F && F.unable) T(svg, 200, 70, 'UNABLE RNP', 'g-a', 13, 'middle', B);
    // Rodapé: camadas ligadas e alcance.
    const r = Painel.radar.st;
    if (st.terr) T(svg, 10, 470, s.taws && s.taws.inib ? 'TERR INIB' : 'TERR', s.taws && s.taws.inib ? 'g-a' : 'g-g', 13, 'start');
    else if (st.wx) T(svg, 10, 470, `WX ${r.tilt > 0 ? '+' : ''}${nf(r.tilt, 1)}°`, 'g-g', 13, 'start');
    if (st.tfc && s.tcas && s.tcas.ligado === false) T(svg, 10, 488, 'TCAS OFF', 'g-a', 13, 'start', B);
    else if (st.tfc) T(svg, 10, 488, s.tcas && s.tcas.ra ? 'RA' : s.tcas && s.tcas.ta ? 'TA' : 'TFC', s.tcas && s.tcas.ra ? 'g-r' : s.tcas && s.tcas.ta ? 'g-a' : 'g-c', 13, 'start', B);
    T(svg, 390, 470, F ? F.fonte : '', 'g-g', 11, 'end');
    T(svg, 390, 488, `${rng} NM`, 'g-w', 13, 'end');
  }

  // Símbolos do TCAS: losango vazado (outro), cheio (próximo), círculo âmbar (TA), quadrado vermelho (RA).
  function tcasNd(p, s, at) {
    for (const a of s.tcas.alvos) {
      const q = at(a.lat, a.lon); if (q.d > st.ndRange * 1.2) continue;
      const [x, y] = q.xy, cor = a.cls === 'RA' ? '#ff3030' : a.cls === 'TA' ? '#ffb020' : '#fff';
      if (a.cls === 'RA') mk(p, 'rect', { x: x - 6, y: y - 6, width: 12, height: 12, fill: cor });
      else if (a.cls === 'TA') mk(p, 'circle', { cx: x, cy: y, r: 6, fill: cor });
      else mk(p, 'path', { d: `M${x} ${y - 7} L${x + 7} ${y} L${x} ${y + 7} L${x - 7} ${y} Z`, fill: a.cls === 'PROX' ? '#fff' : 'none', stroke: '#fff', 'stroke-width': 1.5 });
      const dAlt = Math.round(a.dAlt / 100), txt = (dAlt >= 0 ? '+' : '−') + String(Math.abs(dAlt)).padStart(2, '0');
      T(p, x, a.dAlt >= 0 ? y - 15 : y + 15, txt, 'g-w', 11, 'middle', { fill: cor });
      if (Math.abs(a.vs) >= 500) T(p, x + 12, y, a.vs > 0 ? '↑' : '↓', 'g-w', 13, 'middle', { fill: cor });
    }
  }

  function radarNd(canvas, s) {
    const g = canvas.getContext('2d');
    const b = canvas.getBoundingClientRect(), d = devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(b.width * d)); canvas.height = Math.max(1, Math.round(b.height * d));
    g.clearRect(0, 0, canvas.width, canvas.height);
    if (st.ndPage !== 'map') return;
    if (st.terr) return relevoNd(g, s);
    if (!st.wx) return;
    const { C, R } = geoNd(), rng = st.ndRange, k = R / rng, sc = canvas.width / 400, rs = Painel.radar;
    const res = rs.scan(s, { mode: 'WX', range: Math.min(rng, 160), tilt: rs.st.tilt, gain: rs.st.gain });
    // O radar varre a partir da posição verdadeira; o mapa é centrado na estimada (diferença = erro de navegação).
    g.save(); g.beginPath(); g.arc(C[0] * sc, C[1] * sc, R * sc, 0, 7); g.clip(); g.globalAlpha = 0.85;
    for (const { az, row } of res.out) {
      const a0 = (az - 0.5 - 90) * D2R, a1 = (az + 0.5 - 90) * D2R;
      for (let i = 0; i < row.length; i++) {
        const c = rs.WX_COL(row[i]); if (!c) continue;
        g.beginPath(); g.arc(C[0] * sc, C[1] * sc, i * res.dr * k * sc, a0, a1); g.arc(C[0] * sc, C[1] * sc, (i + 1) * res.dr * k * sc, a1, a0, true);
        g.fillStyle = c; g.fill();
      }
    }
    g.restore();
  }

  // Camada TERR do TAWS: o relevo da base em células, colorido pela altura em relação à aeronave.
  function relevoNd(g, s) {
    const { C, R } = geoNd(), rng = st.ndRange, k = R / rng, sc = g.canvas.width / 400;
    const ref = centro(s), H = s.ind.hdgOk ? s.ind.hdg : s.heading, HT = H + s.varMag;
    const N = 36, cel = 2 * rng / N; // células de cel NM, numa grade alinhada com a tela
    g.save(); g.beginPath(); g.arc(C[0] * sc, C[1] * sc, R * sc, 0, 7); g.clip();
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const x = -rng + (i + 0.5) * cel, y = (j + 0.5) * cel * 1.0 - rng * 0.1; // à frente (y > 0)
      const d = Math.hypot(x, y); if (d > rng * 1.05) continue;
      const brg = HT + Math.atan2(x, y) * 180 / Math.PI;
      const [la, lo] = db.destino(ref.lat, ref.lon, brg, d);
      const cor = Painel.taws.corRelevo(db.terreno(la, lo), s.altitude, s.gearPos >= 1); if (!cor) continue;
      g.fillStyle = cor;
      g.fillRect((C[0] + x * k - cel * k / 2) * sc, (C[1] - y * k - cel * k / 2) * sc, cel * k * sc + 1, cel * k * sc + 1);
    }
    g.restore();
  }

  function sensPage(svg, s) {
    mk(svg, 'rect', { width: 400, height: 500, fill: '#000' });
    const S = s.sens, Gp = S.gps, Ir = S.irs, Ah = S.ahrs, Dd = S.dmedme, Vd = S.vordme, F = S.fusao;
    T(svg, 200, 20, 'NAVEGAÇÃO — SENSORES', 'g-w', 15, 'middle', B);
    const emUso = f => F.fonte.startsWith(f);
    const rows = [
      ['GPS', !Gp.valid ? 'FALHA' : emUso('GPS') ? 'EM USO' : 'DISPON.', !Gp.valid ? 'g-a' : emUso('GPS') ? 'g-g' : 'g-w',
        Gp.valid ? `${Gp.nUsados} SAT · HDOP ${nf(Gp.hdop, 1)} · RAIM ${Gp.raim ? 'OK' : 'NÃO'}` : 'SEM POSIÇÃO'],
      ['IRS', Ir.estado, Ir.estado === 'NAV' ? (emUso('IRS') ? 'g-g' : 'g-w') : 'g-a',
        Ir.estado === 'ALIGN' ? `ALINHANDO ${Math.round(Ir.alinh * 100)} %` : Ir.valid ? `ERRO ${nf(Math.hypot(Ir.err.e, Ir.err.n), 2)} NM · ${Math.floor(Ir.tNav / 3600)} h ${String(Math.floor(Ir.tNav / 60) % 60).padStart(2, '0')}` : '—'],
      ['AHRS', s.falhas.ahrs ? 'FALHA' : Ah.modo === 'ESCRAV' ? 'ESCRAV.' : 'LIVRE', s.falhas.ahrs ? 'g-r' : Ah.modo === 'ESCRAV' ? 'g-g' : 'g-a',
        `MAG ${s.falhas.mag ? 'FALHA' : 'OK'} · ERRO RUMO ${nf(Ah.erro, 1)}°`],
      ['DME/DME', Dd.valid ? (emUso('DME') ? 'EM USO' : 'DISPON.') : 'INDISP.', Dd.valid ? (emUso('DME') ? 'g-g' : 'g-w') : 'g-d',
        Dd.valid && Dd.par ? `${Dd.par.join(' ')} · ÂNG ${Math.round(Dd.ang)}° · ${Dd.est.length} EST.` : Dd.est.length === 1 ? `SÓ 1 ESTAÇÃO: ${Dd.est[0].id} ${nf(Dd.est[0].dist, 0)} NM` : Dd.est.length ? `${Dd.est.length} EST. ALINHADAS` : 'NENHUMA ESTAÇÃO AO ALCANCE'],
      ['VOR/DME', Vd.valid ? 'DISPON.' : 'INDISP.', Vd.valid ? 'g-w' : 'g-d', Vd.valid ? `${Vd.id} R${pad3(Vd.radial)} / ${nf(Vd.dme, 1)} NM` : '—'],
      ['TACAN', 'N/D', 'g-d', `CANAL ${Painel.sensores.canalTacan(s.radios.nav2.a)} · MILITAR`],
      ['SBAS', 'INDISP.', 'g-a', 'SEM SERVIÇO NA REGIÃO'],
    ];
    T(svg, 14, 48, 'SENSOR', 'g-c', 11, 'start'); T(svg, 104, 48, 'ESTADO', 'g-c', 11, 'start'); T(svg, 186, 48, 'DETALHE', 'g-c', 11, 'start');
    mk(svg, 'line', { x1: 10, y1: 58, x2: 390, y2: 58, class: 'gs-d' });
    rows.forEach(([n, e, c, det], i) => {
      const y = 76 + i * 26;
      T(svg, 14, y, n, 'g-w', 13, 'start'); T(svg, 104, y, e, c, 12, 'start', B); T(svg, 186, y, det, 'g-w', 11, 'start');
    });
    const ruim = F.unable;
    T(svg, 14, 278, `ANP ${nf(F.anp, 2)} NM`, ruim ? 'g-a' : 'g-g', 14, 'start', B);
    T(svg, 386, 278, `RNP ${nf(F.rnp, 2)} NM (${F.fase})`, 'g-w', 13, 'end');
    mk(svg, 'rect', { x: 14, y: 290, width: 372, height: 12, fill: 'none', stroke: '#888' });
    mk(svg, 'rect', { x: 15, y: 291, width: Math.min(370, 370 * F.anp / F.rnp), height: 10, fill: ruim ? '#ffb020' : '#3fe05a' });
    if (ruim) T(svg, 200, 316, 'UNABLE RNP', 'g-a', 13, 'middle', B);
    const p = centro(s), dm = (v, pos, neg, w) => `${v >= 0 ? pos : neg} ${String(Math.floor(Math.abs(v))).padStart(w, '0')}°${nf((Math.abs(v) % 1) * 60, 1).padStart(4, '0')}′`;
    T(svg, 14, 336, `POS FMS  ${dm(p.lat, 'N', 'S', 2)}  ${dm(p.lon, 'E', 'W', 3)}`, 'g-w', 12, 'start');
    T(svg, 14, 354, `FONTE ${F.fonte}`, 'g-g', 12, 'start');
    if (F.gpsIrs != null) T(svg, 14, 372, `GPS × IRS  ${nf(F.gpsIrs, 2)} NM`, F.gpsIrs > 1 ? 'g-a' : 'g-w', 12, 'start');
    // Céu do GPS: centro = zênite, borda = horizonte; cinza = visto mas não usado.
    const SC = [300, 432];
    [60, 40, 20].forEach(r => mk(svg, 'circle', { cx: SC[0], cy: SC[1], r, class: 'gs-d' }));
    T(svg, SC[0], SC[1] - 68, 'N', 'g-g', 10);
    (Gp.sats || []).filter(x => x.el > 0).forEach(x => {
      const [cx, cy] = pol(...SC, 60 * (1 - x.el / 90), x.az);
      mk(svg, 'circle', { cx, cy, r: 6.5, fill: x.usado ? '#3fe05a' : '#555' }); T(svg, cx, cy, x.prn, 'g-w', 7.5, 'middle', { fill: '#000' });
    });
    T(svg, 14, 412, 'CÉU DO GPS →', 'g-d', 11, 'start'); T(svg, 14, 430, 'cinza = satélite', 'g-d', 11, 'start'); T(svg, 14, 446, 'visto mas não usado', 'g-d', 11, 'start');
  }

  // ======================= EICAS =======================
  function arcGauge(p, cx, cy, r, min, max, val, red, digits, alerta) {
    const a = x => -135 + (Math.min(max, Math.max(min, x)) - min) / (max - min) * 210;
    const arc = (a0, a1, rr) => { const [x0, y0] = pol(cx, cy, rr, a0), [x1, y1] = pol(cx, cy, rr, a1); return `M${x0} ${y0} A${rr} ${rr} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
    const [vx, vy] = pol(cx, cy, r, a(val)), [sx, sy] = pol(cx, cy, r, -135);
    const acima = val >= red;
    mk(p, 'path', { d: `M${cx} ${cy} L${sx} ${sy} A${r} ${r} 0 ${a(val) + 135 > 180 ? 1 : 0} 1 ${vx} ${vy} Z`, fill: acima ? '#6a1a1a' : '#3a3f46' });
    mk(p, 'path', { d: arc(-135, 75, r), stroke: '#fff', 'stroke-width': 2, fill: 'none' });
    const [r1x, r1y] = pol(cx, cy, r - 6, a(red)), [r2x, r2y] = pol(cx, cy, r + 6, a(red));
    mk(p, 'line', { x1: r1x, y1: r1y, x2: r2x, y2: r2y, stroke: '#ff3030', 'stroke-width': 3 });
    mk(p, 'line', { x1: cx, y1: cy, x2: vx, y2: vy, stroke: acima ? '#ff3030' : '#fff', 'stroke-width': 3 });
    mk(p, 'rect', { x: cx + 4, y: cy + 4, width: r * 1.1, height: 22, fill: '#000', stroke: alerta ? '#ff3030' : '#888', 'stroke-width': alerta ? 2.5 : 1 });
    T(p, cx + 4 + r * 1.05, cy + 15, nf(val, digits), acima ? 'g-r' : 'g-g', 16, 'end', B);
  }
  function eicas(svg, s, full) {
    clear(svg);
    mk(svg, 'rect', { width: 400, height: 500, fill: '#000' });
    const e = s.eng;
    [0, 1].forEach(i => {
      const x = i ? 290 : 110, fogo = !!s.falhas['fogo' + (i + 1)];
      arcGauge(svg, x, 80, 55, 0, 110, e[i].n1, 104, 1, fogo);
      arcGauge(svg, x, 190, 42, 0, 1000, e[i].egt, 900, 0, fogo);
      if (fogo) T(svg, x, 22, 'FOGO', 'g-r', 13, 'middle', B);
      else if (!e[i].running && e[i].n2 < 50) T(svg, x, 22, sim.semComb(i) ? 'CORTE' : 'PARADO', 'g-a', 12, 'middle', B);
    });
    T(svg, 200, 70, 'N1', 'g-c', 15, 'middle', B); T(svg, 200, 88, '%', 'g-c', 11);
    T(svg, 200, 182, 'EGT', 'g-c', 15, 'middle', B); T(svg, 200, 200, '°C', 'g-c', 11);
    const cor = (v, lo) => v < lo ? 'g-a' : 'g-g';
    const rows = [['N2 %', nf(e[0].n2, 1), nf(e[1].n2, 1), 'g-g', 'g-g'], ['FF KG/H', Math.round(e[0].ff), Math.round(e[1].ff), 'g-g', 'g-g'],
      ['ÓLEO PSI', Math.round(e[0].oilP), Math.round(e[1].oilP), cor(e[0].oilP, 15), cor(e[1].oilP, 15)],
      ['ÓLEO °C', Math.round(e[0].oilT), Math.round(e[1].oilT), 'g-g', 'g-g'], ['VIB', nf(e[0].vib, 1), nf(e[1].vib, 1), 'g-g', 'g-g']];
    if (full) rows.push(['ÓLEO QT', nf(e[0].oilQ, 1), nf(e[1].oilQ, 1), 'g-g', 'g-g']);
    rows.forEach(([l, a, b, ca, cb], i) => {
      const y = 262 + i * 22;
      T(svg, 200, y, l, 'g-c', 12); T(svg, 130, y, a, ca, 15, 'end', B); T(svg, 270, y, b, cb, 15, 'start', B);
    });
    const yF = full ? 404 : 382, tk = s.tanks, baixo = s.warn.lowFuel ? 'g-a' : 'g-g';
    T(svg, 200, yF, 'COMB KG', 'g-c', 12);
    T(svg, 130, yF, Math.round(tk.l), baixo, 15, 'end'); T(svg, 270, yF, Math.round(tk.r), baixo, 15, 'start');
    T(svg, 200, yF + 18, `CTR ${Math.round(tk.c)} · TOTAL ${Math.round(s.fuelQty)}`, s.warn.lowFuel ? 'g-a' : 'g-w', 12);
    if (!full) {
      T(svg, 60, 428, 'FLAP', 'g-c', 12); mk(svg, 'rect', { x: 30, y: 438, width: 60, height: 22, fill: '#000', stroke: '#888' }); T(svg, 60, 449, Math.round(s.flaps), 'g-g', 15);
      T(svg, 160, 428, 'TREM', 'g-c', 12);
      const p = s.gearPos, [txt, c] = p >= 1 ? ['DN', '#3fe05a'] : p <= 0 ? ['UP', '#fff'] : ['▒▒', '#ffb020'];
      [[160, 445], [128, 466], [192, 466]].forEach(([x, y]) => { mk(svg, 'rect', { x: x - 17, y: y - 8, width: 34, height: 16, fill: '#000', stroke: c }); T(svg, x, y, txt, 'g-w', 11, 'middle', { fill: c }); });
    }
    cas(svg, s, full ? { x: 20, y: 430, w: 360, h: 66, cols: 2 } : { x: 214, y: 414, w: 182, h: 82, cols: 1 });
  }
  // Lista de mensagens (CAS): vermelho, âmbar e branco, mais grave primeiro; "▼ +n" quando não cabe tudo.
  function cas(svg, s, o) {
    mk(svg, 'rect', { x: o.x, y: o.y, width: o.w, height: o.h, fill: '#000', stroke: '#555' });
    const l = Painel.alertas.lista(s), lh = 13, porCol = Math.floor((o.h - 6) / lh), cap = porCol * o.cols;
    const cls = { w: 'g-r', c: 'g-a', a: 'g-w' };
    const mostra = l.length > cap ? l.slice(0, cap - 1) : l;
    mostra.forEach((m, i) => {
      const col = Math.floor(i / porCol), lin = i % porCol;
      T(svg, o.x + 6 + col * o.w / o.cols, o.y + 9 + lin * lh, m.txt, cls[m.nivel], 10.5, 'start', B);
    });
    if (l.length > cap) T(svg, o.x + o.w - 6, o.y + o.h - 8, `▼ +${l.length - mostra.length}`, 'g-w', 10, 'end');
    if (!l.length) T(svg, o.x + o.w / 2, o.y + o.h / 2, 'sem mensagens', 'g-d', 10);
  }

  // ======================= Sinóticos =======================
  function syn(svg, s) {
    clear(svg);
    mk(svg, 'rect', { width: 400, height: 500, fill: '#000' });
    const box = (x, y, w, h, label, val, c = 'g-g', borda = '#fff') => { mk(svg, 'rect', { x, y, width: w, height: h, fill: '#000', stroke: borda, 'stroke-width': 1.5 }); T(svg, x + w / 2, y + 14, label, 'g-c', 11); if (val != null) T(svg, x + w / 2, y + h - 14, val, c, 15, 'middle', B); };
    const line = (d, on = true) => mk(svg, 'path', { d, stroke: on ? '#3fe05a' : '#555', 'stroke-width': 3, fill: 'none' });
    const e = s.eng, ger = [0, 1].map(i => e[i].running);
    if (st.syn === 'fuel') {
      T(svg, 200, 20, 'COMBUSTÍVEL', 'g-w', 15, 'middle', B);
      const tk = s.tanks, ctr = tk.c > 0;
      box(20, 50, 140, 80, 'ASA ESQ', Math.round(tk.l) + ' KG'); box(240, 50, 140, 80, 'ASA DIR', Math.round(tk.r) + ' KG');
      box(150, 140, 100, 70, 'CENTRAL', Math.round(tk.c) + ' KG', ctr ? 'g-g' : 'g-d');
      // Bombas: o tanque central alimenta os dois motores enquanto tem combustível; depois, cada asa o seu.
      const bomba = (x, y, on) => { mk(svg, 'circle', { cx: x, cy: y, r: 9, fill: on ? '#3fe05a' : '#000', stroke: '#fff' }); };
      bomba(90, 146, !ctr); bomba(310, 146, !ctr); bomba(200, 226, ctr);
      T(svg, 200, 244, ctr ? 'BOMBA CENTRAL LIGADA' : 'BOMBA CENTRAL DESLIG (VAZIO)', ctr ? 'g-g' : 'g-d', 10);
      [0, 1].forEach(i => {
        const x = i ? 310 : 90, flui = !sim.semComb(i) && (ctr ? tk.c : tk[i ? 'r' : 'l']) > 0 && e[i].ff > 0;
        line(`M${x} 130 L${x} 137`, !ctr && flui); line(`M${x} 155 L${x} 300`, !ctr && flui);
        line(`M200 235 L200 270 L${x} 270`, ctr && flui);
        line(`M${x} 300 L${x} 380`, flui);
        // Válvula de corte (fechada pelo corte de combustível ou pelo punho de fogo).
        const corte = sim.semComb(i) && !s.falhas['motor' + (i + 1)];
        mk(svg, 'circle', { cx: x, cy: 340, r: 12, fill: '#000', stroke: corte ? '#ffb020' : '#fff', 'stroke-width': 2 });
        mk(svg, 'line', corte ? { x1: x - 12, y1: 340, x2: x + 12, y2: 340, stroke: '#ffb020', 'stroke-width': 3 } : { x1: x, y1: 328, x2: x, y2: 352, stroke: '#fff', 'stroke-width': 3 });
        T(svg, i ? x - 18 : x + 18, 340, 'CORTE', corte ? 'g-a' : 'g-d', 9, i ? 'end' : 'start');
        box(x - 50, 380, 100, 50, 'MOTOR ' + (i + 1), Math.round(e[i].ff) + ' KG/H', flui ? 'g-g' : 'g-a');
      });
      line('M90 300 L180 300', false); line('M220 300 L310 300', false);
      mk(svg, 'circle', { cx: 200, cy: 300, r: 16, fill: '#000', stroke: '#fff', 'stroke-width': 2 });
      mk(svg, 'line', { x1: 200, y1: 286, x2: 200, y2: 314, stroke: '#fff', 'stroke-width': 3 });
      T(svg, 200, 326, 'ALIM. CRUZADA FECHADA', 'g-w', 9);
      T(svg, 200, 456, `TOTAL ${Math.round(s.fuelQty)} KG · ${Math.round(s.fuelFlow)} KG/H`, s.warn.lowFuel ? 'g-a' : 'g-w', 13);
      T(svg, 200, 478, 'linha verde = combustível fluindo', 'g-d', 10);
    } else if (st.syn === 'elec') {
      // Modelo de energia.js: geradores → barras CA → retificadores → barras CC → essencial ← bateria; cargas embaixo.
      const EN = Painel.energia, R = EN.calcular(s), vivo = v => v ? '#3fe05a' : '#555';
      T(svg, 200, 18, 'ELÉTRICO', 'g-w', 15, 'middle', B);
      const caixa = (x, y, w, h, label, on, val) => { mk(svg, 'rect', { x, y, width: w, height: h, fill: '#000', stroke: on ? '#fff' : '#ffb020', 'stroke-width': 1.5 }); T(svg, x + w / 2, y + 13, label, on ? 'g-c' : 'g-a', 10.5); if (val) T(svg, x + w / 2, y + h - 9, val, on ? 'g-g' : 'g-a', 11, 'middle', B); };
      [0, 1].forEach(i => {
        const x = i ? 260 : 40, cx = x + 50;
        caixa(x, 32, 100, 38, 'GER ' + (i + 1), R.ger[i], R.ger[i] ? '115V 400Hz' : (EN.el(s).ger[i] === false ? 'DESLIG' : 'FALHA'));
        line(`M${cx} 70 L${cx} 92`, R.ger[i]);
        caixa(x, 92, 100, 30, 'BARRA CA ' + (i + 1), R.ca[i]);
        line(`M${cx} 122 L${cx} 140`, R.ca[i]);
        caixa(x, 140, 100, 34, 'RETIF. ' + (i + 1), R.tru[i], R.tru[i] ? '28V' : '0V');
        line(`M${cx} 174 L${cx} 192`, R.tru[i]);
        caixa(x, 192, 100, 30, 'BARRA CC ' + (i + 1), R.cc[i]);
        line(`M${cx} 222 L${cx} 246 L200 246 L200 262`, R.cc[i]);
      });
      // Ligações automáticas: um gerador (ou um retificador) alimenta os dois lados.
      const tieCa = R.ger[0] !== R.ger[1] && (R.ger[0] || R.ger[1]), tieCc = R.tru[0] !== R.tru[1] && (R.tru[0] || R.tru[1]);
      line('M140 107 L260 107', tieCa); if (tieCa) T(svg, 200, 101, 'LIGAÇÃO CA', 'g-a', 8.5);
      line('M140 207 L260 207', tieCc); if (tieCc) T(svg, 200, 201, 'LIGAÇÃO CC', 'g-a', 8.5);
      caixa(150, 262, 100, 30, 'BARRA ESSENCIAL', R.ess);
      line('M200 316 L200 292', R.bat);
      caixa(160, 316, 80, 34, 'BATERIA', R.bat, !R.bat ? 'DESLIG' : R.soBateria ? 'DESCARGA' : 'CARGA');
      // Cargas por barra: verde = alimentada; âmbar = sem energia; "CB" = disjuntor aberto.
      const col = { CC1: 10, ESS: 140, CC2: 270 };
      const n = { CC1: 0, ESS: 0, CC2: 0 };
      T(svg, 200, 364, R.rele ? 'CARGAS DA AVIÔNICA' : 'RELÉ DA AVIÔNICA DESLIGADO', R.rele ? 'g-d' : 'g-a', 10);
      for (const [b, x] of Object.entries(col)) T(svg, x, 380, EN.BARRAS[b], 'g-c', 9, 'start');
      for (const [id, [barra]] of Object.entries(EN.LRU)) {
        const y = 395 + n[barra]++ * 13, cb = EN.disjuntorFechado(s, id), on = EN.alimentado(s, id);
        T(svg, col[barra], y, (cb ? '' : 'CB ') + id, on ? 'g-g' : 'g-a', 10, 'start', B);
      }
    } else if (st.syn === 'hyd') {
      T(svg, 200, 20, 'HIDRÁULICO', 'g-w', 15, 'middle', B);
      [0, 1].forEach(i => {
        const x = i ? 210 : 20, ok = e[i].n2 >= 45, psi = Math.round(clamp(e[i].n2 / 60, 0, 1) * 3000 / 10) * 10;
        T(svg, x + 85, 55, 'SISTEMA ' + (i + 1), 'g-c', 13, 'middle', B);
        box(x, 70, 170, 50, 'RESERVATÓRIO', '92 %'); line(`M${x + 85} 120 L${x + 85} 150`);
        box(x, 150, 170, 50, 'BOMBA MOTOR ' + (i + 1), ok ? 'LIG' : 'BAIXA', ok ? 'g-g' : 'g-a', ok ? '#fff' : '#ffb020'); line(`M${x + 85} 200 L${x + 85} 230`, ok);
        box(x, 230, 170, 50, 'PRESSÃO', psi + ' PSI', ok ? 'g-g' : 'g-a'); line(`M${x + 85} 280 L${x + 85} 310`, ok);
      });
      box(20, 310, 360, 120, 'CONSUMIDORES', null);
      T(svg, 200, 352, 'FLAPS · TREM · FREIOS · SPOILERS', 'g-w', 13); T(svg, 200, 378, 'COMANDOS DE VOO (ambos os sistemas)', 'g-w', 13);
      T(svg, 200, 410, 'redundância: cada superfície recebe 2 sistemas', 'g-d', 11);
    } else {
      T(svg, 200, 20, 'STATUS', 'g-w', 15, 'middle', B);
      // Altitude de cabine: pressurização simplificada (no máximo 8.000 ft de cabine no teto).
      const cab = Math.max(0, Math.min(s.altitude, s.altitude * 0.2 + 200));
      const fogo = [0, 1].map(i => s.motorCtl[i].garrafa ? 'CARREGADA' : 'DESCARREG.');
      [['ÓLEO QTD (QT)', `${nf(e[0].oilQ, 1)} / ${nf(e[1].oilQ, 1)}`], ['VIBRAÇÃO', `${nf(e[0].vib, 1)} / ${nf(e[1].vib, 1)}`], ['APU', 'DESLIGADA'],
        ['ALT. CABINE', `${Math.round(cab / 100) * 100} FT`], ['TEMP. EXTERNA (SAT)', `${Math.round(s.sat)} °C`], ['PORTAS', 'FECHADAS'],
        ['EXTINTOR 1', fogo[0]], ['EXTINTOR 2', fogo[1]], ['OXIGÊNIO TRIP.', '1.750 PSI']].forEach(([a, b], i) => {
        T(svg, 30, 62 + i * 34, a, 'g-c', 14, 'start'); T(svg, 370, 62 + i * 34, b, b === 'DESCARREG.' ? 'g-a' : 'g-g', 15, 'end', B);
      });
      T(svg, 200, 470, 'página de manutenção: valores que não precisam ficar sempre na tela', 'g-d', 10);
    }
  }

  // ======================= Reserva integrada (sensores próprios: lê a verdade) =======================
  function isi(svg, s) {
    clear(svg);
    mk(svg, 'rect', { width: 200, height: 250, fill: '#000' });
    const g = clipRect(svg, 50, 30, 100, 160, { rx: 6 });
    const hz = mk(g, 'g', { transform: `rotate(${-s.roll} 100 110) translate(0 ${s.pitch * 3})` });
    mk(hz, 'rect', { x: -100, y: -400, width: 400, height: 510, fill: '#2a6fc9' }); mk(hz, 'rect', { x: -100, y: 110, width: 400, height: 400, fill: '#7b4a1e' });
    mk(hz, 'line', { x1: -100, y1: 110, x2: 300, y2: 110, stroke: '#fff' });
    for (const p of [-20, -10, 10, 20]) mk(hz, 'line', { x1: 85, y1: 110 - p * 3, x2: 115, y2: 110 - p * 3, stroke: '#fff' });
    mk(svg, 'path', { d: 'M70 110 L92 110 L92 116 M130 110 L108 110 L108 116', stroke: '#ffd200', 'stroke-width': 3, fill: 'none' });
    const alt = s.altitude + (s.sel.qnhStby - s.env.qnh) * 27;
    mk(svg, 'rect', { x: 4, y: 96, width: 42, height: 28, fill: '#000', stroke: '#fff' }); T(svg, 25, 110, Math.round(s.ias), 'g-w', 15, 'middle', B);
    mk(svg, 'rect', { x: 152, y: 96, width: 46, height: 28, fill: '#000', stroke: '#fff' }); T(svg, 175, 110, Math.round(alt / 10) * 10, 'g-w', 12, 'middle', B);
    T(svg, 25, 84, 'KT', 'g-d', 10); T(svg, 175, 84, 'FT', 'g-d', 10); T(svg, 175, 136, s.sel.qnhStby, 'g-c', 11);
    T(svg, 100, 14, 'RESERVA', 'g-d', 10); T(svg, 100, 212, 'HDG ' + pad3(s.heading), 'g-w', 14, 'middle', B);
    T(svg, 100, 236, 'bateria e sensores próprios', 'g-d', 9);
  }

  // ======================= Montagem e interação =======================
  const ativo = () => document.body.classList.contains('glass');
  let tLento = 1, tNd = 1;
  // Chamado a cada quadro pelo laço principal (main.js) com a aba visível.
  function update(s, dt, aba) {
    if (!ativo()) return;
    // Tendência da velocidade (kt em 10 s), filtrada.
    if (st.iasAnt != null && dt > 0) st.tend += ((s.ind.ias - st.iasAnt) / dt * 10 - st.tend) * Math.min(1, dt * 2);
    st.iasAnt = s.ind.ias;
    tLento += dt; tNd += dt;
    if (aba === 'principal') {
      pfd($('g-pfd'), s); isi($('g-isi'), s);
      if (tNd > 0.1) { nd($('g-nd'), $('g-nd-wx'), s, tNd); tNd = 0; }
      if (tLento > 0.2) { eicas($('g-eicas'), s, false); tLento = 0; }
    } else if (aba === 'motores' && tLento > 0.2) {
      eicas($('g-eicas2'), s, true); syn($('g-syn'), s); tLento = 0;
    }
  }
  const forcar = () => { tLento = tNd = 9; ndWxKey = ''; };

  if (typeof document !== 'undefined' && $('pfd-bezel')) {
    const s = sim.state;
    $('pfd-bezel').addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      s.sel.hsiSrc = b.dataset.src; Painel.nav.update(s);
    });
    $('nd-bezel').addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.p) st.ndPage = b.dataset.p;
      if (b.dataset.t) { st[b.dataset.t] = !st[b.dataset.t]; if (st[b.dataset.t] && b.dataset.t === 'terr') st.wx = false; if (st[b.dataset.t] && b.dataset.t === 'wx') st.terr = false; }
      if (b.dataset.r) st.ndRange = RANGES[clamp(RANGES.indexOf(st.ndRange) + +b.dataset.r, 0, RANGES.length - 1)];
      forcar();
    });
    // Painel EFIS (controles físicos da cabine glass).
    const efis = $('efis');
    if (efis) efis.addEventListener('click', ev => {
      const b = ev.target.closest('[data-efis]'); if (!b) return;
      const k = b.dataset.efis, S = s.sel;
      if (k === 'ARCO' || k === 'ROSA') st.ndModo = k;
      else if (['arpt', 'sta', 'wpt'].includes(k)) st[k] = !st[k];
      else if (k === 'RA' || k === 'BARO') S.minModo = k;
      else if (k === 'min-' || k === 'min+') {
        const d = k === 'min+' ? 1 : -1;
        if (S.minModo === 'BARO') S.da = clamp(S.da + d * 10, 0, 15000); else S.dh = clamp(S.dh + d * 10, 0, 2500);
      } else if (k === 'std') {
        // O ALT do piloto automático segura a altitude de pressão: a referência acompanha a troca do ajuste.
        const antes = S.std ? 1013 : S.qnh; S.std = !S.std; const d = ((S.std ? 1013 : S.qnh) - antes) * 27;
        if (s.ap && s.ap.vert === 'ALT' && s.ap.altHold != null) s.ap.altHold += d;
        Painel.sensores.indicados(s);
      }
      forcar();
    });
    $('syn-bezel').addEventListener('click', ev => {
      const b = ev.target.closest('button'); if (!b) return;
      st.syn = b.dataset.s; forcar();
    });
    // Estado dos botões das molduras (também quando a fonte do HSI muda pela cabine analógica).
    const sincronizar = () => {
      $('pfd-bezel').querySelectorAll('[data-src]').forEach(x => x.classList.toggle('on', x.dataset.src === s.sel.hsiSrc));
      $('nd-bezel').querySelectorAll('[data-p]').forEach(x => x.classList.toggle('on', x.dataset.p === st.ndPage));
      $('nd-bezel').querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', !!st[x.dataset.t]));
      if (efis) {
        efis.querySelectorAll('[data-efis]').forEach(x => {
          const k = x.dataset.efis;
          x.classList.toggle('on', k === st.ndModo || (['arpt', 'sta', 'wpt'].includes(k) && st[k]) || k === s.sel.minModo || (k === 'std' && !!s.sel.std));
        });
        $('efis-min').textContent = s.sel.minModo === 'BARO' ? s.sel.da + ' FT' : s.sel.dh + ' FT';
      }
      $('syn-bezel').querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', x.dataset.s === st.syn));
    };
    document.addEventListener('click', () => requestAnimationFrame(sincronizar));
    sincronizar();
    const tg = $('glass-toggle');
    tg.addEventListener('click', () => {
      const on = document.body.classList.toggle('glass');
      tg.setAttribute('aria-pressed', on); tg.textContent = on ? 'Cabine: glass' : 'Cabine: analógica';
      forcar();
    });
    let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(forcar, 150); });
    document.addEventListener('painel:aba', forcar);
  }

  Painel.glass = { st, update, forcar };
})();
