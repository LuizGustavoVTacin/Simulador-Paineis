// Testes da etapa F3 do FMS (VNAV): perfil vertical, T/C e T/D, restrições, ventos, modo VNAV no AP/A/T e RTA.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, fms = Painel.fms;
  const perf = Painel.fmsPerf, sens = Painel.sensores, ap = Painel.ap, gd = Painel.guiado, V = Painel.vnav;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, Painel.tempo.ambiente);
    Painel.tempo.aplicar('calmo'); s.falhas = {}; s.zfw = sim.K.ZFW_PADRAO;
    fn(v);
  });
  // Voa "seg" segundos; cada(t) é chamado a cada passo (devolve true para parar).
  function voar(seg, cada) {
    const dt = 1 / 60;
    for (let t = 0; t < seg - 1e-9; t += dt) {
      fms.update(s.fms, s); Painel.nav.update(s);
      gd.step(s, c, dt, false); ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings(); sens.update(s, dt);
      if (cada && cada(t)) break;
    }
    perf.update(s);
  }
  function cenario(nome) {
    Object.assign(c, { throttle: 0.6, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false });
    sim.applyPreset(nome);
    ap.reset(s); gd.reset(s);
    s.sens = sens.novo({ semente: 7 }); sens.update(s, 0);
    s.fms.vfase = null; V.invalidar();
  }
  // Cruzeiro a 25.000 ft rumo a Piraí, chegada PABEB 1A (VUREP) e ILS 10 no Galeão, sem descontinuidade.
  function chegadaGaleao() {
    cenario('cruzeiro');
    perf.preencher(s.fms, s, { crz: 25000 });
    fms.escolher(s.fms, 'star', 'PABEB1A'); fms.escolher(s.fms, 'starTrans', 'VUREP'); fms.escolher(s.fms, 'app', 'ILS10');
    fms.editar(s.fms, m => { m.wps = m.wps.filter(x => x !== 'DISC'); });
    fms.executar(s.fms, s); V.invalidar();
  }
  const ligar = (...b) => { s.sel.hsiSrc = 'FMS'; for (const k of ['AP', 'LNAV', 'VNAV', 'AT', ...b]) ap.botao(s, k); };
  // Restrição cumprida (com folga em pés)?
  function cumpre(r, alt, folga) {
    if (!r || r.a1 == null) return true;
    if (r.tipo === 'A') return alt >= r.a1 - folga;
    if (r.tipo === 'B') return alt <= r.a1 + folga;
    if (r.tipo === 'W') return alt <= r.a1 + folga && alt >= r.a2 - folga;
    return Math.abs(alt - r.a1) <= folga;
  }

  teste('Perfil: T/D antes da chegada, descida que respeita as restrições da STAR e da aproximação', v => {
    chegadaGaleao();
    const E = V.estado(s);
    v.ok(E, 'perfil calculado');
    v.igual(E.fase, 'CRZ', 'em cruzeiro');
    v.ok(E.td && E.td.lat != null, 'T/D com posição (para o ND e o mapa)');
    v.ok(!E.tc, 'sem T/C: já está no nível de cruzeiro');
    // Distância de descida coerente com 3 NM por 1.000 ft (restrições só podem encurtar/alongar um pouco).
    const desce = E.total - E.dTD, nominal = (25000 - E.altFim) / 1000 * V.P.DES_NM_1000;
    v.maior(desce, nominal * 0.8, 'descida não muito curta'); v.menor(desce, nominal * 1.4, 'nem longa demais');
    // Previsão por ponto: cada restrição de descida cumprida e altitudes que só diminuem depois do T/D.
    E.L.forEach((p, i) => {
      if (p.des && p.r) v.ok(cumpre(p.r, E.prev[i].alt, 1), `${p.id} ${JSON.stringify(p.r)} previsto ${Math.round(E.prev[i].alt)}`);
      if (i && E.L[i - 1].d > E.dTD) v.ok(E.prev[i].alt <= E.prev[i - 1].alt + 1, `${p.id}: descida monótona`);
    });
    v.ok(E.L.filter(p => p.proc === 'STAR' || p.proc === 'APP').every(p => p.des), 'STAR e aproximação contam como descida');
  });

  teste('Ventos de descida: cauda antecipa o T/D, proa atrasa; vento de cruzeiro muda a previsão de tempo', v => {
    chegadaGaleao();
    const calmo = V.estado(s).dTD;
    const trk = db.distRumo(s.lat, s.lon, db.buscar('SBGL').lat, db.buscar('SBGL').lon).b;
    const dir = k => Math.round((trk + k) % 360);
    v.igual(V.setVentoDes(s.fms, 0, 'FL250 ' + dir(180) + '/60'), null, 'camada FL250 aceita');
    v.igual(V.setVentoDes(s.fms, 1, '100 ' + dir(180) + '/30'), null, 'camada 10.000 ft aceita ("100" = nível)');
    V.invalidar(); const cauda = V.estado(s).dTD;
    v.menor(cauda, calmo - 3, `vento de cauda: T/D mais cedo (${calmo.toFixed(1)} → ${cauda.toFixed(1)} NM)`);
    V.setVentoDes(s.fms, 0, 'FL250 ' + dir(0) + '/60'); V.setVentoDes(s.fms, 1, '100 ' + dir(0) + '/30');
    V.invalidar(); const proa = V.estado(s).dTD;
    v.maior(proa, calmo + 3, `vento de proa: T/D mais tarde (${proa.toFixed(1)} NM)`);
    // Interpolação: entre as camadas, e abaixo da mais baixa diminui até o solo.
    const w = V.ventoDes(s.fms.init, 5000);
    v.perto(w.vel, 15, 0.5, 'metade do vento de 10.000 ft a 5.000 ft');
    v.ok(V.setVentoDes(s.fms, 2, 'XYZ'), 'formato inválido recusado');
    // Vento de cruzeiro: proa aumenta o tempo previsto até o destino.
    s.fms.init.ventosDes = [null, null, null];
    const t0 = perf.prever(s.fms, s).min;
    v.igual(V.setVentoCrz(s.fms, dir(0) + '/80'), null, 'vento de cruzeiro aceito');
    v.maior(perf.prever(s.fms, s).min, t0 + 3, 'proa de 80 kt: mais minutos');
  });

  teste('VNAV na descida: espera a altitude do painel, desce no perfil, cumpre restrições e o limite de 250 kt', v => {
    chegadaGaleao();
    ligar();
    v.igual(s.ap.vert, 'VNAV', 'VNAV engatado');
    voar(1);
    v.igual(s.ap.atModo, 'SPD', 'A/T na velocidade do FMS');
    // Sem baixar o painel: passa do T/D nivelado e o FMS avisa.
    let td = null;
    voar(2400, t => { const E = V.estado(s); if (E.fase === 'DES' && E.dTD < -3) { td = t; return true; } });
    v.ok(td != null, 'chegou ao T/D');
    v.perto(s.altitude, 25000, 60, 'não desceu sem baixar a altitude do painel');
    v.igual(s.ap.vnavSub, 'ALT', 'VNAV ALT');
    v.ok(s.fms.msgs.lista.includes('mcpAlt'), 'mensagem AJUSTE ALT DO PAINEL');
    // Baixa o painel: desce, recupera a trajetória e cumpre o resto.
    s.sel.alt = 3000;
    const passou = {};
    let rapido = 0, ant = s.fms.out.toId, vdevMax = 0;
    voar(1500, () => {
      const E = V.estado(s);
      if (s.altitude < 9500 && s.ias > 256) rapido++;
      if (E && E.fase === 'DES' && s.ap.vnavSub === 'PTH' && E.dTD < -20) vdevMax = Math.max(vdevMax, Math.abs(E.vdev));
      if (s.fms.out.toId !== ant) { passou[ant] = s.altitude; ant = s.fms.out.toId; }
      return s.altitude < 3050 && s.ap.vnavSub === 'ALT';
    });
    v.perto(s.altitude, 3000, 80, 'nivelou na altitude do painel');
    v.igual(rapido, 0, 'abaixo de 10.000 ft a no máximo 250 kt');
    v.menor(vdevMax, 400, 'seguiu a trajetória (desvio vertical < 400 ft depois de recuperar)');
    const pts = s.fms.pontos;
    let conferidas = 0;
    for (const id in passou) {
      const p = pts.find(x => x.id === id);
      if (p && p.alt && (p.proc === 'STAR' || p.proc === 'APP') && passou[id] > 3100) { conferidas++; v.ok(cumpre(p.alt, passou[id], 200), `${id} ${JSON.stringify(p.alt)} a ${Math.round(passou[id])} ft`); }
    }
    v.maior(conferidas, 0, 'conferiu restrições da chegada');
  });

  teste('VNAV na subida: velocidade pela arfagem com potência de subida, nivela na restrição e no cruzeiro', v => {
    cenario('subida');
    perf.preencher(s.fms, s, { crz: 15000 });
    fms.editar(s.fms, m => { m.restr.BCO = { tipo: 'B', a1: 7000, a2: null }; }); fms.executar(s.fms, s); V.invalidar();
    s.sel.alt = 15000;
    ligar();
    v.igual(V.estado(s).fase, 'SUB', 'fase de subida');
    voar(10);
    v.igual(s.ap.atModo, 'THR CLB', 'A/T em potência de subida');
    let emBco = null, ant = s.fms.out.toId, vmax = 0;
    voar(600, () => {
      if (s.fms.out.toId !== ant) { if (ant === 'BCO') emBco = s.altitude; ant = s.fms.out.toId; }
      if (s.altitude < 9500) vmax = Math.max(vmax, s.ias);
      return s.altitude > 14990 && Math.abs(s.vs) < 100;
    });
    v.ok(emBco != null && emBco <= 7150, `BCO cruzado a ${Math.round(emBco)} ft (≤ 7.000 B)`);
    v.menor(vmax, 256, 'limite de 250 kt abaixo de 10.000 ft');
    v.perto(s.altitude, 15000, 60, 'nivelou no cruzeiro');
    voar(30);
    v.igual(V.estado(s).fase, 'CRZ', 'fase de cruzeiro');
    v.igual(s.ap.vnavSub, 'PTH', 'VNAV PTH nivelado');
    v.igual(s.ap.atModo, 'SPD', 'A/T volta para velocidade');
  });

  teste('VNAV: arma no solo, não atravessa a altitude do painel na subida e sai para VS no segundo toque', v => {
    cenario('solo');
    rotaSimples();
    ap.botao(s, 'FD'); ap.botao(s, 'VNAV');
    v.ok(s.ap.vnavArm && s.ap.vert !== 'VNAV', 'armado no solo');
    cenario('subida');
    perf.preencher(s.fms, s, { crz: 25000 });
    s.sel.alt = 9000;
    ligar();
    voar(300);
    v.perto(s.altitude, 9000, 60, 'parou na altitude do painel');
    v.igual(s.ap.vnavSub, 'ALT', 'VNAV ALT');
    ap.botao(s, 'VNAV');
    v.igual(s.ap.vert, 'VS', 'segundo toque: VS');
    function rotaSimples() { fms.editar(s.fms, m => { m.orig = 'SBGR'; m.dest = 'SBGL'; m.wps = ['BCO', 'PAI']; }); fms.executar(s.fms, s); }
  });

  teste('RTA: velocidade para chegar na hora, e RTA IMPOSSÍVEL quando não dá', v => {
    chegadaGaleao();
    v.igual(V.lerHora('1430'), 14 * 3600 + 30 * 60, 'hora 1430');
    v.igual(V.lerHora('143015Z'), 14 * 3600 + 30 * 60 + 15, 'com segundos e Z');
    v.igual(V.lerHora('2575'), null, 'hora inválida');
    v.igual(V.fmtHora(14 * 3600 + 30 * 60), '1430Z', 'formato');
    v.ok(V.setRtaHora(s.fms, '1430'), 'sem fixo: pede o fixo');
    v.ok(V.setRtaFix(s.fms, 'XXXXX'), 'fixo fora da rota recusado');
    v.igual(V.setRtaFix(s.fms, 'PAI'), null, 'fixo PAI');
    const d = V.estado(s).L.find(p => p.id === 'PAI').d, agora = V.hora(s);
    const hh = t => V.fmtHora(t, true).replace(/[:Z]/g, '');
    // Chegar 3 min mais tarde que na velocidade atual: velocidade menor que a de cruzeiro.
    V.setRtaHora(s.fms, hh(agora + d / s.gs * 3600 + 180));
    const ecom = perf.iasCruzeiro(25000, s.fms.init.ci);
    let R = V.estado(s).rta;
    v.ok(!R.impossivel, 'possível');
    v.menor(R.ias, ecom - 10, `velocidade RTA ${R.ias} kt menor que a econômica`);
    v.igual(V.estado(s).ias, R.ias, 'o FMS pede a velocidade do RTA no cruzeiro');
    // Chegar 10 min antes: impossível (passaria da Vmo).
    V.setRtaHora(s.fms, hh(agora + d / s.gs * 3600 - 600));
    R = V.estado(s).rta;
    v.ok(R.impossivel, 'impossível');
    perf.update(s);
    v.ok(s.fms.msgs.lista.includes('rta'), 'mensagem RTA IMPOSSÍVEL');
    V.setRtaFix(s.fms, 'DELETE');
    v.igual(V.estado(s).rta, null, 'RTA apagado');
  });
})();
