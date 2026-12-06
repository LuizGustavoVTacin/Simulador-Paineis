// Testes da base de navegação do Brasil (js/navdb-brasil.js, gerada por ferramentas/gerar-navdb.py).
(function () {
  const db = Painel.navdb, fms = Painel.fms, s = Painel.sim.state;
  const teste = MiniTeste.teste;

  teste('Brasil: a base cobre o país inteiro (capitais de todas as regiões)', v => {
    v.ok(db.brasil, 'base do Brasil carregada');
    for (const id of ['SBBR', 'SBMN', 'SBBE', 'SBRF', 'SBSV', 'SBFZ', 'SBPA', 'SBCT', 'SBFL', 'SBCY', 'SBGO', 'SBCF'])
      v.ok(db.buscar(id) && db.buscar(id).tipo === 'APT', `${id} na base`);
    v.maior(db.aeroportos.length, 250, 'aeroportos'); v.maior(db.vor.length, 70, 'VOR'); v.maior(db.ndb.length, 200, 'NDB');
  });

  teste('Brasil: infraestrutura pública entra (regra 1 vale para produtos), sempre pelo nome da localidade', v => {
    for (const id of ['SBSJ', 'SBGP', 'SCP']) v.ok(db.buscar(id), `${id} na base`); // SDBK: pista curta, fora pelo critério geral
    v.igual(db.buscar('SBSJ').nome.toLowerCase(), 'são josé dos campos', 'SBSJ pelo município');
    v.ok(![...db.aeroportos, ...db.vor, ...db.ndb].some(a => /embraer/i.test(a.nome)), 'nenhum nome com marca');
  });

  teste('Brasil: as terminais montadas à mão (AISWEB) têm prioridade e não se repetem', v => {
    v.igual(db.buscar('SBGR').nome, 'Guarulhos', 'SBGR curado');
    v.igual(db.aeroportos.filter(a => a.id === 'SBGR').length, 1, 'SBGR uma vez');
    v.igual(db.vor.filter(x => x.id === 'CGO').length, 1, 'CGO uma vez');
    v.igual(db.buscar('CGO').fonte, 'AISWEB', 'CGO do AISWEB');
  });

  teste('Brasil: declinação magnética pelo WMM2025 (valores de referência calculados com o modelo)', v => {
    v.perto(db.varMag(-15.87, -47.92), -22.16, 0.1, 'Brasília');
    v.perto(db.varMag(-3.04, -60.05), -17.04, 0.1, 'Manaus');
    v.perto(db.varMag(-29.99, -51.17), -17.82, 0.1, 'Porto Alegre');
    v.perto(db.varMag(-8.13, -34.92), -21.02, 0.1, 'Recife');
  });

  teste('Brasil: relevo ETOPO1 com a elevação dos aeródromos, mar e serras', v => {
    for (const id of ['SBBR', 'SBMN', 'SBGR', 'SBPA']) { const a = db.buscar(id); v.perto(db.terreno(a.lat, a.lon), a.elev, 1, `solo em ${id}`); }
    v.ok(db.mar(-25, -44), 'alto-mar é mar'); v.ok(!db.mar(-15.8, -47.9), 'Brasília é terra');
    v.igual(db.terreno(-25, -44), 0, 'mar = 0 ft');
    v.maior(db.terreno(-22.4, -44.65), 5000, 'Serra da Mantiqueira (Itatiaia) acima de 5.000 ft');
  });

  teste('Brasil: o FMS monta uma rota longa (Guarulhos → Brasília → Manaus)', v => {
    s.fms = fms.novo();
    fms.editar(s.fms, m => { m.orig = 'SBGR'; m.dest = 'SBMN'; m.wps = ['SBBR']; });
    v.ok(fms.executar(s.fms, s) !== false, 'executada');
    v.igual(s.fms.pontos.map(p => p.id).join(' '), 'SBGR SBBR SBMN', 'pontos');
    const d = db.distRumo(-23.43, -46.47, -3.04, -60.05).d;
    v.perto(d, 1450, 60, 'distância SBGR–SBMN em NM');
  });

  teste('Tempo: clima muda com a região e o modo real usa o METAR mais próximo', v => {
    const T = Painel.tempo, s = Painel.sim.state;
    Object.assign(s, { lat: -3, lon: -60 }); T.aplicar('clima');
    const norte = JSON.parse(JSON.stringify(s.tempo.vento));
    Object.assign(s, { lat: -30, lon: -51 }); T.update(s, 1);
    v.maior(s.tempo.vento.alt.vel, norte.alt.vel + 20, 'jato no Sul mais forte que no Norte');
    if (T.REAL) {
      const m = T.metars.find(x => x.qnh != null);
      Object.assign(s, { lat: m.lat, lon: m.lon }); T.aplicar('real');
      v.igual(s.tempo.metar.id, m.id, 'METAR mais próximo'); v.igual(s.env.qnh, Math.round(m.qnh), 'QNH do METAR');
    }
    T.aplicar('calmo');
  });

  teste('Tempo real: células do satélite (quando há) + METAR só onde o satélite não cobre; radar usa as próximas', v => {
    const T = Painel.tempo, s = Painel.sim.state;
    if (!T.REAL) { v.ok(true, 'sem fotografia'); return; }
    Object.assign(s, { lat: -15.87, lon: -47.92 }); T.aplicar('real');
    const cel = s.tempo.celulas, sat = cel.filter(c => c.sat), met = cel.filter(c => c.metar);
    if (T.GOES) {
      v.igual(sat.length, T.GOES.celulas.length, 'todas as células do satélite');
      v.ok(met.every(m => m.top <= 20000 || !sat.some(g => Painel.navdb.distRumo(m.lat, m.lon, g.lat, g.lon).d < 20)), 'METAR convectivo só fora das do satélite');
      v.ok(sat.every(c => c.dbz >= 40 && c.dbz <= 58 && c.top >= 20000), 'intensidade e topo plausíveis');
    }
    v.ok(s.tempo.perto.length <= cel.length && s.tempo.perto.every(c => Painel.navdb.distRumo(s.lat, s.lon, c.lat, c.lon).d < 300 + c.r), 'células próximas');
    const t0 = Date.now(); for (let i = 0; i < 20000; i++) T.dbz(s.lat + (i % 100) * 0.02, s.lon + (i / 100 | 0) * 0.02, 10000);
    v.menor(Date.now() - t0, 1500, '20 mil consultas de refletividade (ms)');
    T.aplicar('calmo');
  });
})();
