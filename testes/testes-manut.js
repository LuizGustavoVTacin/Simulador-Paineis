// Testes da etapa Diagnóstico D3: manutenção (registro de falhas, teste e troca, ligações e disjuntores).
(function () {
  const sim = Painel.sim, s = sim.state, sens = Painel.sensores, MT = Painel.manut;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    sim.applyPreset('cruzeiro'); sens.reset(s); Painel.ap.reset(s); s.falhas = {}; s.manut = MT.novo();
    passo();
    fn(v);
    s.falhas = {}; sim.applyPreset('cruzeiro'); sens.reset(s); s.manut = MT.novo();
  });
  function passo() { sens.update(s, 1); sens.indicados(s); Painel.nav.update(s); MT.update(s); }
  const log = () => s.manut.log.map(x => x.txt).join(' | ');

  teste('Manutenção: registro começa limpo num avião bom', v => {
    v.igual(s.manut.log.length, 0, log());
    v.igual(Object.keys(MT.sintomas(s)).length, 0, 'sem sintomas');
  });

  teste('Manutenção: ligação ADC 2 → telas — teste do ADC passa, teste da ligação acusa, reparo resolve', v => {
    s.falhas['busADC2-TELAS'] = true; passo();
    v.ok(/TELAS: SEM DADOS DO ADC 2/.test(log()), 'sintoma anotado: ' + log());
    v.igual(MT.testar(s, 'ADC2'), 'OK', 'ADC 2 bom');
    v.igual(MT.testarLigacao(s, 'ADC2-TELAS'), 'INTERROMPIDA', 'ligação acusada');
    v.ok(MT.repararLigacao(s, 'ADC2-TELAS'), 'reparo de uma ligação ruim');
    passo();
    v.ok(s.ind.adc[1].ok, 'dado volta');
    v.ok(/NORMALIZADO/.test(log()), 'registro anota a normalização');
    v.igual(s.manut.acoes.map(a => a.tipo).join(), 'teste,testeLig,reparo', 'ações registradas para a avaliação');
  });

  teste('Manutenção: pane interna do ADC 2 — o teste condena e a troca resolve; troca de peça boa fica registrada', v => {
    s.falhas.adc2 = true; passo();
    v.ok(/TELAS: SEM DADOS DO ADC 2/.test(log()), 'mesmo sintoma');
    v.igual(MT.testarLigacao(s, 'ADC2-TELAS'), 'OK', 'a ligação está boa');
    v.igual(MT.testar(s, 'ADC2'), 'FALHA INTERNA', 'o ADC está ruim');
    v.ok(MT.trocar(s, 'ADC2'), 'troca de peça defeituosa');
    passo(); v.ok(s.ind.adc[1].ok, 'ADC 2 de volta');
    v.ok(!MT.trocar(s, 'NAV1'), 'troca desnecessária');
    v.igual(s.manut.acoes.filter(a => a.tipo === 'troca' && a.res === 'bom').length, 1, 'uma troca de peça boa');
  });

  teste('Manutenção: disjuntor do GPS disparado — sem energia, não rearma; barra CC 2 em curto', v => {
    s.falhas.cbGPS = true; passo();
    v.ok(/DISJUNTOR GPS ABERTO/.test(log()) && /FMS: SEM DADOS DO GPS/.test(log()), log());
    v.igual(MT.testar(s, 'GPS'), 'SEM ENERGIA', 'teste: sem energia');
    v.ok(!MT.disjuntor(s, 'GPS', true), 'rearme não segura');
    v.ok(/DISPARA DE NOVO/.test(log()), 'anotado');
    delete s.falhas.cbGPS; v.ok(MT.disjuntor(s, 'GPS', true), 'sem o curto, rearma');
    s.falhas.barraCc2 = true; passo();
    v.ok(/BARRA CC 2 SEM TENSÃO/.test(log()) && /SISTEMA: TRANSPONDER E TCAS INOPERANTE/.test(log()), 'barra e cargas anotadas');
    v.ok(!/BARRA CC 1/.test(log()), 'sem falso alarme na CC 1');
  });
})();
