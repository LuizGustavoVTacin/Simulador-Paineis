// Tráfego simulado e TCAS (sistema anticolisão). Os outros aviões são pontos que voam em linha reta, com razão
// vertical constante; o TCAS calcula a posição relativa de cada um e classifica:
//   OUTRO (losango vazado), PRÓXIMO (losango cheio: até 6 NM e ±1.200 ft),
//   TA = aviso de tráfego (círculo âmbar: colisão possível em ~40 s) e
//   RA = aviso de resolução (quadrado vermelho: ~25 s; o TCAS manda subir ou descer).
// Simplificação didática do critério "tau" (tempo até a menor distância = distância ÷ velocidade de aproximação),
// sem as tabelas por faixa de altitude nem a coordenação entre aviões. Fonte: FAA AC 20-151 e "Introduction to
// TCAS II Version 7.1" (FAA, gratuitos).
// O TCAS depende do transponder: desligado em STBY e ALT; em TA só avisa.
(function () {
  const sim = Painel.sim, db = Painel.navdb;
  const D2R = Math.PI / 180;
  const K = { TAU_TA: 40, TAU_RA: 25, DALT_TA: 850, DALT_RA: 600, DMOD_TA: 0.55, DMOD_RA: 0.35, PROX_NM: 6, PROX_FT: 1200, ALCANCE: 40 };

  // Situações de tráfego para o instrutor. Cada alvo: marcação relativa (°), distância (NM), altitude relativa (ft),
  // rumo relativo ao nosso (°), velocidade (kt) e razão vertical (ft/min).
  const PRESETS = {
    nenhum: { nome: 'Sem tráfego', alvos: [] },
    normal: { nome: 'Tráfego normal (sem conflito)', alvos: [
      [40, 14, 1000, 180, 250, 0], [-70, 9, -2000, 90, 220, -500], [150, 20, 3000, 0, 280, 0], [-20, 30, -4000, 160, 300, 1500]] },
    conflito: { nome: 'Conflito de frente (gera TA e RA)', alvos: [[0, 0, 300, 180, 0, 0]] },
  };

  function novo() { return { preset: 'nenhum', alvos: [], ta: false, ra: false, sentido: 0, alvoRa: null }; }

  // Cria os alvos em volta da aeronave. No "conflito", o intruso vem de frente para cruzar em ~60 s, 300 ft acima.
  function aplicar(nome, s = sim.state) {
    const P = PRESETS[nome] || PRESETS.nenhum;
    const T = s.tcas = Object.assign(novo(), { preset: nome });
    const rumoV = s.trk;
    P.alvos.forEach(([brg, d, dAlt, rumoRel, vel, vs], i) => {
      let lat, lon, rumo = (rumoV + rumoRel + 360) % 360, gs = vel;
      if (nome === 'conflito') {
        gs = Math.max(180, s.gs);
        const dist = (s.gs + gs) / 3600 * 60;
        [lat, lon] = db.destino(s.lat, s.lon, rumoV, dist);
      } else [lat, lon] = db.destino(s.lat, s.lon, (rumoV + brg + 360) % 360, d);
      T.alvos.push({ id: 'T' + (i + 1), lat, lon, alt: s.altitude + dAlt, rumo, gs, vs, cls: 'OUTRO' });
    });
    return T;
  }

  // Move os alvos e classifica (chamado a cada passo da física).
  function update(s, dt) {
    if (!s.tcas) s.tcas = novo();
    const T = s.tcas, noSolo = s.ra < 50;
    // O TCAS só funciona com o transponder em TA ou TA/RA; em TA, as ordens (RA) viram avisos (TA).
    const modo = s.radios && s.radios.xpdr ? s.radios.xpdr.mode : 'TA/RA';
    T.ligado = (modo === 'TA' || modo === 'TA/RA') && !(Painel.energia && !Painel.energia.alimentado(s, 'XPDR'));
    // Vetor da nossa velocidade (kt) em leste/norte.
    const ve = s.gs * Math.sin(s.trk * D2R), vn = s.gs * Math.cos(s.trk * D2R);
    let ta = false, ra = null;
    for (const a of T.alvos) {
      [a.lat, a.lon] = db.destino(a.lat, a.lon, a.rumo, a.gs * dt / 3600);
      a.alt += a.vs * dt / 60;
      const { d, b } = db.distRumo(s.lat, s.lon, a.lat, a.lon);
      const re = d * Math.sin(b * D2R), rn = d * Math.cos(b * D2R);
      const ae = a.gs * Math.sin(a.rumo * D2R), an = a.gs * Math.cos(a.rumo * D2R);
      const vre = ae - ve, vrn = an - vn;
      const fecha = -(re * vre + rn * vrn) / Math.max(d, 1e-6); // kt de aproximação (positivo = chegando)
      const tau = fecha > 1 ? d / fecha * 3600 : Infinity;
      const dAlt = a.alt - s.altitude, vsRel = a.vs - s.vs;
      // Altitude relativa prevista no ponto de maior aproximação (se o tau for finito).
      const dAltCpa = isFinite(tau) ? dAlt + vsRel * tau / 60 : dAlt;
      const altPerto = lim => Math.abs(dAlt) < lim || (isFinite(tau) && Math.abs(dAltCpa) < lim && Math.abs(dAlt) < lim * 3);
      Object.assign(a, { dist: d, brgV: b, dAlt, tau, fecha });
      let cls = d <= K.PROX_NM && Math.abs(dAlt) <= K.PROX_FT ? 'PROX' : 'OUTRO';
      if (!noSolo && T.ligado) {
        if ((tau < K.TAU_TA || d < K.DMOD_TA) && altPerto(K.DALT_TA)) cls = 'TA';
        if ((tau < K.TAU_RA || d < K.DMOD_RA) && altPerto(K.DALT_RA) && s.ra > 1000 && modo === 'TA/RA') cls = 'RA';
      }
      a.cls = cls;
      if (cls === 'TA') ta = true;
      if (cls === 'RA' && (!ra || a.tau < ra.tau)) ra = a;
    }
    // O RA mantém o sentido escolhido enquanto durar; intruso acima → descer, abaixo → subir.
    if (ra) { if (!T.ra || T.alvoRa !== ra.id) T.sentido = ra.dAlt > 0 ? -1 : 1; T.alvoRa = ra.id; }
    else { T.sentido = 0; T.alvoRa = null; }
    T.ra = !!ra; T.ta = ta || !!ra;
    // Alvos muito longe somem (o tráfego "segue viagem").
    T.alvos = T.alvos.filter(a => a.dist < 80);
  }

  Painel.trafego = { K, PRESETS, novo, aplicar, update };
})();
