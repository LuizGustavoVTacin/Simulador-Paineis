// Testes do modelo de voo (js/sim.js): coerência física básica, sistemas e avisos.
(function () {
  const { teste } = MiniTeste;
  const sim = Painel.sim, s = sim.state, c = sim.controls;
  // Cenários genéricos do modelo (cenarios.js, se carregado depois, troca a lista pelos cenários reais).
  const GENERICOS = sim.PRESETS;

  // Avança a simulação "seg" segundos em passos de 1/60 s, como o laço de animação fará.
  function voar(seg, dt = 1 / 60) {
    for (let t = 0; t < seg - 1e-9; t += dt) { sim.step(dt); sim.warnings(); }
  }
  // Ponto de partida conhecido: zera falhas de testes anteriores e aplica um cenário.
  function cenario(nome) {
    Object.assign(c, { throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false });
    // Modelo puro: sem a base de navegação nem o tempo (vento, temperatura e turbulência).
    Object.assign(sim.ambiente, { terreno: null, varMag: null, vento: null, isaDev: null, turbulencia: null });
    s.falhas = {};
    Object.assign(s.env, { qnh: 1013, terrain: 0 });
    const reais = sim.PRESETS;
    sim.PRESETS = GENERICOS; sim.applyPreset(nome); sim.PRESETS = reais;
  }

  teste('Cruzeiro compensado mantém altitude e velocidade por 60 s', v => {
    cenario('cruzeiro');
    const alt0 = s.altitude, ias0 = s.ias;
    voar(60);
    v.perto(s.altitude, alt0, 50, 'altitude');
    v.perto(s.ias, ias0, 2, 'velocidade');
    v.perto(s.vs, 0, 100, 'razão vertical');
  });

  teste('Reduzir a potência: velocidade cai, avião desce e EGT baixa', v => {
    cenario('cruzeiro');
    const alt0 = s.altitude, ias0 = s.ias, egt0 = s.eng[0].egt;
    c.throttle = 0;
    voar(60);
    v.menor(s.ias, ias0, 'velocidade');
    v.menor(s.altitude, alt0, 'altitude');
    v.menor(s.eng[0].egt, egt0, 'EGT');
    v.menor(s.vs, 0, 'razão vertical deveria ser negativa');
  });

  teste('Consumo de combustível coerente com o fluxo', v => {
    cenario('cruzeiro');
    const q0 = s.fuelQty, ff = s.fuelFlow;
    voar(360); // 6 min
    v.perto(q0 - s.fuelQty, ff / 10, ff / 10 * 0.05, 'kg consumidos em 6 min');
  });

  teste('Flaps se movem a 3°/s até o comando', v => {
    cenario('cruzeiro');
    c.flapsCmd = 20;
    voar(2);
    v.perto(s.flaps, 6, 0.2, 'flaps após 2 s');
    voar(8);
    v.igual(s.flaps, 20, 'flaps após 10 s');
  });

  teste('Trem de pouso leva 6 s para baixar', v => {
    cenario('cruzeiro');
    c.gearDown = true;
    voar(3);
    v.perto(s.gearPos, 0.5, 0.02, 'trem na metade');
    voar(3.1);
    v.igual(s.gearPos, 1, 'trem embaixo');
  });

  teste('Inclinar à direita faz o rumo aumentar', v => {
    cenario('cruzeiro');
    const h0 = s.heading;
    s.roll = 25;
    voar(10);
    v.maior(s.turnRate, 0, 'razão de curva');
    v.maior(Painel.util.angDiff(h0, s.heading), 5, 'variação de rumo em 10 s');
  });

  teste('Aviso de estol em baixa velocidade com flaps', v => {
    cenario('aproximacao');
    sim.warnings();
    v.ok(!s.warn.stall, 'não deveria avisar a 150 kt');
    s.ias = 90;
    sim.warnings();
    v.ok(s.warn.stall, 'deveria avisar a 90 kt');
  });

  teste('Aviso de sobrevelocidade acima da Vmo e com flaps', v => {
    cenario('cruzeiro');
    s.ias = sim.vmoAt(s.altitude) + 10;
    sim.warnings();
    v.ok(s.warn.overspeed, 'acima da Vmo');
    cenario('aproximacao');
    s.ias = 230;
    sim.warnings();
    v.ok(s.warn.overspeed, 'flaps estendidos acima de 200 kt');
  });

  teste('Vmo/Mmo: limite indicado cai com a altitude', v => {
    v.igual(sim.vmoAt(0), sim.K.VMO, 'ao nível do mar vale a Vmo');
    v.menor(sim.vmoAt(35000), sim.K.VMO, 'em altitude a Mmo limita');
  });

  teste('Aviso de combustível baixo abaixo de 500 kg', v => {
    cenario('cruzeiro');
    s.fuelQty = 400;
    sim.warnings();
    v.ok(s.warn.lowFuel);
  });

  teste('No solo, parado, a aeronave não afunda nem decola', v => {
    cenario('solo');
    voar(10);
    v.igual(s.altitude, 0, 'altitude');
    v.igual(s.vs, 0, 'razão vertical');
  });

  teste('Sem combustível o motor para (fica girando em moinho)', v => {
    cenario('cruzeiro');
    s.tanks = { l: 0, c: 0, r: 0 };
    voar(30);
    // Parado, mas girando "em moinho" pelo vento relativo (N1 baixo, sem empuxo).
    s.eng.forEach((e, i) => { v.menor(e.n1, 13, `N1 motor ${i + 1}`); v.ok(!e.running, `motor ${i + 1} parado`); });
    v.igual(s.fuelFlow, 0, 'fluxo');
  });

  teste('Tanque central é consumido primeiro; asas só depois', v => {
    cenario('cruzeiro');
    const t0 = Object.assign({}, s.tanks);
    voar(60);
    v.menor(s.tanks.c, t0.c, 'central');
    v.igual(s.tanks.l, t0.l, 'asa esquerda intacta');
    v.igual(s.tanks.r, t0.r, 'asa direita intacta');
    s.tanks.c = 0;
    voar(60);
    v.menor(s.tanks.l, t0.l, 'asa esquerda'); v.menor(s.tanks.r, t0.r, 'asa direita');
  });

  teste('Asa vazia sem tanque central: só o motor daquele lado para', v => {
    cenario('cruzeiro');
    s.tanks = { l: 0, c: 0, r: 1500 };
    voar(30);
    v.ok(!s.eng[0].running, 'motor 1 parado'); v.ok(s.eng[1].running, 'motor 2 funcionando');
  });

  teste('Dois motores com leituras próximas, mas não idênticas', v => {
    cenario('cruzeiro');
    const [a, b] = s.eng;
    v.perto(a.n1, b.n1, 1, 'N1'); v.ok(a.n1 !== b.n1, 'N1 idênticos'); v.perto(a.egt, b.egt, 15, 'EGT');
    v.perto(s.fuelFlow, a.ff + b.ff, 1e-9, 'fluxo total = soma');
  });

  teste('Mach e velocidade verdadeira crescem com a altitude (mesma IAS)', v => {
    cenario('cruzeiro');
    const m25 = s.mach, tas25 = s.tas;
    v.perto(m25, 0.62, 0.05, 'Mach a 25.000 ft e 250 kt');
    cenario('aproximacao'); s.ias = 250; sim.derived();
    v.menor(s.mach, m25, 'Mach menor em baixa altitude'); v.menor(s.tas, tas25, 'TAS menor');
  });

  teste('Altímetro: ajuste errado de QNH muda a altitude indicada (≈27 ft/hPa)', v => {
    cenario('aproximacao');
    v.perto(s.altInd, s.altitude, 0.5, 'com QNH correto');
    s.sel.qnh = s.env.qnh + 10; sim.derived();
    v.perto(s.altInd - s.altitude, 270, 1, 'QNH 10 hPa acima');
    v.perto(s.altIndStby, s.altitude, 0.5, 'reserva tem ajuste próprio');
  });

  teste('Rádio-altímetro mede a altura sobre o terreno', v => {
    cenario('aproximacao');
    s.env.terrain = 800; sim.derived();
    v.perto(s.ra, 2200, 0.5);
  });

  teste('Cenários ajustam as janelas do painel', v => {
    cenario('aproximacao');
    v.igual(s.sel.hdg, 270, 'rumo selecionado'); v.igual(s.sel.ias, 150, 'velocidade selecionada'); v.igual(s.sel.qnh, s.env.qnh, 'QNH');
  });
})();
