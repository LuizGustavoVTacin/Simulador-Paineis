// Testes da etapa Diagnóstico D4: casos com avaliação (cada caso tem sintoma, solução e nota).
(function () {
  const sim = Painel.sim, s = sim.state, sens = Painel.sensores, MT = Painel.manut, CS = Painel.casos;
  const passo = () => { sens.update(s, 1); sens.indicados(s); Painel.nav.update(s); MT.update(s); };
  const fim = () => { s.caso = null; s.falhas = {}; sim.applyPreset('cruzeiro'); sens.reset(s); s.manut = MT.novo(); };
  // Solução de cada caso: o que um técnico que acertou faria.
  const SOL = {
    adc2int: () => { MT.testar(s, 'ADC2'); MT.trocar(s, 'ADC2'); },
    adc2lig: () => { MT.testar(s, 'ADC2'); MT.testarLigacao(s, 'ADC2-TELAS'); MT.repararLigacao(s, 'ADC2-TELAS'); },
    gpscb: () => { MT.disjuntor(s, 'GPS', true); },
    tawscurto: () => { MT.disjuntor(s, 'TAWS', true); MT.trocar(s, 'TAWS'); MT.disjuntor(s, 'TAWS', true); },
    ger1: () => { MT.testar(s, 'GER1'); MT.trocar(s, 'GER1'); },
    lado2: () => { MT.testar(s, 'BARCC2'); MT.trocar(s, 'BARCC2'); },
    fmsap: () => { MT.testar(s, 'FMS1'); MT.testarLigacao(s, 'FMS1-FGC'); MT.repararLigacao(s, 'FMS1-FGC'); },
  };

  MiniTeste.teste('Casos: todo caso começa com sintoma e é resolvido pela solução certa com nota 100', v => {
    for (const C of CS.CASOS) {
      v.ok(!CS.iniciar(s, C.id), C.id + ' inicia'); passo();
      v.ok(!CS.consertado(s), C.id + ': há sintoma (' + Object.values(MT.sintomas(s)).join('; ') + ')');
      v.ok(SOL[C.id], C.id + ' tem solução no teste'); SOL[C.id](); passo();
      v.ok(CS.consertado(s), C.id + ': consertado (' + Object.values(MT.sintomas(s)).join('; ') + ')');
      const R = CS.entregar(s, C.causa);
      v.igual(R.nota, 100, C.id + ' nota');
      v.ok(!CS.ativo(s), 'caso fechado');
    }
    fim();
  });

  MiniTeste.teste('Casos: troca no chute, causa errada e avião não consertado', v => {
    CS.iniciar(s, 'adc2lig'); passo();
    MT.trocar(s, 'ADC2'); MT.trocar(s, 'NAV2'); passo(); // o relato engana: trocam o ADC de novo
    v.ok(!CS.consertado(s), 'trocar não resolve a ligação');
    let R = CS.entregar(s, 'lru:ADC2');
    v.igual(R.nota, 0, 'não consertado: sem nota'); v.ok(!R.certa, 'causa errada');
    CS.iniciar(s, 'adc2lig'); passo();
    MT.trocar(s, 'ADC2'); MT.repararLigacao(s, 'ADC2-TELAS'); passo();
    R = CS.entregar(s, 'lru:ADC2');
    v.igual(R.desnec, 1, 'uma troca desnecessária');
    v.igual(R.nota, 100 - 15 - 30, 'troca desnecessária e causa errada');
    v.igual(CS.entregar(s, 'x'), null, 'sem caso aberto, não entrega');
    fim();
  });
})();
