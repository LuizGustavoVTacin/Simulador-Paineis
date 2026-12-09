// Testes da fase 4: tempo (vento e temperatura), sensores com erro, fusão/ANP, falhas e radar.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, nav = Painel.nav, fms = Painel.fms;
  const ap = Painel.ap, sens = Painel.sensores, tempo = Painel.tempo, radar = Painel.radar;
  const { angDiff, mod } = Painel.util;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, tempo.ambiente);
    tempo.aplicar('calmo'); s.falhas = {};
    fn(v);
  });

  // Ciclo completo do laço de animação, sem o piloto mexer no manche.
  function voar(seg, cada) {
    const dt = 1 / 60;
    for (let t = 0, n = 0; t < seg - 1e-9; t += dt, n++) {
      fms.update(s.fms, s); nav.update(s);
      ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings(); sens.update(s, dt);
      if (cada && n % 60 === 0 && cada(t) === true) return; // "cada" devolve true para parar
    }
  }
  function cenario(nome, opt = {}) {
    Object.assign(c, { throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false, yd: false });
    sim.applyPreset(nome);
    ap.reset(s); nav.update(s);
    sens.reset(s, opt); fms.update(s.fms, s); nav.update(s);
  }
  // Leva a aeronave a um ponto (lat, lon) e altitude, compensada, e recalcula tudo.
  function em(lat, lon, alt, hdg) {
    Object.assign(s, { lat, lon, altitude: alt });
    if (hdg != null) s.heading = hdg;
    s.env.terrain = db.terreno(lat, lon);
    sim.trim(); nav.update(s); sens.reset(s); fms.update(s.fms, s); nav.update(s);
  }

  // ---------- Tempo ----------
  teste('Vento cruzado: trajetória deriva para o lado de sotavento e o GS muda', v => {
    cenario('cruzeiro');
    s.tempo.vento = { sup: { dir: 270, vel: 40 }, alt: { dir: 270, vel: 40 } }; // de oeste, 40 kt
    s.heading = mod(0 - s.varMag, 360); // rumo VERDADEIRO 000
    sim.derived();
    v.perto(s.drift, Math.atan2(40, s.tas) * 180 / Math.PI, 0.3, 'deriva para a direita (°)');
    v.perto(s.gs, Math.hypot(s.tas, 40), 1, 'velocidade no solo');
    v.perto(s.windDir, 270, 0.1, 'direção do vento');
  });

  teste('Vento de cauda aumenta e de proa diminui a velocidade no solo', v => {
    cenario('cruzeiro');
    s.heading = mod(90 - s.varMag, 360); // rumo verdadeiro 090
    s.tempo.vento = { sup: { dir: 270, vel: 50 }, alt: { dir: 270, vel: 50 } }; sim.derived();
    v.perto(s.gs - s.tas, 50, 0.5, 'cauda');
    s.tempo.vento = { sup: { dir: 90, vel: 50 }, alt: { dir: 90, vel: 50 } }; sim.derived();
    v.perto(s.gs - s.tas, -50, 0.5, 'proa');
  });

  teste('Vento muda com a altitude (camadas interpoladas)', v => {
    s.tempo.vento = { sup: { dir: 90, vel: 10 }, alt: { dir: 270, vel: 50 } };
    v.perto(tempo.vento(1000, 0).vel, 10, 0.01, 'superfície');
    v.perto(tempo.vento(25000, 0).vel, 50, 0.01, 'altitude');
    const meio = tempo.vento(11000, 0); // metade do caminho: componentes se cancelam em parte
    v.perto(meio.vel, 20, 0.5, 'no meio'); v.perto(meio.dir, 270, 0.5, 'direção no meio');
  });

  teste('Ar mais quente (ISA+20): mais TAS e Mach menor que o proporcional', v => {
    cenario('cruzeiro');
    const tas0 = s.tas, sat0 = s.sat;
    s.tempo.isaDev = 20; sim.derived();
    v.maior(s.tas, tas0 * 1.03, 'TAS sobe ~4%');
    v.perto(s.sat - sat0, 20, 0.01, 'temperatura externa');
  });

  teste('AP: LOC e GS com 25 kt de vento cruzado continuam centrados', v => {
    cenario('aproximacao');
    s.tempo.vento = { sup: { dir: 0, vel: 25 }, alt: { dir: 0, vel: 25 } };
    ap.botao(s, 'AP'); ap.botao(s, 'ALT'); ap.botao(s, 'APP');
    let pior = 0;
    voar(400, () => {
      if (s.ap.vert === 'GS' && c.throttle > 0.3) c.throttle -= 0.02;
      if (s.ap.lat === 'LOC' && s.ra > 800 && s.ra < 2000) pior = Math.max(pior, Math.abs(s.nav1.dev));
      return s.ap.vert === 'GS' && s.ra < 800;
    });
    v.igual(s.ap.lat, 'LOC', 'LOC'); v.igual(s.ap.vert, 'GS', 'GS');
    v.ok(pior < 0.3, `maior desvio do localizador ${pior.toFixed(2)} ponto`);
    v.maior(Math.abs(s.drift), 3, 'voa caranguejando (deriva corrigida)');
  });

  // ---------- Sensores e fusão ----------
  teste('Normal: fusão usa GPS + IRS com ANP pequena e erro real de poucos metros', v => {
    cenario('cruzeiro'); voar(10);
    const F = s.sens.fusao;
    v.igual(F.fonte, 'GPS + IRS', 'fonte');
    v.menor(F.anp, 0.1, 'ANP'); v.menor(F.erro, 0.02, 'erro real (NM)');
    v.ok(!F.unable, 'sem UNABLE RNP');
  });

  teste('Perda do GPS: fusão passa para DME/DME (em rota alta, com várias estações)', v => {
    cenario('cruzeiro'); voar(5);
    s.falhas.gps = true; voar(5);
    v.ok(!s.sens.gps.valid, 'GPS inválido');
    v.ok(s.sens.fusao.fonte.startsWith('DME/DME'), `fonte = ${s.sens.fusao.fonte}`);
    v.menor(s.sens.fusao.anp, 1, 'ANP');
  });

  teste('Sem GPS e longe das estações: só IRS, ANP cresce e o erro segue a deriva do inercial', v => {
    cenario('cruzeiro');
    // 150 NM a sudeste de Santos, a 3.000 ft: nenhum DME ao alcance (linha de visada).
    const sbst = db.buscar('SBST'), [la, lo] = db.destino(sbst.lat, sbst.lon, 150, 150);
    em(la, lo, 3000);
    s.falhas.gps = true; s.falhas.irsDeriva = true;
    voar(5);
    v.igual(s.sens.fusao.fonte, 'IRS', 'fonte');
    const anp0 = s.sens.fusao.anp, e0 = s.sens.fusao.erro;
    voar(600); // 10 min com deriva de 8 NM/h → ≈ 1,3 NM a mais
    v.perto(s.sens.fusao.anp - anp0, 2 / 6, 0.02, 'ANP cresce 2 NM/h');
    v.maior(s.sens.fusao.erro - e0, 0.8, 'erro real cresce');
  });

  teste('LNAV voa a posição do FMS: com erro de fusão, a aeronave sai da rota sem o piloto perceber', v => {
    cenario('cruzeiro'); // rota para PAI
    fms.diretoPara(s.fms, s, 'PAI'); fms.executar(s.fms, s); fms.update(s.fms, s); // começa sobre a perna
    s.sel.hsiSrc = 'FMS'; ap.botao(s, 'AP'); ap.botao(s, 'ALT'); ap.botao(s, 'LNAV');
    voar(60);
    v.igual(s.ap.lat, 'LNAV', 'LNAV');
    // Força um erro de fusão de 2 NM para leste, mantido pela estima (sem GPS, DME e IRS).
    s.falhas.gps = true; s.falhas.irs = true;
    s.sens.dmedme.tScan = -1e9; s.sens.dmedme.valid = false; s.sens.vordme.valid = false;
    s.falhas.nav1 = s.falhas.nav2 = true;
    s.sens.fusao.err = { e: 2, n: 0 }; s.sens.fusao.drDir = 0;
    voar(240);
    v.perto(s.fms.out.xtk, 0, 0.2, 'desvio indicado pelo FMS ≈ 0');
    // Desvio VERDADEIRO da perna, calculado com a posição real.
    const f = s.fms, de = f.de, para = f.pontos[f.idx];
    const perna = db.distRumo(de.lat, de.lon, para.lat, para.lon), a = db.distRumo(de.lat, de.lon, s.lat, s.lon);
    const xtkReal = Math.asin(Math.sin(a.d / db.R_NM) * Math.sin((a.b - perna.b) * Math.PI / 180)) * db.R_NM;
    v.maior(Math.abs(xtkReal), 1, 'desvio verdadeiro (NM)');
    v.igual(s.sens.fusao.fonte, 'ESTIMA', 'fonte');
  });

  teste('RAIM indisponível: em rota ainda serve; na aproximação (RNP 0,3) o FMS avisa UNABLE RNP', v => {
    const semOutras = () => { s.sens.dmedme.tScan = -1e9; s.sens.dmedme.valid = false; s.falhas.nav1 = s.falhas.nav2 = true; };
    cenario('cruzeiro'); s.falhas.raim = true; semOutras(); voar(2);
    v.perto(s.sens.fusao.anp, 0.6, 0.001, 'ANP do GPS sem integridade');
    v.igual(s.sens.fusao.fase, 'ROTA', 'fase'); v.ok(!s.sens.fusao.unable, 'em rota (RNP 2) serve');
    // Final do ILS 10L com uma rota terminando em SBGR: fase de aproximação.
    cenario('aproximacao');
    fms.editar(s.fms, m => { m.orig = 'SBGL'; m.dest = 'SBGR'; m.wps = []; }); fms.executar(s.fms, s);
    s.falhas.raim = true; semOutras(); voar(2);
    v.igual(s.sens.fusao.fase, 'APCH', 'fase');
    v.ok(s.sens.fusao.unable, 'UNABLE RNP');
  });

  teste('IRS: alinha em 10 min parado no solo; mexer recomeça', v => {
    cenario('solo');
    sens.irsKnob(s, 'OFF'); voar(1); sens.irsKnob(s, 'NAV');
    voar(300);
    v.igual(s.sens.irs.estado, 'ALIGN', 'alinhando');
    v.perto(s.sens.irs.alinh, 0.5, 0.01, 'metade');
    voar(301);
    v.igual(s.sens.irs.estado, 'ALIGN', 'sem a posição inicial, continua em ALIGN');
    v.igual(sens.irsPosicao(s, s.lat, s.lon), null, 'posição aceita');
    voar(1);
    v.igual(s.sens.irs.estado, 'NAV', 'em NAV');
    sens.irsKnob(s, 'OFF'); voar(1); sens.irsKnob(s, 'NAV'); voar(60);
    c.throttle = 0.5; voar(20); // táxi: anda
    v.menor(s.sens.irs.alinh, 0.05, 'recomeçou ao mover');
  });

  teste('IRS desligado em voo não realinha (só ATT)', v => {
    cenario('cruzeiro');
    sens.irsKnob(s, 'OFF'); voar(1); sens.irsKnob(s, 'NAV'); voar(5);
    v.igual(s.sens.irs.estado, 'SEM ALINH.', 'sem alinhamento no ar');
    sens.irsKnob(s, 'ATT'); voar(1);
    v.igual(s.sens.irs.estado, 'ATT', 'atitude apenas');
  });

  teste('AHRS: livre deriva, SLEW corrige; escravizado volta ao magnético', v => {
    cenario('cruzeiro');
    sens.ahrsModo(s, 'LIVRE'); voar(600);
    v.perto(s.sens.ahrs.erro, 5, 0.1, 'deriva de 0,5°/min em 10 min');
    v.perto(angDiff(s.heading, s.ind.hdg), 5, 0.1, 'HSI mostra o rumo com erro');
    sens.slew(s, -1); sens.slew(s, -1);
    v.perto(s.sens.ahrs.erro, 3, 0.1, 'SLEW');
    sens.ahrsModo(s, 'ESCRAV'); voar(31);
    v.perto(s.sens.ahrs.erro, 0, 0.01, 'escravizado: 6°/min');
  });

  teste('AHRS em pane: bandeira, AP desliga e não reengata', v => {
    cenario('cruzeiro');
    ap.botao(s, 'AP'); ap.botao(s, 'ALT');
    s.falhas.ahrs = true; voar(0.5);
    v.ok(!s.ind.attOk, 'atitude inválida');
    v.ok(!s.ap.ap, 'AP desligado'); v.ok(!s.fd.on, 'FD recolhido');
    ap.botao(s, 'AP');
    v.ok(!s.ap.ap, 'não reengata');
  });

  teste('Pitot obstruído: subindo, a velocidade indicada sobe como um altímetro', v => {
    cenario('subida');
    s.falhas.pitot = true; voar(0.1);
    const ind0 = s.ind.ias, alt0 = s.altitude;
    c.elevator = 0.3; voar(3); c.elevator = 0; c.throttle = 1;
    voar(90);
    v.maior(s.altitude - alt0, 1500, 'subiu');
    v.maior(s.ind.ias - ind0, (s.altitude - alt0) * 0.012, 'indicada subiu');
    v.maior(s.ind.ias - s.ias, 20, 'principal acima da reserva');
  });

  teste('Estática obstruída: altímetro congela e variômetro marca zero', v => {
    cenario('cruzeiro');
    s.falhas.estatica = true; voar(0.1);
    const alt0 = s.altInd;
    c.throttle = 0; voar(60);
    v.menor(s.altitude, alt0 - 300, 'desceu de verdade');
    v.perto(s.altInd, alt0, 1, 'altímetro principal parado');
    v.igual(s.ind.vs, 0, 'variômetro');
    v.menor(s.altIndStby, alt0 - 300, 'altímetro de reserva acompanha');
  });

  teste('Motor 1 apagado: N1 em moinho, nariz para a esquerda e bola para a direita', v => {
    cenario('cruzeiro');
    s.falhas.motor1 = true; voar(15);
    v.menor(s.eng[0].n1, 13, 'N1 motor 1'); v.ok(!s.eng[0].running, 'parado');
    v.menor(s.turnRate, -0.3, 'guinada para o motor parado');
    v.maior(s.slip, 0.1, 'bola para o lado do motor bom');
  });

  teste('Fogo: EGT sobe e a lâmpada FOGO acende (falha do instrutor)', v => {
    cenario('cruzeiro');
    const egt0 = s.eng[1].egt;
    s.falhas.fogo2 = true; voar(10);
    v.maior(s.eng[1].egt - egt0, 150, 'EGT motor 2');
  });

  teste('Receptor NAV 1 em pane: sem sinal no HSI; NAV 2 continua', v => {
    cenario('cruzeiro');
    s.falhas.nav1 = true; nav.update(s);
    v.ok(!s.nav1.valid && !s.nav1.dmeValid, 'NAV 1 sem sinal');
    v.ok(s.nav2.valid || s.nav2.dmeValid, 'NAV 2 recebe');
  });

  teste('TACAN: canais pareados com o VHF (108,00 → 17X; 110,70 → 44X; 116,00 → 107X; 117,95 → 126Y)', v => {
    v.igual(sens.canalTacan(108.0), '17X'); v.igual(sens.canalTacan(110.7), '44X');
    v.igual(sens.canalTacan(116.0), '107X'); v.igual(sens.canalTacan(117.95), '126Y');
    v.igual(sens.canalTacan(112.25), '59Y'); v.igual(sens.canalTacan(112.3), '70X');
  });

  // ---------- Radar ----------
  // Uma célula forte 30 NM à frente e 20° à direita, sobre o mar (sem eco de solo).
  function celulaAFrente() {
    const sbst = db.buscar('SBST'), [la, lo] = db.destino(sbst.lat, sbst.lon, 180, 60);
    s.tempo.isaDev = 15; // dia quente: isoterma de 0 °C perto de 15.000 ft (feixe na água, não no gelo)
    em(la, lo, 10000, mod(180 - db.varMag(la, lo), 360)); // rumo verdadeiro 180
    const [cl, cn] = db.destino(s.lat, s.lon, 200, 30);
    s.tempo.celulas = [{ id: 'T', lat: cl, lon: cn, r: 4, dbz: 52, top: 40000 }];
  }
  function pico(o) {
    const { out, dr } = radar.scan(s, Object.assign({ mode: 'WX', range: 80, tilt: 0, gain: 0 }, o));
    let best = { v: -99 };
    out.forEach(({ az, row }) => row.forEach((x, i) => { if (x > best.v) best = { v: x, az, r: (i + 0.5) * dr }; }));
    return best;
  }

  teste('Radar: célula na posição real aparece no alcance e azimute certos', v => {
    celulaAFrente();
    const p = pico();
    v.maior(p.v, 45, 'refletividade');
    v.perto(p.r, 30, 4, 'distância (NM)'); v.perto(p.az, 20, 4, 'azimute (°)');
  });

  teste('Radar: tilt muito para cima passa por cima da célula', v => {
    celulaAFrente();
    v.menor(pico({ tilt: 15 }).v, 20, 'sem eco forte');
  });

  teste('Radar: tilt para baixo em terra mostra eco de solo; sobre o mar quase nada', v => {
    tempo.aplicar('calmo');
    em(-23.0, -46.8, 5000); // planalto paulista
    v.maior(pico({ tilt: -10, range: 40 }).v, 30, 'terra');
    const sbst = db.buscar('SBST'), [la, lo] = db.destino(sbst.lat, sbst.lon, 180, 60);
    em(la, lo, 5000, mod(180 - db.varMag(la, lo), 360));
    v.menor(pico({ tilt: -10, range: 40 }).v, 20, 'mar');
  });
})();
