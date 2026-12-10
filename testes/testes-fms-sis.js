// Testes da etapa F5 do FMS: FMS duplo (pane e troca de fonte), datalink da companhia e correção de temperatura fria.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, fms = Painel.fms;
  const perf = Painel.fmsPerf, sens = Painel.sensores, ap = Painel.ap, gd = Painel.guiado, V = Painel.vnav, FS = Painel.fmsSis;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, Painel.tempo.ambiente);
    Painel.tempo.aplicar('calmo'); s.falhas = {}; s.zfw = sim.K.ZFW_PADRAO; s.fmsSis = { fonte: 1 };
    fn(v);
  });
  function voar(seg) {
    const dt = 1 / 60;
    for (let t = 0; t < seg - 1e-9; t += dt) {
      fms.update(s.fms, s); Painel.nav.update(s);
      gd.step(s, c, dt, false); ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings(); sens.update(s, dt); FS.update(s);
    }
    perf.update(s);
  }
  function cenario(nome) {
    Object.assign(c, { throttle: 0.6, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false });
    sim.applyPreset(nome);
    ap.reset(s); gd.reset(s);
    s.sens = sens.novo({ semente: 7 }); sens.update(s, 0);
    s.fms.vfase = null; s.fms.dl = null; V.invalidar();
    fms.update(s.fms, s);
  }
  function chegadaGaleao() {
    cenario('cruzeiro');
    perf.preencher(s.fms, s, { crz: 25000 });
    fms.escolher(s.fms, 'star', 'PABEB1A'); fms.escolher(s.fms, 'starTrans', 'VUREP'); fms.escolher(s.fms, 'app', 'ILS10');
    fms.editar(s.fms, m => { m.wps = m.wps.filter(x => x !== 'DISC'); });
    fms.executar(s.fms, s); fms.update(s.fms, s); V.invalidar();
  }

  teste('FMS duplo: pane do FMS da fonte derruba LNAV e VNAV; trocar a fonte devolve a orientação com os mesmos dados', v => {
    chegadaGaleao();
    s.sel.hsiSrc = 'FMS';
    for (const k of ['AP', 'LNAV', 'VNAV', 'AT']) ap.botao(s, k);
    voar(5);
    v.igual(FS.modo(s), 'DUAL', 'sincronizados');
    v.igual(s.ap.lat, 'LNAV', 'LNAV'); v.igual(s.ap.vert, 'VNAV', 'VNAV');
    // Pane do FMS 2 (não é a fonte): nada muda para o AP.
    s.falhas.fms2 = true; voar(2);
    v.igual(FS.modo(s), 'SINGLE (FMS 1)', 'sistema simples');
    v.igual(s.ap.lat, 'LNAV', 'LNAV continua (fonte é o FMS 1)');
    delete s.falhas.fms2;
    // Pane do FMS 1 (a fonte).
    s.falhas.fms1 = true; voar(2);
    v.ok(s.fms.out.inop && !s.fms.out.valid, 'sem orientação');
    v.igual(s.ap.lat, 'ROL', 'LNAV cai para ROL');
    v.igual(s.ap.vert, 'VS', 'VNAV cai para VS');
    v.ok(s.fms.msgs.lista.includes('fmsInop'), 'mensagem para trocar a fonte');
    v.igual(FS.trocarFonte(s), 2, 'fonte FMS 2');
    ap.botao(s, 'LNAV'); ap.botao(s, 'VNAV');
    voar(5);
    v.ok(s.fms.out.valid, 'orientação de volta');
    v.igual(s.ap.lat, 'LNAV', 'LNAV reengatado'); v.igual(s.ap.vert, 'VNAV', 'VNAV reengatado');
    s.falhas.fms2 = true;
    v.igual(FS.modo(s), 'SEM FMS', 'os dois em pane');
  });

  teste('Datalink: pedido de rota chega depois de alguns segundos e entra como alteração; ventos vão para o VNAV', v => {
    cenario('solo');
    s.fms = fms.novo(); fms.update(s.fms, s);
    v.ok(FS.pedir(s.fms, s, 'rota'), 'sem origem/destino: recusado');
    fms.editar(s.fms, m => { m.orig = 'SBGR'; m.dest = 'SBGL'; }); fms.executar(s.fms, s);
    v.igual(FS.pedir(s.fms, s, 'rota'), null, 'pedido enviado');
    voar(5);
    v.igual(FS.dl(s.fms).rota, null, 'ainda sem resposta');
    voar(FS.P.DL_ATRASO);
    const r = FS.dl(s.fms).rota;
    v.igual(r && r.codigo, 'GRGL1', 'rota da companhia GRGL1');
    v.ok(s.fms.msgs.lista.includes('dlRota'), 'mensagem ROTA RECEBIDA');
    v.igual(FS.aceitarRota(s.fms, s), null, 'carregada');
    v.ok(s.fms.mod && s.fms.mod.procs.sid === 'AMVUL6A' && s.fms.mod.procs.app === 'ILS10', 'alteração com saída e aproximação');
    fms.executar(s.fms, s);
    v.ok(!s.fms.mod && s.fms.plano.wps.includes('VUREP'), 'EXEC: rota ativa');
    // Ventos: precisa do nível de cruzeiro; chegam do modelo de tempo.
    v.ok(FS.pedir(s.fms, s, 'ventos'), 'sem nível de cruzeiro: recusado');
    perf.preencher(s.fms, s, { crz: 25000 });
    Painel.tempo.aplicar('calmo'); s.tempo.vento.alt = { dir: 270, vel: 60 }; s.tempo.vento.sup = { dir: 270, vel: 10 };
    FS.pedir(s.fms, s, 'ventos'); voar(FS.P.DL_ATRASO + 1);
    v.igual(FS.aceitarVentos(s.fms), null, 'ventos aceitos');
    v.igual(s.fms.init.ventoCrz.dir, 270, 'vento de cruzeiro 270');
    v.perto(s.fms.init.ventoCrz.vel, 60, 1, '60 kt no cruzeiro');
    v.igual(s.fms.init.ventosDes.length, 3, 'três camadas de descida');
    v.ok(s.fms.init.ventosDes[2].vel < s.fms.init.ventosDes[0].vel, 'mais fraco embaixo');
    // Sem enlace.
    s.falhas.datalink = true;
    v.igual(FS.pedir(s.fms, s, 'rota'), 'SEM DATALINK', 'falha do datalink');
  });

  teste('Correção de temperatura fria: fórmula do ICAO e altitudes da aproximação corrigidas no VNAV', v => {
    // Aeródromo ao nível do mar, −20 °C, 1.000 ft acima: a tabela do ICAO dá 140 ft.
    v.perto(FS.correcaoFrio(1000, -20, 0), 140, 10, '−20 °C, 1.000 ft: ≈ 140 ft');
    v.perto(FS.correcaoFrio(3000, -10, 0), 300, 30, '−10 °C, 3.000 ft: ≈ 10 %');
    v.igual(FS.correcaoFrio(1000, 15, 0), 0, 'ISA: sem correção');
    v.igual(FS.correcaoFrio(1000, 30, 0), 0, 'calor: não corrige para baixo');
    // Aeródromo a 5.000 ft: a ISA local é ≈ 5 °C, então 0 °C lá está menos abaixo da ISA (correção menor).
    v.menor(FS.correcaoFrio(1000, 0, 5000), FS.correcaoFrio(1000, 0, 0), 'aeródromo alto: compara com a ISA local');
    v.igual(FS.correcaoFrio(1000, 6, 5000), 0, 'na ISA local (5.000 ft, ≈ 5 °C): sem correção');
    chegadaGaleao();
    v.ok(FS.setTemp(s.fms, 'XX'), 'formato inválido');
    const app = s.fms.pontos.find(p => p.proc === 'APP' && p.alt && p.alt.a1 != null && p.tipo !== 'RWY');
    const rwy = s.fms.pontos.find(p => p.tipo === 'RWY');
    const antes = V.estado(s).L.find(p => p.id === app.id).r.a1;
    v.igual(FS.setTemp(s.fms, 'M20'), null, '−20 °C (M20)');
    v.igual(s.fms.init.app.temp, -20, 'gravada');
    const depois = V.estado(s).L.find(p => p.id === app.id).r;
    v.maior(depois.a1, antes + 50, `${app.id}: ${antes} → ${depois.a1} ft`);
    v.ok(depois.frio, 'marcada como corrigida');
    if (rwy && rwy.alt) v.igual(FS.restrCorrigida(s.fms, rwy.alt, rwy), rwy.alt, 'cabeceira sem correção');
    FS.setTemp(s.fms, 'DELETE');
    v.igual(V.estado(s).L.find(p => p.id === app.id).r.a1, antes, 'sem temperatura: altitudes da carta');
  });
})();
