// Painéis de cabine que não são mostradores de ponteiro: janelas do painel do piloto automático, lâmpadas de alerta,
// alertas gerais (com reconhecimento), luzes do trem, marcadores e o quadro "Estado da aeronave" do instrutor.
// Como os instrumentos, apenas leem o estado (exceto o reconhecimento dos alertas gerais, que é da interface).
(function () {
  const { mod } = Painel.util;
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const pad3 = v => String(Math.round(mod(v, 360)) || 360).padStart(3, '0');
  const setText = (e, v) => { if (e && e.textContent !== v) e.textContent = v; };
  const setCls = (e, cls, on) => { if (e && e.classList.contains(cls) !== on) e.classList.toggle(cls, on); };

  // ---------- Janelas do painel do piloto automático ----------
  const FMT = {
    crs1: pad3, crs2: pad3, hdg: pad3,
    ias: v => String(Math.round(v)),
    alt: v => String(Math.round(v)),
    vs: v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v)),
  };
  const janelas = $$('.fgp [data-sel]');

  // Botões do painel (luz verde = ativo, branca = armado), chave do FD e anunciador de modos.
  const botoesAp = $$('.fgp [data-ap]').map(e => ({ e, k: e.dataset.ap }));
  const NAVS = ['VOR', 'LOC', 'BC', 'LNAV'];
  function estadoBotao(a, k) {
    switch (k) {
      case 'AP': return a.ap ? 'on' : '';
      case 'YD': return a.yd ? 'on' : '';
      case 'AT': return a.at ? 'on' : '';
      case 'TOGA': return a.ga ? 'on' : '';
      case 'HDG': return a.lat === 'HDG' ? 'on' : '';
      case 'NAV': return a.gsArm || a.vert === 'GS' ? '' : (a.lat === 'VOR' || a.lat === 'LOC') ? 'on' : (a.latArm === 'VOR' || a.latArm === 'LOC') ? 'arm' : '';
      case 'APP': return a.vert === 'GS' ? 'on' : a.gsArm ? 'arm' : '';
      case 'BC': case 'LNAV': return a.lat === k ? 'on' : a.latArm === k ? 'arm' : '';
      case 'ALT': return a.vert === 'ALT' || a.vert === 'ALTS' ? 'on' : '';
      case 'IAS': case 'VS': return a.vert === k ? 'on' : '';
      case 'VNAV': return a.vert === 'VNAV' ? 'on' : a.vnavArm ? 'arm' : '';
    }
    return '';
  }
  const anuncios = $$('.annun [data-an]').map(e => ({ e, k: e.dataset.an }));
  function estadoAnuncio(a, k) {
    if (k === 'AP') return a.ap ? 'g' : a.aviso > 0 ? 'a' : '';
    if (k === 'YD') return a.yd ? 'g' : '';
    if (k === 'AT') return a.at ? 'g' : '';
    if (!a.fd && !a.ap) return '';
    if (k === 'ROL' || k === 'HDG' || NAVS.includes(k)) return a.lat === k ? 'g' : a.latArm === k ? 'w' : '';
    if (k === 'ALT') return a.vert === 'ALT' || a.vert === 'ALTS' ? 'g' : a.altsArm ? 'w' : '';
    if (k === 'VNAV') return a.vert === 'VNAV' ? 'g' : a.vnavArm ? 'w' : '';
    if (k === 'GS') return a.vert === 'GS' ? 'g' : a.gsArm ? 'w' : '';
    return a.vert === k ? 'g' : '';
  }

  // ---------- Lâmpadas de alerta: r = vermelho (alerta), a = âmbar (atenção) ----------
  const LAMPADAS = {
    fogo1: ['r', s => !!s.falhas.fogo1], fogo2: ['r', s => !!s.falhas.fogo2], // falhas do instrutor
    estol: ['r', s => s.warn.stall],
    sobrevel: ['r', s => s.warn.overspeed],
    trem: ['r', s => s.warn.gear],
    poleo1: ['a', s => s.eng[0].oilP < 15],
    poleo2: ['a', s => s.eng[1].oilP < 15],
    comb: ['a', s => s.warn.lowFuel],
    ger1: ['a', s => Painel.energia ? !Painel.energia.calcular(s).ger[0] : !s.eng[0].running],
    ger2: ['a', s => Painel.energia ? !Painel.energia.calcular(s).ger[1] : !s.eng[1].running],
    hid: ['a', s => !s.eng[0].running && !s.eng[1].running],
    altcab: ['a', () => false],
  };
  const lamps = $$('.warn-grid [data-w]').map(e => ({ e, key: e.dataset.w }));
  // Alerta geral (as duas cabines): acende quando surge uma mensagem do CAS (alertas.js) ainda não reconhecida —
  // vermelha acende o MASTER WARNING, âmbar o MASTER CAUTION; clicar reconhece as atuais.
  const reconhecidos = { r: new Set(), a: new Set() };
  let ativos = { r: new Set(), a: new Set() };
  const mws = $$('.master .mw'), mcs = $$('.master .mc');
  document.addEventListener('click', ev => {
    if (ev.target.closest('.master .mw')) reconhecidos.r = new Set(ativos.r);
    if (ev.target.closest('.master .mc')) reconhecidos.a = new Set(ativos.a);
  });
  // TAWS: lâmpadas PULL UP / GPWS e botões TERR INHIB e TESTE (as duas cabines).
  const tawsEls = $$('[data-taws]');
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-taws]'); if (!b) return;
    const s = Painel.sim.state;
    if (b.dataset.taws === 'inib') Painel.taws.inibir(s);
    if (b.dataset.taws === 'teste') Painel.taws.testar(s);
  });
  // Seletores de fonte: ADC 1/2 e AHRS 1/2 (âmbar = lado 2 em uso).
  const fonteEls = $$('[data-fonte]');
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-fonte]'); if (b) Painel.sensores.fonte(Painel.sim.state, b.dataset.fonte);
  });
  // Painel de fogo.
  const punhos = $$('[data-punho]'), descargas = $$('[data-descarga]'), cortes = $$('[data-corte]');

  // ---------- Trem de pouso ----------
  const gls = $$('.gl-n, .gl-e, .gl-d'), levers = $$('.gear-lever');

  // ---------- Quadro do instrutor ----------
  const tabela = $('#estado'), dicaEnv = $('#env-dica');
  const nf = (v, d = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const LINHAS = [
    ['Velocidade indicada / verdadeira', s => `${nf(s.ias)} / ${nf(s.tas)} kt`],
    ['Mach · velocidade no solo', s => `${nf(s.mach, 3)} · ${nf(s.gs)} kt`],
    ['Altitude verdadeira / indicada', s => `${nf(s.altitude)} / ${nf(s.altInd)} ft`],
    ['Altura sobre o terreno', s => `${nf(s.ra)} ft`],
    ['Razão vertical', s => `${nf(s.vs)} ft/min`],
    ['Arfagem · inclinação · rumo', s => `${nf(s.pitch, 1)}° · ${nf(s.roll, 1)}° · ${pad3(s.heading)}°`],
    ['Ângulo de ataque · fator de carga', s => `${nf(s.aoa, 1)}° · ${nf(s.gLoad, 2)} g`],
    ['N1 motor 1 / 2', s => `${nf(s.eng[0].n1, 1)} / ${nf(s.eng[1].n1, 1)} %`],
    ['Combustível E / C / D', s => `${nf(s.tanks.l)} / ${nf(s.tanks.c)} / ${nf(s.tanks.r)} kg`],
    ['Fluxo total · autonomia', s => `${nf(s.fuelFlow)} kg/h · ${s.fuelFlow > 0 ? autonomia(s.fuelQty / s.fuelFlow) : '—'}`],
    ['Vento · temperatura externa', s => `${s.windSpd < 1 ? 'calmo' : `${pad3(s.windDir)}°/${nf(s.windSpd)} kt`} · deriva ${nf(Math.abs(s.drift), 1)}° ${s.drift > 0 ? 'D' : s.drift < 0 ? 'E' : ''} · ${nf(s.sat)} °C (ISA ${s.tempo.isaDev >= 0 ? '+' : ''}${s.tempo.isaDev})`],
    ['Posição do FMS: fonte · erro real · ANP', s => { const F = s.sens.fusao; return `${F.fonte} · ${nf(F.erro, 2)} NM · ${nf(F.anp, 2)} NM${F.unable ? ' (UNABLE RNP)' : ''}`; }],
    ['Posição · terreno', s => `${s.lat.toFixed(4)}, ${s.lon.toFixed(4)} · ${nf(s.env.terrain)} ft`],
    ['Trajetória verdadeira · variação', s => `${pad3(s.trk)}° · ${nf(Math.abs(s.varMag), 1)}° ${s.varMag < 0 ? 'W' : 'E'}`],
    ['NAV 1 · NAV 2 (estação, distância)', s => `${rec(s.nav1)} · ${rec(s.nav2)}`],
    ['ADF 1 · ADF 2', s => `${rec(s.adf1)} · ${rec(s.adf2)}`],
    ['FMS (próximo ponto)', s => s.fms && s.fms.out && s.fms.out.valid ? `${s.fms.out.toId} ${nf(s.fms.out.dist, 1)} NM · desvio ${nf(s.fms.out.xtk, 2)} NM` : 'sem rota ativa'],
    ['Piloto automático · modos', s => modosTexto(s.ap)],
    ['Flaps · trem', s => `${nf(s.flaps)}° · ${s.gearPos >= 1 ? 'embaixo' : s.gearPos <= 0 ? 'recolhido' : 'em trânsito'}`],
  ];
  const rec = r => !r ? '—' : r.valid || r.dmeValid ? `${r.id} ${r.dist != null ? nf(r.dist, 1) + ' NM' : ''}${r.valid ? '' : ' (só DME)'}` : 'sem sinal';
  const NOMES = { ROL: 'ROL', HDG: 'HDG', VOR: 'NAV (VOR)', LOC: 'LOC', BC: 'BC', LNAV: 'LNAV', PIT: 'PIT', ALT: 'ALT', ALTS: 'ALT (capturando)', VS: 'VS', IAS: 'IAS', GS: 'GS', VNAV: 'VNAV' };
  function modosTexto(a) {
    if (!a || (!a.ap && !a.fd)) return 'AP e FD desligados';
    const arm = [a.latArm && NOMES[a.latArm], a.altsArm && 'ALT', a.gsArm && 'GS', a.vnavArm && 'VNAV'].filter(Boolean);
    return `${a.ap ? 'AP' : 'só FD'} · ${NOMES[a.lat] || '—'} / ${a.vert === 'VNAV' ? 'VNAV ' + (a.vnavSub || '') : NOMES[a.vert] || '—'}${arm.length ? ' · armados: ' + arm.join(', ') : ''}`;
  }
  const autonomia = h => `${Math.floor(h)} h ${String(Math.floor((h % 1) * 60)).padStart(2, '0')} min`;
  let celulas = [];
  if (tabela) {
    tabela.innerHTML = LINHAS.map(([k]) => `<tr><td>${k}</td><td></td></tr>`).join('');
    celulas = [...tabela.querySelectorAll('td:last-child')];
  }
  let tInstrutor = 0;

  function update(s, dt) {
    const a = s.ap || {};
    // Na rampa (GS) quem comanda a descida é o ILS: a janela VS fica em branco.
    janelas.forEach(e => setText(e, e.dataset.sel === 'vs' && a.vert === 'GS' ? '' : FMT[e.dataset.sel](s.sel[e.dataset.sel])));
    botoesAp.forEach(({ e, k }) => {
      if (k === 'FD') { setText(e, a.fd ? 'ON' : 'OFF'); setCls(e, 'on', !!a.fd); return; }
      if (k === 'FMSSRC') { // fonte FMS: texto FMS 1/2; âmbar se a fonte estiver em pane
        const S = Painel.fmsSis; if (!S) return;
        setText(e, 'FMS ' + S.sis(s).fonte); setCls(e, 'arm', S.inop(s)); setCls(e, 'on', false); return;
      }
      const st = estadoBotao(a, k);
      setCls(e, 'on', st === 'on'); setCls(e, 'arm', st === 'arm');
    });
    anuncios.forEach(({ e, k }) => {
      const st = estadoAnuncio(a, k);
      setCls(e, 'g', st === 'g'); setCls(e, 'w', st === 'w'); setCls(e, 'a', st === 'a'); setCls(e, 'pisca', st === 'a');
    });

    lamps.forEach(({ e, key }) => {
      const [cor, cond] = LAMPADAS[key] || ['a', () => false];
      setCls(e, cor, !!cond(s));
    });
    const atual = { r: new Set(), a: new Set() };
    Painel.alertas.lista(s).forEach(m => { if (m.nivel !== 'a') atual[m.nivel === 'w' ? 'r' : 'a'].add(m.id); });
    ativos = atual;
    for (const c of ['r', 'a']) reconhecidos[c] = new Set([...reconhecidos[c]].filter(k => atual[c].has(k)));
    const mwOn = [...atual.r].some(k => !reconhecidos.r.has(k)), mcOn = [...atual.a].some(k => !reconhecidos.a.has(k));
    mws.forEach(e => setCls(e, 'on', mwOn)); mcs.forEach(e => setCls(e, 'on', mcOn));
    fonteEls.forEach(e => {
      const k = e.dataset.fonte, n = s.sel[k] === 2 ? 2 : 1;
      if (e.textContent !== k.toUpperCase() + ' ' + n) e.textContent = k.toUpperCase() + ' ' + n;
      setCls(e, 'on', n === 2);
    });
    const T = s.taws || {};
    tawsEls.forEach(e => {
      const k = e.dataset.taws;
      setCls(e, 'on', k === 'pu' ? T.nivel === 'w' : k === 'gp' ? T.nivel === 'c' : k === 'inib' ? !!T.inib : T.teste > 0);
    });
    punhos.forEach(e => { const i = +e.dataset.punho; setCls(e, 'fogo', !!s.falhas['fogo' + (i + 1)]); setCls(e, 'puxado', s.motorCtl[i].punho); });
    descargas.forEach(e => { const m = s.motorCtl[+e.dataset.descarga]; setCls(e, 'armado', m.punho && m.garrafa); setCls(e, 'vazio', !m.garrafa); });
    cortes.forEach(e => setCls(e, 'on', s.motorCtl[+e.dataset.corte].corte));

    const p = s.gearPos, baixo = p >= 1, transito = p > 0 && p < 1;
    gls.forEach(g => { setCls(g, 'off', !baixo && !transito); setCls(g, 'red', transito); });
    levers.forEach(l => setCls(l, 'up', !Painel.sim.controls.gearDown));

    // Marcadores do ILS (s.markers = { o, m, i }).
    const mk = s.markers || {};
    setCls($('#mk-o'), 'lit', !!mk.o); setCls($('#mk-m'), 'lit', !!mk.m); setCls($('#mk-i'), 'lit', !!mk.i);

    // Instrutor: só quando a aba está visível, 4 vezes por segundo.
    tInstrutor += dt;
    if (tabela && tInstrutor > 0.25 && tabela.offsetParent) {
      tInstrutor = 0;
      LINHAS.forEach(([, f], i) => setText(celulas[i], f(s)));
      const err = (s.sel.qnh - s.env.qnh) * 27;
      setText(dicaEnv, Math.abs(err) < 1 ? 'O altímetro principal está ajustado no QNH real: indica a altitude verdadeira.'
        : `Altímetro principal ajustado em ${s.sel.qnh} hPa (real: ${s.env.qnh}): indica ${nf(Math.abs(err))} ft ${err > 0 ? 'ACIMA' : 'ABAIXO'} da altitude verdadeira.`);
    }
  }

  Painel.paineis = { update };
})();
