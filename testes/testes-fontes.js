// Testes da etapa Operação O2: seletores de fonte (ADC 1/2, AHRS 1/2) e comparadores.
(function () {
  const sim = Painel.sim, s = sim.state, sens = Painel.sensores, ap = Painel.ap, al = Painel.alertas;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    s.falhas = {}; Object.assign(s.sel, { adc: 1, ahrs: 1 });
    fn(v);
    s.falhas = {}; Object.assign(s.sel, { adc: 1, ahrs: 1 }); sens.indicados(s);
  });
  const tem = id => al.lista(s).some(m => m.id === id);

  teste('ADC: pitot 1 congelado dá IAS DIFERENTE; trocar para o ADC 2 devolve a velocidade certa', v => {
    sim.applyPreset('cruzeiro'); sens.reset(s);
    sens.indicados(s);
    v.perto(s.ind.ias, s.ias, 0.5, 'normal: indicada = real');
    v.ok(!tem('cmpIas'), 'sem discordância');
    s.falhas.pitot = true; sens.indicados(s);
    s.altitude -= 3000; sens.indicados(s); // descendo com o pitot preso: a indicada cai como um altímetro
    v.menor(s.ind.ias, s.ias - 30, 'ADC 1 errado');
    v.ok(tem('cmpIas'), 'comparador: IAS DIFERENTE');
    v.igual(sens.fonte(s, 'adc'), 2, 'ADC 2 selecionado');
    v.perto(s.ind.ias, s.ias, 0.5, 'ADC 2: velocidade certa');
    v.ok(tem('adc2'), 'aviso ADC 2 EM USO');
    v.ok(tem('cmpIas'), 'o comparador continua (o ADC 1 segue errado)');
    // Estática 2 obstruída: ADC 2 congela a altitude; o ADC 1 (estática boa) dá a certa.
    s.falhas = { estatica2: true }; sens.indicados(s);
    const alt0 = s.altInd; s.altitude += 1000; sens.indicados(s);
    v.perto(s.altInd, alt0, 1, 'ADC 2 com a altitude congelada');
    v.ok(tem('cmpAlt'), 'comparador: ALT DIFERENTE');
    sens.fonte(s, 'adc'); v.perto(s.altInd, s.altitude + (s.sel.qnh - s.env.qnh) * 27, 1, 'ADC 1: altitude certa');
  });

  teste('AHRS: falha do 1 derruba atitude e piloto automático; AHRS 2 devolve', v => {
    sim.applyPreset('cruzeiro'); sens.reset(s); ap.reset(s);
    s.falhas.ahrs = true; sens.update(s, 0.1); sens.indicados(s);
    v.ok(!s.ind.attOk, 'sem atitude (bandeira ATT)');
    ap.botao(s, 'AP');
    v.ok(!s.ap.ap, 'AP não engata sem atitude');
    sens.fonte(s, 'ahrs');
    v.ok(s.ind.attOk && s.ind.hdgOk, 'AHRS 2: atitude e rumo');
    ap.botao(s, 'AP');
    v.ok(s.ap.ap, 'AP engata com o AHRS 2');
    v.ok(tem('ahrsSel2') && tem('ahrs'), 'avisos AHRS 2 EM USO e AHRS 1 FALHA');
    // Rumo: AHRS 1 em giro livre com erro de 10° dá HDG DIFERENTE (os dois funcionando).
    s.falhas = {}; sens.update(s, 0.1); s.sens.ahrs.erro = 10; sens.indicados(s);
    v.ok(tem('cmpHdg'), 'comparador: HDG DIFERENTE');
    v.perto(s.ind.hdg, s.heading, 0.01, 'AHRS 2 mostra o rumo certo');
  });

  teste('STD: altímetro no ajuste padrão (1013) e volta ao QNH', v => {
    sim.applyPreset('cruzeiro'); sens.reset(s);
    s.env.qnh = 1020; s.sel.qnh = 1020; s.sel.std = false; sim.step(1 / 60); sens.indicados(s);
    v.perto(s.altInd, s.altitude, 1, 'QNH certo: indicada = verdadeira');
    s.sel.std = true; sim.step(1 / 60); sens.indicados(s);
    v.perto(s.altInd, s.altitude - 7 * 27, 1, 'STD com QNH 1020: indica 189 ft a menos (nível de voo)');
    s.sel.std = false; sim.step(1 / 60); sens.indicados(s);
    v.perto(s.altInd, s.altitude, 1, 'de volta ao QNH');
    s.env.qnh = 1013; s.sel.qnh = 1013;
  });

  teste('Energia: cabine fria apaga aviônica, alertas e receptores; ligar devolve tudo', v => {
    sim.applyPreset('frio'); sens.reset(s); ap.reset(s); Painel.nav.update(s); sens.update(s, 0.1); sens.indicados(s);
    v.ok(!Painel.energia.ok(s), 'bateria e aviônica desligadas');
    v.igual(al.lista(s).length, 0, 'EICAS apagado');
    v.ok(!s.ind.attOk, 'sem atitude nas telas');
    v.ok(!s.nav1.valid && !s.sens.gps.valid, 'sem receptores nem GPS');
    ap.botao(s, 'FD'); v.ok(!s.ap.fd, 'diretor de voo não liga');
    Painel.energia.alternar(s, 'bat');
    v.ok(!Painel.energia.ok(s), 'só a bateria não basta');
    Painel.energia.alternar(s, 'avion'); sens.update(s, 0.1); sens.indicados(s); Painel.nav.update(s);
    v.ok(s.ind.attOk && s.sens.gps.valid, 'atitude e GPS de volta');
    v.ok(s.nav1.valid, 'NAV 1 recebe o ILS de Guarulhos');
    ap.botao(s, 'FD'); v.ok(s.ap.fd, 'FD liga');
    sim.applyPreset('solo');
    v.ok(Painel.energia.ok(s), 'outros cenários começam com energia');
  });
})();
