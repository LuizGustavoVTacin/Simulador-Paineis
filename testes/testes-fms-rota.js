// Testes da etapa F2 do FMS: fixos e aerovias do DECEA, procedimentos (SID/STAR/aproximação), descontinuidades,
// restrições e espera.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, fms = Painel.fms, nav = Painel.nav;
  const ap = Painel.ap, sens = Painel.sensores;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, Painel.tempo.ambiente);
    Painel.tempo.aplicar('calmo'); s.falhas = {};
    fn(v);
  });
  function voar(seg, ate) {
    const dt = 1 / 60;
    for (let t = 0; t < seg - 1e-9; t += dt) {
      fms.update(s.fms, s); nav.update(s);
      ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings(); sens.update(s, dt);
      if (ate && ate()) return t;
    }
    return seg;
  }
  function cenario(nome) {
    Object.assign(c, { throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false });
    sim.applyPreset(nome);
    ap.reset(s); sens.reset(s); nav.update(s);
  }
  const plano = () => s.fms.mod || s.fms.plano;
  const novoPlano = (orig, dest, wps = []) => { s.fms = fms.novo(); fms.editar(s.fms, m => { m.orig = orig; m.dest = dest; m.wps = wps; }); };
  // Coloca a aeronave (posição estimada = verdadeira) num ponto.
  const em = (la, lo) => { Object.assign(s, { lat: la, lon: lo }); s.posFms = null; };

  teste('Base: fixos do DECEA pela busca; distâncias e rumos batem com a carta (SID AMVUL 6A)', v => {
    const a = db.buscar('GR217'), b = db.buscar('GR321');
    v.igual(a.tipo, 'FIX', 'tipo'); v.igual(a.fonte, 'DECEA', 'fonte');
    const r = db.distRumo(a.lat, a.lon, b.lat, b.lon);
    v.perto(r.d, 5.5, 0.15, 'GR217 → GR321 (NM)');
    v.perto((r.b - db.varMag(a.lat, a.lon) + 360) % 360, 42, 2, 'rumo magnético publicado 042');
    v.ok(Object.keys(db.aerovias()).length > 200, 'aerovias carregadas');
  });

  teste('Aerovia: VIA + PARA insere os fixos no sentido permitido; sentido contrário é recusado', v => {
    novoPlano('SBGR', 'SBGL', ['UGOXO']);
    v.igual(fms.viaAerovia(s.fms, 'UZ23', 'ILKOK'), null, 'UZ23 de UGOXO até ILKOK');
    v.igual(plano().wps.join(' '), 'UGOXO RDE UMLIB ILKOK', 'fixos da aerovia');
    v.igual(plano().via.UMLIB, 'UZ23', 'via');
    novoPlano('SBGR', 'SBGL', ['ILKOK']);
    v.igual(fms.viaAerovia(s.fms, 'UZ23', 'UGOXO'), 'FIXO FORA DA AEROVIA', 'UZ23 é de sentido único');
    v.igual(fms.viaAerovia(s.fms, 'XX999', 'UGOXO'), 'AEROVIA NÃO CONSTA', 'aerovia inexistente');
  });

  teste('DEP/ARR: SID com transição, aproximação com perdida; descontinuidade entre a SID e a chegada', v => {
    novoPlano('SBGR', 'SBGL');
    fms.escolher(s.fms, 'pistaDep', '10L'); fms.escolher(s.fms, 'sid', 'AMVUL6A'); fms.escolher(s.fms, 'sidTrans', 'ORONU');
    fms.escolher(s.fms, 'app', 'ILS10');
    const w = plano().wps;
    v.igual(w.slice(0, 6).join(' '), 'RW10L AMVUL GR222 GR217 GR321 GR223', 'saída');
    v.ok(w.includes('DISC'), 'descontinuidade entre ORONU e a aproximação');
    v.igual(w[w.indexOf('DISC') + 1], 'BITOX', 'aproximação começa na IAF');
    v.igual(w.slice(-3).join(' '), 'RW10 (2000) PCX', 'cabeceira e aproximação perdida');
    v.igual(plano().restr.GR222.tipo, 'B', 'GR222 na FL100 ou abaixo'); v.igual(plano().restr.GR222.a1, 10000, 'FL100');
    v.igual(plano().espera.PCX.crs, 292, 'espera da perdida em PCX');
    v.igual(plano().procs.pistaArr, '10', 'pista de chegada');
    // Rota no meio: emenda com a transição (ORONU) e com a IAF.
    fms.editar(s.fms, m => { m.wps.splice(m.wps.indexOf('DISC'), 1, 'DISC'); });
    fms.escolher(s.fms, 'sidTrans', null);
    v.igual(plano().wps[4], 'GR321', 'sem transição, a SID acaba em GR321');
    fms.escolher(s.fms, 'sid', null); fms.escolher(s.fms, 'pistaDep', null);
    v.igual(plano().wps[0], 'BITOX', 'sem saída, começa na aproximação');
  });

  teste('STAR + aproximação: a STAR é cortada na IAF; sem ponto comum, descontinuidade', v => {
    novoPlano('SBGL', 'SBGR');
    fms.escolher(s.fms, 'star', 'EDMUS2A'); fms.escolher(s.fms, 'app', 'ILS10L');
    let w = plano().wps;
    v.igual(w.filter(x => x === 'LOMEN').length, 1, 'LOMEN uma vez (fim da STAR = IAF)');
    v.ok(!w.includes('DISC') || w.indexOf('DISC') > w.indexOf('RW10L'), 'sem descontinuidade antes da cabeceira');
    fms.escolher(s.fms, 'app', 'ILS10R');
    w = plano().wps;
    v.igual(w.slice(w.indexOf('GR283'), w.indexOf('GR283') + 3).join(' '), 'GR283 GR009 GR008', 'STAR até GR283 e o ILS R dali');
    v.ok(!w.includes('LOMEN'), 'o resto da STAR saiu');
    v.igual(plano().restr.GR007.tipo, 'W', 'janela em GR007');
  });

  teste('Descontinuidade: sem orientação ao chegar; fechar a descontinuidade religa a rota', v => {
    cenario('cruzeiro');
    novoPlano('SBGR', 'SBGL', ['BCO', 'DISC', 'PAI']);
    fms.executar(s.fms, s);
    const bco = db.buscar('BCO');
    em(bco.lat, bco.lon); fms.update(s.fms, s);
    v.ok(s.fms.disc, 'parado na descontinuidade');
    v.ok(!s.fms.out.valid && s.fms.out.disc, 'sem orientação (LNAV mantém a trajetória)');
    v.igual(fms.inserirEm(s.fms, 1, 'PAI'), null, 'PAI na linha da descontinuidade');
    v.igual(plano().wps.join(' '), 'BCO PAI', 'descontinuidade fechada');
    fms.executar(s.fms, s); fms.update(s.fms, s);
    v.ok(s.fms.out.valid, 'orientação de volta'); v.igual(s.fms.out.toId, 'PAI', 'para PAI');
  });

  teste('Restrições digitadas na LEGS e apagar ponto', v => {
    novoPlano('SBGR', 'SBGL', ['BCO', 'PAI']);
    v.igual(fms.restringir(s.fms, 0, '/FL120B'), null, 'FL120 ou abaixo');
    v.igual(JSON.stringify(plano().restr.BCO), JSON.stringify({ tipo: 'B', a1: 12000, a2: null }), 'BCO');
    v.igual(fms.restringir(s.fms, 1, '250/'), null, 'velocidade');
    v.igual(plano().restr.PAI.vel, 250, '250 kt');
    v.igual(fms.restringir(s.fms, 1, 'XYZ'), 'ENTRADA INVÁLIDA', 'inválida');
    fms.apagar(s.fms, 0);
    v.igual(plano().wps.join(' '), 'PAI', 'BCO apagado');
    v.ok(!plano().restr.BCO, 'restrição saiu junto');
  });

  teste('Aproximação perdida só é sequenciada depois da arremetida', v => {
    cenario('aproximacao');
    novoPlano('SBGL', 'SBGR');
    fms.escolher(s.fms, 'app', 'ILS10L'); fms.executar(s.fms, s);
    const k = s.fms.pontos.findIndex(p => p.id === 'RW10L'); s.fms.idx = k; s.fms.de = s.fms.pontos[k - 1];
    const rw = s.fms.pontos[k]; em(rw.lat, rw.lon); fms.update(s.fms, s);
    v.igual(s.fms.pontos[s.fms.idx].id, 'RW10L', 'não passa para a perdida sozinho');
    fms.arremeter(s.fms); fms.update(s.fms, s);
    v.igual(s.fms.out.toId, '(6000)', 'arremeteu: rumo 095 até 6000 ft');
  });

  teste('Espera: entra ao cruzar o fixo, o piloto automático voa o circuito e SAIR DA ESPERA segue a rota', v => {
    cenario('cruzeiro'); // rota SBGR–BCO–PAI–SBGL, voando para PAI
    s.altitude = 10000; s.ias = 220; sim.trim();
    s.sel.hsiSrc = 'FMS';
    const pai = db.buscar('PAI');
    v.igual(fms.programarEspera(s.fms, 'PAI', 70, 'D', 1), null, 'espera em PAI, aproximação 070, à direita');
    fms.executar(s.fms, s);
    // Começa 12 NM antes de PAI, na perna (curso 070 → para PAI).
    const [la, lo] = db.destino(pai.lat, pai.lon, 250 + db.varMag(pai.lat, pai.lon), 12);
    em(la, lo); s.heading = 70; sim.trim(); fms.update(s.fms, s); nav.update(s);
    ap.botao(s, 'AP'); ap.botao(s, 'ALT'); s.sel.hdg = s.heading; ap.botao(s, 'HDG'); ap.botao(s, 'NAV');
    voar(240, () => s.fms.hold && s.fms.hold.fase === 'AFASTA');
    v.ok(s.fms.hold && s.fms.hold.id === 'PAI', 'entrou na espera');
    let longe = 0, voltas = 0, fase = 'AFASTA';
    voar(600, () => {
      longe = Math.max(longe, db.distRumo(s.lat, s.lon, pai.lat, pai.lon).d);
      if (s.fms.hold && s.fms.hold.fase !== fase) { fase = s.fms.hold.fase; if (fase === 'AFASTA') voltas++; }
      return voltas >= 1;
    });
    v.ok(voltas >= 1, 'completou uma volta');
    v.menor(longe, 12, 'ficou perto do fixo (NM)');
    fms.sairEspera(s.fms);
    voar(600, () => s.fms.out.toId === 'SBGL');
    v.igual(s.fms.out.toId, 'SBGL', 'saiu da espera e seguiu a rota');
  });
})();
