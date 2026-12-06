// Testes da navegação: geometria, receptores (VOR, ILS, DME, ADF, marcadores), posição e FMS.
(function () {
  const sim = Painel.sim, s = sim.state, db = Painel.navdb, nav = Painel.nav, fms = Painel.fms;
  // Todos os testes daqui usam o relevo e a variação magnética da região.
  const teste = (nome, fn) => MiniTeste.teste(nome, v => { Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }); fn(v); });
  const { angDiff } = Painel.util;

  // Coloca a aeronave num ponto e recalcula os receptores.
  function em(lat, lon, alt, extra = {}) {
    Object.assign(s, { lat, lon, altitude: alt }, extra);
    s.env.terrain = db.terreno(lat, lon);
    sim.derived();
    nav.update(s);
  }
  const ilsDe = id => db.ils.find(x => x.id === id);

  teste('Distância e rumo SBGR → SBGL (círculo máximo)', v => {
    const a = db.apt('SBGR'), b = db.apt('SBGL'), r = db.distRumo(a.lat, a.lon, b.lat, b.lon);
    v.perto(r.d, 182, 3, 'distância NM'); v.perto(r.b, 78, 2, 'rumo verdadeiro');
    const [la, lo] = db.destino(a.lat, a.lon, r.b, r.d);
    v.perto(la, b.lat, 0.001, 'ida e volta (lat)'); v.perto(lo, b.lon, 0.001, 'ida e volta (lon)');
  });

  teste('ILS IUC (SBGR 10L): curso verdadeiro ≈ 074° e magnético ≈ 096°', v => {
    const x = ilsDe('IUC');
    v.perto(x.cursoV, 74, 1, 'curso verdadeiro');
    v.perto((x.cursoV - db.varMag(x.lat, x.lon) + 360) % 360, 96, 2, 'curso magnético');
  });

  // Ponto na aproximação: d NM antes da cabeceira, no eixo, deslocado "lado" NM (positivo = à direita).
  function naAproximacao(x, d, lado = 0) {
    let [la, lo] = db.destino(x.thr.lat, x.thr.lon, x.cursoV + 180, d);
    if (lado) [la, lo] = db.destino(la, lo, x.cursoV + 90, lado);
    return [la, lo];
  }
  const altRampa = (x, d) => x.gs.elev + Math.tan(3 * Math.PI / 180) * (d + 1000 / 6076.1) * 6076.1;

  teste('ILS: no eixo e na rampa → localizador e rampa centrados', v => {
    const x = ilsDe('IUC'); s.radios.nav1.a = 110.7;
    em(...naAproximacao(x, 9), altRampa(x, 9));
    v.ok(s.nav1.valid && s.nav1.ils, 'ILS válido'); v.ok(s.nav1.gsValid, 'rampa válida');
    v.perto(s.nav1.dev, 0, 0.1, 'localizador'); v.perto(s.nav1.gsDev, 0, 0.1, 'rampa');
  });

  teste('ILS: aeronave à esquerda → agulha para a direita; acima da rampa → indicação para baixo', v => {
    const x = ilsDe('IUC'); s.radios.nav1.a = 110.7;
    em(...naAproximacao(x, 8, -0.3), altRampa(x, 8) + 300);
    v.maior(s.nav1.dev, 0.5, 'desvio do localizador (positivo = curso à direita)');
    v.menor(s.nav1.gsDev, -0.5, 'desvio da rampa (negativo = rampa abaixo)');
  });

  teste('ILS fora da cobertura (atrás da antena) fica inválido', v => {
    const x = ilsDe('IUC'); s.radios.nav1.a = 110.7;
    em(...db.destino(x.lat, x.lon, x.cursoV, 5), 6000);
    v.ok(!s.nav1.valid);
  });

  // Ponto na radial R (magnética, medida com a declinação da estação) a d NM.
  const naRadial = (st, R, d) => db.destino(st.lat, st.lon, R + st.decl, d);

  teste('VOR: radial 090 de BCO — curso 090 FROM e 270 TO, ambos centrados', v => {
    const bco = db.buscar('BCO'); s.radios.nav1.a = 116.0;
    s.sel.crs1 = 90; em(...naRadial(bco, 90, 20), 8000);
    v.ok(s.nav1.valid, 'válido'); v.igual(s.nav1.id, 'BCO'); v.perto(s.nav1.radial, 90, 0.5, 'radial');
    v.ok(s.nav1.from, 'FROM'); v.perto(s.nav1.dev, 0, 0.05, 'centrado');
    s.sel.crs1 = 270; nav.update(s);
    v.ok(!s.nav1.from, 'TO'); v.perto(s.nav1.dev, 0, 0.05, 'centrado');
  });

  teste('VOR: na radial 090 com curso 100 → agulha 2 pontos à direita', v => {
    const bco = db.buscar('BCO'); s.radios.nav1.a = 116.0;
    s.sel.crs1 = 100; em(...naRadial(bco, 90, 20), 8000);
    v.perto(s.nav1.dev, 2, 0.05);
  });

  teste('Linha de visada: estação distante some no solo e aparece em altitude', v => {
    const pai = db.buscar('PAI'); s.radios.nav1.a = 115.0;
    const [la, lo] = naRadial(pai, 250, 100);
    em(la, lo, db.terreno(la, lo));
    v.ok(!s.nav1.valid, 'no solo, a 100 NM: sem sinal');
    em(la, lo, 25000);
    v.ok(s.nav1.valid, 'a 25.000 ft: com sinal'); v.igual(s.nav1.id, 'PAI');
  });

  teste('DME mede distância inclinada; sobre a estação o VOR fica sem sinal (cone)', v => {
    const bco = db.buscar('BCO'); s.radios.nav1.a = 116.0;
    em(bco.lat, bco.lon, bco.elev + 6076.1);
    v.ok(s.nav1.dmeValid, 'DME válido'); v.perto(s.nav1.dme, 1, 0.01, 'DME = 1 NM na vertical');
    v.ok(!s.nav1.valid, 'cone de confusão');
  });

  teste('DME isolado (DRJ) dá distância sem radial', v => {
    s.radios.nav1.a = 116.2;
    const drj = db.buscar('DRJ'); em(...db.destino(drj.lat, drj.lon, 200, 8), 3000);
    v.igual(s.nav1.id, 'DRJ'); v.ok(s.nav1.dmeValid && !s.nav1.valid); v.perto(s.nav1.dme, 8, 0.1);
  });

  teste('ADF: NDB à frente quando a aeronave voa na direção dele', v => {
    const ib = db.buscar('IB'); s.radios.adf1.a = 240;
    const [la, lo] = db.destino(ib.lat, ib.lon, 250, 10);
    em(la, lo, 6000, { heading: (70 - db.varMag(la, lo) + 360) % 360 });
    v.ok(s.adf1.valid); v.igual(s.adf1.id, 'IB');
    v.perto(Math.abs(angDiff(s.heading, s.adf1.brg)), 0, 0.5, 'marcação magnética = rumo');
    s.sel.rmi = ['ADF', 'VOR']; nav.update(s);
    v.ok(s.rmi[0].valid, 'ponteiro 1 do RMI');
  });

  teste('Marcador externo acende só quando a aeronave passa por cima', v => {
    const om = db.marcadores.find(m => m.m === 'o');
    em(om.lat, om.lon, db.terreno(om.lat, om.lon) + 1500);
    v.ok(s.markers.o, 'sobre o marcador');
    em(...db.destino(om.lat, om.lon, 0, 3), 4000);
    v.ok(!s.markers.o, 'a 3 NM');
  });

  teste('Relevo: aeroportos na elevação publicada; litoral perto do nível do mar', v => {
    v.perto(db.terreno(db.apt('SBGR').lat, db.apt('SBGR').lon), 2461, 1, 'SBGR');
    v.perto(db.terreno(db.apt('SBGL').lat, db.apt('SBGL').lon), 28, 1, 'SBGL');
    v.maior(db.terreno(-23.3, -46.6), 1500, 'planalto');
  });

  teste('A aeronave se desloca pela trajetória verdadeira (rumo magnético + variação)', v => {
    sim.applyPreset('cruzeiro');
    em(-23.0, -45.0, 25000, { heading: 0 });
    const lat0 = s.lat, lon0 = s.lon;
    for (let i = 0; i < 3600; i++) sim.step(1 / 60); // 60 s
    const r = db.distRumo(lat0, lon0, s.lat, s.lon);
    v.perto(r.d, s.gs / 60, s.gs / 60 * 0.02, 'distância percorrida');
    v.perto(angDiff(r.b, (s.varMag + 360) % 360), 0, 0.5, 'rumo verdadeiro = 0° + variação');
    v.perto(s.altitude, 25000, 60, 'altitude');
  });

  teste('No solo em SBGR a aeronave fica na elevação do aeródromo', v => {
    const a = db.apt('SBGR');
    Object.assign(s, { lat: a.lat, lon: a.lon });
    sim.applyPreset('solo');
    for (let i = 0; i < 600; i++) sim.step(1 / 60);
    v.perto(s.altitude, a.elev, 1); v.perto(s.ra, 0, 0.5, 'rádio-altímetro');
  });

  // ---------- FMS ----------
  function rota(...ids) {
    const f = s.fms = fms.novo();
    fms.editar(f, m => { m.orig = ids[0]; m.dest = ids[ids.length - 1]; m.wps = ids.slice(1, -1); });
    fms.executar(f, s);
    return f;
  }

  teste('FMS: rota ativa aponta para o primeiro ponto, centrada', v => {
    const a = db.apt('SBGR'); em(a.lat, a.lon, a.elev, { heading: 90 });
    const f = rota('SBGR', 'BCO', 'PAI', 'SBGL');
    fms.update(f, s);
    v.ok(f.out.valid); v.igual(f.out.toId, 'BCO'); v.perto(f.out.xtk, 0, 0.05, 'desvio lateral');
    const b = db.buscar('BCO'), r = db.distRumo(a.lat, a.lon, b.lat, b.lon);
    v.perto(f.out.dist, r.d, 0.05, 'distância');
    v.maior(f.out.distDest, 170, 'distância até o destino');
  });

  teste('FMS: ao passar o ponto, sequencia para o seguinte', v => {
    const f = rota('SBGR', 'BCO', 'PAI', 'SBGL');
    const b = db.buscar('BCO'), pai = db.buscar('PAI');
    const r = db.distRumo(b.lat, b.lon, pai.lat, pai.lon);
    em(...db.destino(b.lat, b.lon, r.b, 0.5), 9000);
    fms.update(f, s);
    v.igual(f.out.toId, 'PAI');
  });

  teste('FMS: aeronave à direita da perna → desvio positivo e agulha do HSI à esquerda', v => {
    const f = rota('SBGR', 'BCO', 'PAI', 'SBGL');
    const b = db.buscar('BCO'), pai = db.buscar('PAI'), r = db.distRumo(b.lat, b.lon, pai.lat, pai.lon);
    f.de = f.pontos[1]; f.idx = 2;
    const [la, lo] = db.destino(...db.destino(b.lat, b.lon, r.b, 40), r.b + 90, 0.8);
    s.sel.hsiSrc = 'FMS'; em(la, lo, 15000);
    fms.update(f, s); nav.update(s);
    v.perto(f.out.xtk, 0.8, 0.05, 'desvio lateral');
    v.ok(s.hsi.valid, 'HSI com FMS'); v.menor(s.hsi.dev, 0, 'agulha à esquerda');
    v.perto(s.hsi.crs, f.out.dtk, 1e-9, 'curso do HSI = DTK');
    s.sel.hsiSrc = 'NAV1';
  });

  teste('FMS: direto para um ponto fora da rota o insere antes do próximo', v => {
    const f = rota('SBGR', 'BCO', 'PAI', 'SBGL');
    f.de = f.pontos[1]; f.idx = 2;
    fms.diretoPara(f, s, 'SCR');
    v.ok(f.mod, 'alteração provisória'); fms.executar(f, s);
    v.igual(f.plano.wps.join(' '), 'BCO SCR PAI', 'rota'); fms.update(f, s); v.igual(f.out.toId, 'SCR');
    v.igual(f.de.id, 'PPOS', 'perna começa na posição atual');
  });

  teste('FMS: alteração só vale depois do EXEC', v => {
    const f = rota('SBGR', 'BCO', 'SBGL');
    fms.editar(f, m => { m.wps.push('PAI'); });
    v.igual(f.plano.wps.join(' '), 'BCO', 'antes do EXEC');
    fms.cancelar(f); v.ok(!f.mod, 'cancelado');
  });
})();
