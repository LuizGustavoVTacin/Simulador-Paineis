// Testes da fase 6: fichas do modo educativo (conteúdo e valores ao vivo) e atividades do tutorial.
// Cada atividade é percorrida inteira: o teste faz a ação de cada passo pelo estado (como o aluno faria pela tela)
// e confere que a verificação do passo só fica verdadeira depois dela.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, nav = Painel.nav, fms = Painel.fms;
  const ap = Painel.ap, sens = Painel.sensores, tempo = Painel.tempo, traf = Painel.trafego;
  const { EDU, CATS } = Painel.conteudo, { VIVO } = Painel.educativo, ATV = Painel.atividades.LISTA;
  const { mod } = Painel.util;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, tempo.ambiente);
    tempo.aplicar('calmo'); s.falhas = {};
    fn(v);
  });
  const ctx = { cenario(nome) {
    Object.assign(c, { throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false, yd: false });
    sim.applyPreset(nome); ap.reset(s); nav.update(s);
    sens.reset(s, { tNav: sim.PRESETS[nome].solo ? 0 : 2700 }); traf.aplicar('nenhum', s);
  } };
  function voar(seg, ate) {
    const dt = 1 / 60;
    for (let t = 0, n = 0; t < seg - 1e-9; t += dt, n++) {
      fms.update(s.fms, s); nav.update(s); ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings(); sens.update(s, dt); traf.update(s, dt);
      if (ate && n % 30 === 0 && ate()) return true;
    }
    return false;
  }
  // Substitutos simples do CDU e do áudio (módulos de página), só com o que as verificações leem.
  const cduFalso = { pagina: 'PROG', rascunho: '', msg: '', sub: 0 };
  function cduLsk(lado, n) { // mesma regra do CDU real para a página RTE
    const F = s.fms, rp = cduFalso.rascunho;
    if (n === 1) fms.editar(F, m => { m[lado === 'L' ? 'orig' : 'dest'] = rp; });
    else fms.editar(F, m => { m.wps[n - 2] = rp; });
    cduFalso.rascunho = '';
  }

  // ---------- Fichas ----------
  teste('Fichas: categorias, relacionadas e fontes existem', v => {
    for (const [k, d] of Object.entries(EDU)) {
      v.ok(CATS.includes(d.cat), `${k}: categoria`);
      v.ok(d.t && d.resumo, `${k}: título e resumo`);
      (d.rel || []).forEach(r => v.ok(EDU[r], `${k}: relacionada ${r}`));
      v.ok(d.fontes && d.fontes.length, `${k}: fontes públicas`);
    }
  });
  teste('Fichas: nada de Embraer nem do VOR fictício do protótipo', v => {
    const txt = JSON.stringify(EDU);
    v.ok(!/embraer/i.test(txt), 'Embraer');
    v.ok(!/\bVRD\b/.test(txt), 'VRD');
  });
  teste('Valores ao vivo: toda ficha ao vivo existe e lê o estado em todos os cenários', v => {
    for (const nome of Object.keys(sim.PRESETS)) {
      ctx.cenario(nome); voar(0.5);
      for (const k in VIVO) {
        v.ok(EDU[k], `ficha ${k}`);
        const linhas = VIVO[k](s);
        v.ok(Array.isArray(linhas) && linhas.length, `${k} (${nome}): linhas`);
        linhas.forEach(([a, b]) => v.ok(typeof a === 'string' && b != null && !/undefined|NaN/.test(String(b)), `${k} (${nome}): ${a} = ${b}`));
      }
    }
  });
  teste('Valores ao vivo acompanham o voo (ASI: indicada da falha × reserva)', v => {
    ctx.cenario('cruzeiro'); voar(1);
    s.falhas.pitot = true; sens.indicados(s); // pitot obstruído: o ar preso fica com a pressão desta altitude
    s.altitude += 2000; sens.indicados(s);
    const l = Object.fromEntries(VIVO.asi(s));
    const [ind, res] = l['Indicada (principal) · reserva'].split(' · ').map(x => parseFloat(x));
    v.ok(ind - res > 20, `principal ${ind} acima da reserva ${res}`);
  });

  // ---------- Atividades ----------
  // Ação de cada passo (na ordem); null = passo só de leitura; função que devolve false = a esperar voando.
  // Voo com o TAWS ligado; "cabrar" segura a arfagem em 15° (manobra de escape) pelo profundor.
  function voarTaws(seg, ate, cabrar) {
    const dt = 1 / 60;
    for (let t = 0, n = 0; t < seg - 1e-9; t += dt, n++) {
      if (cabrar) { c.aileron = Math.max(-1, Math.min(1, -s.roll * 0.05)); c.elevator = Math.max(-1, Math.min(1, (15 - s.pitch) * 0.15)); }
      fms.update(s.fms, s); nav.update(s); ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings(); sens.update(s, dt); Painel.taws.update(s, dt);
      if (ate && n % 15 === 0 && ate()) return true;
    }
    return false;
  }
  const ACOES = {
    pitot: [null, () => { voar(200, () => { sens.indicados(s); return s.ind.cmp.ias; }); }, () => sens.fonte(s, 'adc'), null],
    ecl: [null, () => Painel.ecl.marcar(s, 'fogo1', 0), () => { s.motorCtl[0].corte = true; s.motorCtl[0].punho = true; }, () => sim.descarregar(0),
      () => { voar(4); Painel.ecl.marcar(s, 'fogo1', 5); }, null],
    preparacao: [null, () => Painel.energia.alternar(s, 'bat'), () => Painel.energia.alternar(s, 'avion'), () => Painel.taws.testar(s),
      () => sens.irsKnob(s, 'NAV'), () => { voar(1); sens.irsPosicao(s, s.lat, s.lon); }, () => voar(60, () => s.sens.irs.estado === 'NAV'),
      () => { ap.botao(s, 'FD'); s.sel.alt = 5000; }, null],
    taws: [() => voarTaws(240, () => !!s.taws.msg),
      () => { ap.botao(s, 'AP'); c.throttle = 1; voarTaws(10, () => s.pitch > 8, true); },
      () => voarTaws(120, () => !s.taws.msg && s.altitude > 8000, true), null],
    vhf: [null, null, () => { s.radios.com1.s = 119.7; }, () => { s.radios.com1.s = 119.75; }, () => { const r = s.radios.com1; [r.a, r.s] = [r.s, r.a]; }, null],
    fpl: [null, () => { cduFalso.pagina = 'RTE'; }, () => { cduFalso.rascunho = 'SBGR'; }, () => cduLsk('L', 1),
      () => { cduFalso.rascunho = 'SBRJ'; cduLsk('R', 1); }, () => { cduFalso.rascunho = 'PAI'; cduLsk('R', 2); },
      () => fms.executar(s.fms, s), () => { cduFalso.pagina = 'LEGS'; }, null],
    fmsinit: [null, () => { cduFalso.pagina = 'INDEX'; }, () => { cduFalso.pagina = 'IDENT'; }, () => { sens.irsPosicao(s, s.lat, s.lon); },
      () => { fms.editar(s.fms, m => { m.orig = 'SBGR'; m.dest = 'SBRJ'; m.wps = ['PAI']; }); fms.executar(s.fms, s); },
      () => Painel.fmsPerf.setZfw(s.fms, s, 27000),
      () => { const P = Painel.fmsPerf; P.setCrz(s.fms, 'FL250'); P.setCi(s.fms, 40); P.setReserva(s.fms, 1200); },
      () => { const P = Painel.fmsPerf; P.setFlapsDecolagem(s.fms, s, 10); ['vr', 'v1', 'v2'].forEach(k => P.aceitarVelocidade(s.fms, s, k, null)); }, null],
    deparr: [null, () => { cduFalso.pagina = 'DEPARR'; }, () => fms.escolher(s.fms, 'pistaDep', '10L'),
      () => { fms.escolher(s.fms, 'sid', 'AMVUL6A'); fms.escolher(s.fms, 'sidTrans', 'ORONU'); }, () => fms.escolher(s.fms, 'app', 'ILS10'),
      () => fms.inserirEm(s.fms, s.fms.mod.wps.indexOf('DISC'), 'BITOX'), () => fms.executar(s.fms, s), null],
    qnh: [null, () => { s.sel.qnh = 1022; }, () => { s.sel.qnhStby = 1022; }, null],
    xpdr: [null, () => { s.radios.xpdr.code = '4521'; }, () => { s.radios.xpdr.mode = 'TA/RA'; }, () => { s.radios.xpdr.ident = 18; }, null],
    ils: [() => { s.radios.nav1.s = 110.7; }, () => { const r = s.radios.nav1; [r.a, r.s] = [r.s, r.a]; nav.update(s); },
      () => Painel.audio.ouvir.add('nav1'), () => { s.sel.crs1 = Math.round(mod(db.ils.find(x => x.id === 'IUC').cursoV - s.varMag, 360)); }, null],
    irs: [null, () => { sens.irsKnob(s, 'NAV'); voar(1); }, () => { sens.irsPosicao(s, s.lat, s.lon); voar(1); }, () => voar(620, () => s.sens.irs.estado === 'NAV'), null],
    wx: [null, () => { Painel.radar.st.tilt = 0; }, () => { Painel.radar.st.tilt = -6; }, () => { Painel.radar.st.tilt = -1; }, null],
    cpdlc: [null, () => { cduFalso.pagina = 'ATC'; }, () => { Painel.cpdlc.setVoo(s, 'PNL123'); cduFalso.atcCentro = 'SBAO'; },
      () => { Painel.cpdlc.logon(s, 'SBAO'); voarAtc(30); },
      () => { voarAtc(1); L0.steps[4].check(s); voarAtc(15); cduFalso.pagina = 'ATCMSG'; },
      () => Painel.cpdlc.responder(s, Painel.cpdlc.abertas(s)[0].id, 'WILCO'),
      () => { s.sel.alt = 36000; voarAtc(2); },
      () => Painel.cpdlc.pedir(s, 'DIRETO', { fix: 'INTOL' }),
      () => { voarAtc(60); const K = Painel.cpdlc, m = K.abertas(s)[0]; K.carregar(s, m.id); fms.executar(s.fms, s); K.responder(s, m.id, 'WILCO'); voarAtc(2); }, null],
    app: [null, () => ap.botao(s, 'AP'), () => { ap.botao(s, 'HDG'); ap.botao(s, 'ALT'); }, () => ap.botao(s, 'APP'),
      () => voar(240, () => s.ap.lat === 'LOC'), () => voar(240, () => s.ap.vert === 'GS'), null],
  };

  const L0 = ATV.find(x => x.id === 'cpdlc');
  function voarAtc(seg) { const dt = 1 / 60; for (let t = 0; t < seg - 1e-9; t += dt) { fms.update(s.fms, s); sim.step(dt); sens.update(s, dt); Painel.cpdlc.update(s, dt); } }
  ATV.forEach(L => teste(`Atividade "${L.t}": prepara a situação e cada passo só avança com a ação`, v => {
    Painel.cdu = cduFalso; Object.assign(cduFalso, { pagina: 'PROG', rascunho: '' });
    Painel.audio = Painel.audio || { ouvir: new Set() };
    L.setup(ctx, s);
    v.ok(L.steps.length >= 4, 'passos');
    const acoes = ACOES[L.id];
    if (!acoes) { // atividade que depende da página (cabine glass): só confere a preparação e o primeiro passo
      const p = L.steps.find(x => x.check);
      v.ok(!p.check(s), 'primeira verificação começa falsa');
      return;
    }
    v.igual(acoes.length, L.steps.length, 'uma ação por passo no teste');
    L.steps.forEach((p, i) => {
      if (p.check) v.ok(!p.check(s), `passo ${i + 1} já cumprido antes da ação`);
      if (acoes[i]) acoes[i]();
      if (p.check) v.ok(p.check(s), `passo ${i + 1} não reconheceu a ação`);
    });
  }));
})();
