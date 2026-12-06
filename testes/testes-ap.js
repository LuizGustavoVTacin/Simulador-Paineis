// Testes do piloto automático e do diretor de voo (js/ap.js), voando o modelo com a navegação real.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, nav = Painel.nav, fms = Painel.fms, ap = Painel.ap;
  const { angDiff } = Painel.util;
  // Região real, ar calmo (o vento tem testes próprios) e sem falhas.
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, Painel.tempo.ambiente);
    Painel.tempo.aplicar('calmo'); s.falhas = {};
    fn(v);
  });

  // Mesmo ciclo do laço de animação: navegação → piloto automático → física.
  // "cada" é chamado a cada segundo simulado (para registrar extremos ou mexer na potência).
  function voar(seg, cada, ate) {
    const dt = 1 / 60;
    for (let t = 0, n = 0; t < seg - 1e-9; t += dt, n++) {
      fms.update(s.fms, s); nav.update(s);
      ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings();
      Painel.sensores.update(s, dt);
      if (n % 60 === 0 && cada) cada(t);
      if (ate && ate()) return t;
    }
    return seg;
  }
  function cenario(nome) {
    Object.assign(c, { throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false });
    sim.applyPreset(nome);
    ap.reset(s);
    nav.update(s); Painel.sensores.reset(s); fms.update(s.fms, s); nav.update(s);
  }
  const ilsDe = id => db.ils.find(x => x.id === id);

  teste('AP: HDG faz curva de 90° com até 25° de inclinação e nivela no rumo', v => {
    cenario('cruzeiro');
    ap.botao(s, 'AP'); ap.botao(s, 'ALT');
    const h0 = s.heading;
    s.sel.hdg = (h0 + 90) % 360;
    ap.botao(s, 'HDG');
    let bankMax = 0;
    voar(120, () => { bankMax = Math.max(bankMax, Math.abs(s.roll)); });
    v.perto(angDiff(s.heading, s.sel.hdg), 0, 1, 'rumo final');
    v.ok(bankMax <= 26, `inclinação máxima ${bankMax.toFixed(1)}°`);
    v.perto(s.roll, 0, 1, 'asas niveladas');
  });

  teste('AP: ALT mantém a altitude (±30 ft) durante uma curva', v => {
    cenario('cruzeiro');
    ap.botao(s, 'AP'); ap.botao(s, 'ALT');
    const alvo = s.altInd;
    s.sel.hdg = (s.heading + 180) % 360; ap.botao(s, 'HDG');
    let pior = 0;
    voar(90, () => { pior = Math.max(pior, Math.abs(s.altInd - alvo)); });
    v.ok(pior < 30, `maior erro ${pior.toFixed(0)} ft`);
  });

  teste('AP: VS sobe a 1.500 ft/min e captura a altitude selecionada sem passar', v => {
    cenario('subida');
    c.throttle = 0.95;
    ap.botao(s, 'AP');
    s.sel.alt = 9000;
    ap.botao(s, 'VS'); s.sel.vs = 1500;
    let vsMedia = [], acima = 0;
    voar(200, t => {
      if (t > 20 && s.ap.vert === 'VS') vsMedia.push(s.vs);
      acima = Math.max(acima, s.altInd - 9000);
    });
    const m = vsMedia.reduce((x, y) => x + y, 0) / vsMedia.length;
    v.perto(m, 1500, 60, 'razão média em VS');
    v.igual(s.ap.vert, 'ALT', 'modo final');
    v.perto(s.altInd, 9000, 20, 'altitude final');
    v.ok(acima < 60, `passou ${acima.toFixed(0)} ft do alvo`);
  });

  teste('AP: IAS sobe mantendo a velocidade pela arfagem', v => {
    cenario('subida');
    c.throttle = 1;
    ap.botao(s, 'AP');
    s.sel.alt = 20000;
    ap.botao(s, 'IAS'); s.sel.ias = 230;
    let pior = 0;
    voar(120, t => { if (t > 40) pior = Math.max(pior, Math.abs(s.ias - 230)); });
    v.ok(pior < 4, `maior erro de velocidade ${pior.toFixed(1)} kt`);
    v.maior(s.vs, 500, 'sobe');
  });

  teste('AP: IAS nunca desce quando a altitude selecionada está acima', v => {
    cenario('subida');
    c.throttle = 0.2; // pouca potência: não consegue subir a 230 kt
    ap.botao(s, 'AP'); s.sel.alt = 20000; ap.botao(s, 'IAS'); s.sel.ias = 230;
    let vsMin = 0;
    voar(30, () => { vsMin = Math.min(vsMin, s.vs); });
    v.ok(vsMin > -150, `razão mínima ${vsMin.toFixed(0)} ft/min`);
  });

  teste('AP: APP intercepta o localizador a 30° e desce na rampa do ILS 10L', v => {
    cenario('aproximacao');
    const x = ilsDe('IUC');
    // 3 NM à esquerda do eixo, a 14 NM, rumo 30° de interceptação.
    let [la, lo] = db.destino(x.thr.lat, x.thr.lon, x.cursoV + 180, 14);
    [la, lo] = db.destino(la, lo, x.cursoV - 90, 3);
    Object.assign(s, { lat: la, lon: lo, altitude: 5000 });
    s.heading = (s.sel.crs1 + 30) % 360;
    sim.trim(); nav.update(s);
    ap.botao(s, 'AP'); ap.botao(s, 'ALT');
    s.sel.hdg = s.heading; ap.botao(s, 'HDG'); ap.botao(s, 'APP');
    v.igual(s.ap.latArm, 'LOC', 'LOC armado');
    let cruzou = 0, ladoAnt = null;
    voar(600, () => {
      // Na rampa, reduz a potência para não acelerar demais (não há autoacelerador).
      if (s.ap.vert === 'GS' && c.throttle > 0.3) c.throttle -= 0.02;
      if (s.ap.lat === 'LOC' && s.nav1.valid) {
        const lado = Math.sign(s.nav1.dev);
        if (ladoAnt && lado && lado !== ladoAnt && Math.abs(s.nav1.dev) > 0.2) cruzou++;
        if (lado) ladoAnt = lado;
      }
    }, () => s.ra < 1000 && s.ap.vert === 'GS');
    v.igual(s.ap.lat, 'LOC', 'LOC capturado');
    v.igual(s.ap.vert, 'GS', 'GS capturada');
    v.perto(s.nav1.dev, 0, 0.25, 'localizador a 1.000 ft');
    v.perto(s.nav1.gsDev, 0, 0.3, 'rampa a 1.000 ft');
    v.ok(cruzou <= 1, `atravessou o eixo ${cruzou} vezes com desvio > 0,2 ponto`);
  });

  teste('AP: LNAV segue a rota do FMS e sequencia o ponto', v => {
    cenario('cruzeiro'); // rota SBGR–BCO–PAI–SBGL, voando para PAI
    s.sel.hsiSrc = 'FMS'; nav.update(s);
    // Começa 50 NM antes de PAI sobre a perna, deslocado 4 NM para a direita, com 40° de interceptação.
    const f = s.fms, para = f.pontos[f.idx], de = f.de;
    let [la, lo] = db.destino(para.lat, para.lon, db.distRumo(para.lat, para.lon, de.lat, de.lon).b, 50);
    const out = s.fms.out;
    [la, lo] = db.destino(la, lo, out.dtkV + 90, 4);
    Object.assign(s, { lat: la, lon: lo }); s.heading = (out.dtk - 40 + 360) % 360;
    sim.trim(); fms.update(s.fms, s); nav.update(s);
    ap.botao(s, 'AP'); ap.botao(s, 'ALT'); s.sel.hdg = s.heading; ap.botao(s, 'HDG'); ap.botao(s, 'NAV');
    v.igual(s.ap.latArm, 'LNAV', 'NAV com fonte FMS arma LNAV');
    voar(300);
    v.igual(s.ap.lat, 'LNAV', 'LNAV capturado');
    v.perto(s.fms.out.xtk, 0, 0.1, 'desvio após 5 min');
    voar(900, null, () => s.fms.out.toId === 'SBGL');
    v.igual(s.fms.out.toId, 'SBGL', 'sequenciou PAI');
    voar(120);
    v.perto(s.fms.out.xtk, 0, 0.5, 'desvio após a curva em PAI');
  });

  teste('AP: NAV segue a radial do VOR selecionada', v => {
    cenario('cruzeiro'); // NAV1 em PAI, curso 070, a 60 NM na radial 250
    s.sel.crs1 = 75; nav.update(s); // curso 075 (radial 255): aeronave ≈ 5 NM ao sul do curso
    ap.botao(s, 'AP'); ap.botao(s, 'ALT'); s.sel.hdg = 45; ap.botao(s, 'HDG'); ap.botao(s, 'NAV');
    v.igual(s.ap.latArm, 'VOR', 'NAV armado (VOR)');
    voar(420);
    v.igual(s.ap.lat, 'VOR', 'VOR capturado');
    v.perto(s.nav1.dev, 0, 0.3, 'agulha centrada');
  });

  teste('AP: manche desliga o AP e acende o aviso; modos ficam no FD', v => {
    cenario('cruzeiro');
    ap.botao(s, 'FD'); ap.botao(s, 'AP'); ap.botao(s, 'ALT');
    ap.step(s, c, 1 / 60, true);
    v.ok(!s.ap.ap, 'AP desligado');
    v.ok(s.ap.aviso > 0, 'aviso de desligamento');
    v.igual(s.ap.vert, 'ALT', 'FD continua em ALT');
  });

  teste('FD: barras indicam o lado da curva para o rumo selecionado', v => {
    cenario('cruzeiro');
    ap.botao(s, 'FD');
    s.sel.hdg = (s.heading + 40) % 360; ap.botao(s, 'HDG');
    voar(0.1);
    v.ok(s.fd.on, 'FD ligado');
    v.maior(s.fd.roll, 3, 'barra de inclinação à direita');
    v.ok(!s.ap.ap, 'AP continua desligado');
  });

  teste('YD: sem amortecedor, o aileron desloca a bola; com ele, a bola fica no centro', v => {
    cenario('cruzeiro');
    c.aileron = 0.3; c.yd = false; sim.step(1 / 60);
    v.maior(s.slip, 0.1, 'bola deslocada sem YD');
    c.aileron = 0.3; c.yd = true; sim.step(1 / 60);
    v.perto(s.slip, 0, 0.01, 'bola centrada com YD');
    c.yd = false; c.aileron = 0;
  });

  teste('AP não engata no solo', v => {
    cenario('solo');
    ap.botao(s, 'AP');
    v.ok(!s.ap.ap, 'AP desligado no solo');
  });
})();
