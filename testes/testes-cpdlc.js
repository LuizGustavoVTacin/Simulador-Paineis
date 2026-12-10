// Testes das comunicações por dados: enlace (VHF/satélite), logon, mensagens do controle com resposta e carga no FMS,
// pedidos do piloto, troca de centro, ADS-C e chamada SELCAL sem enlace.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, fms = Painel.fms;
  const perf = Painel.fmsPerf, sens = Painel.sensores, ap = Painel.ap, gd = Painel.guiado, K = Painel.cpdlc;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, Painel.tempo.ambiente);
    Painel.tempo.aplicar('calmo'); s.falhas = {}; s.zfw = sim.K.ZFW_PADRAO;
    fn(v);
    s.falhas = {}; aplicar('cruzeiro');
  });
  function voar(seg, cada) {
    const dt = 1 / 60;
    for (let t = 0; t < seg - 1e-9; t += dt) {
      fms.update(s.fms, s); Painel.nav.update(s);
      gd.step(s, c, dt, false); ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings(); sens.update(s, dt); K.update(s, dt);
      if (cada && cada(t)) break;
    }
  }
  function aplicar(nome) {
    const p = sim.PRESETS[nome];
    Object.assign(c, { throttle: 0.6, elevator: 0, aileron: 0, rudder: 0, brakes: false });
    sim.applyPreset(nome); ap.reset(s); Painel.nav.update(s);
    s.sens = sens.novo({ semente: 7 }); s.posFms = null; sens.update(s, 0);
    gd.reset(s); fms.update(s.fms, s); K.reset(s);
    if (p.final) p.final(s);
  }
  const X = () => s.cpdlc;
  function conectar(centro) { K.setVoo(s, 'PNL123'); const e = K.logon(s, centro); voar(K.P.T_LOGON + 15); return e; }
  const ultima = tipo => X().msgs.find(m => m.dir === 'U' && m.tipo === tipo);

  teste('CPDLC: enlace por VHF perto de terra e por satélite no oceano; centro pela região', v => {
    aplicar('cruzeiro'); voar(3);
    v.igual(X().enlace, 'VHF', 'VHF sobre o continente'); v.igual(X().centroAqui, 'SBCW', 'centro em São Paulo/Rio');
    aplicar('remoto'); voar(3);
    v.igual(X().enlace, 'SAT', 'satélite no oceano'); v.igual(X().centroAqui, 'SBAO', 'centro oceânico');
    s.falhas.satcom = true; voar(1); v.igual(X().enlace, null, 'sem satélite, sem enlace');
    delete s.falhas.satcom; s.falhas.datalink = true; voar(1); v.igual(X().enlace, null, 'pane do datalink');
    v.igual(K.centroEm(-3.1, -60), 'SBAZ', 'Manaus'); v.igual(K.centroEm(-8, -35), 'SBRE', 'Recife'); v.igual(K.centroEm(-15.8, -47.9), 'SBBS', 'Brasília');
  });

  teste('CPDLC: logon exige voo e enlace; centro errado não responde; aceito liga o ADS-C', v => {
    aplicar('remoto'); voar(3);
    v.igual(K.logon(s, 'SBAO'), 'ENTRE O NÚMERO DO VOO', 'sem voo');
    v.igual(K.setVoo(s, '123'), 'FORMATO: PNL123', 'formato do voo');
    v.igual(K.logon(s, 'XXXX'), 'CENTRO DESCONHECIDO', 'centro');
    v.igual(conectar('SBCW'), null, 'logon enviado'); v.igual(X().logon.estado, 'REJEITADO', 'centro de outra região não aceita');
    v.igual(conectar('SBAO'), null, 'logon no centro certo');
    v.igual(X().logon.estado, 'ATIVO', 'conectado'); v.ok(ultima('ATUAL'), 'mensagem CURRENT ATC UNIT');
    v.ok(X().adsc.ativo && X().adsc.n >= 1 && X().adsc.ult, 'ADS-C com contrato e relatório');
    const n = X().adsc.n; voar(K.P.ADSC_S + 5);
    v.ok(X().adsc.n > n, 'relatório periódico do ADS-C');
    K.armarAdsc(s, false); v.ok(!X().adsc.ativo, 'ADS-C desligado pelo piloto');
  });

  teste('CPDLC: autorização de nível — chega com atraso, WILCO, e é cumprida ao ajustar o painel', v => {
    aplicar('remoto'); voar(3); conectar('SBAO');
    K.enviar(s, 'SUBIR', { alt: 37000 });
    v.ok(!ultima('SUBIR'), 'ainda a caminho'); voar(K.P.T_SAT + 2);
    const m = ultima('SUBIR');
    v.ok(m && m.estado === 'ABERTA', 'aberta'); v.igual(m.txt, 'CLIMB TO AND MAINTAIN FL370', 'texto padronizado');
    v.igual(K.abertas(s).length, 1, 'uma aberta'); v.ok(s.fms.msgs.lista.includes('atcMsg') || perf.msgAtual(s.fms), 'aviso no CDU');
    v.igual(K.responder(s, m.id, 'ROGER'), 'RESPOSTA INVÁLIDA', 'ROGER não serve para autorização');
    v.igual(K.responder(s, m.id, 'STANDBY'), null, 'STANDBY'); v.igual(K.abertas(s).length, 1, 'continua aberta');
    v.igual(K.responder(s, m.id, 'WILCO'), null, 'WILCO'); v.igual(m.estado, 'WILCO', 'estado');
    v.igual(K.carregar(s, m.id), null, 'carrega o nível'); v.igual(s.fms.init.crz, 37000, 'nível de cruzeiro no FMS');
    voar(2); v.ok(!m.cumprida, 'ainda não cumprida');
    s.sel.alt = 37000; voar(2); v.ok(m.cumprida, 'cumprida com a altitude no painel');
    v.igual(K.responder(s, m.id, 'WILCO'), 'SEM MENSAGEM ABERTA', 'não responde duas vezes');
  });

  teste('CPDLC: pedido de direto — o controle aprova, CARREGAR põe no FMS e EXEC confirma', v => {
    aplicar('remoto'); voar(3); conectar('SBAO');
    v.igual(K.pedir(s, 'DIRETO', { fix: 'INTOL' }), null, 'pedido enviado');
    v.igual(X().msgs[0].txt, 'REQUEST DIRECT TO INTOL', 'texto');
    voar(K.P.T_SAT * 2 + K.P.T_ATC + 5);
    const m = ultima('DIRETO');
    v.ok(m && m.ref, 'resposta ligada ao pedido'); v.igual(X().msgs.find(x => x.id === m.ref).estado, 'RESPONDIDA', 'pedido respondido');
    K.responder(s, m.id, 'WILCO');
    v.igual(K.carregar(s, m.id), null, 'carregar'); v.ok(s.fms.mod && s.fms.mod.direto === 'INTOL', 'alteração pendente (MOD)');
    fms.executar(s.fms, s); voar(2);
    v.igual(s.fms.pontos[s.fms.idx].id, 'INTOL', 'voando direto para INTOL'); v.ok(m.cumprida, 'cumprida');
  });

  teste('CPDLC: controle nega (UNABLE) ou espera o instrutor; offset e rota carregam no FMS', v => {
    aplicar('remoto'); voar(3); conectar('SBAO');
    X().auto = 'NEGA'; K.pedir(s, 'NIVEL', { alt: 39000 }); voar(K.P.T_SAT * 2 + K.P.T_ATC + 5);
    v.ok(ultima('UNABLE'), 'UNABLE'); v.igual(ultima('UNABLE').txt, 'UNABLE DUE TO TRAFFIC', 'motivo');
    X().auto = 'MANUAL'; K.pedir(s, 'DESVIO', { nm: 10, lado: 'D' }); voar(K.P.T_SAT * 2 + K.P.T_ATC + 5);
    v.igual(K.pendentes(s).length, 1, 'aguardando o instrutor'); v.ok(!ultima('DESVIO'), 'sem resposta automática');
    K.decidir(s, K.pendentes(s)[0].id, true); voar(K.P.T_SAT + 2);
    v.igual(ultima('DESVIO').txt, 'CLEARED TO DEVIATE UP TO 10 NM RIGHT OF ROUTE', 'aprovado pelo instrutor');
    K.enviar(s, 'OFFSET', { nm: 5, lado: 'E' }); voar(K.P.T_SAT + 2);
    const o = ultima('OFFSET'); K.responder(s, o.id, 'WILCO'); v.igual(K.carregar(s, o.id), null, 'offset carregado');
    voar(1); v.ok(s.fms.offset && s.fms.offset.nm === 5 && s.fms.offset.lado === 'E' && o.cumprida, 'offset ativo e cumprido');
    K.enviar(s, 'SQUAWK', { cod: '4521' }); K.enviar(s, 'CONTATO', { orgao: 'RECIFE', freq: 126.5 }); voar(K.P.T_SAT + 2);
    const q = ultima('SQUAWK'), ct = ultima('CONTATO'); K.responder(s, q.id, 'WILCO'); K.responder(s, ct.id, 'WILCO');
    s.radios.xpdr.code = '4521'; s.radios.com1.a = 126.5; voar(1);
    v.ok(q.cumprida && ct.cumprida, 'squawk e contato cumpridos'); v.igual(ct.txt, 'CONTACT RECIFE 126.500', 'texto do contato');
    K.enviar(s, 'TEXTO', { txt: 'EXPECT HIGHER AT INTOL' }); voar(K.P.T_SAT + 2);
    const tx = ultima('TEXTO'); v.igual(K.responder(s, tx.id, 'WILCO'), 'RESPOSTA INVÁLIDA', 'texto livre pede ROGER'); v.igual(K.responder(s, tx.id, 'ROGER'), null, 'ROGER');
  });

  teste('CPDLC: troca de centro anunciada e automática; relatório de posição', v => {
    aplicar('remoto'); voar(3); conectar('SBAO');
    v.igual(K.pedir(s, 'POS'), null, 'relatório de posição'); v.ok(/^POSITION .* AT \d{4}Z FL350 NEXT ORARO$/.test(X().msgs[0].txt), X().msgs[0].txt);
    // Leva a aeronave para perto da costa, voando para Natal: o centro seguinte é anunciado e a conexão passa.
    // (Fernando de Noronha fica perto da aerovia: a fronteira do espaço oceânico é procurada ao longo do caminho.)
    const ntl = db.buscar('NTL'), rumo = db.distRumo(s.lat, s.lon, ntl.lat, ntl.lon).b;
    let dB = 0; while (dB < 900 && K.centroEm(...db.destino(s.lat, s.lon, rumo, dB)) === 'SBAO') dB += 5;
    const [la, lo] = db.destino(s.lat, s.lon, rumo, dB - 25);
    v.igual(K.centroEm(la, lo), 'SBAO', 'ainda no espaço oceânico');
    Object.assign(s, { lat: la, lon: lo }); s.posFms = null; fms.diretoPara(s.fms, s, 'NTL'); fms.executar(s.fms, s);
    s.heading = Painel.util.mod(db.distRumo(la, lo, ntl.lat, ntl.lon).b - db.varMag(la, lo), 360); s.sel.hdg = Math.round(s.heading);
    voar(60); v.igual(X().prox, 'SBRE', 'próximo centro anunciado'); v.ok(ultima('NDA'), 'NEXT DATA AUTHORITY');
    voar(420, () => X().logon.centro === 'SBRE');
    v.igual(X().logon.centro, 'SBRE', 'conexão passou para Recife'); v.igual(X().logon.estado, 'ATIVO', 'continua ativa');
    voar(20); v.ok(ultima('FIM') && X().msgs.some(m => m.tipo === 'ATUAL' && m.dados.centro === 'SBRE'), 'END SERVICE e CURRENT ATC UNIT');
  });

  teste('CPDLC: sem enlace, a instrução vem por voz (SELCAL) e as respostas não saem', v => {
    aplicar('remoto'); voar(3); conectar('SBAO');
    K.enviar(s, 'DESCER', { alt: 33000 }); voar(K.P.T_SAT + 2);
    const m = ultima('DESCER');
    s.falhas.satcom = true; voar(2);
    v.igual(K.responder(s, m.id, 'WILCO'), 'SEM ENLACE DE DADOS', 'resposta não sai'); v.igual(K.pedir(s, 'NIVEL', { alt: 33000 }), 'SEM ENLACE DE DADOS', 'pedido não sai');
    K.enviar(s, 'CONTATO', { orgao: 'ATLANTICO', freq: 127.9 });
    v.ok(X().selcal && /CONTACT/.test(X().selcal.txt), 'chamada SELCAL pendente');
    const voz = K.atenderSelcal(s);
    v.ok(voz && voz.via === 'VOZ' && voz.estado === 'LIDA' && !X().selcal, 'atendida por voz e registrada');
    delete s.falhas.satcom; voar(2); v.igual(K.responder(s, m.id, 'WILCO'), null, 'com o enlace de volta, responde');
    // Mensagem aberta há muito tempo vira alerta.
    K.enviar(s, 'VEL', { ias: 240 }); voar(K.P.T_SAT + 2); v.ok(!K.atrasada(s), 'recém-chegada');
    voar(K.P.T_RESPOSTA + 5); v.ok(K.atrasada(s), 'sem resposta há mais de 2 min');
  });
})();
