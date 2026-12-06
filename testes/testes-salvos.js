// Testes da fase 7: cenários salvos (capturar → restaurar devolve a mesma situação; arquivos inválidos são recusados).
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, nav = Painel.nav, fms = Painel.fms;
  const ap = Painel.ap, sens = Painel.sensores, tempo = Painel.tempo, traf = Painel.trafego, sv = Painel.salvos;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, tempo.ambiente);
    tempo.aplicar('calmo'); s.falhas = {};
    fn(v);
  });
  function cenario(nome, trafego = 'nenhum') {
    Object.assign(c, { throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false, yd: false });
    sim.applyPreset(nome); ap.reset(s); nav.update(s); sens.reset(s); traf.aplicar(trafego, s);
  }
  function voar(seg) {
    const dt = 1 / 60;
    for (let t = 0; t < seg - 1e-9; t += dt) {
      fms.update(s.fms, s); nav.update(s); ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings(); sens.update(s, dt); traf.update(s, dt);
    }
  }
  // Fotografia com as chaves em ordem (a ordem das chaves não importa para a simulação).
  const ordenar = v => Array.isArray(v) ? v.map(ordenar) : v && typeof v === 'object'
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenar(v[k])])) : v;
  const foto = () => JSON.stringify(ordenar({ s, c }));

  teste('Cenário salvo: restaurar devolve exatamente a situação e o voo continua igual', v => {
    cenario('cruzeiro', 'normal'); tempo.aplicar('frente');
    s.falhas.gps = true; s.sel.hdg = 123; s.radios.xpdr.code = '4521'; ap.botao(s, 'AP'); ap.botao(s, 'HDG');
    voar(3);
    const snap = JSON.parse(JSON.stringify(sv.capturar(s, c, 'teste'))); // como se viesse de um arquivo
    const antes = foto();
    voar(20); const depois = foto();
    cenario('solo'); tempo.aplicar('calmo'); s.falhas = {};
    v.ok(foto() !== antes, 'estado mudou');
    v.igual(sv.restaurar(s, c, snap), 'teste', 'nome');
    v.igual(foto(), antes, 'estado restaurado idêntico');
    v.ok(s.falhas.gps && s.tempo.preset === 'frente' && s.ap.lat === 'HDG', 'falha, tempo e AP de volta');
    voar(20);
    v.igual(foto(), depois, 'mesma evolução depois de restaurar (determinístico)');
  });
  teste('Cenário salvo: falhas ausentes no arquivo são apagadas; objetos não são trocados', v => {
    cenario('cruzeiro');
    const snap = JSON.parse(JSON.stringify(sv.capturar(s, c, 'limpo')));
    const radios = s.radios, est = s.nav1.st, copiaEst = JSON.stringify(est);
    s.falhas.pitot = true; s.radios.com1.a = 119.1; s.radios.nav1.a = 113.8; nav.update(s);
    sv.restaurar(s, c, snap);
    v.ok(!s.falhas.pitot, 'falha removida');
    v.ok(s.radios === radios, 'mesmo objeto de rádios');
    v.igual(JSON.stringify(est), copiaEst, 'estação da base de navegação intacta');
    v.ok(s.radios.com1.a !== 119.1, 'frequência restaurada');
  });
  teste('Cenário salvo: arquivos inválidos são recusados sem mexer no estado', v => {
    cenario('cruzeiro');
    const base = sv.capturar(s, c, 'x'), antes = foto();
    const ruins = [null, {}, { ...base, formato: 'outro' }, { ...base, versao: sv.VERSAO + 1 },
      { ...base, state: { ...base.state, lat: 'abc' } }, { ...base, state: { ...base.state, lon: 500 } }, { ...base, state: null }];
    ruins.forEach((o, i) => {
      let erro = null; try { sv.restaurar(s, c, o); } catch (e) { erro = e; }
      v.ok(erro, `caso ${i} recusado`);
    });
    v.igual(foto(), antes, 'estado intacto');
    v.ok(!sv.validar(JSON.parse(JSON.stringify(base))), 'o válido passa');
  });
  teste('Cenário salvo: tipos errados e chaves desconhecidas são ignorados', v => {
    cenario('cruzeiro');
    const o = JSON.parse(JSON.stringify(sv.capturar(s, c, 'x')));
    o.state.radios = 5; o.state.hacker = { x: 1 }; o.state.altitude = 9000; o.state.sel.hdg = 'norte';
    sv.restaurar(s, c, o);
    v.ok(typeof s.radios === 'object' && !('hacker' in s), 'ignorados');
    v.ok(typeof s.sel.hdg === 'number', 'tipo mantido');
    v.igual(s.altitude, 9000, 'valor válido aplicado');
  });
})();
