// Testes do TAWS (etapa Operação): alerta de terreno à frente e modos do GPWS.
(function () {
  const sim = Painel.sim, s = sim.state, db = Painel.navdb, TW = Painel.taws;
  // Pico da serra da Mantiqueira na base de relevo (≈ 7.400 ft em -22,40 / -44,80).
  const PICO = [-22.40, -44.80];
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag });
    s.falhas = {}; s.taws = TW.novo(); s.nav1 = null;
    fn(v);
  });
  // Coloca a aeronave a "nm" milhas ao sul do pico, rumo norte, nivelada.
  function rumoAoPico(nm, alt, gs = 240) {
    const [la, lo] = db.destino(PICO[0], PICO[1], 180, nm);
    Object.assign(s, { lat: la, lon: lo, trk: 0, heading: 0, gs, ias: gs, vs: 0, altitude: alt, gearPos: 0, flaps: 0 });
    s.env.terrain = db.terreno(la, lo); s.ra = alt - s.env.terrain;
  }
  const passo = () => TW.update(s, 0.3);

  teste('TAWS: terreno à frente dá CAUTION TERRAIN a ~40 s e TERRAIN PULL UP a menos de 30 s', v => {
    rumoAoPico(4, 7000); passo();
    v.igual(s.taws.msg, 'CAUTION TERRAIN', '4 NM do pico a 7.000 ft');
    v.ok(s.taws.flta && s.taws.flta.t > 30, `conflito em ${s.taws.flta && s.taws.flta.t} s`);
    rumoAoPico(2.5, 7000); passo();
    v.igual(s.taws.msg, 'TERRAIN PULL UP', '2,5 NM');
    v.igual(s.taws.nivel, 'w', 'vermelho');
    // Subindo forte o bastante, o conflito some.
    rumoAoPico(4, 7000); s.vs = 3000; passo();
    v.igual(s.taws.msg, '', 'subindo 3.000 ft/min: sem alerta');
    // Rumo para longe do pico: sem alerta.
    rumoAoPico(4, 7000); s.trk = 180; passo();
    v.igual(s.taws.msg, '', 'afastando-se');
    // Inibido pelo piloto e em pane.
    rumoAoPico(2.5, 7000); TW.inibir(s); passo();
    v.igual(s.taws.msg, '', 'TERR INHIB');
    TW.inibir(s); s.falhas.taws = true; passo();
    v.igual(s.taws.msg, '', 'TAWS em pane');
    v.ok(Painel.alertas.lista(s).some(m => m.id === 'taws'), 'CAS: TAWS FALHA');
  });

  teste('GPWS: razão de descida, trem e flaps perto do solo, abaixo da rampa', v => {
    // Longe de relevo alto (litoral do Rio), sobre o mar.
    Object.assign(s, { lat: -23.2, lon: -43.0, trk: 90, heading: 90, gs: 160, ias: 160, gearPos: 0, flaps: 0 });
    s.env.terrain = 0;
    const em = (ra, vs) => { s.altitude = ra; s.ra = ra; s.vs = vs; passo(); return s.taws.msg; };
    v.igual(em(1000, -1500), '', '1.000 ft, −1.500 ft/min: normal');
    v.igual(em(1000, -3000), 'SINK RATE', '−3.000 ft/min a 1.000 ft');
    v.igual(em(1000, -4000), 'PULL UP', '−4.000 ft/min a 1.000 ft');
    v.igual(em(400, -600), 'TOO LOW GEAR', '400 ft sem trem');
    s.gearPos = 1;
    v.igual(em(200, -600), 'TOO LOW FLAPS', '200 ft com trem, sem flaps');
    s.flaps = 30;
    v.igual(em(200, -600), '', 'configurado para pouso');
    s.nav1 = { ils: true, gsValid: true, gsDev: 2 };
    v.igual(em(600, -900), 'GLIDESLOPE', 'dois pontos abaixo da rampa');
    s.nav1.gsDev = 0.3;
    v.igual(em(600, -700), '', 'na rampa');
    v.igual(em(3000, -5000), '', 'acima de 2.500 ft de rádio-altímetro: fora dos modos do GPWS');
  });

  teste('TAWS: teste só no solo, e a aproximação normal não dá alerta', v => {
    Object.assign(s, { lat: -22.81, lon: -43.25, altitude: 30, gs: 0, vs: 0 });
    s.env.terrain = 30; s.ra = 0;
    v.igual(TW.testar(s), null, 'teste no solo');
    passo(); v.ok(s.taws.msg && s.taws.nivel === 'w', 'teste: aviso vermelho');
    for (let i = 0; i < 20; i++) passo();
    v.igual(s.taws.msg, '', 'teste termina sozinho');
    // Final do ILS 10 do Galeão: 3 NM, 1.000 ft, configurado, na rampa.
    const il = db.ils.find(x => x.id === 'IGL' || (x.apt === 'SBGL' && /10/.test(x.rwy || '')));
    const thr = il ? il.thr : { lat: -22.80, lon: -43.27 };
    const [la, lo] = db.destino(thr.lat, thr.lon, il ? il.cursoV + 180 : 280, 3);
    Object.assign(s, { lat: la, lon: lo, trk: il ? il.cursoV : 100, gs: 140, ias: 140, vs: -750, altitude: 1000, gearPos: 1, flaps: 30 });
    s.env.terrain = db.terreno(la, lo); s.ra = 1000 - s.env.terrain;
    s.nav1 = { ils: true, gsValid: true, gsDev: 0 };
    passo();
    v.igual(s.taws.msg, '', 'aproximação estabilizada: sem alerta');
    v.ok(TW.testar(s), 'em voo o teste é recusado');
  });
})();
