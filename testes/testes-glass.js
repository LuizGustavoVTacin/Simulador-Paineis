// Testes da fase 5: alertas (CAS), procedimento de fogo, corte de combustível, TCAS e limites da fita de velocidade.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, nav = Painel.nav, fms = Painel.fms;
  const ap = Painel.ap, sens = Painel.sensores, tempo = Painel.tempo, traf = Painel.trafego, alertas = Painel.alertas;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, tempo.ambiente);
    tempo.aplicar('calmo'); s.falhas = {};
    fn(v);
  });
  function voar(seg, cada) {
    const dt = 1 / 60;
    for (let t = 0, n = 0; t < seg - 1e-9; t += dt, n++) {
      fms.update(s.fms, s); nav.update(s);
      ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings(); sens.update(s, dt); traf.update(s, dt);
      if (cada && n % 30 === 0 && cada(t) === true) return;
    }
  }
  function cenario(nome, trafego = 'nenhum') {
    Object.assign(c, { throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false, yd: false });
    sim.applyPreset(nome);
    ap.reset(s); nav.update(s); sens.reset(s); fms.update(s.fms, s); nav.update(s);
    traf.aplicar(trafego, s);
  }
  const ids = () => alertas.lista(s).map(m => m.id);

  // ---------- Alertas ----------
  teste('CAS: voo normal sem alertas vermelhos nem âmbar', v => {
    cenario('cruzeiro');
    voar(2);
    const l = alertas.lista(s).filter(m => m.nivel !== 'a');
    v.igual(l.length, 0, 'mensagens: ' + l.map(m => m.txt).join(', '));
  });
  teste('CAS: ordem de prioridade (vermelho antes de âmbar antes de branco)', v => {
    cenario('cruzeiro');
    s.falhas.fogo1 = true; s.falhas.gps = true; s.motorCtl[1].corte = true;
    voar(1);
    const l = alertas.lista(s), ord = { w: 0, c: 1, a: 2 };
    v.ok(l.length >= 3, 'pelo menos 3 mensagens');
    for (let i = 1; i < l.length; i++) v.ok(ord[l[i - 1].nivel] <= ord[l[i].nivel], 'ordem');
    v.igual(l[0].id, 'fogo1', 'fogo em primeiro');
  });
  teste('CAS: pitot obstruído não gera mensagem (só a comparação com a reserva revela)', v => {
    cenario('cruzeiro');
    s.falhas.pitot = true;
    voar(5);
    v.ok(!alertas.lista(s).some(m => m.nivel !== 'a'), 'nenhum alerta');
  });

  // ---------- Corte e fogo ----------
  teste('Corte de combustível para o motor (moinho) e acende a mensagem', v => {
    cenario('cruzeiro');
    s.motorCtl[0].corte = true;
    voar(40);
    v.ok(!s.eng[0].running, 'motor 1 parado');
    v.ok(s.eng[0].n1 < 13 && s.eng[0].ff === 0, 'N1 de moinho e sem fluxo');
    v.ok(s.eng[1].running, 'motor 2 continua');
    v.ok(ids().includes('motor1') && ids().includes('corte1'), 'MOTOR 1 PARADO e CORTE COMBUSTÍVEL 1');
  });
  teste('Procedimento de fogo: punho + descarga apagam o fogo em ~3 s', v => {
    cenario('cruzeiro');
    s.falhas.fogo2 = true;
    voar(1);
    v.ok(ids().includes('fogo2'), 'FOGO MOTOR 2');
    v.ok(!sim.descarregar(1), 'sem puxar o punho a garrafa não descarrega');
    s.motorCtl[1].punho = true;
    v.ok(sim.descarregar(1), 'descarga com o punho puxado');
    voar(1.5);
    v.ok(s.falhas.fogo2, 'ainda queimando 1,5 s depois');
    voar(2);
    v.ok(!s.falhas.fogo2, 'fogo apagado');
    v.ok(!s.motorCtl[1].garrafa && ids().includes('ext2'), 'garrafa vazia (EXTINTOR 2 DESCARREGADO)');
    v.ok(!sim.descarregar(1), 'não há segunda descarga');
  });
  teste('Descarga com o combustível ainda chegando não apaga o fogo', v => {
    cenario('cruzeiro');
    s.falhas.fogo1 = true; s.motorCtl[0].punho = true; sim.descarregar(0);
    s.motorCtl[0].punho = false; // empurrou o punho de volta antes de apagar: o combustível volta
    voar(4);
    v.ok(s.falhas.fogo1, 'continua o fogo');
  });

  // ---------- TCAS ----------
  teste('TCAS: tráfego normal não gera TA nem RA', v => {
    cenario('cruzeiro', 'normal');
    let ta = false;
    voar(60, () => { ta = ta || s.tcas.ta; });
    v.ok(!ta, 'sem TA');
    v.ok(s.tcas.alvos.length >= 3, 'alvos no ar');
  });
  teste('TCAS: conflito de frente gera TA, depois RA de descida (intruso acima)', v => {
    cenario('cruzeiro', 'conflito');
    let tTa = null, tRa = null, sentido = 0;
    voar(70, t => {
      if (s.tcas.ta && tTa == null) tTa = t;
      if (s.tcas.ra && tRa == null) { tRa = t; sentido = s.tcas.sentido; }
    });
    v.ok(tTa != null && tRa != null, 'TA e RA aconteceram');
    v.ok(tTa < tRa, 'TA antes do RA');
    v.perto(tRa - tTa, 15, 6, 'RA cerca de 15 s depois do TA (tau 40 → 25 s)');
    v.igual(sentido, -1, 'intruso 300 ft acima: DESÇA');
  });
  teste('TCAS: RA inibido perto do solo (só TA abaixo de 1.000 ft)', v => {
    cenario('aproximacao', 'conflito');
    s.altitude = s.env.terrain + 800; sim.trim(); traf.aplicar('conflito', s);
    let ra = false, ta = false;
    voar(60, () => { ra = ra || s.tcas.ra; ta = ta || s.tcas.ta; if (s.altitude < s.env.terrain + 300) return true; });
    v.ok(ta && !ra, 'TA sem RA');
  });

  teste('TCAS depende do transponder: ALT desliga, TA não dá ordens', v => {
    cenario('cruzeiro', 'conflito');
    s.radios.xpdr.mode = 'ALT';
    let ta = false;
    voar(50, () => { ta = ta || s.tcas.ta; });
    v.ok(!ta && !s.tcas.ligado, 'TCAS desligado com o transponder em ALT');
    cenario('cruzeiro', 'conflito');
    s.radios.xpdr.mode = 'TA';
    let ra = false; ta = false;
    voar(70, () => { ra = ra || s.tcas.ra; ta = ta || s.tcas.ta; });
    v.ok(ta && !ra, 'em TA: aviso sem ordem');
  });
  teste('Transponder: STBY no solo, TA/RA em voo; IDENT dura ~18 s', v => {
    cenario('solo'); v.igual(s.radios.xpdr.mode, 'STBY', 'solo');
    cenario('cruzeiro'); v.igual(s.radios.xpdr.mode, 'TA/RA', 'voo');
    s.radios.xpdr.ident = 18; voar(10); v.ok(s.radios.xpdr.ident > 7 && s.radios.xpdr.ident < 9, 'contando');
    voar(9); v.igual(s.radios.xpdr.ident, 0, 'acabou');
  });

  // ---------- Fita de velocidade ----------
  teste('Velocidade de estol: menor com flaps e maior em curva', v => {
    const limpo = sim.vEstol(0), flap = sim.vEstol(30), curva = sim.vEstol(0, 45);
    v.ok(flap < limpo, 'flaps baixam o estol');
    v.perto(curva / limpo, Math.sqrt(1 / Math.cos(Math.PI / 4)), 0.01, 'fator de carga em 45°');
    v.ok(limpo > 80 && limpo < 130, 'valor plausível');
  });
})();
