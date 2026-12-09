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

  teste('Espera: tipo de entrada pelos setores (direta 180°, gota 70°, paralela 110°), espelhado à esquerda', v => {
    const E = { lado: 'D' }, Ee = { lado: 'E' };
    v.igual(fms.tipoEntrada(70, 70, E), 'DIRETA', 'chegando no curso de aproximação');
    v.igual(fms.tipoEntrada(220, 70, E), 'GOTA', 'x = 150°');
    v.igual(fms.tipoEntrada(300, 70, E), 'PARALELA', 'x = 230°');
    v.igual(fms.tipoEntrada(30, 70, E), 'DIRETA', 'x = 320°');
    v.igual(fms.tipoEntrada(280, 70, Ee), 'GOTA', 'à esquerda, espelhado');
    v.igual(fms.tipoEntrada(200, 70, Ee), 'PARALELA', 'à esquerda, espelhado');
  });

  for (const [trk, tipo] of [[220, 'GOTA'], [300, 'PARALELA'], [30, 'DIRETA']]) {
    teste(`Espera: entrada ${tipo.toLowerCase()} voada pelo piloto automático (chegando na trajetória ${trk}°)`, v => {
      cenario('cruzeiro');
      s.altitude = 10000; s.ias = 220; sim.trim(); s.sel.hsiSrc = 'FMS';
      const pai = db.buscar('PAI'), vm = db.varMag(pai.lat, pai.lon);
      fms.programarEspera(s.fms, 'PAI', 70, 'D', 1); fms.executar(s.fms, s);
      const [la, lo] = db.destino(pai.lat, pai.lon, trk + 180 + vm, 10);
      em(la, lo); s.heading = trk; sim.trim();
      fms.diretoPara(s.fms, s, 'PAI'); fms.executar(s.fms, s); fms.update(s.fms, s); nav.update(s);
      ap.botao(s, 'AP'); ap.botao(s, 'ALT'); s.sel.hdg = s.heading; ap.botao(s, 'HDG'); ap.botao(s, 'NAV');
      voar(300, () => s.fms.hold && s.fms.hold.id === 'PAI');
      v.igual(s.fms.hold && s.fms.hold.entrada, tipo, 'tipo de entrada');
      // Até o fim da primeira volta completa (aproximação → afastamento), sem se afastar demais do fixo.
      let longe = 0, perto = 99, aprox = false;
      voar(900, () => {
        const d = db.distRumo(s.lat, s.lon, pai.lat, pai.lon).d; longe = Math.max(longe, d);
        if (s.fms.hold.fase === 'APROX') { aprox = true; perto = Math.min(perto, d); }
        return aprox && s.fms.hold.fase === 'AFASTA';
      });
      v.igual(s.fms.hold.fase, 'AFASTA', 'entrou no circuito');
      v.menor(longe, 12, 'ficou perto do fixo (NM)');
      v.menor(perto, 0.6, 'cruzou o fixo pela aproximação (NM)');
      // O circuito fica do lado da espera (direita da aproximação 070 → ao sul do fixo, em média).
      let lado = 0, n = 0;
      voar(240, () => { lado += fms.update && Math.sign(Math.sin((db.distRumo(pai.lat, pai.lon, s.lat, s.lon).b - (70 + vm)) * Math.PI / 180)); n++; });
      v.ok(lado / n > 0.5, 'circuito do lado direito');
    });
  }

  teste('Restrições conferidas na carta ampliada (sublinhado = ou acima, barra em cima = ou abaixo)', v => {
    const P = Painel.PROCEDIMENTOS, r = (apt, tipo, nome, id) => {
      const x = P[apt][tipo].find(y => y.nome === nome);
      return [...x.pernas, ...Object.values(x.trans || {}).flat()].find(p => p[0] === id);
    };
    v.igual(r('SBGR', 'sid', 'AMVUL6A', 'GR222')[1], 'B', 'GR222 FL100 ou abaixo');
    v.igual(r('SBGR', 'sid', 'AMVUL6A', 'GR217')[1], 'A', 'GR217 FL100 ou acima');
    v.igual(r('SBGR', 'star', 'EDMUS2A', 'GR284')[1], 'A', 'GR284 FL110 ou acima');
    v.igual(r('SBGR', 'star', 'EDMUS2A', 'GR283')[1], '@', 'GR283 na FL100');
    v.igual(r('SBGL', 'star', 'PABEB1A', 'KABUK')[1], 'B', 'KABUK FL220 ou abaixo');
    v.igual(r('SBGL', 'star', 'PABEB1A', 'WJ001')[1], 'A', 'WJ001 FL210 ou acima');
  });

  teste('STAR com transição: a transição vem antes das pernas comuns e emenda com a aproximação', v => {
    novoPlano('SBGR', 'SBGL');
    fms.escolher(s.fms, 'star', 'PABEB1A'); fms.escolher(s.fms, 'starTrans', 'KOLBI'); fms.escolher(s.fms, 'app', 'ILS10');
    const w = plano().wps;
    v.igual(w.slice(0, 7).join(' '), 'KOLBI ROPAS ILTIT KABUK WJ001 PABEB VUSRA', 'transição KOLBI + comum');
    v.igual(w[w.indexOf('BITOX') - 1], 'GL041', 'BITOX (fim da STAR e IAF) uma vez só');
    v.ok(!w.includes('DISC'), 'sem descontinuidade');
  });

  teste('Rota da companhia: saída, aerovias, chegada e aproximação sem descontinuidade', v => {
    s.fms = fms.novo();
    v.igual(fms.rotaDaCia(s.fms, 'GRGL1'), null, 'GRGL1 carregada');
    const p = plano();
    v.igual(p.cia, 'GRGL1', 'código'); v.igual(p.procs.sid, 'AMVUL6A', 'SID'); v.igual(p.procs.star, 'PABEB1A', 'STAR');
    v.ok(!p.wps.includes('DISC'), 'sem descontinuidade');
    v.igual(p.via.DAMTA, 'Z47', 'aerovia Z47'); v.igual(p.via.DORLU, 'UZ42', 'aerovia UZ42');
    v.ok(s.fms.mod, 'fica provisória até o EXEC');
    v.igual(fms.rotaDaCia(s.fms, 'XYZ9'), 'ROTA NÃO CONSTA', 'código inexistente');
    // Mudar a aproximação depois mantém a emenda pela aerovia.
    fms.escolher(s.fms, 'app', null); fms.escolher(s.fms, 'app', 'ILS10');
    v.ok(!plano().wps.includes('DISC'), 'continua sem descontinuidade');
  });

  teste('SBSP, SBRJ e SBBR: todos os fixos existem e as pernas batem com as cartas', v => {
    const P = Painel.PROCEDIMENTOS;
    for (const apt of ['SBSP', 'SBRJ', 'SBBR']) for (const tipo of ['sid', 'star', 'app']) for (const x of P[apt][tipo]) {
      const pernas = [...x.pernas, ...Object.values(x.trans || {}).flat(), ...(x.perdida || [])];
      for (const p of pernas) {
        if (!Array.isArray(p)) { v.ok(db.buscar(p.de) || /^RW/.test(p.de), `${x.nome}: base do ponto ${p.id}`); continue; }
        if (/^RW/.test(p[0])) v.ok(db.buscar(apt).pistas[p[0].slice(2)], `${x.nome}: pista ${p[0]}`);
        else v.ok(db.buscar(p[0]), `${x.nome}: fixo ${p[0]}`);
      }
      v.ok(x.fonte && /AIRAC AMDT/.test(x.fonte), `${x.nome}: carta e emenda`);
    }
    // Distâncias e rumos publicados (carta) × coordenadas do DECEA.
    const perna = (a, b, nm, rumo) => {
      const A = db.buscar(a), B = db.buscar(b), r = db.distRumo(A.lat, A.lon, B.lat, B.lon);
      v.perto(r.d, nm, 0.2, `${a} → ${b} (NM)`);
      v.perto((r.b - db.varMag(A.lat, A.lon) + 360) % 360, rumo, 2, `${a} → ${b} rumo ${rumo}`);
    };
    perna('IROPU', 'LUVDI', 15.0, 128); perna('SP086', 'UGTIX', 18.9, 10);
    perna('RJ021', 'RJ308', 18.0, 88); perna('EVKOX', 'DOVDA', 13.4, 335);
    perna('IRULA', 'BR153', 30.0, 10); perna('BR148', 'UMSUB', 11.4, 264);
    // SP031 (fora do cadastro) fica sobre a perna MAVKA → ORESU, a 14,6 NM de MAVKA.
    novoPlano('SBGR', 'SBSP'); fms.escolher(s.fms, 'star', 'ORESU1A'); fms.escolher(s.fms, 'starTrans', 'ENTIT');
    const c = plano().coords.SP031, m = db.buscar('MAVKA');
    v.perto(db.distRumo(m.lat, m.lon, c[0], c[1]).d, 14.6, 0.3, 'MAVKA → SP031 (NM)');
    v.igual(plano().restr.SP031.tipo, 'A', 'SP031 FL200 ou acima');
    v.igual(plano().restr.ORESU.tipo, 'W', 'ORESU entre FL130 e FL170');
  });

  teste('Restrições das cartas novas conferidas na carta ampliada', v => {
    const P = Painel.PROCEDIMENTOS, r = (apt, tipo, nome, id) => {
      const x = P[apt][tipo].find(y => y.nome === nome);
      return [...x.pernas, ...Object.values(x.trans || {}).flat()].find(p => p[0] === id);
    };
    v.igual(r('SBSP', 'sid', 'UGTIX2A', 'SP106')[1], '@', 'SP106 nos 7500 ft (barra em cima e embaixo)');
    v.igual(r('SBSP', 'star', 'ORESU1A', 'ENTIT')[1], 'B', 'ENTIT FL270 ou abaixo');
    v.igual(r('SBSP', 'star', 'ORESU1A', 'IROPU').slice(1, 4).join(' '), 'W 9000 8000', 'IROPU entre 8000 ft e FL090');
    v.igual(r('SBRJ', 'star', 'GELUT1A', 'GIMPI')[1], 'B', 'GIMPI FL080 ou abaixo');
    v.igual(r('SBRJ', 'sid', 'EVKOX2C', 'EVKOX').slice(1, 4).join(' '), 'W 8000 5000', 'EVKOX entre 5000 ft e FL080');
    v.igual(r('SBBR', 'sid', 'PAPID2A', 'LIVEV')[1], 'B', 'LIVEV 9000 ft ou abaixo');
    v.igual(r('SBBR', 'star', 'IRULA1A', 'BR153')[1], 'B', 'BR153 10000 ft ou abaixo');
  });

  teste('Rotas da companhia de SBSP, SBRJ e SBBR montam sem descontinuidade', v => {
    for (const [id, emenda] of [['SPRJ1', 'KEVUN'], ['RJGR1', 'EDMUS'], ['SPBR1', 'VUDOT'], ['BRSP1', 'UTLOT']]) {
      s.fms = fms.novo();
      v.igual(fms.rotaDaCia(s.fms, id), null, `${id} carregada`);
      const w = plano().wps;
      v.ok(!w.slice(0, w.indexOf('RW' + plano().procs.pistaArr)).includes('DISC'), `${id} sem descontinuidade até a cabeceira`);
      v.igual(w.filter(x => x === emenda).length, 1, `${id}: ${emenda} (fim da rota = início da STAR) uma vez`);
      v.ok(/^RW/.test(w[0]), `${id} começa na cabeceira`);
    }
    // SPRJ1: a rota é só "UZ171 até KEVUN", e KEVUN vira o início da STAR; refazer a chegada mantém a emenda.
    s.fms = fms.novo(); fms.rotaDaCia(s.fms, 'SPRJ1');
    fms.escolher(s.fms, 'app', null); fms.escolher(s.fms, 'app', 'RNPE20L');
    v.igual(plano().wps.slice(3, 6).join(' '), 'BAIAN NIBRU KEVUN', 'NIBRU → KEVUN pela UZ171, sem descontinuidade');
    s.fms = fms.novo(); fms.rotaDaCia(s.fms, 'BRSP1');
    const w = plano().wps; // BRSP1: STAR cortada em LUVDI (IAF do ILS X 17R)
    v.igual(w.slice(w.indexOf('IROPU'), w.indexOf('IROPU') + 5).join(' '), 'IROPU LUVDI GERSU URUTA RW17R', 'STAR → ILS X 17R');
    v.igual(plano().espera.KOMGU.lado, 'E', 'espera da perdida em KOMGU pela esquerda');
  });

  teste('Rota secundária: editada sem EXEC; ATIVAR + EXEC troca as rotas', v => {
    novoPlano('SBGR', 'SBGL', ['PAI']); fms.executar(s.fms, s);
    s.fms.editando = 2;
    fms.editar(s.fms, m => { m.orig = 'SBGR'; m.dest = 'SBRJ'; m.wps = ['BCO']; });
    s.fms.editando = 1;
    v.ok(!s.fms.mod, 'rota 2 não usa MOD'); v.igual(s.fms.plano.dest, 'SBGL', 'rota 1 intacta');
    v.igual(fms.ativarRota2(s.fms), null, 'ATIVAR');
    v.igual(s.fms.mod.dest, 'SBRJ', 'rota 2 provisória');
    fms.executar(s.fms, s);
    v.igual(s.fms.plano.dest, 'SBRJ', 'rota 2 ativa'); v.igual(s.fms.rota2.dest, 'SBGL', 'a antiga virou secundária');
    s.fms.rota2 = fms.planoVazio();
    v.igual(fms.ativarRota2(s.fms), 'ROTA 2 VAZIA', 'rota 2 vazia não ativa');
  });
})();
