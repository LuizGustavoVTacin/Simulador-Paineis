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
})();
