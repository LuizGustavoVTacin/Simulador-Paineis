// Receptores de navegação: VOR, ILS (localizador + rampa), DME, ADF e marcadores, calculados pela geometria entre a
// aeronave e as estações da base (navdb.js). Também monta o que o HSI e o RMI mostram, conforme a fonte selecionada.
// Lê o estado (posição, altitude, rádios, seleções) e escreve só os campos de saída:
//   s.nav1, s.nav2, s.adf1, s.adf2, s.markers, s.hsi, s.rmi.
(function () {
  const db = Painel.navdb;
  const { clamp, angDiff, mod } = Painel.util;
  const D2R = Math.PI / 180;

  // Sensibilidade dos indicadores (o HSI e o ADI têm 2 pontos de cada lado):
  const VOR_GRAUS_POR_PONTO = 5;      // fundo de escala 10°
  const LOC_GRAUS_POR_PONTO = 1.25;   // fundo de escala ≈ 2,5° (setor do localizador ≈ 5° no total)
  const GS_GRAUS_POR_PONTO = 0.35;    // fundo de escala 0,7°

  // Alcance por linha de visada (horizonte rádio): ≈ 1,23 × (√h1 + √h2), h em pés acima da estação, resultado em NM.
  const linhaDeVisada = (hAc, hAnt = 30) => 1.23 * (Math.sqrt(Math.max(0, hAc)) + Math.sqrt(hAnt));
  const alcance = (s, st, servico) => Math.min(servico, linhaDeVisada(s.altitude - (st.elev || 0)));
  const igual = (a, b) => Math.abs(a - b) < 0.004;

  // ---------- VHF NAV (VOR ou ILS, com DME associado) ----------
  function receptorNav(s, freq, obs) {
    const r = { freq, valid: false, dmeValid: false, id: null };
    if (!freq) return r;
    // Candidatas na frequência; vence a mais próxima que estiver ao alcance.
    const cands = [...db.vor, ...db.ils, ...db.dmeSo].filter(x => igual(x.freq, freq))
      .map(x => ({ x, ...db.distRumo(s.lat, s.lon, x.lat, x.lon) }))
      .sort((a, b) => a.d - b.d);
    for (const { x, d, b } of cands) {
      const servico = x.tipo === 'ILS' ? 25 : x.alcance;
      if (d > alcance(s, x, servico)) continue;
      r.id = x.id; r.st = x; r.tipo = x.tipo; r.dist = d;
      // DME: distância inclinada (em linha reta até a antena), não a distância no solo.
      const dz = (s.altitude - (x.elev || 0)) / 6076.1;
      if (x.dme !== false) { r.dme = Math.sqrt(d * d + dz * dz); r.dmeValid = true; } // há VOR sem DME
      if (x.tipo === 'VOR') {
        // Radial = rumo magnético DA estação até a aeronave, medido com a declinação da própria estação.
        const radial = mod(b + 180 - x.decl, 360);
        r.radial = radial;
        r.brg = mod(b - s.varMag, 360);            // marcação magnética PARA a estação (para o RMI)
        const desvioFrom = angDiff(obs, radial);
        r.from = Math.abs(desvioFrom) < 90;
        const erro = r.from ? -desvioFrom : angDiff(obs, radial + 180);
        r.dev = clamp(erro / VOR_GRAUS_POR_PONTO, -2.5, 2.5); r.erroGraus = erro; // sem limite de escala (piloto automático)
        r.valid = true; r.ils = false;
        // Cone de confusão: logo acima da estação o sinal fica instável e a bandeira aparece.
        if (d < (s.altitude - x.elev) / 6076.1 * Math.tan(50 * D2R)) r.valid = false;
      } else if (x.tipo === 'ILS') {
        // Localizador: ângulo entre o eixo da aproximação e a linha antena → aeronave.
        const off = angDiff(x.cursoV + 180, b + 180); // b é o rumo aeronave → antena; b+180 = antena → aeronave
        const lim = d <= 17 ? 35 : 10;                 // cobertura: ±35° até 17 NM, ±10° até 25 NM
        r.ils = true; r.cursoV = x.cursoV;
        r.cursoMag = mod(x.cursoV - s.varMag, 360);
        r.valid = Math.abs(off) <= lim;
        r.dev = clamp(off / LOC_GRAUS_POR_PONTO, -2.5, 2.5); r.erroGraus = off;
        r.from = false;
        // Rampa: ângulo de elevação visto da antena da rampa; até 10 NM e ±8° do eixo.
        const g = db.distRumo(s.lat, s.lon, x.gs.lat, x.gs.lon);
        const ang = Math.atan2((s.altitude - x.gs.elev) / 6076.1, g.d) / D2R;
        r.gsAng = ang; r.gsDist = g.d; r.rampa = x.rampa;
        r.gsValid = r.valid && g.d <= 10 && Math.abs(off) <= 8 && ang > 0.3;
        r.gsDev = clamp((x.rampa - ang) / GS_GRAUS_POR_PONTO, -2.5, 2.5); // positivo = rampa acima da aeronave
      } else {
        r.valid = false; r.ils = false; // DME sozinho: só distância
      }
      return r;
    }
    return r;
  }

  // ---------- ADF ----------
  function receptorAdf(s, khz) {
    const r = { khz, valid: false, id: null };
    const cands = db.ndb.filter(n => n.khz === khz).map(x => ({ x, ...db.distRumo(s.lat, s.lon, x.lat, x.lon) })).sort((a, b) => a.d - b.d);
    for (const { x, d, b } of cands) {
      // NDB em média frequência acompanha a curvatura da Terra (onda de superfície): sem limite de visada.
      if (d > x.alcance) continue;
      Object.assign(r, { valid: true, id: x.id, st: x, dist: d, brg: mod(b - s.varMag, 360), rel: mod(b - s.trk, 360) });
      return r;
    }
    return r;
  }

  // ---------- Marcadores ----------
  // Cada marcador irradia um leque vertical estreito: acende quando a aeronave passa por cima.
  function marcadores(s) {
    const out = { o: false, m: false, i: false };
    for (const m of db.marcadores) {
      const h = s.altitude - s.env.terrain;
      const raioPes = Math.max(600, 0.7 * h);
      const d = db.distRumo(s.lat, s.lon, m.lat, m.lon).d * 6076.1;
      if (h > 50 && d < raioPes) out[m.m] = true;
    }
    return out;
  }

  // ---------- O que o HSI e o RMI mostram ----------
  function hsi(s) {
    const src = s.sel.hsiSrc;
    if (src === 'FMS') {
      const f = s.fms && s.fms.out;
      if (!f || !f.valid) return { valid: false, fonte: 'FMS', crs: s.sel.crs1, dme: null };
      return { valid: true, fonte: 'FMS', crs: f.dtk, dev: clamp(-f.xtk / f.nmPorPonto, -2.5, 2.5), from: false, ils: false, dme: f.dist, id: f.toId };
    }
    const n = src === 'NAV2' ? s.nav2 : s.nav1, crs = src === 'NAV2' ? s.sel.crs2 : s.sel.crs1;
    // Com ILS, o desvio não depende do curso selecionado: o curso só orienta o desenho no HSI.
    return { valid: n.valid, fonte: src, crs, dev: n.dev, from: n.from, ils: n.ils, gsValid: n.gsValid, gsDev: n.gsDev,
      dme: n.dmeValid ? n.dme : null, id: n.id };
  }
  function rmi(s) {
    return [0, 1].map(i => {
      const modo = s.sel.rmi[i];
      const r = modo === 'ADF' ? s['adf' + (i + 1)] : s['nav' + (i + 1)];
      const ok = modo === 'ADF' ? r.valid : r.valid && r.tipo === 'VOR';
      return { valid: ok, brg: r.brg, fonte: modo + (i + 1) };
    });
  }

  function update(s) {
    // Receptor em pane (falha do instrutor): sem sinal, como se a estação estivesse fora do ar.
    const f = s.falhas || {}, pane = freq => ({ freq, valid: false, dmeValid: false, id: null, falha: true });
    if (Painel.energia && !Painel.energia.ok(s)) { // sem energia: todos os receptores apagados
      const sem = freq => ({ freq, valid: false, dmeValid: false, id: null, falha: true });
      Object.assign(s, { nav1: sem(s.radios.nav1.a), nav2: sem(s.radios.nav2.a), adf1: sem(s.radios.adf1.a), adf2: sem(s.radios.adf2.a), markers: { o: false, m: false, i: false } });
      s.hsi = hsi(s); s.rmi = rmi(s); return;
    }
    s.nav1 = f.nav1 ? pane(s.radios.nav1.a) : receptorNav(s, s.radios.nav1.a, s.sel.crs1);
    s.nav2 = f.nav2 ? pane(s.radios.nav2.a) : receptorNav(s, s.radios.nav2.a, s.sel.crs2);
    s.adf1 = f.adf ? pane(s.radios.adf1.a) : receptorAdf(s, s.radios.adf1.a);
    s.adf2 = f.adf ? pane(s.radios.adf2.a) : receptorAdf(s, s.radios.adf2.a);
    s.markers = marcadores(s);
    s.hsi = hsi(s);
    s.rmi = rmi(s);
  }

  Painel.nav = { update, receptorNav, receptorAdf, linhaDeVisada };
})();
