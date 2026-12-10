// VNAV: navegação vertical do FMS (etapa F3 do PLANO.md). Cálculos puros sobre s.fms; o piloto automático (ap.js) só
// pede o comando de cada passo (guiar) e o CDU mostra as páginas SUBIDA, CRUZEIRO e DESCIDA.
//
// Perfil vertical da rota ativa, a partir da aeronave:
//  - subida: razão do PRÓPRIO modelo de voo (sim.razaoSubida) na velocidade econômica, até o nível de cruzeiro,
//    nivelando nas restrições "ou abaixo"/"na altitude" da saída;
//  - descida: calculada DE TRÁS PARA A FRENTE, do fim da rota (cabeceira) até o nível de cruzeiro, com 3 NM por
//    1.000 ft corrigidos pelo vento de proa/cauda das camadas digitadas (DES), passando pelas restrições da chegada.
//    O ponto onde a descida encontra o cruzeiro é o T/D; onde a subida o alcança, o T/C.
//  - restrição de subida × descida: SID = subida; STAR/aproximação = descida; pontos em rota antes do T/D contam
//    como subida, depois dele como descida.
// Fases (s.fms.vfase): SUB → CRZ (perto do nível) → DES (passou o T/D). A descida "trava" até uma rota nova ou um
// nível de cruzeiro acima da aeronave.
//
// Entradas do piloto (s.fms.init, além do PERF INIT): vclb, vcrz, vdes (velocidade selecionada; null = econômica),
// ventoCrz { dir, vel }, ventosDes [{ alt, dir, vel }] (até 3 camadas; direção verdadeira de onde sopra) e
// rta { fix, t } (hora pedida em segundos desde 00:00Z, no relógio da simulação).
//
// Comando para o piloto automático (modo VNAV), em guiar():
//   SPD  subida: a arfagem mantém a velocidade do FMS e o autoacelerador dá potência de subida;
//   PTH  segue o perfil: nivelado no cruzeiro/restrição ou descendo na trajetória (razão da trajetória + correção);
//   ALT  parado na altitude do painel: o VNAV nunca atravessa a altitude selecionada (precisa baixá-la para descer).
// Números fictícios ou do próprio modelo de voo (regra 1).
(function () {
  const sim = Painel.sim, db = Painel.navdb, perf = Painel.fmsPerf;
  const { clamp, mod } = Painel.util;
  const D2R = Math.PI / 180;

  const P = {
    DES_NM_1000: perf.P.DESC_NM_POR_1000, // 3 NM por 1.000 ft sem vento
    RTA_MARGEM: 20,                       // RTA fora do cruzeiro: quanto a velocidade pode sair da econômica (kt)
    LIM_VEL: 250, LIM_ALT: 10000,         // limite de velocidade abaixo de 10.000 ft
    K_PTH: 4,                             // ft/min por pé de desvio da trajetória
    VS_DES_MAX: 4000,                     // razão máxima de descida comandada (ft/min)
    VS_CRZ_DES: 1000,                     // descida em cruzeiro (nível novo abaixo do atual)
    DESACEL_NM: 0.12,                     // NM por nó a reduzir antes de uma restrição de velocidade (+2 NM)
    CAPTURA_CRZ: 250,                     // a subida vira cruzeiro a 250 ft do nível
    RECALC: 1,                            // s entre recálculos do perfil
  };

  // ---------- Relógio da simulação (UTC, segundos desde 00:00Z) ----------
  // Começa na hora real e anda com o tempo SIMULADO (pausa e aceleração incluídas).
  function hora(s) {
    const t = s.sens ? s.sens.t : 0;
    if (s.relogio0 == null) { const d = new Date(); s.relogio0 = d.getUTCHours() * 3600 + d.getUTCMinutes() * 60 + d.getUTCSeconds() - t; }
    return mod(s.relogio0 + t, 86400);
  }
  const fmtHora = (seg, comSeg) => {
    if (seg == null) return '--:--';
    const x = mod(Math.round(seg), 86400), h = Math.floor(x / 3600), m = Math.floor(x / 60) % 60;
    return `${String(h).padStart(2, '0')}${String(m).padStart(2, '0')}${comSeg ? ':' + String(x % 60).padStart(2, '0') : ''}Z`;
  };
  // "1430" ou "143015" (Z opcional) → segundos.
  function lerHora(txt) {
    const m = /^(\d{2})(\d{2})(\d{2})?Z?$/.exec(String(txt).trim().toUpperCase());
    if (!m || +m[1] > 23 || +m[2] > 59 || (m[3] && +m[3] > 59)) return null;
    return +m[1] * 3600 + +m[2] * 60 + (m[3] ? +m[3] : 0);
  }

  // ---------- Vento ----------
  const lerVento = txt => {
    const m = /^(\d{1,3})\/(\d{1,3})$/.exec(String(txt).trim());
    if (!m || +m[1] > 360 || +m[2] > 250) return null;
    return { dir: +m[1] % 360, vel: +m[2] };
  };
  // Vento das camadas de descida numa altitude: interpolado; abaixo da camada mais baixa, diminui até zero no solo.
  function ventoDes(I, alt) {
    const L = (I.ventosDes || []).filter(Boolean).slice().sort((a, b) => a.alt - b.alt);
    if (!L.length) return null;
    const uv = w => [w.vel * Math.sin(w.dir * D2R), w.vel * Math.cos(w.dir * D2R)];
    let u, v;
    if (alt <= L[0].alt) { [u, v] = uv(L[0]).map(c => c * Math.max(0, alt) / Math.max(1, L[0].alt)); }
    else if (alt >= L[L.length - 1].alt) [u, v] = uv(L[L.length - 1]);
    else {
      const k = L.findIndex(w => w.alt >= alt), a = L[k - 1], b = L[k], x = (alt - a.alt) / (b.alt - a.alt);
      const A = uv(a), B = uv(b); u = A[0] + (B[0] - A[0]) * x; v = A[1] + (B[1] - A[1]) * x;
    }
    return { dir: mod(Math.atan2(u, v) / D2R, 360), vel: Math.hypot(u, v) };
  }
  // Componente de proa (+) ou cauda (−) para uma trajetória verdadeira.
  const proa = (w, trkV) => (w ? w.vel * Math.cos((w.dir - trkV) * D2R) : 0);

  // ---------- Velocidades ----------
  const init = f => f.init || (f.init = perf.novoInit());
  // IAS que dá uma TAS na altitude (inverso de sim.tas, por bisseção).
  function iasDeTas(tas, alt) {
    let a = 60, b = 450;
    for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (sim.tas(m, alt) < tas) a = m; else b = m; }
    return (a + b) / 2;
  }
  function velSubida(I, alt) {
    const E = perf.econ(I.ci);
    let v = Math.min(I.vclb || E.clbIas, sim.iasParaMach(E.clbMach, alt));
    if (alt < P.LIM_ALT - 100) v = Math.min(v, P.LIM_VEL);
    return v;
  }
  function velDescida(I, alt) {
    const E = perf.econ(I.ci);
    let v = Math.min(I.vdes || E.desIas, sim.iasParaMach(E.desMach, alt));
    if (alt < P.LIM_ALT + 500) v = Math.min(v, P.LIM_VEL);
    return v;
  }
  const velCruzeiro = (I, alt) => I.vcrz || perf.iasCruzeiro(alt, I.ci);

  // ---------- Perfil ----------
  function aplicar(h, r, subida) {
    if (!r || r.a1 == null) return h;
    if (r.tipo === '@') return r.a1;
    if (r.tipo === 'B') return Math.min(h, r.a1);
    if (r.tipo === 'A') return subida ? h : Math.max(h, r.a1);
    if (r.tipo === 'W') return subida ? Math.min(h, r.a1) : clamp(h, r.a2, r.a1);
    return h;
  }
  // Gradientes (ft por NM sobre o solo).
  function gradSubida(I, alt, gw) {
    const ias = velSubida(I, alt), roc = Math.max(300, sim.razaoSubida(ias, alt, gw, undefined, sim.motoresBons ? Math.max(1, sim.motoresBons()) : 2));
    return roc / Math.max(100, sim.tas(ias, alt)) * 60;
  }
  function gradDescida(I, alt, trkV) {
    const ias = velDescida(I, alt), tas = Math.max(150, sim.tas(ias, alt));
    const gs = Math.max(100, tas - proa(ventoDes(I, alt), trkV));
    return 1000 / P.DES_NM_1000 * tas / gs;
  }

  // Calcula o perfil da rota ativa a partir da posição estimada. null = sem rota ativa.
  function calcular(f, s) {
    if (!f || !f.ativo || !f.pontos[f.idx]) return null;
    const I = init(f), pos = s.posFms || s, alt = s.altitude;
    const crz = I.crz != null ? I.crz : Math.max(alt, s.sel.alt);
    const gw = perf.gwFms(f, s) || s.gw;
    // Pontos à frente, com a distância acumulada desde a aeronave e a trajetória verdadeira da perna que chega.
    const L = [];
    let d = 0, ant = { lat: pos.lat, lon: pos.lon };
    for (let k = f.idx; k < f.pontos.length; k++) {
      const p = f.pontos[k];
      if (p.proc === 'MA') break;
      const r = db.distRumo(ant.lat, ant.lon, p.lat, p.lon);
      // Aproximação com temperatura fria digitada (APPROACH REF): altitudes corrigidas (fms-sis.js).
      const rr = Painel.fmsSis ? Painel.fmsSis.restrCorrigida(f, p.alt, p) : p.alt;
      d += r.d; L.push({ id: p.id, d, r: rr, trk: r.b, lat: p.lat, lon: p.lon, proc: p.proc, tipo: p.tipo, de: ant }); ant = p;
    }
    if (!L.length) return null;
    const total = d, n = L.length;
    // Fim da descida: restrição da cabeceira ou 1.500 ft sobre o destino.
    const fim = L[n - 1], dest = db.buscar((f.plano || {}).dest || '');
    const altFim = fim.r && fim.r.a1 != null ? fim.r.a1 : (dest && dest.elev != null ? dest.elev : 0) + 1500;
    // Descida, de trás para a frente, aplicando as restrições dos pontos marcados como de descida (p.des).
    const descida = () => {
      const hD = new Array(n); hD[n - 1] = altFim;
      for (let i = n - 2; i >= 0; i--) {
        const g = gradDescida(I, hD[i + 1], L[i + 1].trk);
        let h = hD[i + 1] + (L[i + 1].d - L[i].d) * g;
        if (L[i].des) h = aplicar(h, L[i].r, false);
        hD[i] = h;
      }
      const g0 = gradDescida(I, hD[0], L[0].trk);
      // Altitude da trajetória de descida a "x" NM da aeronave (antes do 1º ponto, estende para trás).
      const pathAlt = x => {
        if (x <= L[0].d) return hD[0] + (L[0].d - x) * g0;
        for (let i = 1; i < n; i++) if (x <= L[i].d) return hD[i - 1] + (hD[i] - hD[i - 1]) * (x - L[i - 1].d) / Math.max(1e-6, L[i].d - L[i - 1].d);
        return hD[n - 1];
      };
      // T/D: último ponto (de trás para a frente) em que a trajetória ainda está abaixo do cruzeiro.
      let dTD = null;
      if (pathAlt(0) <= crz) dTD = -(crz - pathAlt(0)) / g0; // já passou (negativo)
      else for (let i = n - 1; i >= 0; i--) {
        const hA = i > 0 ? hD[i - 1] : pathAlt(0), dA = i > 0 ? L[i - 1].d : 0;
        if (hA >= crz && hD[i] < crz) { dTD = L[i].d - (L[i].d - dA) * (crz - hD[i]) / Math.max(1e-6, hA - hD[i]); break; }
      }
      return { hD, g0, pathAlt, dTD: dTD == null ? 0 : dTD };
    };
    // Restrição de subida × descida: SID = subida, STAR/aproximação = descida; em rota, conforme a posição em
    // relação ao T/D (duas passadas: o T/D só com a chegada, depois com os pontos em rota depois dele).
    for (const p of L) p.des = p.proc === 'STAR' || p.proc === 'APP';
    const D1 = descida();
    for (const p of L) if (!p.proc && p.d >= D1.dTD) p.des = true;
    const { hD, g0, pathAlt, dTD } = D1 && L.some(p => !p.proc && p.des) ? descida() : D1;
    // Subida, para a frente.
    const hC = new Array(n);
    let h = alt, dAnt = 0, dTC = null, nivel = null, nivelId = null;
    for (let i = 0; i < n; i++) {
      const seg = L[i].d - dAnt, gc = gradSubida(I, h, gw);
      let hn = h + seg * gc;
      if (dTC == null && h < crz - 1 && hn >= crz) dTC = dAnt + (crz - h) / gc;
      hn = Math.min(hn, crz);
      if (!L[i].des) {
        const lim = aplicar(hn, L[i].r, true);
        if (lim < hn - 1) { if (nivel == null) { nivel = lim; nivelId = L[i].id; } hn = Math.max(h, lim); }
      }
      hC[i] = hn; h = hn; dAnt = L[i].d;
    }
    const prev = L.map((p, i) => ({ id: p.id, d: p.d, alt: Math.min(hC[i], hD[i], crz) }));
    // Ponto (lat/lon) a "x" NM ao longo da rota, para desenhar T/C e T/D.
    const pontoEm = x => {
      if (x == null || x < 0 || x > total) return null;
      for (const p of L) if (x <= p.d) { const r = db.distRumo(p.de.lat, p.de.lon, p.lat, p.lon), dd = x - (p.d - r.d); const c = db.destino(p.de.lat, p.de.lon, r.b, Math.max(0, dd)); return { lat: c[0], lon: c[1] }; }
      return null;
    };
    const tc = dTC != null && dTC < dTD ? { d: dTC, ...pontoEm(dTC) } : null;
    const td = dTD > 0 && dTD < total ? { d: dTD, ...pontoEm(dTD) } : null;
    // Razão da trajetória aqui (ft/min, negativa) e o desvio vertical (+ = acima da trajetória).
    const gsAqui = Math.max(100, s.gs || 200);
    const k = L.findIndex(p => p.d > 0.01), gAqui = k <= 0 ? g0 : (hD[k - 1] - hD[k]) / Math.max(1e-6, L[k].d - L[k - 1].d);
    return { crz, L, prev, hD, pathAlt, dTD, dTC, tc, td, total, altFim, nivel, nivelId,
      vsPath: -gAqui * gsAqui / 60, path0: pathAlt(0), vdev: alt - pathAlt(0) };
  }

  // Fase do voo para o FMS (com memória: a descida não volta para cruzeiro sozinha).
  function fase(f, s, V) {
    if (!V) return null;
    const alt = s.altitude;
    let F = f.vfase || 'SUB';
    if (s.altitude <= s.env.terrain + 1) F = 'SUB';
    else if (F === 'DES') { if (V.crz > alt + 500 && V.dTD > 5) F = 'SUB'; }
    else if (V.dTD <= 0.5) F = 'DES';
    else if (alt >= V.crz - P.CAPTURA_CRZ) F = 'CRZ';
    else F = 'SUB';
    f.vfase = F;
    return F;
  }

  // Velocidade-alvo do FMS (IAS) na fase atual, com restrições de velocidade.
  function velocidade(f, s, V, F) {
    const I = init(f), alt = s.altitude;
    let v;
    if (F === 'SUB') {
      v = velSubida(I, alt);
      const vr = alt > P.LIM_ALT && rtaIas(f, s, V); // RTA na subida: acima do limite de velocidade, até ±20 kt da econômica
      if (vr) v = clamp(vr, v - P.RTA_MARGEM, v + P.RTA_MARGEM);
      const r = V.L.find(p => p.r && p.r.vel && !p.des);
      if (r) v = Math.min(v, r.r.vel);
    } else if (F === 'CRZ') v = rtaIas(f, s, V) || velCruzeiro(I, alt);
    else {
      v = velDescida(I, alt);
      const vr = alt > P.LIM_ALT && rtaIas(f, s, V); // RTA na descida: idem (as restrições da chegada continuam mandando)
      if (vr) v = clamp(vr, v - P.RTA_MARGEM, v + P.RTA_MARGEM);
      // Restrições à frente (começa a reduzir antes) e as já passadas na chegada.
      for (const p of V.L) if (p.r && p.r.vel && p.d - (v - p.r.vel) * P.DESACEL_NM - 2 <= 0) v = Math.min(v, p.r.vel);
      for (let k = 0; k < f.idx; k++) { const p = f.pontos[k]; if (p.alt && p.alt.vel && (p.proc === 'STAR' || p.proc === 'APP')) v = Math.min(v, p.alt.vel); }
    }
    return Math.round(clamp(v, 120, sim.vmoAt(alt) - 10));
  }

  // ---------- RTA: hora pedida num fixo ----------
  // Distância até o fixo pela rota; a velocidade de cruzeiro é a que chega na hora (vento de cruzeiro incluído),
  // entre a mínima limpa (1,3 × estol) e a Vmo − 10. Fora disso: RTA IMPOSSÍVEL.
  function rta(f, s, V) {
    const I = init(f), R = I.rta;
    if (!R || !R.fix || R.t == null || !V) return null;
    const p = V.L.find(x => x.id === R.fix);
    if (!p) return { fix: R.fix, t: R.t, passou: true };
    const agora = hora(s), falta = mod(R.t - agora + 43200, 86400) - 43200; // −12 h…+12 h
    const gs = Math.max(100, s.gs || 100);
    const eta = agora + p.d / gs * 3600;
    let ias = null, impossivel = false;
    if (falta > 30) {
      const w = perf.ventoPrevisto(f, s, p.trk, p.d, V.crz);
      const tasReq = p.d / (falta / 3600) + w;
      const alt = s.altitude, vMin = Math.max(sim.vEstol(0, 0, s.gw) * 1.3, 180), vMax = sim.vmoAt(alt) - 10;
      const i0 = iasDeTas(tasReq, alt);
      ias = clamp(i0, vMin, vMax); impossivel = Math.abs(ias - i0) > 3;
    } else impossivel = falta < -30 || p.d > 1;
    return { fix: R.fix, t: R.t, d: p.d, eta, erro: mod(eta - R.t + 43200, 86400) - 43200, ias: ias != null ? Math.round(ias) : null, impossivel };
  }
  const rtaIas = (f, s, V) => { const r = rta(f, s, V); return r && !r.passou && r.ias; };

  // ---------- Estado calculado (cache) ----------
  let cache = { t: -1, f: null, ativo: null, v: null };
  function estado(s) {
    const f = s.fms; if (!f || (Painel.fmsSis && Painel.fmsSis.inop(s))) return null;
    const t = s.sens ? s.sens.t : 0;
    if (cache.f !== f || cache.ativo !== f.pontos || cache.idx !== f.idx || Math.abs(t - cache.t) >= P.RECALC || cache.t < 0) {
      const V = calcular(f, s);
      cache = { t, f, ativo: f.pontos, idx: f.idx, v: V };
    }
    const V = cache.v;
    if (!V) { f.vfase = null; return null; }
    // Altitude da trajetória e desvio sempre do instante (a posição anda entre os recálculos).
    const andou = Math.max(0, (t - cache.t) * (s.gs || 0) / 3600);
    const path0 = V.pathAlt(andou);
    const E = Object.assign({}, V, { path0, vdev: s.altitude - path0, dTD: V.dTD - andou, dTC: V.dTC != null ? V.dTC - andou : null });
    E.fase = fase(f, s, E);
    E.ias = velocidade(f, s, E, E.fase); E.rta = rta(f, s, E);
    return E;
  }
  function invalidar() { cache.t = -1; }

  // ---------- Comando para o piloto automático ----------
  // a = s.ap; devolve { sub, vs (ft/min, nos modos PTH/ALT), ias, alvo (altitude) } ou null (VNAV indisponível).
  const disponivel = s => !!(s.fms && s.fms.ativo && s.fms.pontos[s.fms.idx]) && s.altitude > s.env.terrain + 400;
  function guiar(s, a, K_ALT) {
    const V = estado(s); if (!V) return null;
    const alt = s.altInd, sel = s.sel.alt, vs = s.vs;
    const nivelar = (alvo, sub) => {
      if (a.vnavSub !== sub || a.vnavAlvo !== alvo) { a.vnavSub = sub; a.vnavAlvo = alvo; }
      return { sub, alvo, vs: clamp((alvo - alt) * K_ALT, -Math.max(500, Math.abs(vs)), Math.max(500, Math.abs(vs))), ias: V.ias };
    };
    // Captura: perto do alvo (pela razão atual), passa a nivelar.
    const perto = alvo => Math.abs(alvo - alt) <= Math.abs(vs) / K_ALT + 30;
    if (V.fase === 'SUB') {
      const segura = () => (a.vnavSub && a.vnavSub !== 'SPD' && a.vnavAlvo != null ? a.vnavAlvo : Math.round(alt));
      let fmsAlvo = V.nivel != null ? Math.min(V.nivel, V.crz) : V.crz;
      if (fmsAlvo < alt - 50) fmsAlvo = segura(); // já acima da restrição: não sobe mais (nem desce)
      let limite = Math.min(fmsAlvo, sel), sub = sel < fmsAlvo - 1 ? 'ALT' : 'PTH';
      if (limite < alt - 50) { limite = segura(); sub = 'ALT'; }
      const subir = () => { a.vnavSub = 'SPD'; a.vnavAlvo = limite; return { sub: 'SPD', alvo: limite, ias: V.ias }; };
      if (a.vnavSub === 'SPD') return limite > alt && !perto(limite) ? subir() : nivelar(limite, sub);
      // Já nivelando nesse alvo: continua (histerese, para não alternar SPD/PTH na captura).
      if (a.vnavSub && Math.abs((a.vnavAlvo != null ? a.vnavAlvo : -1e9) - limite) < 1) return nivelar(limite, sub);
      return limite > alt + 100 && !perto(limite) ? subir() : nivelar(limite, sub);
    }
    if (V.fase === 'CRZ') {
      if (V.crz < alt - 100 && sel < alt - 50) { // nível novo abaixo: desce a 1.000 ft/min, sem passar do painel
        const alvo = Math.max(V.crz, sel);
        if (perto(alvo)) return nivelar(alvo, alvo === sel && sel > V.crz ? 'ALT' : 'PTH');
        a.vnavSub = 'PTH'; a.vnavAlvo = null; return { sub: 'PTH', alvo, vs: -P.VS_CRZ_DES, ias: V.ias };
      }
      return nivelar(Math.abs(V.crz - alt) < 300 ? V.crz : a.vnavAlvo != null ? a.vnavAlvo : Math.round(alt), 'PTH');
    }
    // Descida: sem baixar a altitude do painel, mantém o nível (mensagem AJUSTE ALT DO PAINEL).
    if (sel >= alt - 50) return nivelar(a.vnavSub === 'ALT' && a.vnavAlvo != null ? a.vnavAlvo : Math.round(alt), 'ALT');
    if (a.vnavSub === 'ALT' && Math.abs(alt - sel) < 60 && Math.abs(vs) < 400) return nivelar(sel, 'ALT');
    let cmd = V.vsPath + (V.path0 - alt) * P.K_PTH;
    cmd = clamp(cmd, -P.VS_DES_MAX, 0);
    if (alt - sel <= Math.abs(Math.min(vs, cmd)) / K_ALT + 30) return nivelar(sel, 'ALT');
    a.vnavSub = 'PTH'; a.vnavAlvo = null;
    return { sub: 'PTH', alvo: sel, vs: cmd, ias: V.ias };
  }

  // ---------- Entradas (CDU) ----------
  function setVel(f, qual, txt) {
    const I = init(f);
    if (txt === 'DELETE') { I[qual] = null; return null; }
    const v = +txt;
    if (!(v >= 140 && v <= 340) || v % 1) return 'FORA DA FAIXA';
    I[qual] = v; invalidar(); return null;
  }
  function setVentoCrz(f, txt) {
    const I = init(f);
    if (txt === 'DELETE') { I.ventoCrz = null; return null; }
    const w = lerVento(txt); if (!w) return 'FORMATO: 270/40';
    I.ventoCrz = w; invalidar(); return null;
  }
  // Camada de vento de descida: "FL250 270/40", "250 270/40" ou só "270/40" (vai para a altitude da linha).
  function setVentoDes(f, k, txt) {
    const I = init(f); I.ventosDes = I.ventosDes || [null, null, null];
    if (txt === 'DELETE') { I.ventosDes[k] = null; invalidar(); return null; }
    const m = /^(?:(FL)?(\d{2,5})\s*)?(\d{1,3}\/\d{1,3})$/.exec(String(txt).trim().toUpperCase().replace(/\s+/g, ' '));
    if (!m) return 'FORMATO: FL250 270/40';
    const w = lerVento(m[3]); if (!w) return 'FORMATO: FL250 270/40';
    let alt = m[2] != null ? (m[1] || +m[2] < 1000 ? +m[2] * 100 : +m[2]) : I.ventosDes[k] && I.ventosDes[k].alt;
    if (alt == null) alt = [30000, 20000, 10000][k];
    if (!(alt >= 1000 && alt <= 45000)) return 'FORA DA FAIXA';
    I.ventosDes[k] = { alt, ...w }; invalidar(); return null;
  }
  function setRtaFix(f, id) {
    const I = init(f);
    if (id === 'DELETE') { I.rta = null; return null; }
    if (!f.ativo || !f.pontos.slice(f.idx).some(p => p.id === id)) return 'FIXO FORA DA ROTA';
    I.rta = { fix: id, t: I.rta && I.rta.t != null ? I.rta.t : null }; return null;
  }
  function setRtaHora(f, txt) {
    const I = init(f), t = lerHora(txt);
    if (!I.rta || !I.rta.fix) return 'ESCOLHA O FIXO';
    if (t == null) return 'FORMATO: 1430 OU 143000';
    I.rta.t = t; return null;
  }

  // ---------- Mensagens (fila do FMS, fms-perf.js) ----------
  const vnavAtivo = s => s.ap && (s.ap.ap || s.ap.fd) && s.ap.vert === 'VNAV';
  perf.MSGS.push(
    // Só perto do T/D (até 10 NM depois): mais tarde, nivelar na altitude do painel é intencional (controle).
    { k: 'mcpAlt', t: 'AJUSTE ALT DO PAINEL', c: s => { const V = vnavAtivo(s) && estado(s); return !!V && V.fase === 'DES' && V.dTD > -10 && s.sel.alt >= s.altInd - 50 && V.altFim < s.altInd - 300; } },
    { k: 'arrasto', t: 'AUMENTE O ARRASTO', c: s => { const V = vnavAtivo(s) && estado(s); return !!V && V.fase === 'DES' && s.ap.vnavSub === 'PTH' && s.ias > V.ias + 12 && Painel.sim.controls.throttle < 0.05; } },
    { k: 'rta', t: 'RTA IMPOSSÍVEL', c: s => { const V = estado(s), r = V && V.rta; return !!r && !r.passou && r.impossivel; } },
  );

  Painel.vnav = { P, hora, fmtHora, lerHora, lerVento, ventoDes, proa, iasDeTas, calcular, estado, invalidar, guiar, disponivel, rta,
    setVel, setVentoCrz, setVentoDes, setRtaFix, setRtaHora, velSubida, velDescida };
})();
