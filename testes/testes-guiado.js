// Testes do voo guiado (js/guiado.js), do autoacelerador (ap.js) e da lista de estações do DME/DME.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, db = Painel.navdb, nav = Painel.nav, fms = Painel.fms;
  const ap = Painel.ap, gd = Painel.guiado, sens = Painel.sensores;
  const { angDiff } = Painel.util;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    Object.assign(sim.ambiente, { terreno: db.terreno, varMag: db.varMag }, Painel.tempo.ambiente);
    Painel.tempo.aplicar('calmo'); s.falhas = {};
    fn(v);
  });

  // Mesmo ciclo do laço de animação: navegação → voo guiado → piloto automático → física → sensores.
  function voar(seg, cada, ate) {
    const dt = 1 / 60;
    for (let t = 0, n = 0; t < seg - 1e-9; t += dt, n++) {
      fms.update(s.fms, s); nav.update(s);
      gd.step(s, c, dt, false);
      ap.step(s, c, dt, false);
      sim.step(dt); sim.warnings();
      Painel.rastro.registrar(s);
      sens.update(s, dt);
      if (n % 60 === 0 && cada) cada(t);
      if (ate && ate()) return t;
    }
    return seg;
  }
  function cenario(nome) {
    Object.assign(c, { throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false });
    sim.applyPreset(nome);
    ap.reset(s); gd.reset(s);
    nav.update(s); sens.reset(s); fms.update(s.fms, s); nav.update(s);
  }
  const extremos = () => { const e = { ovs: 0, estol: 0, vsMax: 0, vsMin: 0 }; return [e, () => {
    if (s.warn.overspeed) e.ovs++; if (s.warn.stall) e.estol++;
    e.vsMax = Math.max(e.vsMax, s.vs); e.vsMin = Math.min(e.vsMin, s.vs);
  }]; };

  teste('Guiado: de 6.000 ft a 30.000 ft só escolhendo a altitude (subida gradual, velocidade pelo perfil)', v => {
    cenario('subida');
    gd.ligar(s, c);
    v.ok(s.ap.ap && s.ap.at, 'AP e A/T engatados');
    s.sel.alt = 30000;
    const [e, reg] = extremos();
    let ias10 = null;
    const t = voar(3600, tt => { reg(); if (ias10 == null && s.altInd > 12000) ias10 = s.ias; }, () => s.ap.vert === 'ALT' && s.altInd > 29000);
    voar(60, reg);
    v.perto(s.altInd, 30000, 50, 'nivelado em 30.000 ft');
    v.igual(s.ap.vert, 'ALT', 'modo vertical');
    v.ok(t > 600 && t < 2700, `tempo de subida ${(t / 60).toFixed(1)} min`);
    v.menor(e.vsMax, 6000, 'razão de subida máxima');
    v.igual(e.ovs, 0, 'sem sobrevelocidade'); v.igual(e.estol, 0, 'sem aviso de estol');
    v.maior(ias10, 260, 'acelera acima de 10.000 ft');
    v.perto(s.mach, 0.70, 0.02, 'Mach no nível');
    v.perto(s.ias, gd.perfil(s), 4, 'velocidade do perfil mantida pelo A/T');
    v.igual(s.ap.atModo, 'SPD', 'A/T em SPD nivelado');
  });

  teste('Guiado: descida de 25.000 ft a 5.000 ft, 250 kt abaixo de 10.000 ft, sem sobrevelocidade', v => {
    cenario('cruzeiro');
    gd.ligar(s, c);
    s.sel.alt = 5000;
    const [e, reg] = extremos();
    let viuVs = false;
    voar(2400, () => { reg(); viuVs = viuVs || (s.ap.vert === 'VS' && s.ap.atModo === 'SPD'); }, () => s.ap.vert === 'ALT' && s.altInd < 5500);
    voar(90, reg);
    v.ok(viuVs, 'desce em VS com o A/T em SPD');
    v.perto(s.altInd, 5000, 50, 'nivelado em 5.000 ft');
    v.igual(e.ovs, 0, 'sem sobrevelocidade');
    v.maior(e.vsMin, -2600, 'razão de descida razoável');
    v.perto(s.ias, 250, 5, '250 kt');
  });

  teste('Guiado: mudar o rumo faz a curva (até 25°) e mantém a altitude', v => {
    cenario('cruzeiro');
    gd.ligar(s, c);
    const alt = s.altInd; s.sel.hdg = Math.round((s.heading + 120) % 360);
    let bank = 0, erroAlt = 0;
    voar(120, () => { bank = Math.max(bank, Math.abs(s.roll)); erroAlt = Math.max(erroAlt, Math.abs(s.altInd - alt)); });
    v.perto(angDiff(s.heading, s.sel.hdg), 0, 1, 'rumo final');
    v.ok(bank <= 26 && bank > 15, `inclinação máxima ${bank.toFixed(1)}°`);
    v.menor(erroAlt, 60, 'altitude mantida');
  });

  teste('Guiado: decola sozinho do solo (flaps e trem automáticos) e sobe para a altitude escolhida', v => {
    cenario('solo');
    gd.ligar(s, c);
    voar(5);
    v.igual(s.guiado.fase, 'SOLO', 'aguarda no solo');
    v.ok(s.gs < 1, 'parado, freado');
    s.sel.alt = 8000;
    const [e, reg] = extremos();
    voar(900, reg, () => s.ap.vert === 'ALT' && s.altInd > 7500);
    voar(30, reg);
    v.igual(s.guiado.fase, 'VOO', 'fase');
    v.perto(s.altInd, 8000, 50, 'nivelado em 8.000 ft');
    v.ok(!c.gearDown && s.gearPos === 0, 'trem recolhido');
    v.igual(s.flaps, 0, 'flaps recolhidos');
    v.igual(e.estol, 0, 'sem aviso de estol');
    v.perto(s.ias, 250, 5, '250 kt');
  });

  teste('Guiado: o manche ou a manete devolvem o comando ao piloto', v => {
    cenario('cruzeiro');
    gd.ligar(s, c);
    gd.step(s, c, 1 / 60, true); ap.step(s, c, 1 / 60, true);
    v.ok(!s.guiado.on, 'guiado desligado pelo manche');
    v.ok(!s.ap.ap, 'AP desligado');
    gd.ligar(s, c);
    ap.botao(s, 'AT'); // equivalente a mexer na manete
    voar(1);
    v.ok(!s.guiado.on, 'guiado desligado sem o A/T');
  });

  teste('A/T: em SPD segura a velocidade selecionada numa mudança de 250 para 200 kt', v => {
    cenario('cruzeiro');
    ap.botao(s, 'AP'); ap.botao(s, 'ALT'); ap.botao(s, 'AT');
    s.sel.ias = 200;
    voar(150);
    v.perto(s.ias, 200, 3, 'IAS');
    v.igual(s.ap.atModo, 'SPD', 'modo');
  });

  const varrer = (la, lo, alt) => { Object.assign(s, { lat: la, lon: lo, altitude: alt }); sim.trim(); s.sens.dmedme.tScan = 9; sens.update(s, 1 / 60); return s.sens.dmedme; };

  teste('DME/DME: com uma só estação ao alcance, mostra qual é e o motivo da indisponibilidade', v => {
    cenario('cruzeiro');
    // Procura, mar adentro a partir das estações do litoral, um ponto onde só uma estação é ouvida.
    let D = null;
    busca: for (const st of db.vor) for (const rumo of [60, 90, 120, 150, 180]) for (const d of [90, 110, 130]) {
      const [la, lo] = db.destino(st.lat, st.lon, rumo, d);
      D = varrer(la, lo, 8000);
      if (D.est.length === 1) break busca;
    }
    v.ok(!D.valid, 'indisponível');
    v.igual(D.est.length, 1, 'uma estação ouvida');
    v.ok(D.motivo.includes(`só 1 estação (${D.est[0].id})`), `motivo: ${D.motivo}`);
    v.ok(D.perto.length > 1 && D.perto.some(e => !e.ouvida && e.motivo), 'lista as próximas não ouvidas com o motivo');
  });

  teste('DME/DME: alcance de 160 NM e estações mais próximas dão posição mais precisa', v => {
    cenario('cruzeiro');
    // Alto, sobre o mar, a 150 NM de Rede (litoral de SP): estações ouvidas além das 130 NM de serviço do VOR.
    const rde = db.buscar('RDE'), [la, lo] = db.destino(rde.lat, rde.lon, 150, 150);
    const longe = varrer(la, lo, 37000);
    v.ok(longe.est.some(e => e.dist > 130), 'estação ouvida além de 130 NM');
    v.ok(longe.est.every(e => e.dist <= 161), 'nada além de 160 NM');
    v.ok(longe.perto.some(e => !e.ouvida && /160 NM/.test(e.motivo)), 'as de mais longe aparecem como "além de 160 NM"');
    const anpLonge = longe.valid ? longe.anp : 9;
    const cgo = db.buscar('CGO'), perto = varrer(cgo.lat - 0.3, cgo.lon - 0.2, 20000);
    v.ok(perto.valid, 'perto de São Paulo: válido');
    v.menor(perto.anp, anpLonge, 'mais perto = ANP menor');
    v.menor(perto.anp, 0.4, 'ANP perto das estações');
  });

  teste('Rastro: pontos desde a origem, mais densos na curva que na reta, e recomeça num salto de posição', v => {
    cenario('cruzeiro'); Painel.rastro.limpar(s);
    gd.ligar(s, c);
    voar(60); // reta: ~4 NM a 250 kt (TAS ~ 360 kt) → um ponto a cada 0,5 NM
    const nReta = s.rastro.length;
    v.ok(nReta >= 10 && nReta <= 16, `pontos na reta: ${nReta}`);
    s.sel.hdg = Math.round((s.heading + 180) % 360);
    voar(150); // curva de 180° (~2,5 min a 25° de inclinação): em reta seriam ~2,5 × os pontos acima
    const nCurva = s.rastro.length - nReta;
    v.maior(nCurva, nReta * 3.5, `pontos no trecho com curva: ${nCurva}`);
    // A trajetória desenhada segue a curva: rumos entre pontos variam de forma gradual (nenhum salto > 20°).
    const rumos = s.rastro.slice(nReta - 1).map((p, i, a) => i ? Painel.navdb.distRumo(a[i - 1][0], a[i - 1][1], p[0], p[1]).b : null).filter(x => x != null);
    const maxPasso = Math.max(...rumos.slice(1).map((r, i) => Math.abs(Painel.util.angDiff(rumos[i], r))));
    v.menor(maxPasso, 20, 'variação de rumo entre pontos');
    s.lat += 1; Painel.rastro.registrar(s);
    v.igual(s.rastro.length, 1, 'salto de posição recomeça o rastro');
  });

  // ---------- Pouso guiado ----------
  // Voa até parar na pista; devolve o que aconteceu no toque e o que se viu no caminho.
  function pousoCompleto(dest, maxSeg = 3600) {
    const r = { toque: null, estol: 0, viuLoc: false, viuGs: false, arrem: 0, etapas: new Set() };
    v0: {
      const erro = gd.pousar(s, c, dest);
      if (erro) { r.erro = erro; break v0; }
      r.pista = s.guiado.pouso.rw; r.ils = s.guiado.pouso.ils; r.P = s.guiado.pouso;
      const dt = 1 / 60;
      for (let t = 0; t < maxSeg; t += dt) {
        fms.update(s.fms, s); nav.update(s); gd.step(s, c, dt, false); ap.step(s, c, dt, false);
        const vs = s.vs; sim.step(dt); sim.warnings(); sens.update(s, dt);
        const P = s.guiado.pouso;
        if (s.warn.stall) r.estol++;
        if (s.ap.lat === 'LOC') r.viuLoc = true; if (s.ap.vert === 'GS') r.viuGs = true;
        if (P) { r.etapas.add(P.etapa); r.arrem = P.arrem; }
        if (!r.toque && P && P.etapa === 'CORRIDA') {
          const g = gd.geo(s, P);
          r.toque = { vs, x: g.x, y: g.y * 6076.1, crab: Math.abs(angDiff(s.heading, (P.crsV - s.varMag + 360) % 360)) };
        }
        if (!P && s.guiado.fase === 'SOLO' && s.gs < 2) break;
        if (!s.guiado.on) break;
      }
      const g = gd.geo(s, r.P); r.fim = { x: g.x, y: g.y * 6076.1 };
    }
    return r;
  }

  teste('Pouso guiado com ILS (Guarulhos): intercepta LOC e GS, arredonda, toca suave no eixo e para na pista', v => {
    cenario('cruzeiro'); gd.ligar(s, c);
    const r = pousoCompleto('SBGR');
    v.ok(!r.erro, r.erro || 'pousar aceito');
    v.ok(r.ils, 'pista com ILS escolhida');
    v.ok(r.viuLoc && r.viuGs, 'aproximação pelo LOC e pela GS');
    v.ok(r.toque, 'tocou');
    v.ok(r.toque.vs > -400 && r.toque.vs < 0, `razão no toque ${Math.round(r.toque.vs)} ft/min`);
    v.ok(r.toque.x < -0.05 && r.toque.x > -0.6, `toque ${(-r.toque.x * 6076).toFixed(0)} ft depois da cabeceira`);
    v.menor(Math.abs(r.toque.y), 40, 'no eixo (ft)');
    v.igual(r.estol, 0, 'sem aviso de estol');
    v.igual(s.guiado.fase, 'SOLO', 'parado, de volta à fase SOLO');
    v.ok(r.fim.x > -r.P.comp, 'parou antes do fim da pista');
    v.ok(/pousou em SBGR/.test(s.guiado.msg), s.guiado.msg);
    v.igual(c.flapsCmd, 0, 'flaps recolhidos depois de parar');
  });

  teste('Pouso guiado sem ILS (Goiânia): rampa de 3° calculada pela geometria', v => {
    cenario('brasilia'); gd.ligar(s, c);
    const r = pousoCompleto('SBGO');
    v.ok(!r.ils, 'pista sem ILS');
    v.ok(!r.viuGs, 'sem GS');
    v.ok(r.toque && r.toque.vs > -400, `toque ${r.toque && Math.round(r.toque.vs)} ft/min`);
    v.menor(Math.abs(r.toque.y), 40, 'no eixo (ft)');
    v.igual(r.arrem, 0, 'sem arremeter');
    v.igual(s.guiado.fase, 'SOLO', 'parou');
  });

  teste('Pouso guiado com vento cruzado: pista de proa, sem caranguejo no toque', v => {
    cenario('cruzeiro'); Painel.tempo.aplicar('frente'); gd.ligar(s, c);
    const r = pousoCompleto('SBGR');
    v.maior(r.P.proa, 0, 'vento de proa na pista escolhida');
    v.ok(r.toque && r.toque.vs > -400, 'toque suave');
    v.menor(r.toque.crab, 6, 'nariz quase alinhado com a pista (°)');
    v.menor(Math.abs(r.fim.y), 30, 'parou no eixo (ft)');
  });

  teste('Pouso guiado: final instável abaixo de 1.000 ft arremete e sobe a 3.000 ft sobre a cabeceira', v => {
    cenario('cruzeiro');
    const P = gd.escolherPista(db.apt('SBGR'), s);
    // Na final, a 2,5 NM, na rampa e alinhada, mas 60 kt acima da velocidade de aproximação: instável.
    const crs = P.crsV, [la, lo] = db.destino(P.thr.lat, P.thr.lon, crs + 180, 2.5);
    Object.assign(s, { lat: la, lon: lo, altitude: P.thr.elev + 850, heading: (crs - db.varMag(la, lo) + 360) % 360, ias: gd.vapp() + 60 });
    c.flapsCmd = 30; c.gearDown = true; sim.trim(); s.flaps = 30; s.gearPos = 1;
    nav.update(s); gd.ligar(s, c);
    const r = pousoCompleto('SBGR', 240);
    v.ok(r.etapas.has('ARREMETIDA'), 'arremeteu');
    v.igual(r.toque, null, 'não pousou');
    v.ok(s.guiado.pouso && ['ARREMETIDA', 'NAVEGAR'].includes(s.guiado.pouso.etapa), 'segue para nova tentativa');
    v.perto(s.altInd, Math.ceil((P.thr.elev + 3000) / 100) * 100, 150, 'sobe à altitude da arremetida');
    v.ok(!c.gearDown, 'trem recolhido');
  });

  teste('Pouso guiado: aeroporto desconhecido ou aeronave no solo são recusados', v => {
    cenario('cruzeiro'); gd.ligar(s, c);
    v.ok(/não encontrado/.test(gd.pousar(s, c, 'XXXX')), 'aeroporto inexistente');
    cenario('solo'); gd.ligar(s, c);
    v.ok(/decole/.test(gd.pousar(s, c, 'SBGR')), 'no solo');
  });

  teste('ILS das capitais (AISWEB): na pista certa e sintonizáveis; frequência repetida = a mais próxima', v => {
    const caps = ['SBBE', 'SBBR', 'SBBV', 'SBCF', 'SBCG', 'SBCT', 'SBCY', 'SBEG', 'SBFL', 'SBFZ', 'SBMO', 'SBPA', 'SBPV', 'SBRB', 'SBRF', 'SBSG', 'SBSL', 'SBSV', 'SBVT'];
    for (const a of caps) v.ok(db.ils.some(x => x.apt === a), `${a} tem ILS`);
    for (const x of db.ils) {
      const e = db.distRumo(x.thr.lat, x.thr.lon, x.lat, x.lon);
      v.ok(e.d > 0.5 && e.d < 3, `${x.id}: localizador além da cabeceira oposta (${e.d.toFixed(2)} NM)`);
    }
    // 110,30 é usada em Manaus, Campinas, Porto Alegre…: perto de Manaus, o NAV1 recebe o de Manaus.
    const ieg = db.ils.find(x => x.id === 'IEG'), [la, lo] = db.destino(ieg.thr.lat, ieg.thr.lon, ieg.cursoV + 180, 8);
    cenario('cruzeiro'); Object.assign(s, { lat: la, lon: lo, altitude: 3000 }); s.radios.nav1.a = 110.30; nav.update(s);
    v.igual(s.nav1.id, 'IEG', 'IEG sintonizado');
    v.ok(s.nav1.ils && s.nav1.gsValid, 'LOC e GS válidos a 8 NM');
  });

  teste('Células: andam com o vento de 18.000 ft, enfraquecem no fim da vida e renascem (sintéticas) ou somem (tempo real)', v => {
    const T = Painel.tempo;
    cenario('cruzeiro'); T.aplicar('frente');
    const cel = s.tempo.celulas[0], la0 = cel.lat, lo0 = cel.lon, w = T.vento(18000);
    for (let i = 0; i < 600; i++) T.update(s, 1); // 10 min
    const m = db.distRumo(la0, lo0, cel.lat, cel.lon);
    v.perto(m.d, w.vel / 6, 0.3, 'andou 10 min com o vento (NM)');
    v.perto(Math.abs(angDiff(m.b, (w.dir + 180) % 360)), 0, 2, 'para onde o vento sopra');
    const k = cel.ciclo; k.idade = k.vida + T.K_CEL.fim / 2; T.update(s, 1);
    v.ok(cel.dbz < k.dbz - 8 && cel.r < k.r, 'no fim da vida, enfraquece e encolhe');
    k.idade = k.vida + T.K_CEL.fim; T.update(s, 1);
    v.ok(s.tempo.celulas.includes(cel) && cel.dbz === k.dbz && k.idade < 2, 'sintética: renasce com a força original');
    if (T.REAL) {
      Object.assign(s, { lat: -15.87, lon: -47.92 }); T.aplicar('real');
      const n = s.tempo.celulas.length; T.update(s, 1);
      s.tempo.celulas.forEach(x => { x.ciclo.idade = x.ciclo.vida + T.K_CEL.fim; });
      T.update(s, 1);
      v.ok(n > 0 && s.tempo.celulas.length === 0, 'tempo real: dissipadas, não voltam');
    }
    T.aplicar('calmo');
  });
})();
