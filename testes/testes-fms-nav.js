// Testes da etapa F4 do FMS: sensores (inibir, RNP do piloto, atualização), sintonia automática, FIX INFO, offset,
// combustível (vazamento), alternado e mais próximos, motor inoperante.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, fms = Painel.fms;
  const perf = Painel.fmsPerf, sens = Painel.sensores, ap = Painel.ap, gd = Painel.guiado, V = Painel.vnav, N = Painel.fmsNav;
  const { mod, angDiff } = Painel.util;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, Painel.tempo.ambiente);
    Painel.tempo.aplicar('calmo'); s.falhas = {}; s.zfw = sim.K.ZFW_PADRAO;
    fn(v);
  });
  function voar(seg, cada) {
    const dt = 1 / 60;
    for (let t = 0; t < seg - 1e-9; t += dt) {
      fms.update(s.fms, s); Painel.nav.update(s);
      gd.step(s, c, dt, false); ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings(); sens.update(s, dt); N.update(s, dt);
      if (cada && cada(t)) break;
    }
    perf.update(s);
  }
  function cenario(nome) {
    Object.assign(c, { throttle: 0.6, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false });
    sim.applyPreset(nome);
    ap.reset(s); gd.reset(s);
    s.sens = sens.novo({ semente: 7 }); sens.update(s, 0);
    s.fms.vfase = null; s.fms.nav = null; s.fms.comb = null; s.fms.offset = null; s.fms.altn = null; V.invalidar();
    fms.update(s.fms, s);
  }
  function chegadaGaleao() {
    cenario('cruzeiro');
    perf.preencher(s.fms, s, { crz: 25000 });
    fms.escolher(s.fms, 'star', 'PABEB1A'); fms.escolher(s.fms, 'starTrans', 'VUREP'); fms.escolher(s.fms, 'app', 'ILS10');
    fms.editar(s.fms, m => { m.wps = m.wps.filter(x => x !== 'DISC'); });
    fms.executar(s.fms, s); fms.update(s.fms, s); V.invalidar();
  }
  const ligar = (...b) => { s.sel.hsiSrc = 'FMS'; for (const k of ['AP', 'LNAV', 'AT', ...b]) ap.botao(s, k); };

  teste('Sensores: inibir o GPS e uma estação muda a fonte; RNP digitada pelo piloto', v => {
    cenario('subida');
    voar(2);
    v.igual(s.sens.fusao.fonte, 'GPS + IRS', 'GPS é a melhor fonte');
    v.igual(N.inibir(s.fms, 'GPS'), null, 'GPS inibido');
    voar(2);
    v.ok(!/^GPS/.test(s.sens.fusao.fonte), `sem GPS: ${s.sens.fusao.fonte}`);
    v.ok(s.sens.dmedme.valid, 'DME/DME disponível');
    const par = s.sens.dmedme.par.slice();
    v.igual(N.inibirEstacao(s.fms, 0, par[0]), null, `estação ${par[0]} inibida`);
    voar(2);
    v.ok(!s.sens.dmedme.par.includes(par[0]), `par novo sem ${par[0]} (${s.sens.dmedme.par})`);
    v.ok(N.inibirEstacao(s.fms, 1, 'SBGR'), 'aeroporto não é estação');
    N.inibir(s.fms, 'GPS'); voar(2);
    v.igual(s.sens.fusao.fonte, 'GPS + IRS', 'GPS habilitado de novo');
    v.igual(N.setRnp(s.fms, '0.3'), null, 'RNP 0,3');
    voar(1);
    v.igual(s.sens.fusao.rnp, 0.3, 'fusão usa a RNP do piloto'); v.igual(s.sens.fusao.fase, 'PILOTO', 'fase PILOTO');
    v.ok(N.setRnp(s.fms, '20'), 'fora da faixa');
    N.setRnp(s.fms, 'DELETE'); voar(1);
    v.igual(s.sens.fusao.rnp, 1, 'volta à RNP da fase (terminal)');
  });

  teste('Atualização da posição: só IRS com deriva, o erro cresce; atualizar pelo DME/DME ou no sobrevoo corrige', v => {
    cenario('cruzeiro');
    s.falhas.gps = true; s.falhas.irsDeriva = true;
    for (const k of ['DMEDME', 'VORDME']) N.inibir(s.fms, k, true);
    voar(1200);
    v.igual(s.sens.fusao.fonte, 'IRS', 'só inercial');
    v.maior(s.sens.fusao.erro, 1.5, `erro cresceu (${s.sens.fusao.erro.toFixed(2)} NM)`);
    v.ok(N.atualizarPos(s, 'GPS'), 'GPS inválido: recusado');
    v.igual(N.atualizarPos(s, 'DMEDME'), null, 'atualizado pelo DME/DME');
    sens.update(s, 0);
    v.menor(s.sens.fusao.erro, 0.5, `erro pequeno depois (${s.sens.fusao.erro.toFixed(2)} NM)`);
    voar(600);
    const e0 = s.sens.fusao.erro;
    v.maior(e0, 0.5, 'volta a derivar');
    // Sobrevoo: leva a aeronave (verdade) sobre PAI; o FMS acha que está a e0 NM.
    const pai = db.buscar('PAI'); Object.assign(s, { lat: pai.lat, lon: pai.lon }); sens.update(s, 0);
    v.igual(N.sobrevoo(s, 'PAI'), null, 'atualização no sobrevoo de PAI');
    sens.update(s, 0);
    v.menor(s.sens.fusao.erro, 0.05, 'posição do FMS sobre PAI');
    v.ok(N.sobrevoo(s, 'SBBR'), 'fixo longe: recusado');
  });

  teste('Sintonia automática: VOR com DME nos dois NAV, ILS da aproximação perto do destino; à mão vira MAN', v => {
    chegadaGaleao();
    N.setAuto(s.fms, s, 'nav1', true); N.setAuto(s.fms, s, 'nav2', true);
    const f1 = s.radios.nav1.a, f2 = s.radios.nav2.a;
    v.ok(f1 !== f2, 'estações diferentes');
    v.ok(db.vor.some(x => x.freq === f1 && x.dme !== false), `NAV 1 num VOR/DME (${f1})`);
    voar(5);
    v.ok(s.sens.vordme.valid, 'VOR/DME disponível pela sintonia automática');
    // Perto do destino: o NAV 1 vai para o ILS da aproximação, com o curso.
    const gl = db.buscar('GL167');
    Object.assign(s, { lat: gl.lat + 0.3, lon: gl.lon - 0.3 }); s.altitude = 8000;
    sens.update(s, 0); fms.diretoPara(s.fms, s, 'GL167'); fms.executar(s.fms, s); fms.update(s.fms, s);
    N.sintoniaAuto(s, s.fms);
    const ilsApp = db.ils.find(x => x.id === 'ITB');
    v.igual(s.radios.nav1.a, ilsApp.freq, 'frequência do ILS T 10 (ITB)');
    v.perto(angDiff(s.sel.crs1, ilsApp.cursoV - db.varMag(ilsApp.lat, ilsApp.lon)), 0, 1, 'curso do ILS ajustado');
    // O piloto troca a frequência: passa para MAN e a sintonia automática não mexe mais.
    s.radios.nav2.a = 116.6; N.sintoniaAuto(s, s.fms);
    v.igual(s.fms.nav.auto.nav2, false, 'NAV 2 em MAN');
    v.igual(s.radios.nav2.a, 116.6, 'frequência do piloto mantida');
  });

  teste('FIX INFO: cruzamento da radial e do círculo pela rota, e o través', v => {
    chegadaGaleao();
    v.ok(N.setFix(s.fms, 'radial', '360'), 'sem fixo: pede o fixo');
    v.igual(N.setFix(s.fms, 'fix', 'SCR'), null, 'fixo SCR');
    N.setFix(s.fms, 'radial', '360'); N.setFix(s.fms, 'dist', '30');
    const I = N.fixInfo(s, s.fms), X = s.fms.nav.fix;
    v.ok(I.cruzaRadial && I.cruzaDist && I.traves, 'três cruzamentos');
    // Confere a geometria: o ponto da rota a cruzaRadial.d NM está na radial 360 de SCR.
    const ponto = d => { const pos = s.posFms || s; let a = pos, acc = 0;
      for (let k = s.fms.idx; k < s.fms.pontos.length; k++) { const b = s.fms.pontos[k], r = db.distRumo(a.lat, a.lon, b.lat, b.lon);
        if (acc + r.d >= d) { const c = db.destino(a.lat, a.lon, r.b, d - acc); return { lat: c[0], lon: c[1] }; } acc += r.d; a = b; } };
    const pr = ponto(I.cruzaRadial.d), rr = db.distRumo(X.lat, X.lon, pr.lat, pr.lon);
    v.perto(angDiff(mod(rr.b - X.decl, 360), 0), 0, 2, `na radial 360 (${Math.round(mod(rr.b - X.decl, 360))})`);
    const pd = ponto(I.cruzaDist.d);
    v.perto(db.distRumo(X.lat, X.lon, pd.lat, pd.lon).d, 30, 0.6, 'no círculo de 30 NM');
    v.maior(I.cruzaRadial.eta, V.hora(s) - 1, 'hora prevista');
    v.ok(I.traves.dFix < 10, `través perto do fixo (${I.traves.dFix.toFixed(1)} NM)`);
    N.setFix(s.fms, 'fix', 'DELETE');
    v.igual(N.fixInfo(s, s.fms), null, 'apagado');
  });

  teste('Offset lateral: voa paralelo à rota e termina antes da aproximação', v => {
    chegadaGaleao();
    v.ok(fms.setOffset(s.fms, 'X5'), 'formato inválido');
    v.ok(fms.setOffset(s.fms, 'D25'), 'fora da faixa');
    ligar(); voar(5);
    v.igual(s.ap.lat, 'LNAV', 'em LNAV');
    v.igual(fms.setOffset(s.fms, 'D5'), null, '5 NM à direita');
    voar(400);
    v.igual(s.ap.lat, 'LNAV', 'continua em LNAV (intercepta a paralela)');
    const de = s.fms.de || s.fms.pontos[s.fms.idx - 1], para = s.fms.pontos[s.fms.idx];
    const perna = db.distRumo(de.lat, de.lon, para.lat, para.lon), r = db.distRumo(de.lat, de.lon, s.lat, s.lon);
    const xtkVerd = Math.asin(Math.sin(r.d / db.R_NM) * Math.sin((r.b - perna.b) * Math.PI / 180)) * db.R_NM;
    v.perto(xtkVerd, 5, 0.6, `5 NM à direita da perna (${xtkVerd.toFixed(2)})`);
    v.perto(s.fms.out.xtk, 0, 0.6, 'na trajetória do offset (desvio ~0)');
    v.igual(N.offsetSegmentos(s, s.fms).length > 0, true, 'trajetória para desenhar');
    // Chegando à aproximação o offset termina sozinho.
    const k = s.fms.pontos.findIndex(p => p.proc === 'APP');
    s.fms.idx = k; s.fms.de = s.fms.pontos[k - 1]; fms.update(s.fms, s); perf.update(s);
    v.igual(s.fms.offset, null, 'offset terminou');
    v.ok(s.fms.msgs.lista.includes('offFim'), 'mensagem OFFSET TERMINADO');
  });

  teste('Combustível: vazamento gera discrepância; abastecer pelo instrutor não', v => {
    cenario('cruzeiro');
    ligar('ALT');
    voar(60);
    v.perto(N.comb(s, s.fms).dif, 0, 2, 'totalizador = calculado');
    s.fuelQty += 0; s.tanks.c += 500; sim.step(1 / 60); N.update(s, 1 / 60); // instrutor põe 500 kg
    v.perto(N.comb(s, s.fms).dif, 0, 5, 'abastecimento reajusta o calculado');
    s.falhas.vazamento = true;
    voar(1200);
    const c0 = N.comb(s, s.fms);
    v.menor(c0.dif, -250, `discrepância de ${Math.round(c0.dif)} kg`);
    v.perto(c0.dif, -sim.K.VAZAMENTO / 3, 30, '≈ 900 kg/h × 20 min');
    v.ok(s.fms.msgs.lista.includes('combDisc'), 'mensagem DISCREPÂNCIA DE COMBUSTÍVEL');
  });

  teste('Alternado e mais próximos: combustível no alternado, lista ordenada e desvio com EXEC', v => {
    chegadaGaleao();
    v.ok(N.setAltn(s.fms, 'PAI'), 'VOR não é aeroporto');
    v.igual(N.setAltn(s.fms, 'SBRJ'), null, 'SBRJ');
    const a = N.alternado(s, s.fms), p = perf.previsao(s.fms, s);
    v.ok(a.d > 5 && a.kg > 0, `distância ${a.d.toFixed(1)} NM e consumo ${Math.round(a.kg)} kg`);
    v.perto(a.efob, p.efob - a.kg, 1, 'sobra no alternado');
    const L = N.maisProximos(s, s.fms, 3);
    v.igual(L.length, 3, 'três aeroportos');
    v.ok(L[0].d <= L[1].d && L[1].d <= L[2].d, 'ordenados pela distância');
    v.ok(L.every(x => N.maiorPista(db.apt(x.id)) >= N.P.PISTA_MIN_M), 'pista mínima');
    v.maior(N.maiorPista(db.apt('SBGL')), 3500, 'maior pista do Galeão ~4 km');
    v.igual(N.desviar(s.fms, s, L[0].id), null, 'desviar');
    v.ok(s.fms.mod && s.fms.mod.dest === L[0].id, 'rota provisória para o aeroporto');
    fms.executar(s.fms, s); fms.update(s.fms, s);
    v.igual(s.fms.out.toId, L[0].id, 'direto para ele');
  });

  teste('Motor inoperante: teto com um motor, mensagem e drift down pelo VNAV', v => {
    chegadaGaleao();
    s.zfw += 4000; s.fms.init.zfw = s.zfw; sim.trim();
    ligar('VNAV');
    voar(5);
    v.igual(N.motorInop(s), false, 'dois motores');
    s.falhas.motor1 = true;
    voar(5);
    const gw = perf.gwFms(s.fms, s), t1 = N.teto1(gw);
    v.ok(N.motorInop(s), 'motor inoperante');
    v.menor(t1, 25000, `teto com um motor ${t1} ft`);
    v.ok(s.fms.msgs.lista.includes('motor'), 'mensagem MOTOR INOP: DRIFT DOWN');
    N.driftDown(s.fms, s);
    v.igual(s.fms.init.crz, Math.floor(t1 / 1000) * 1000, 'nível de cruzeiro = teto');
    v.igual(s.fms.init.vcrz, N.vDriftDown(gw), 'velocidade de drift down');
    s.sel.alt = s.fms.init.crz;
    voar(900, () => s.altitude < s.fms.init.crz + 30 && Math.abs(s.vs) < 100);
    v.perto(s.altitude, s.fms.init.crz, 80, 'desceu e nivelou no teto com um motor');
    v.igual(s.ap.vert, 'VNAV', 'em VNAV');
  });
  // Regressão: com o GPS inibido o FMS ia para VOR/DME (ANP menor perto do VOR) em vez de DME/DME.
  MiniTeste.teste('FMS: GPS inibido → DME/DME tem prioridade sobre VOR/DME', v => {
    const sim = Painel.sim, s = sim.state, sens = Painel.sensores;
    sim.applyPreset('subida'); sens.reset(s);
    for (let i = 0; i < 120; i++) { Painel.nav.update(s); sim.step(1 / 60); sens.update(s, 0.5); }
    Painel.fmsNav.inibir(s.fms, 'GPS'); sens.update(s, 1);
    v.ok(s.sens.dmedme.valid && s.sens.vordme.valid, 'as duas fontes disponíveis');
    v.ok(s.sens.fusao.fonte.startsWith('DME/DME'), 'fonte: ' + s.sens.fusao.fonte);
    Painel.fmsNav.inibir(s.fms, 'GPS', false); sim.applyPreset('cruzeiro'); sens.reset(s);
  });
})();
