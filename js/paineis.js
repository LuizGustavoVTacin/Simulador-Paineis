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

  // ---------- Lâmpadas de alerta: r = vermelho (alerta), a = âmbar (atenção) ----------
  const LAMPADAS = {
    fogo1: ['r', () => false], fogo2: ['r', () => false], // falhas: fase 4
    estol: ['r', s => s.warn.stall],
    sobrevel: ['r', s => s.warn.overspeed],
    trem: ['r', s => s.warn.gear],
    poleo1: ['a', s => s.eng[0].oilP < 15],
    poleo2: ['a', s => s.eng[1].oilP < 15],
    comb: ['a', s => s.warn.lowFuel],
    ger1: ['a', s => !s.eng[0].running],
    ger2: ['a', s => !s.eng[1].running],
    hid: ['a', s => !s.eng[0].running && !s.eng[1].running],
    altcab: ['a', () => false],
  };
  const lamps = $$('.warn-grid [data-w]').map(e => ({ e, key: e.dataset.w }));
  // Alerta geral: acende quando surge um alerta ainda não reconhecido; clicar reconhece os atuais.
  const reconhecidos = { r: new Set(), a: new Set() };
  let ativos = { r: new Set(), a: new Set() };
  const mw = $('#mw'), mc = $('#mc');
  mw && mw.addEventListener('click', () => { reconhecidos.r = new Set(ativos.r); });
  mc && mc.addEventListener('click', () => { reconhecidos.a = new Set(ativos.a); });

  // ---------- Trem de pouso ----------
  const gls = ['#gl-n', '#gl-e', '#gl-d'].map($), lever = $('#gear-lever');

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
    ['Posição · terreno', s => `${s.lat.toFixed(4)}, ${s.lon.toFixed(4)} · ${nf(s.env.terrain)} ft`],
    ['Trajetória verdadeira · variação', s => `${pad3(s.trk)}° · ${nf(Math.abs(s.varMag), 1)}° ${s.varMag < 0 ? 'W' : 'E'}`],
    ['NAV 1 · NAV 2 (estação, distância)', s => `${rec(s.nav1)} · ${rec(s.nav2)}`],
    ['ADF 1 · ADF 2', s => `${rec(s.adf1)} · ${rec(s.adf2)}`],
    ['FMS (próximo ponto)', s => s.fms && s.fms.out && s.fms.out.valid ? `${s.fms.out.toId} ${nf(s.fms.out.dist, 1)} NM · desvio ${nf(s.fms.out.xtk, 2)} NM` : 'sem rota ativa'],
    ['Flaps · trem', s => `${nf(s.flaps)}° · ${s.gearPos >= 1 ? 'embaixo' : s.gearPos <= 0 ? 'recolhido' : 'em trânsito'}`],
  ];
  const rec = r => !r ? '—' : r.valid || r.dmeValid ? `${r.id} ${r.dist != null ? nf(r.dist, 1) + ' NM' : ''}${r.valid ? '' : ' (só DME)'}` : 'sem sinal';
  const autonomia = h => `${Math.floor(h)} h ${String(Math.floor((h % 1) * 60)).padStart(2, '0')} min`;
  let celulas = [];
  if (tabela) {
    tabela.innerHTML = LINHAS.map(([k]) => `<tr><td>${k}</td><td></td></tr>`).join('');
    celulas = [...tabela.querySelectorAll('td:last-child')];
  }
  let tInstrutor = 0;

  function update(s, dt) {
    janelas.forEach(e => setText(e, FMT[e.dataset.sel](s.sel[e.dataset.sel])));

    const atual = { r: new Set(), a: new Set() };
    lamps.forEach(({ e, key }) => {
      const [cor, cond] = LAMPADAS[key] || ['a', () => false];
      const on = !!cond(s);
      setCls(e, cor, on);
      if (on) atual[cor].add(key);
    });
    ativos = atual;
    for (const c of ['r', 'a']) reconhecidos[c] = new Set([...reconhecidos[c]].filter(k => atual[c].has(k)));
    setCls(mw, 'on', [...atual.r].some(k => !reconhecidos.r.has(k)));
    setCls(mc, 'on', [...atual.a].some(k => !reconhecidos.a.has(k)));

    const p = s.gearPos, baixo = p >= 1, transito = p > 0 && p < 1;
    gls.forEach(g => { setCls(g, 'off', !baixo && !transito); setCls(g, 'red', transito); });
    setCls(lever, 'up', !Painel.sim.controls.gearDown);

    // Marcadores do ILS: fase 2 (s.markers = { o, m, i }).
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
