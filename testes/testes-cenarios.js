// Testes dos cenários de operação (FMS preparado, piloto automático engatado) e do montador de cenário.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, fms = Painel.fms;
  const perf = Painel.fmsPerf, sens = Painel.sensores, ap = Painel.ap, gd = Painel.guiado, V = Painel.vnav, C = Painel.cenarios;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, Painel.tempo.ambiente);
    Painel.tempo.aplicar('calmo'); s.falhas = {}; s.zfw = sim.K.ZFW_PADRAO;
    fn(v);
    s.falhas = {}; aplicar('cruzeiro');
  });
  function voar(seg, cada) {
    const dt = 1 / 60;
    for (let t = 0; t < seg - 1e-9; t += dt) {
      fms.update(s.fms, s); Painel.nav.update(s);
      gd.step(s, c, dt, false); ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings(); sens.update(s, dt);
      if (Painel.fmsNav) Painel.fmsNav.update(s, dt);
      if (cada && cada(t)) break;
    }
    perf.update(s);
  }
  // O mesmo que o botão do instrutor faz (controls.js), sem a página.
  function aplicar(nome) {
    const p = typeof nome === 'string' ? sim.PRESETS[nome] : nome;
    if (typeof nome !== 'string') { sim.PRESETS._montado = p; nome = '_montado'; }
    Object.assign(c, { throttle: 0.6, elevator: 0, aileron: 0, rudder: 0, brakes: false });
    sim.applyPreset(nome);
    ap.reset(s); Painel.nav.update(s);
    s.sens = sens.novo({ semente: 7, tNav: p.solo ? 0 : 2700 }); s.posFms = null; sens.update(s, 0);
    gd.reset(s); fms.update(s.fms, s);
    Object.assign(s.falhas, p.falhas || {});
    V.invalidar();
    if (p.final) p.final(s);
    return p;
  }
  const agl = () => s.altitude - db.terreno(s.lat, s.lon);

  teste('Cenário: pronto para decolar tem rota, desempenho e velocidades; LNAV e VNAV armados', v => {
    for (const k of ['pronto', 'prontoBR']) {
      aplicar(k);
      v.ok(s.fms.ativo && s.fms.pontos.length > 10, k + ': rota ativa');
      v.ok(s.fms.plano.procs.sid && s.fms.plano.procs.app, k + ': SID e aproximação');
      v.ok(s.sel.v1 && s.sel.vr && s.sel.v2 && s.sel.v1 <= s.sel.vr && s.sel.vr < s.sel.v2, k + ': V1/VR/V2');
      v.ok(agl() < 30 && s.ias < 1, k + ': parado no solo');
      v.ok(s.ap.latArm === 'LNAV' && s.ap.vnavArm, k + ': LNAV e VNAV armados');
      v.ok(!perf.msgAtual || !/PESO|INSUF/.test(perf.msgAtual(s.fms) || ''), k + ': sem mensagem de peso ou combustível');
    }
    const a = db.buscar('SBBR').pistas['11L'];
    v.perto(db.distRumo(s.lat, s.lon, a[0], a[1]).d, 0, 0.1, 'na cabeceira 11L de Brasília');
  });

  teste('Cenário: pouco antes do T/D — VNAV engatado, passa pelo T/D em poucos minutos', v => {
    aplicar('td'); voar(2);
    v.igual(s.ap.lat, 'LNAV', 'LNAV'); v.igual(s.ap.vert, 'VNAV', 'VNAV'); v.ok(s.ap.ap && s.ap.at, 'AP e A/T');
    const E = V.estado(s);
    v.ok(E && E.fase === 'CRZ', 'fase de cruzeiro: ' + (E && E.fase));
    v.ok(E.dTD > 15 && E.dTD < 40, 'T/D a ' + (E.dTD || 0).toFixed(1) + ' NM');
    let fase = E.fase;
    voar(420, () => { const e = V.estado(s); fase = e ? e.fase : fase; return fase === 'DES'; });
    v.igual(fase, 'DES', 'chegou ao T/D');
    v.perto(s.altitude, 25000, 300, 'sem baixar o painel, continua no nível');
  });

  teste('Cenário: espera em PABEB — entra no circuito e fica nele', v => {
    aplicar('espera');
    v.ok(s.fms.plano.espera.PABEB, 'espera programada');
    let entrou = false;
    voar(600, () => { entrou = entrou || !!s.fms.hold; return false; });
    v.ok(entrou && s.fms.hold, 'na espera');
    const p = db.buscar('PABEB');
    v.ok(db.distRumo(s.lat, s.lon, p.lat, p.lon).d < 12, 'perto do fixo');
    v.perto(s.altitude, 12000, 300, 'mantém 12.000 ft');
  });

  teste('Cenário: combustível curto — o FMS avisa e há alternado', v => {
    aplicar('combCurto'); voar(20);
    const pr = perf.prever(s.fms, s);
    v.ok(pr && pr.efob < s.fms.init.reserva, 'previsto no destino abaixo da reserva: ' + (pr && Math.round(pr.efob)));
    v.ok(s.fms.msgs.lista.includes('comb'), 'mensagem de combustível: ' + JSON.stringify(s.fms.msgs.lista));
    v.igual(Painel.fmsNav.alternado(s, s.fms).id, 'SBGR', 'alternado');
  });

  teste('Cenário: cruzeiro oceânico — longe de VOR/DME, só GPS/IRS; LNAV segue a aerovia', v => {
    aplicar('remoto'); voar(120);
    v.ok(!s.sens.dmedme.valid && !s.sens.vordme.valid, 'sem DME/DME nem VOR/DME');
    v.ok(/GPS/.test(s.sens.fusao.fonte), 'fonte ' + s.sens.fusao.fonte);
    v.igual(s.ap.lat, 'LNAV', 'LNAV'); v.perto(s.altitude, 35000, 200, 'FL350');
    v.ok(Math.abs(s.fms.out.xtk) < 0.5, 'na perna: xtk ' + s.fms.out.xtk);
    v.ok(db.mar(s.lat, s.lon), 'sobre o mar');
  });

  teste('Cenário: motor 1 apagado em cruzeiro — a pane vem com o cenário e sai com ele', v => {
    aplicar('motorInop'); voar(60);
    v.ok(s.falhas.motor1, 'pane ativa'); v.igual(s.ap.lat, 'LNAV', 'LNAV capturado (na perna longa)'); v.ok(s.eng[0].n1 < 30 && s.eng[1].n1 > 60, 'N1: ' + s.eng.map(e => Math.round(e.n1)));
    v.ok(s.fms.msgs.lista.includes('motor'), 'mensagem MOTOR INOP: DRIFT DOWN');
  });

  teste('Cenário: RNP E 20L — LNAV voa a aproximação e desce até a pista sem ILS', v => {
    aplicar('rnp');
    v.igual(s.fms.pontos[s.fms.idx].id, 'GELUT', 'indo para GELUT'); voar(2); v.igual(s.ap.lat, 'LNAV', 'LNAV');
    voar(200);
    v.ok(s.fms.idx > s.fms.pontos.findIndex(p => p.id === 'GELUT'), 'passou GELUT e continuou na aproximação');
    v.ok(Math.abs(s.fms.out.xtk) < 0.6, 'na trajetória: xtk ' + s.fms.out.xtk);
  });

  teste('Cenário: curta final — estabilizado no ILS, com a perdida no FMS', v => {
    aplicar('curta');
    v.ok(s.fms.pontos.some(p => p.proc === 'MA'), 'aproximação perdida carregada');
    voar(25);
    v.ok(s.nav1.valid && Math.abs(s.nav1.dev) < 0.6 && Math.abs(s.nav1.gsDev) < 0.8, 'no localizador e na rampa: ' + s.nav1.dev.toFixed(2) + ' / ' + s.nav1.gsDev.toFixed(2));
    v.ok(s.ias > 120 && s.ias < 150, 'velocidade ' + Math.round(s.ias));
    v.ok(s.ap.lat === 'LOC', 'LOC capturado: ' + s.ap.lat);
  });

  teste('Montador: qualquer aeroporto, pista e situação; ILS sintonizado quando existe', v => {
    v.ok(C.pistasDe('SBCT').length >= 2, 'pistas de Curitiba'); v.igual(C.pistasDe('XXXX').length, 0, 'aeroporto inexistente');
    v.igual(typeof C.montar('XXXX', '10', 'solo'), 'string', 'erro para aeroporto inexistente');
    v.igual(typeof C.montar('SBCT', '99', 'solo'), 'string', 'erro para pista inexistente');
    for (const apt of ['SBCT', 'SBPA', 'SBMN', 'SBFN']) {
      const rwy = C.pistasDe(apt)[0], a = db.buscar(apt), thr = a.pistas[rwy];
      for (const sit of Object.keys(C.SITUACOES)) {
        const p = aplicar(C.montar(apt, rwy, sit)), d = db.distRumo(s.lat, s.lon, thr[0], thr[1]);
        const esperado = { solo: 0, saida: 6, final10: 10, final4: 4, sobre: 40 }[sit];
        v.perto(d.d, esperado, 0.2, `${apt} ${rwy} ${sit}: distância`);
        if (sit === 'solo') v.ok(agl() < 30, apt + ' no solo');
        else v.ok(agl() > 900, `${apt} ${sit}: acima do terreno (${Math.round(agl())} ft)`);
        if (/final/.test(sit)) v.ok(Math.abs(Painel.util.angDiff(d.b, C.cursoPista(a, rwy))) < 1, `${apt} ${sit}: alinhado com a pista`);
        v.ok(p.nome.includes(apt), 'nome');
      }
    }
    const x = db.ils.find(i => i.apt === 'SBCT');
    if (x) { aplicar(C.montar('SBCT', x.rwy, 'final10')); voar(2); v.perto(s.radios.nav1.a, x.freq, 0.01, 'ILS no NAV 1'); v.ok(s.nav1.valid && s.nav1.ils, 'ILS recebido'); }
  });

  teste('TOGA na curta final: potência máxima, sobe, libera a perdida do FMS e captura a altitude', v => {
    aplicar('curta'); voar(3);
    v.ok(s.ap.vert === 'GS' && s.ap.lat === 'LOC', `no ILS (${s.ap.lat}/${s.ap.vert})`);
    const alt0 = s.altitude;
    ap.botao(s, 'TOGA');
    v.ok(s.ap.ga && s.ap.atTO && s.ap.vert === 'PIT' && s.ap.lat === 'HDG' && !s.ap.gsArm, 'modos da arremetida');
    v.ok(s.fms.arremetida, 'FMS liberou a perdida'); v.ok(s.ap.ap, 'AP continua ligado');
    c.gearDown = false; c.flapsCmd = 10;
    voar(8); v.ok(s.ap.atModo === 'THR TO' || !s.ap.ga, `potência (${s.ap.atModo})`); v.ok(s.vs > 500, `subindo (${Math.round(s.vs)} ft/min)`);
    let minAlt = s.altitude; voar(240, () => { minAlt = Math.min(minAlt, s.altitude); return s.ap.vert === 'ALT'; });
    v.ok(alt0 - minAlt < 150, `perdeu pouca altura (${Math.round(alt0 - minAlt)} ft)`);
    v.ok(!s.ap.ga && !s.ap.atTO, 'fim do TOGA'); v.ok(s.ap.vert === 'ALT' && Math.abs(s.altInd - 5000) < 100, `nivelou em ${Math.round(s.altInd)} (${s.ap.vert})`);
    v.ok(s.ap.lat === 'LNAV', `LNAV na perdida (${s.ap.lat}, para ${s.fms.out.toId})`);
    v.ok(s.fms.pontos[s.fms.idx].proc === 'MA', 'ponto ativo é da perdida');
    aplicar('solo'); ap.botao(s, 'TOGA'); v.ok(!s.ap.ga, 'no solo não faz nada');
  });

  teste('Perna em arco (RF) do ILS 10R de Guarulhos: geometria, voo em LNAV sobre o arco e saída alinhada', v => {
    aplicar('aproximacao');
    const f = s.fms = fms.novo();
    fms.editar(f, m => { m.orig = 'SBGL'; m.dest = 'SBGR'; }); fms.escolher(f, 'app', 'ILS10R'); fms.executar(f, s);
    const k = f.pontos.findIndex(p => p.id === 'GR008'), de = f.pontos[k - 1], para = f.pontos[k], prox = f.pontos[k + 1];
    const A = fms.arcoDaPerna(f, k);
    v.ok(A, 'GR009 → GR008 é arco'); v.ok(!fms.arcoDaPerna(f, k - 1) && !fms.arcoDaPerna(f, k + 1), 'as outras pernas são retas');
    v.perto(db.distRumo(A.lat, A.lon, de.lat, de.lon).d, A.r, 0.01, 'início no círculo');
    v.perto(db.distRumo(A.lat, A.lon, para.lat, para.lon).d, A.r, 0.01, 'fim no círculo');
    v.perto(Painel.util.angDiff(A.cursoFim, db.distRumo(para.lat, para.lon, prox.lat, prox.lon).b), 0, 0.5, 'termina alinhado com a perna seguinte');
    v.maior(A.comp, db.distRumo(de.lat, de.lon, para.lat, para.lon).d, 'arco mais longo que a corda');
    const pts = fms.pontosDoArco(f, k);
    v.ok(pts.length >= 2 && pts.every(q => Math.abs(db.distRumo(A.lat, A.lon, q[0], q[1]).d - A.r) < 0.01), 'pontos de desenho sobre o arco');
    // Voa: 4 NM antes de GR009, no curso de entrada do arco, 180 kt.
    const ini = db.destino(de.lat, de.lon, A.cursoIni + 180, 4);
    Object.assign(s, { lat: ini[0], lon: ini[1], altitude: 5500, ias: 180 }); s.heading = Painel.util.mod(A.cursoIni - db.varMag(s.lat, s.lon), 360);
    Object.assign(c, { flapsCmd: 0, gearDown: false }); s.flaps = 0; s.gearPos = 0;
    f.idx = k - 1; f.de = { id: 'INI', lat: ini[0], lon: ini[1] }; s.posFms = null; s.sel.hsiSrc = 'FMS'; s.sel.ias = 180; s.sel.alt = 5500;
    ap.reset(s); voar(0.5); for (const b of ['AP', 'LNAV', 'ALT', 'AT']) ap.botao(s, b);
    let maxXtk = 0, noArco = 0, bank = 0;
    voar(400, () => {
      const o = f.out;
      if (o.valid && o.toId === 'GR008' && o.rf) { noArco++; maxXtk = Math.max(maxXtk, Math.abs(o.xtk)); bank = Math.max(bank, Math.abs(s.roll)); }
      return o.valid && o.toId === 'GR006';
    });
    v.ok(s.ap.lat === 'LNAV', `LNAV (${s.ap.lat})`);
    v.ok(noArco > 600, `voou o arco (${Math.round(noArco / 60)} s)`);
    v.menor(maxXtk, 0.3, `desvio máximo no arco ${maxXtk.toFixed(2)} NM`);
    v.ok(bank > 8, `inclinou para manter o raio (${bank.toFixed(0)}°)`);
    v.igual(f.out.toId, 'GR006', 'seguiu para a final');
  });
})();
