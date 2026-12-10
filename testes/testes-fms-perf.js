// Testes da etapa F1 do FMS: peso no modelo de voo, ciclos AIRAC, posição do IRS, PERF INIT, velocidades e mensagens.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, fms = Painel.fms;
  const perf = Painel.fmsPerf, sens = Painel.sensores, ap = Painel.ap, gd = Painel.guiado;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, Painel.tempo.ambiente);
    Painel.tempo.aplicar('calmo'); s.falhas = {}; s.zfw = sim.K.ZFW_PADRAO;
    fn(v);
  });
  function voar(seg) {
    const dt = 1 / 60;
    for (let t = 0; t < seg - 1e-9; t += dt) {
      fms.update(s.fms, s); Painel.nav.update(s);
      gd.step(s, c, dt, false); ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings(); sens.update(s, dt);
    }
    perf.update(s);
  }
  function cenario(nome) {
    Object.assign(c, { throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false });
    sim.applyPreset(nome);
    ap.reset(s); gd.reset(s);
    s.sens = sens.novo({ semente: 7 }); sens.update(s, 0);
  }
  const rota = (orig, dest, wps = []) => { fms.editar(s.fms, m => { m.orig = orig; m.dest = dest; m.wps = wps; }); fms.executar(s.fms, s); };

  teste('Peso: mais pesado estola mais alto e precisa de mais ângulo de ataque; o peso cai com o combustível', v => {
    cenario('cruzeiro');
    v.perto(s.gw, sim.K.PESO_REF, 1, 'peso de referência no cenário padrão');
    const leve = sim.vEstol(0, 0, 26000), pesado = sim.vEstol(0, 0, 38000);
    v.perto(pesado / leve, Math.sqrt(38000 / 26000), 1e-6, 'estol cresce com a raiz do peso');
    const gw0 = s.gw; voar(60);
    v.menor(s.gw, gw0, 'queimou combustível');
    v.perto(s.gw, s.zfw + s.fuelQty, 1e-6, 'peso = ZFW + combustível');
    // Mesmo voo nivelado compensado, mais pesado: mais arfagem (mais AoA) e mais potência.
    sim.trim(); const p0 = s.pitch, m0 = c.throttle;
    s.zfw += 6000; sim.trim();
    v.maior(s.pitch, p0, 'mais ângulo de ataque');
    v.maior(c.throttle, m0, 'mais potência');
  });

  teste('AIRAC: ciclos de 28 dias com o número do ano; troca de base só no solo', v => {
    v.igual(perf.ciclo(perf.cicloEm(Date.UTC(2026, 0, 22))).id, '2601', 'primeiro ciclo de 2026');
    v.igual(perf.ciclo(perf.cicloEm(Date.UTC(2026, 11, 9))).id, '2612', 'dezembro de 2026');
    v.igual(perf.ciclo(perf.cicloEm(Date.UTC(2026, 11, 9))).texto, '26NOV-23DEZ/26', 'vigência');
    v.igual(perf.ciclo(perf.cicloEm(Date.UTC(2025, 0, 22))).id, '2413', 'véspera do 2501');
    cenario('solo');
    const b = perf.base(s.fms), k = b.ativa;
    v.ok(!perf.baseVencida(s.fms), 'base em vigor');
    v.igual(perf.trocarBase(s.fms, s), null, 'troca no solo');
    v.igual(b.ativa, k + 1, 'próxima virou ativa');
    v.ok(perf.baseVencida(s.fms), 'a próxima ainda não está em vigor');
    perf.update(s);
    v.ok(s.fms.msgs.lista.includes('base'), 'mensagem BASE DE DADOS VENCIDA');
    perf.trocarBase(s.fms, s);
    cenario('cruzeiro');
    v.igual(perf.trocarBase(s.fms, s), 'SÓ NO SOLO', 'em voo não troca');
  });

  teste('POS INIT: sem posição o IRS não termina; latitude errada é rejeitada; longitude errada fica no IRS', v => {
    cenario('solo');
    sens.irsKnob(s, 'OFF'); voar(1); sens.irsKnob(s, 'NAV');
    voar(605);
    v.igual(s.sens.irs.estado, 'ALIGN', 'esperando a posição');
    v.ok(s.fms.msgs.lista.includes('irsPos'), 'ENTRE POSIÇÃO DO IRS');
    v.igual(sens.irsPosicao(s, -s.lat, s.lon), 'LATITUDE REJEITADA PELO IRS', 'N/S trocado');
    // Longitude 1° a oeste (~55 NM): aceita, e o IRS passa a errar isso.
    v.igual(sens.irsPosicao(s, s.lat, s.lon - 1), null, 'aceita');
    voar(2);
    v.igual(s.sens.irs.estado, 'NAV', 'alinhado');
    v.ok(!s.fms.msgs.lista.includes('irsPos'), 'mensagem sumiu');
    v.perto(s.sens.irs.err.e, -55, 2, 'erro para oeste (NM)');
    v.ok(s.fms.msgs.lista.includes('pos'), 'VERIFIQUE POSIÇÃO (IRS longe do GPS)');
  });

  teste('POS INIT: posição longe da última conhecida pede confirmação; formato de coordenadas', v => {
    cenario('solo');
    sens.irsKnob(s, 'OFF'); voar(1); sens.irsKnob(s, 'NAV'); voar(5);
    v.igual(sens.irsPosicao(s, s.lat, s.lon + 2), 'LONGE DA ÚLTIMA POSIÇÃO: CONFIRME', 'primeira vez');
    v.igual(sens.irsPosicao(s, s.lat, s.lon + 2), null, 'mesma entrada de novo: aceita');
    const p = perf.lerCoord('S2326.1W04628.4');
    v.perto(p.lat, -(23 + 26.1 / 60), 1e-9, 'latitude'); v.perto(p.lon, -(46 + 28.4 / 60), 1e-9, 'longitude');
    v.igual(perf.fmtCoord(p.lat, p.lon), 'S2326.1W04628.4', 'ida e volta');
    v.igual(perf.lerCoord('S2375.0W04628.4'), null, 'minutos ≥ 60');
  });

  teste('PERF INIT: entradas, faixas, altitudes ótima/máxima e mensagens de nível e peso', v => {
    cenario('solo');
    const F = s.fms;
    v.igual(perf.setZfw(F, s, 15000), 'FORA DA FAIXA', 'abaixo do peso vazio');
    v.igual(perf.setZfw(F, s, 27000), null, 'ZFW');
    v.igual(perf.gwFms(F, s), 27000 + s.fuelQty, 'peso = ZFW digitado + combustível medido');
    v.igual(perf.setGw(F, s, 32000), null, 'peso bruto digitado');
    v.perto(F.init.zfw, 32000 - s.fuelQty, 1, 'ZFW calculado');
    v.igual(perf.setCi(F, 1000), 'FORA DA FAIXA', 'CI até 999');
    v.igual(perf.setCrz(F, 'FL350'), null, 'FL350'); v.igual(F.init.crz, 35000, 'em pés');
    v.igual(perf.lerAltitude('370'), 37000, 'nível'); v.igual(perf.lerAltitude('24000'), 24000, 'pés');
    const leve = perf.altitudes(27000), pesado = perf.altitudes(38000);
    v.maior(leve.max, pesado.max, 'mais pesado sobe menos');
    v.igual(leve.max - leve.opt, 2000, 'ótima abaixo da máxima');
    perf.setZfw(F, s, 31500); s.tanks = { l: 3000, c: 2600, r: 3000 }; s.fuelQty = 8600;
    perf.setCrz(F, 'FL410'); perf.update(s);
    v.ok(F.msgs.lista.includes('maxAlt'), 'NÍVEL ACIMA DO MÁXIMO');
    v.ok(F.msgs.lista.includes('mtow'), 'PESO ACIMA DO MÁXIMO (no solo)');
    // CLR apaga; volta só se a condição sumir e voltar.
    while (F.msgs.lista[0] !== 'maxAlt') perf.apagarMsg(F);
    perf.apagarMsg(F); perf.update(s);
    v.ok(!F.msgs.lista.includes('maxAlt'), 'apagada continua apagada');
    perf.setCrz(F, 'FL250'); perf.update(s); perf.setCrz(F, 'FL410'); perf.update(s);
    v.ok(F.msgs.lista.includes('maxAlt'), 'reaparece');
  });

  teste('Cost index: maior CI = mais rápido; previsão de combustível pela rota e COMBUSTÍVEL INSUFICIENTE', v => {
    cenario('solo');
    const lento = perf.econ(0), rapido = perf.econ(150);
    v.maior(rapido.crzMach, lento.crzMach, 'Mach de cruzeiro'); v.maior(rapido.clbIas, lento.clbIas, 'IAS de subida');
    v.menor(perf.econ(999).crzMach, sim.K.MMO, 'abaixo da Mmo');
    const F = s.fms;
    rota('SBGR', 'SBGL', ['BCO', 'PAI']);
    perf.setZfw(F, s, 27000); perf.setCrz(F, 'FL250'); perf.setCi(F, 40); perf.setReserva(F, 1200);
    const p = perf.prever(F, s);
    v.perto(p.dist, 190, 40, 'distância SBGR → SBGL pela rota (NM)');
    v.maior(p.kg, 500, 'consome algo'); v.menor(p.kg, 2500, 'mas não absurdo');
    v.maior(p.min, 25, 'tempo (min)'); v.menor(p.min, 70, 'tempo (min)');
    v.perto(p.gwPouso, perf.gwFms(F, s) - p.kg, 1e-6, 'peso de pouso');
    // Pouco combustível: previsão abaixo da reserva.
    s.tanks = { l: 600, c: 0, r: 600 }; s.fuelQty = 1200; perf.update(s);
    perf.update(s); // a previsão é guardada por 0,5 s
    v.ok(perf.prever(F, s).efob < 1200, 'chega abaixo da reserva');
  });

  teste('TAKEOFF REF: a V1 baixa quando a aceleração-parada não cabe na pista; pista curta demais avisa', v => {
    cenario('solo');
    const F = s.fms;
    v.igual(perf.pistaDecolagem(F), null, 'sem pista escolhida');
    fms.editar(F, m => { m.orig = 'SBGR'; m.dest = 'SBRJ'; }); fms.escolher(F, 'pistaDep', '10L'); fms.executar(F, s);
    const gr = perf.pistaDecolagem(F);
    v.ok(gr && gr.rw === '10L' && gr.m > 3000 && gr.m < 4200, `Guarulhos 10L: ${gr && gr.m} m`);
    const longa = perf.vDecolagem(10, 34000, gr);
    v.igual(longa.v1, longa.vr - 3, 'pista longa: V1 normal'); v.ok(!longa.limitada && !longa.curta && longa.asd < gr.m, `A-P ${longa.asd} m`);
    v.maior(perf.acelParada(130, 10, 34000), perf.acelParada(115, 10, 34000), 'V1 maior, mais pista');
    v.maior(perf.acelParada(120, 10, 36000), perf.acelParada(120, 10, 28000), 'mais peso, mais pista');
    v.maior(perf.acelParada(120, 10, 30000, 8000), perf.acelParada(120, 10, 30000, 0), 'mais alto, mais pista');
    fms.editar(F, m => { m.orig = 'SBRJ'; m.dest = 'SBGR'; }); fms.escolher(F, 'pistaDep', '20L'); fms.executar(F, s);
    const sd = perf.pistaDecolagem(F);
    v.ok(sd && sd.m > 1100 && sd.m < 1500, `Santos Dumont 20L: ${sd && sd.m} m`);
    const leve = perf.vDecolagem(20, 30000, sd);
    v.ok(leve.limitada && !leve.curta && leve.asd <= sd.m && leve.v1 < leve.vr - 3, `V1 reduzida para ${leve.v1} (VR ${leve.vr})`);
    const pesada = perf.vDecolagem(10, 38000, sd);
    v.ok(pesada.curta, 'peso demais para a pista');
    perf.setZfw(F, s, 38000 - s.fuelQty > sim.K.MZFW ? sim.K.MZFW : 38000 - s.fuelQty); perf.setFlapsDecolagem(F, s, 10);
    if (perf.vDecolagem(10, perf.gwFms(F, s), sd).curta) { perf.aceitarVelocidade(F, s, 'v1', null); v.ok(F.msgs.lista.includes('pistaCurta'), 'mensagem PISTA CURTA'); }
  });

  teste('Previsões: sem vento digitado, o FMS usa o vento medido no cruzeiro; com digitado, mistura pela distância', v => {
    cenario('cruzeiro');
    const F = s.fms; perf.preencher(F, s, { crz: Math.round(s.altitude / 100) * 100 }); fms.update(F, s);
    const trk = 60;
    s.windDir = trk; s.windSpd = 60; // proa pura
    v.perto(perf.ventoPrevisto(F, s, trk, 500, F.init.crz), 60, 0.01, 'sem digitado: medido para tudo');
    F.init.ventoCrz = { dir: trk + 180, vel: 40 }; // digitado: cauda de 40
    v.perto(perf.ventoPrevisto(F, s, trk, 100, F.init.crz), 60, 0.01, 'perto: só o medido');
    v.perto(perf.ventoPrevisto(F, s, trk, 400, F.init.crz), (60 * 200 - 40 * 200) / 400, 0.01, 'longe: média pela distância');
    v.perto(perf.ventoPrevisto(F, s, trk, 400, F.init.crz + 10000), -40, 0.01, 'longe do nível de cruzeiro: só o digitado');
    F.init.ventoCrz = null;
    const dest = db.buscar(F.plano.dest), b = db.distRumo(s.lat, s.lon, dest.lat, dest.lon).b;
    s.windDir = b; s.windSpd = 80; const contra = perf.prever(F, s);
    s.windDir = b + 180; const favor = perf.prever(F, s);
    v.maior(contra.min, favor.min, 'vento de proa medido aumenta o tempo'); v.maior(contra.kg, favor.kg, 'e o consumo');
    s.windSpd = 0;
  });

  teste('TAKEOFF REF: velocidades pelo peso DIGITADO; mudar ZFW ou flaps apaga as aceitas', v => {
    cenario('solo');
    const F = s.fms;
    v.igual(perf.aceitarVelocidade(F, s, 'vr', null), 'FALTA ZFW OU FLAPS', 'sem dados');
    perf.setZfw(F, s, 27000); perf.setFlapsDecolagem(F, s, 10);
    for (const k of ['vr', 'v1', 'v2']) v.igual(perf.aceitarVelocidade(F, s, k, null), null, 'aceita ' + k);
    v.ok(s.sel.v1 < s.sel.vr && s.sel.vr < s.sel.v2, 'V1 < VR < V2');
    const vr10 = s.sel.vr;
    perf.setFlapsDecolagem(F, s, 20);
    v.igual(s.sel.vr, null, 'flaps mudou: velocidades apagadas');
    v.ok(F.msgs.lista.includes('vDel'), 'VELOCIDADES DE DECOLAGEM APAGADAS');
    perf.aceitarVelocidade(F, s, 'vr', null);
    v.menor(s.sel.vr, vr10 + 1, 'flaps 20: VR menor ou igual');
    // ZFW digitado 5 t abaixo do real: VR menor que a do peso verdadeiro (o erro do exercício).
    perf.setZfw(F, s, 22000); perf.setFlapsDecolagem(F, s, 10); perf.aceitarVelocidade(F, s, 'vr', null);
    v.menor(s.sel.vr, perf.vDecolagem(10, s.gw).vr, 'VR baixa com ZFW errado');
    v.igual(perf.aceitarVelocidade(F, s, 'v1', 190), 'V1 MAIOR QUE VR', 'V1 > VR recusada');
    s.sel.v1 = s.sel.vr = s.sel.v2 = null;
  });

  teste('APPROACH REF: VREF pelo peso de pouso previsto vai para o velocímetro e para o pouso guiado', v => {
    cenario('aproximacao');
    const F = s.fms;
    v.igual(perf.aceitarVref(F, s, 30), 'FALTA ZFW', 'sem ZFW');
    perf.setZfw(F, s, 27000);
    v.igual(perf.aceitarVref(F, s, 30), null, 'flaps 30');
    v.igual(s.sel.vref, F.init.app.vref, 'bug do velocímetro');
    v.igual(F.init.app.vref, perf.vref(30, s.gw), 'sem rota: peso atual');
    perf.setZfw(F, s, 31500); s.tanks = { l: 2500, c: 2000, r: 2500 }; s.fuelQty = 7000;
    perf.aceitarVref(F, s, 30);
    v.maior(gd.vapp(s), 125, 'pesado: aproximação acima do mínimo do voo guiado');
    v.igual(gd.vapp(s), F.init.app.vref + 5, 'VAPP = VREF + 5');
  });

  teste('Cenário em voo já vem com o FMS inicializado; no solo, vazio', v => {
    cenario('cruzeiro');
    v.igual(s.fms.init.zfw, s.zfw, 'ZFW'); v.ok(s.fms.init.crz >= 25000, 'nível');
    v.ok(perf.prever(s.fms, s) != null, 'previsão disponível');
    cenario('solo');
    v.igual(s.fms.init.zfw, null, 'solo: a inicializar');
    v.igual(s.sel.v1, null, 'sem velocidades de decolagem');
  });
})();
