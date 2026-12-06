// Testes do voo guiado (js/guiado.js), do autoacelerador (ap.js) e da lista de estações do DME/DME.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, nav = Painel.nav, fms = Painel.fms;
  const ap = Painel.ap, gd = Painel.guiado, sens = Painel.sensores;
  const { angDiff } = Painel.util;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, Painel.tempo.ambiente);
    Painel.tempo.aplicar('calmo'); s.falhas = {};
    fn(v);
  });

  // Mesmo ciclo do laço de animação: navegação → voo guiado → piloto automático → física → sensores.
  function voar(seg, cada, ate) {
    const dt = 1 / 60;
    for (let t = 0, n = 0; t < seg - 1e-9; t += dt, n++) {
      fms.update(s.fms, s); nav.update(s);
      gd.step(s, c, dt, false);
      ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings();
      sens.update(s, dt);
      if (n % 60 === 0 && cada) cada(t);
      if (ate && ate()) return t;
    }
    return seg;
  }
  function cenario(nome) {
    Object.assign(c, { throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false });
    sim.applyPreset(nome);
    ap.reset(s); gd.reset(s);
    nav.update(s); sens.reset(s); fms.update(s.fms, s); nav.update(s);
  }
  const extremos = () => { const e = { ovs: 0, estol: 0, vsMax: 0, vsMin: 0 }; return [e, () => {
    if (s.warn.overspeed) e.ovs++; if (s.warn.stall) e.estol++;
    e.vsMax = Math.max(e.vsMax, s.vs); e.vsMin = Math.min(e.vsMin, s.vs);
  }]; };

  teste('Guiado: de 6.000 ft a 30.000 ft só escolhendo a altitude (subida gradual, velocidade pelo perfil)', v => {
    cenario('subida');
    gd.ligar(s, c);
    v.ok(s.ap.ap && s.ap.at, 'AP e A/T engatados');
    s.sel.alt = 30000;
    const [e, reg] = extremos();
    let ias10 = null;
    const t = voar(3600, tt => { reg(); if (ias10 == null && s.altInd > 12000) ias10 = s.ias; }, () => s.ap.vert === 'ALT' && s.altInd > 29000);
    voar(60, reg);
    v.perto(s.altInd, 30000, 50, 'nivelado em 30.000 ft');
    v.igual(s.ap.vert, 'ALT', 'modo vertical');
    v.ok(t > 600 && t < 2700, `tempo de subida ${(t / 60).toFixed(1)} min`);
    v.menor(e.vsMax, 6000, 'razão de subida máxima');
    v.igual(e.ovs, 0, 'sem sobrevelocidade'); v.igual(e.estol, 0, 'sem aviso de estol');
    v.maior(ias10, 260, 'acelera acima de 10.000 ft');
    v.perto(s.mach, 0.70, 0.02, 'Mach no nível');
    v.perto(s.ias, gd.perfil(s), 4, 'velocidade do perfil mantida pelo A/T');
    v.igual(s.ap.atModo, 'SPD', 'A/T em SPD nivelado');
  });

  teste('Guiado: descida de 25.000 ft a 5.000 ft, 250 kt abaixo de 10.000 ft, sem sobrevelocidade', v => {
    cenario('cruzeiro');
    gd.ligar(s, c);
    s.sel.alt = 5000;
    const [e, reg] = extremos();
    let viuVs = false;
    voar(2400, () => { reg(); viuVs = viuVs || (s.ap.vert === 'VS' && s.ap.atModo === 'SPD'); }, () => s.ap.vert === 'ALT' && s.altInd < 5500);
    voar(90, reg);
    v.ok(viuVs, 'desce em VS com o A/T em SPD');
    v.perto(s.altInd, 5000, 50, 'nivelado em 5.000 ft');
    v.igual(e.ovs, 0, 'sem sobrevelocidade');
    v.maior(e.vsMin, -2600, 'razão de descida razoável');
    v.perto(s.ias, 250, 5, '250 kt');
  });

  teste('Guiado: mudar o rumo faz a curva (até 25°) e mantém a altitude', v => {
    cenario('cruzeiro');
    gd.ligar(s, c);
    const alt = s.altInd; s.sel.hdg = Math.round((s.heading + 120) % 360);
    let bank = 0, erroAlt = 0;
    voar(120, () => { bank = Math.max(bank, Math.abs(s.roll)); erroAlt = Math.max(erroAlt, Math.abs(s.altInd - alt)); });
    v.perto(angDiff(s.heading, s.sel.hdg), 0, 1, 'rumo final');
    v.ok(bank <= 26 && bank > 15, `inclinação máxima ${bank.toFixed(1)}°`);
    v.menor(erroAlt, 60, 'altitude mantida');
  });

  teste('Guiado: decola sozinho do solo (flaps e trem automáticos) e sobe para a altitude escolhida', v => {
    cenario('solo');
    gd.ligar(s, c);
    voar(5);
    v.igual(s.guiado.fase, 'SOLO', 'aguarda no solo');
    v.ok(s.gs < 1, 'parado, freado');
    s.sel.alt = 8000;
    const [e, reg] = extremos();
    voar(900, reg, () => s.ap.vert === 'ALT' && s.altInd > 7500);
    voar(30, reg);
    v.igual(s.guiado.fase, 'VOO', 'fase');
    v.perto(s.altInd, 8000, 50, 'nivelado em 8.000 ft');
    v.ok(!c.gearDown && s.gearPos === 0, 'trem recolhido');
    v.igual(s.flaps, 0, 'flaps recolhidos');
    v.igual(e.estol, 0, 'sem aviso de estol');
    v.perto(s.ias, 250, 5, '250 kt');
  });

  teste('Guiado: o manche ou a manete devolvem o comando ao piloto', v => {
    cenario('cruzeiro');
    gd.ligar(s, c);
    gd.step(s, c, 1 / 60, true); ap.step(s, c, 1 / 60, true);
    v.ok(!s.guiado.on, 'guiado desligado pelo manche');
    v.ok(!s.ap.ap, 'AP desligado');
    gd.ligar(s, c);
    ap.botao(s, 'AT'); // equivalente a mexer na manete
    voar(1);
    v.ok(!s.guiado.on, 'guiado desligado sem o A/T');
  });

  teste('A/T: em SPD segura a velocidade selecionada numa mudança de 250 para 200 kt', v => {
    cenario('cruzeiro');
    ap.botao(s, 'AP'); ap.botao(s, 'ALT'); ap.botao(s, 'AT');
    s.sel.ias = 200;
    voar(150);
    v.perto(s.ias, 200, 3, 'IAS');
    v.igual(s.ap.atModo, 'SPD', 'modo');
  });

  const varrer = (la, lo, alt) => { Object.assign(s, { lat: la, lon: lo, altitude: alt }); sim.trim(); s.sens.dmedme.tScan = 9; sens.update(s, 1 / 60); return s.sens.dmedme; };

  teste('DME/DME: com uma só estação ao alcance, mostra qual é e o motivo da indisponibilidade', v => {
    cenario('cruzeiro');
    // Procura, mar adentro a partir das estações do litoral, um ponto onde só uma estação é ouvida.
    let D = null;
    busca: for (const st of db.vor) for (const rumo of [60, 90, 120, 150, 180]) for (const d of [90, 110, 130]) {
      const [la, lo] = db.destino(st.lat, st.lon, rumo, d);
      D = varrer(la, lo, 8000);
      if (D.est.length === 1) break busca;
    }
    v.ok(!D.valid, 'indisponível');
    v.igual(D.est.length, 1, 'uma estação ouvida');
    v.ok(D.motivo.includes(`só 1 estação (${D.est[0].id})`), `motivo: ${D.motivo}`);
    v.ok(D.perto.length > 1 && D.perto.some(e => !e.ouvida && e.motivo), 'lista as próximas não ouvidas com o motivo');
  });

  teste('DME/DME: alcance de 160 NM e estações mais próximas dão posição mais precisa', v => {
    cenario('cruzeiro');
    // Alto, sobre o mar, a 150 NM de Rede (litoral de SP): estações ouvidas além das 130 NM de serviço do VOR.
    const rde = db.buscar('RDE'), [la, lo] = db.destino(rde.lat, rde.lon, 150, 150);
    const longe = varrer(la, lo, 37000);
    v.ok(longe.est.some(e => e.dist > 130), 'estação ouvida além de 130 NM');
    v.ok(longe.est.every(e => e.dist <= 161), 'nada além de 160 NM');
    v.ok(longe.perto.some(e => !e.ouvida && /160 NM/.test(e.motivo)), 'as de mais longe aparecem como "além de 160 NM"');
    const anpLonge = longe.valid ? longe.anp : 9;
    const cgo = db.buscar('CGO'), perto = varrer(cgo.lat - 0.3, cgo.lon - 0.2, 20000);
    v.ok(perto.valid, 'perto de São Paulo: válido');
    v.menor(perto.anp, anpLonge, 'mais perto = ANP menor');
    v.menor(perto.anp, 0.4, 'ANP perto das estações');
  });
})();
