// Testes da etapa Diagnóstico D1: fontes, barras, disjuntores e a alimentação de cada componente.
(function () {
  const sim = Painel.sim, s = sim.state, E = Painel.energia, sens = Painel.sensores, ap = Painel.ap, al = Painel.alertas;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    sim.applyPreset('cruzeiro'); sens.reset(s); ap.reset(s); s.falhas = {}; s.fmsSis = { fonte: 1 };
    Object.assign(s.sel, { adc: 1, ahrs: 1 });
    fn(v);
    s.falhas = {}; sim.applyPreset('cruzeiro'); sens.reset(s);
  });
  const atualizar = () => { sens.update(s, 0.1); sens.indicados(s); Painel.nav.update(s); Painel.trafego.update(s, 0.1); };
  const tem = id => al.lista(s).some(m => m.id === id);
  const todos = () => Object.keys(E.LRU).filter(id => E.alimentado(s, id));

  teste('Elétrica: normal, tudo alimentado; perda de um gerador é coberta pela ligação CA', v => {
    v.igual(todos().length, Object.keys(E.LRU).length, 'todos os componentes alimentados');
    s.falhas.ger1 = true; atualizar();
    const R = E.calcular(s);
    v.ok(!R.ger[0] && R.ca[0] && R.ca[1], 'GER 2 alimenta as duas barras CA');
    v.ok(tem('ger1') && !tem('ca1'), 'só a mensagem GERADOR 1');
    v.igual(todos().length, Object.keys(E.LRU).length, 'nenhuma carga perdida');
    // Desligar a chave de um gerador tem o mesmo efeito; religar volta.
    delete s.falhas.ger1; E.gerador(s, 1);
    v.ok(!E.calcular(s).ger[1], 'GER 2 desligado pela chave');
    E.gerador(s, 1); v.ok(E.calcular(s).ger[1], 'religado');
  });

  teste('Elétrica: curto na barra CC 2 apaga o lado 2 (ADC, AHRS, NAV, FMS, transponder e datalink)', v => {
    s.falhas.barraCc2 = true; atualizar();
    for (const id of ['ADC2', 'AHRS2', 'NAV2', 'FMS2', 'XPDR', 'DATALINK']) v.ok(!E.alimentado(s, id), id + ' sem energia');
    for (const id of ['ADC1', 'AHRS1', 'NAV1', 'FMS1', 'GPS', 'IRS', 'TELAS']) v.ok(E.alimentado(s, id), id + ' alimentado');
    v.ok(!s.nav2.valid && s.tcas.ligado === false, 'NAV 2 sem sinal e TCAS desligado');
    for (const id of ['cc2', 'adc2f', 'ahrs2', 'nav2', 'fms2f', 'xpdr', 'dl']) v.ok(tem(id), 'CAS: ' + id);
    v.ok(!tem('adc1f') && !tem('cmpIas'), 'sem falso alarme do lado 1 nem do comparador');
    // Escolher o ADC 2 (sem dados): bandeiras e piloto automático desliga.
    ap.botao(s, 'AP'); v.ok(s.ap.ap, 'AP engatado com o lado 1');
    sens.fonte(s, 'adc'); v.ok(s.ind.adcOk === false, 'ADC 2 escolhido: sem dados');
    ap.step(s, sim.controls, 1 / 60, false); v.ok(!s.ap.ap, 'AP desliga sem dados do ar');
    sens.fonte(s, 'adc'); v.ok(s.ind.adcOk, 'de volta ao ADC 1');
  });

  teste('Elétrica: sem os dois geradores, só a bateria segura a barra essencial', v => {
    s.falhas.ger1 = s.falhas.ger2 = true; atualizar();
    const R = E.calcular(s);
    v.ok(R.soBateria && R.ess && !R.cc[0] && !R.cc[1], 'só a essencial, pela bateria');
    v.ok(tem('soBat'), 'CAS: SÓ BATERIA');
    v.igual(todos().sort().join(), ['ADC1', 'AHRS1', 'FMS1', 'NAV1', 'TELAS'].join(), 'só as cargas essenciais');
    v.ok(!s.sens.gps.valid && s.sens.irs.estado === 'OFF', 'GPS e IRS perdidos');
    ap.botao(s, 'AP'); v.ok(!s.ap.ap, 'sem o computador do piloto automático');
  });

  teste('Elétrica: disjuntores — puxado, rearmado e disparado por falha', v => {
    E.disjuntor(s, 'GPS', false); atualizar();
    v.ok(!E.alimentado(s, 'GPS') && !s.sens.gps.valid, 'disjuntor do GPS aberto: sem GPS');
    v.ok(E.calcular(s).cc[0], 'a barra continua viva (só aquela carga)');
    E.disjuntor(s, 'GPS', true); atualizar();
    v.ok(s.sens.gps.valid, 'rearmado: GPS de volta');
    s.falhas.cbTAWS = true; Painel.taws.update(s, 1);
    v.ok(!E.alimentado(s, 'TAWS') && tem('taws'), 'disparado por falha: TAWS FALHA');
    E.disjuntor(s, 'TAWS', true);
    v.ok(!E.disjuntorFechado(s, 'TAWS'), 'não rearma enquanto a falha existir');
    s.energia.avion = false;
    v.ok(!E.alimentado(s, 'ADC1') && al.lista(s).length === 0, 'relé da aviônica: tudo apagado, EICAS mudo');
  });
})();
