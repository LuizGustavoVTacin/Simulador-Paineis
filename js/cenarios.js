// Cenários prontos em lugares reais da base de navegação (substituem os cenários genéricos do sim.js).
// Posições, cursos e rumos são calculados a partir da base, para ficarem coerentes com os receptores.
(function () {
  const db = Painel.navdb, sim = Painel.sim, fms = Painel.fms;
  const { mod } = Painel.util;
  const r1 = v => Math.round(mod(v, 360)) || 360;
  const ilsDe = id => db.ils.find(x => x.id === id);
  // Rumo magnético (pela variação no local) correspondente a um rumo verdadeiro.
  const mag = (rumoV, [lat, lon]) => mod(rumoV - db.varMag(lat, lon), 360);
  // Ponto na reta final de um ILS, d NM antes da cabeceira.
  const naFinal = (x, d) => db.destino(x.thr.lat, x.thr.lon, x.cursoV + 180, d);

  // Rota do FMS já ativa, voando para o ponto "para".
  function comRota(ids, para) {
    return s => {
      const f = s.fms = fms.novo();
      fms.editar(f, m => { m.orig = ids[0]; m.dest = ids[ids.length - 1]; m.wps = ids.slice(1, -1); });
      fms.executar(f, s);
      Painel.fmsPerf.preencher(f, s); // em voo, a tripulação já fez a inicialização
      if (para) { const i = f.pontos.findIndex(p => p.id === para); if (i > 0) { f.idx = i; f.de = f.pontos[i - 1]; } }
    };
  }
  const semRota = s => { s.fms = fms.novo(); };

  const iuc = ilsDe('IUC'), isp = ilsDe('ISP'), pai = db.buscar('PAI');
  const cursoIUC = r1(iuc.cursoV - db.varMag(iuc.lat, iuc.lon));
  const cursoISP = r1(isp.cursoV - db.varMag(isp.lat, isp.lon));
  const radiosGR = { nav1: { a: 110.7, s: 116.0 }, nav2: { a: 116.0, s: 116.9 }, adf1: { a: 240, s: 250 }, adf2: { a: 250, s: 330 } };

  const posSolo = [iuc.thr.lat, iuc.thr.lon];
  const posSubida = db.destino(iuc.thr.lat, iuc.thr.lon, iuc.cursoV, 8);
  // Cruzeiro: 60 NM a oeste de Piraí, na radial 250, voando para a estação (curso de aproximação 070).
  const posCruz = db.destino(pai.lat, pai.lon, 250 + pai.decl, 60);
  const rumoCruz = mag(db.distRumo(...posCruz, pai.lat, pai.lon).b, posCruz);
  const posApp = naFinal(iuc, 12), posAppSP = naFinal(isp, 10);
  // Brasília → Manaus (base do Brasil): 60 NM a noroeste de Brasília, na rota, voando para Manaus.
  const sbbr = db.buscar('SBBR'), sbmn = db.buscar('SBMN');
  const posBsb = sbbr && sbmn ? db.destino(sbbr.lat, sbbr.lon, db.distRumo(sbbr.lat, sbbr.lon, sbmn.lat, sbmn.lon).b, 60) : null;

  sim.PRESETS = {
    solo: { nome: 'No solo em Guarulhos (SBGR), cabeceira 10L', pos: posSolo, solo: true, altitude: 0, ias: 0,
      heading: mag(iuc.cursoV, posSolo), flapsCmd: 10, gearDown: true,
      sel: { crs1: cursoIUC, crs2: cursoIUC, ias: 140, alt: 6000, vs: 0, hsiSrc: 'NAV1', rmi: ['ADF', 'VOR'] },
      radios: radiosGR, depois: semRota },
    subida: { nome: 'Subida após decolar de Guarulhos, 6.000 ft, 220 kt', pos: posSubida, altitude: 6000, ias: 220,
      heading: mag(iuc.cursoV, posSubida), flapsCmd: 0, gearDown: false,
      sel: { crs1: cursoIUC, crs2: 70, ias: 220, alt: 15000, vs: 1500, hsiSrc: 'FMS', rmi: ['ADF', 'VOR'] },
      radios: radiosGR, depois: comRota(['SBGR', 'BCO', 'PAI', 'SBGL'], 'BCO') },
    cruzeiro: { nome: 'Cruzeiro para Piraí (rota São Paulo → Rio), 25.000 ft', pos: posCruz, altitude: 25000, ias: 250,
      heading: rumoCruz, flapsCmd: 0, gearDown: false,
      sel: { crs1: 70, crs2: 70, ias: 250, alt: 25000, vs: 0, hsiSrc: 'NAV1', rmi: ['VOR', 'VOR'] },
      radios: { nav1: { a: 115.0, s: 112.3 }, nav2: { a: 112.3, s: 114.6 }, adf1: { a: 355, s: 270 }, adf2: { a: 270, s: 330 } },
      depois: comRota(['SBGR', 'BCO', 'PAI', 'SBGL'], 'PAI') },
    aproximacao: { nome: `Aproximação ILS 10L em Guarulhos (IUC 110,70), 12 NM, 5.000 ft`, pos: posApp, altitude: 5000, ias: 160,
      heading: mag(iuc.cursoV, posApp), flapsCmd: 20, gearDown: true,
      sel: { crs1: cursoIUC, crs2: cursoIUC, ias: 150, alt: 6000, vs: 0, dh: 200, hsiSrc: 'NAV1', rmi: ['ADF', 'VOR'] },
      radios: radiosGR, depois: semRota },
    aproximacaoSP: { nome: `Aproximação ILS 17R em Congonhas (ISP 109,30), 10 NM, 5.000 ft`, pos: posAppSP, altitude: 5000, ias: 160,
      heading: mag(isp.cursoV, posAppSP), flapsCmd: 20, gearDown: true,
      sel: { crs1: cursoISP, crs2: cursoISP, ias: 150, alt: 6000, vs: 0, dh: 200, hsiSrc: 'NAV1', rmi: ['ADF', 'VOR'] },
      radios: { nav1: { a: 109.3, s: 116.9 }, nav2: { a: 116.9, s: 110.7 }, adf1: { a: 250, s: 330 }, adf2: { a: 330, s: 200 } },
      depois: semRota },
  };
  // Cabine fria: o mesmo ponto do solo em Guarulhos, com bateria e aviônica desligadas (preparação antes do voo).
  sim.PRESETS.frio = Object.assign({}, sim.PRESETS.solo, { nome: 'Cabine fria em Guarulhos (SBGR): aviônica desligada', energia: { bat: false, avion: false } });
  if (posBsb) sim.PRESETS.brasilia = { nome: 'Cruzeiro de Brasília para Manaus, 33.000 ft (rota longa)', pos: posBsb, altitude: 33000, ias: 245,
    heading: mag(db.distRumo(...posBsb, sbmn.lat, sbmn.lon).b, posBsb), flapsCmd: 0, gearDown: false,
    sel: { crs1: 0, crs2: 0, ias: 245, alt: 33000, vs: 0, hsiSrc: 'FMS', rmi: ['VOR', 'VOR'] },
    radios: { nav1: { a: 115.9, s: 115.8 }, nav2: { a: 115.8, s: 115.9 }, adf1: { a: 270, s: 330 }, adf2: { a: 330, s: 270 } },
    depois: comRota(['SBBR', 'SBMN'], 'SBMN') };

  // ---------- Cenários de operação: FMS já preparado, piloto automático engatado ----------
  // Cada um tem "depois" (monta a rota e coloca a aeronave no lugar; roda dentro do applyPreset, antes de compensar) e
  // "final" (roda por último, depois de sensores e piloto automático serem zerados: engata os modos, programa panes).
  const ap = () => Painel.ap, perf = () => Painel.fmsPerf;
  const apertar = (s, ...teclas) => { for (const k of teclas) ap().botao(s, k); };
  // Rota da companhia (código) ou lista de pontos, já executada e com a inicialização feita.
  function carregar(s, rota, crz) {
    const f = s.fms = fms.novo();
    if (typeof rota === 'string') fms.rotaDaCia(f, rota);
    else fms.editar(f, m => { m.orig = rota[0]; m.dest = rota[rota.length - 1]; m.wps = rota.slice(1, -1); });
    fms.executar(f, s);
    perf().preencher(f, s, { crz });
    s.posFms = null; // a posição estimada é refeita no fim (sensores.reset)
    return f;
  }
  // Coloca a aeronave "antes" NM antes do ponto i da rota, na perna dele, voando para ele.
  function irPara(s, f, i, antes) {
    const de = f.pontos[i - 1], para = f.pontos[i];
    // Recuo a partir do ponto, com o rumo medido NELE (numa perna longa, o rumo do círculo máximo muda pelo caminho).
    const volta = db.distRumo(para.lat, para.lon, de.lat, de.lon);
    const [la, lo] = db.destino(para.lat, para.lon, volta.b, Math.min(antes, Math.max(1, volta.d - 1)));
    Object.assign(s, { lat: la, lon: lo, heading: mag(db.distRumo(la, lo, para.lat, para.lon).b, [la, lo]) });
    s.env.terrain = db.terreno(la, lo);
    s.sel.hdg = Math.round(s.heading);
    f.idx = i; f.de = de; f.disc = false;
  }
  const indice = (f, id) => f.pontos.findIndex((p, k) => k > 0 && p.id === id);
  const emRota = { flapsCmd: 0, gearDown: false };
  const selFms = (ias, alt) => ({ ias, alt, vs: 0, hsiSrc: 'FMS', rmi: ['VOR', 'VOR'] });
  // Pronto para decolar: rota da companhia, desempenho e velocidades de decolagem aceitas; LNAV e VNAV armados.
  function prontoParaDecolar(apt, rwy, rota, crz, nome) {
    const a = db.buscar(apt), thr = a.pistas[rwy], rumoV = cursoPista(a, rwy);
    return { nome, grupo: 'No solo', pos: [thr[0], thr[1]], solo: true, altitude: 0, ias: 0, heading: mag(rumoV, thr), flapsCmd: 10, gearDown: true,
      sel: { ias: 160, alt: 10000, vs: 0, hsiSrc: 'FMS', rmi: ['VOR', 'VOR'] },
      depois: s => {
        const f = carregar(s, rota, crz);
        perf().setFlapsDecolagem(f, s, 10);
        for (const v of ['v1', 'vr', 'v2']) perf().aceitarVelocidade(f, s, v, null);
      },
      final: s => apertar(s, 'LNAV', 'VNAV') };
  }
  // Rumo verdadeiro de uma pista: da cabeceira dela para a cabeceira oposta (ou pelo número, se não houver).
  function oposta(rwy) {
    const m = /^(\d\d)([LRC]?)$/.exec(rwy); if (!m) return null;
    const n = (+m[1] + 17) % 36 + 1;
    return String(n).padStart(2, '0') + ({ L: 'R', R: 'L', C: 'C' }[m[2]] || '');
  }
  function cursoPista(a, rwy) {
    const t = a.pistas[rwy], o = a.pistas[oposta(rwy)];
    if (o) return db.distRumo(t[0], t[1], o[0], o[1]).b;
    return mod(parseInt(rwy, 10) * 10 + db.varMag(t[0], t[1]), 360);
  }

  Object.assign(sim.PRESETS, {
    pronto: prontoParaDecolar('SBGR', '10L', 'GRGL1', 25000, 'Pronto para decolar em Guarulhos: FMS carregado (rota GRGL1 para o Galeão)'),
    prontoBR: prontoParaDecolar('SBBR', '11L', 'BRSP1', 35000, 'Pronto para decolar em Brasília: SID PAPID 2A (rota BRSP1 para Congonhas)'),
    td: { nome: 'Pouco antes do T/D: chegada ao Galeão com STAR e ILS no FMS, FL250', grupo: 'Em rota', pos: posCruz, altitude: 25000, ias: 250, heading: 90, ...emRota,
      sel: selFms(250, 25000),
      depois: s => {
        const f = carregar(s, 'GRGL1', 25000), V = Painel.vnav;
        irPara(s, f, indice(f, 'DAMTA'), 5); V.invalidar();
        const E = V.estado(s), p = E && E.L.find(x => x.d >= E.dTD), i = p ? indice(f, p.id) : -1;
        if (i > 0) { // 25 NM antes do T/D, na perna em que ele cai
          const b = db.distRumo(p.de.lat, p.de.lon, p.lat, p.lon).b, [la, lo] = db.destino(E.td.lat, E.td.lon, b + 180, 25);
          Object.assign(s, { lat: la, lon: lo, heading: mag(b, [la, lo]) });
          s.env.terrain = db.terreno(la, lo); s.sel.hdg = Math.round(s.heading);
          f.idx = i; f.de = { id: 'PPOS', lat: la, lon: lo };
        }
        V.invalidar(); f.vfase = null;
      },
      final: s => apertar(s, 'AP', 'LNAV', 'VNAV', 'AT') },
    espera: { nome: 'Chegando à espera de PABEB (Galeão), 12.000 ft, combustível contado', grupo: 'Em rota', pos: posCruz, altitude: 12000, ias: 230, heading: 90, ...emRota,
      sel: selFms(230, 12000),
      depois: s => {
        const f = carregar(s, 'GRGL1', 25000), e = fms.esperaPublicada(f, 'PABEB') || { crs: 87, lado: 'E' };
        fms.programarEspera(f, 'PABEB', e.crs, e.lado, 1); fms.executar(f, s);
        irPara(s, f, indice(f, 'PABEB'), 12);
        s.tanks = { l: 950, c: 0, r: 950 };
      },
      final: s => apertar(s, 'AP', 'LNAV', 'ALT', 'AT') },
    combCurto: { nome: 'Combustível curto a caminho do Galeão: decidir pelo alternado, FL250', grupo: 'Em rota', pos: posCruz, altitude: 25000, ias: 250, heading: 90, ...emRota,
      sel: selFms(250, 25000),
      depois: s => {
        const f = carregar(s, 'GRGL1', 25000);
        irPara(s, f, indice(f, 'DAMTA'), 5);
        s.tanks = { l: 650, c: 0, r: 650 };
        if (Painel.fmsNav && Painel.fmsNav.setAltn) Painel.fmsNav.setAltn(f, 'SBGR');
      },
      final: s => apertar(s, 'AP', 'LNAV', 'ALT', 'AT') },
    remoto: { nome: 'Cruzeiro oceânico: aerovia UN873 para Natal, FL350, longe de VOR/DME e do VHF', grupo: 'Em rota', pos: [2.2472, -30.9228], altitude: 35000, ias: 250, heading: 210, ...emRota,
      sel: selFms(250, 35000),
      depois: s => {
        const f = carregar(s, ['TASIL', 'ORARO', 'DIDAP', 'INTOL', 'VUNOK', 'FEMUR', 'SIRED', 'NTL', db.buscar('SBSG') ? 'SBSG' : 'SBNT'], 35000);
        irPara(s, f, indice(f, 'ORARO'), 30);
        s.tanks = { l: 2600, c: 1500, r: 2600 };
      },
      final: s => apertar(s, 'AP', 'LNAV', 'ALT', 'AT') },
    motorInop: { nome: 'Motor 1 apagado em cruzeiro (Brasília → Manaus, FL330): drift down', grupo: 'Em rota', pos: posBsb || posCruz, altitude: 33000, ias: 245,
      heading: 0, ...emRota, sel: selFms(245, 33000), falhas: { motor1: true },
      depois: s => { const f = carregar(s, ['SBBR', 'SBMN'], 33000); irPara(s, f, 1, db.distRumo(sbbr.lat, sbbr.lon, sbmn.lat, sbmn.lon).d - 60); },
      final: s => apertar(s, 'AP', 'LNAV', 'ALT', 'AT') },
    rnp: { nome: 'Aproximação sem ILS: RNP E 20L no Santos Dumont, chegando a GELUT, 6.000 ft', grupo: 'Aproximação', pos: posCruz, altitude: 6000, ias: 200, heading: 90, flapsCmd: 10, gearDown: false,
      sel: selFms(200, 6000),
      depois: s => { const f = carregar(s, 'SPRJ1', 21000); irPara(s, f, indice(f, 'GELUT'), 6); },
      final: s => apertar(s, 'AP', 'LNAV', 'ALT', 'AT') },
    curta: { nome: 'Curta final do ILS 10L em Guarulhos, 2 NM: pousar ou arremeter (perdida no FMS)', grupo: 'Aproximação', pos: naFinal(iuc, 2), altitude: Math.round(iuc.thr.elev + 50 + 2 * 318), ias: 135,
      heading: mag(iuc.cursoV, naFinal(iuc, 2)), flapsCmd: 30, gearDown: true,
      sel: { crs1: cursoIUC, crs2: cursoIUC, ias: 135, alt: 5000, vs: -700, dh: 200, hsiSrc: 'NAV1', rmi: ['ADF', 'VOR'] },
      radios: radiosGR,
      depois: s => {
        const f = s.fms = fms.novo();
        fms.editar(f, m => { m.orig = 'SBGL'; m.dest = 'SBGR'; }); fms.escolher(f, 'app', 'ILS10L'); fms.executar(f, s);
        perf().preencher(f, s, { crz: 25000 }); perf().aceitarVref(f, s, 30);
        const i = f.pontos.findIndex(p => p.tipo === 'RWY' && p.proc === 'APP');
        if (i > 0) { f.idx = i; f.de = f.pontos[i - 1]; }
        s.posFms = null;
      },
      final: s => apertar(s, 'AP', 'APP', 'AT') },
  });
  for (const k of ['solo', 'frio']) sim.PRESETS[k].grupo = 'No solo';
  for (const k of ['subida', 'cruzeiro', 'brasilia']) if (sim.PRESETS[k]) sim.PRESETS[k].grupo = 'Em rota';
  for (const k of ['aproximacao', 'aproximacaoSP']) sim.PRESETS[k].grupo = 'Aproximação';

  // ---------- Montador: qualquer aeroporto da base, pista e situação ----------
  const SITUACOES = {
    solo: 'No solo, na cabeceira',
    saida: 'Subindo, 6 NM depois da decolagem',
    final10: 'Na final, a 10 NM da cabeceira',
    final4: 'Na final, a 4 NM (configurado para pousar)',
    sobre: 'Em cruzeiro, 40 NM antes do aeroporto (FL250)',
  };
  const pistasDe = apt => { const a = db.buscar(String(apt || '').toUpperCase()); return a && a.tipo === 'APT' && a.pistas ? Object.keys(a.pistas).sort() : []; };
  // Devolve um cenário (mesmo formato dos prontos) ou uma mensagem de erro (texto).
  function montar(apt, rwy, sit) {
    apt = String(apt || '').toUpperCase();
    const a = db.buscar(apt);
    if (!a || a.tipo !== 'APT' || !a.pistas) return 'Aeroporto não encontrado na base';
    if (!a.pistas[rwy]) return 'Pista não encontrada';
    if (!SITUACOES[sit]) return 'Situação desconhecida';
    const thr = a.pistas[rwy], elev = thr[2] != null ? thr[2] : a.elev, cv = cursoPista(a, rwy);
    const x = db.ils.find(i => i.apt === apt && i.rwy === rwy);
    const crs = r1(cv - db.varMag(thr[0], thr[1]));
    const radios = x ? { nav1: { a: x.freq, s: 116.0 } } : null;
    const rampa = d => Math.round((elev + 50 + d * 318) / 10) * 10;
    const antes = d => db.destino(thr[0], thr[1], cv + 180, d);
    const base = { montado: true, radios, sel: { crs1: crs, crs2: crs, vs: 0, hsiSrc: 'NAV1', rmi: ['ADF', 'VOR'] }, depois: semRota };
    const nomeBase = `${a.nome} (${apt}), pista ${rwy}`;
    const C = {
      solo: () => ({ nome: `No solo em ${nomeBase}`, pos: [thr[0], thr[1]], solo: true, altitude: 0, ias: 0, flapsCmd: 10, gearDown: true, ias0: 140, alt0: Math.round((elev + 5000) / 1000) * 1000 }),
      saida: () => ({ nome: `Subida após decolar de ${nomeBase}`, pos: db.destino(thr[0], thr[1], cv, 6), altitude: Math.round((elev + 4000) / 500) * 500, ias: 220, flapsCmd: 0, gearDown: false, ias0: 220, alt0: Math.round((elev + 12000) / 1000) * 1000 }),
      final10: () => ({ nome: `Final de ${nomeBase}, a 10 NM${x ? ' (ILS ' + x.id + ')' : ' (sem ILS)'}`, pos: antes(10), altitude: rampa(10), ias: 160, flapsCmd: 20, gearDown: true, ias0: 150, alt0: rampa(10) }),
      final4: () => ({ nome: `Final de ${nomeBase}, a 4 NM${x ? ' (ILS ' + x.id + ')' : ' (sem ILS)'}`, pos: antes(4), altitude: rampa(4), ias: 135, flapsCmd: 30, gearDown: true, ias0: 135, alt0: Math.round((elev + 3000) / 500) * 500 }),
      sobre: () => ({ nome: `Cruzeiro chegando a ${nomeBase}, FL250`, pos: antes(40), altitude: 25000, ias: 250, flapsCmd: 0, gearDown: false, ias0: 250, alt0: 25000 }),
    }[sit]();
    const p = Object.assign(base, C, { heading: mag(cv, C.pos) });
    Object.assign(p.sel, { ias: C.ias0, alt: C.alt0 }); delete p.ias0; delete p.alt0;
    if (!C.solo) p.depois = s => { s.fms = fms.novo(); perf().preencher(s.fms, s, {}); }; // em voo, a inicialização já foi feita
    return p;
  }
  Painel.cenarios = { SITUACOES, pistasDe, montar, cursoPista };
})();
