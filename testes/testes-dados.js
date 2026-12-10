// Testes da etapa Diagnóstico D2: barramentos de dados (componente bom, dado que não chega).
(function () {
  const sim = Painel.sim, s = sim.state, sens = Painel.sensores, ap = Painel.ap, al = Painel.alertas, D = Painel.dados;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    sim.applyPreset('cruzeiro'); sens.reset(s); ap.reset(s); s.falhas = {}; s.fmsSis = { fonte: 1 };
    Object.assign(s.sel, { adc: 1, ahrs: 1 });
    fn(v);
    s.falhas = {}; sim.applyPreset('cruzeiro'); sens.reset(s);
  });
  const atualizar = (dt = 0.1) => { sens.update(s, dt); sens.indicados(s); Painel.nav.update(s); Painel.fms.update(s.fms, s); };
  const tem = id => al.lista(s).some(m => m.id === id);
  function voar(seg) {
    for (let t = 0; t < seg; t += 1 / 60) {
      Painel.fms.update(s.fms, s); Painel.nav.update(s); ap.step(s, sim.controls, 1 / 60, false);
      sim.step(1 / 60); sens.update(s, 1 / 60); sens.indicados(s);
    }
  }

  teste('Dados: ADC 2 → telas interrompido — mesmo sintoma da pane, mas o computador passa no teste', v => {
    s.falhas['busADC2-TELAS'] = true; atualizar();
    const a2 = s.ind.adc[1];
    v.ok(!a2.ok && a2.bite, 'dado não chega, computador bom');
    v.ok(tem('adc2f'), 'na cabine: ADC 2 FALHA');
    v.ok(Painel.energia.alimentado(s, 'ADC2'), 'e alimentado');
    v.ok(!D.chega(s, 'ADC2-TELAS') && D.chega(s, 'ADC1-TELAS'), 'só a ligação do lado 2');
    // Pane do computador: aí o teste também falha.
    delete s.falhas['busADC2-TELAS']; s.falhas.adc2 = true; atualizar();
    v.ok(!s.ind.adc[1].ok && !s.ind.adc[1].bite, 'pane interna: teste falha');
  });

  teste('Dados: AHRS e NAV → telas; GPS e IRS → FMS', v => {
    s.falhas['busAHRS1-TELAS'] = true; atualizar();
    v.ok(!s.ind.attOk && s.sens.ahrs.ok, 'AHRS 1 bom, sem atitude nas telas');
    sens.fonte(s, 'ahrs'); v.ok(s.ind.attOk, 'AHRS 2 resolve');
    s.falhas = {}; Object.assign(s.sel, { ahrs: 1 });
    s.falhas['busNAV1-TELAS'] = true; atualizar();
    v.ok(!s.nav1.valid && tem('nav1'), 'NAV 1 sem sinal nas telas');
    s.falhas = { 'busGPS-FMS': true }; atualizar(10);
    v.ok(s.sens.gps.valid, 'o GPS continua com posição');
    v.ok(!s.sens.fusao.fonte.startsWith('GPS'), `o FMS usa outra fonte (${s.sens.fusao.fonte})`);
    v.ok(tem('fmsGps') && !tem('gps'), 'CAS: FMS SEM GPS (não GPS SEM POSIÇÃO)');
    s.falhas['busIRS-FMS'] = true; atualizar(10);
    v.ok(!/IRS/.test(s.sens.fusao.fonte) && tem('fmsIrs'), 'sem IRS na posição do FMS');
  });

  teste('Dados: FMS 1 → piloto automático — LNAV cai; trocar a fonte FMS resolve', v => {
    Object.assign(s.sel, { hsiSrc: 'FMS' });
    Painel.fms.diretoPara(s.fms, s, 'PAI'); Painel.fms.executar(s.fms, s); // na perna: o LNAV captura na hora
    for (const k of ['AP', 'LNAV']) ap.botao(s, k);
    voar(5);
    v.igual(s.ap.lat, 'LNAV', 'LNAV');
    s.falhas['busFMS1-FGC'] = true; voar(1);
    v.ok(s.ap.lat !== 'LNAV', 'LNAV cai');
    v.ok(tem('fmsFgc') && !tem('fms1f'), 'CAS: AP SEM DADOS DO FMS (o FMS 1 está bom)');
    Painel.fmsSis.trocarFonte(s); ap.botao(s, 'LNAV'); voar(5);
    v.igual(s.ap.lat, 'LNAV', 'LNAV pelo FMS 2');
  });
})();
