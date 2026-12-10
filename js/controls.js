// Interface de comandos: botões de ajuste (data-knob), teclado, barra de comandos e painel do instrutor.
// Escreve apenas em Painel.sim.controls (comandos de voo) e em state.sel / state.env (ajustes do piloto e do instrutor).
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls;
  const { clamp, mod } = Painel.util;
  const $ = id => document.getElementById(id);

  // ---------- Botões de ajuste ----------
  // passo: clique; grande: com Shift; volta: valor circular (rumos e cursos).
  const KNOBS = {
    hdg: { passo: 1, grande: 10, volta: 360 },
    crs1: { passo: 1, grande: 10, volta: 360 },
    crs2: { passo: 1, grande: 10, volta: 360 },
    ias: { passo: 1, grande: 10, min: 100, max: 340 },
    alt: { passo: 100, grande: 1000, min: 0, max: 45000 },
    vs: { passo: 100, grande: 500, min: -6000, max: 6000 },
    qnh: { passo: 1, grande: 10, min: 950, max: 1050 },
    qnhStby: { passo: 1, grande: 10, min: 950, max: 1050 },
    dh: { passo: 10, grande: 50, min: 0, max: 2500 },
  };
  function girar(chave, dir, grande) {
    const k = KNOBS[chave]; if (!k) return;
    let v = s.sel[chave] + dir * (grande ? k.grande : k.passo);
    if (k.volta) v = mod(v, k.volta);
    else v = clamp(v, k.min, k.max);
    s.sel[chave] = v;
    sim.derived(); // o altímetro responde ao ajuste mesmo com a simulação pausada
  }
  const ladoDireito = (e, ev) => { const b = e.getBoundingClientRect(); return ev.clientX >= b.left + b.width / 2; };
  document.addEventListener('click', ev => {
    const e = ev.target.closest('[data-knob]'); if (!e) return;
    girar(e.dataset.knob, ladoDireito(e, ev) ? 1 : -1, ev.shiftKey);
  });
  document.addEventListener('wheel', ev => {
    const e = ev.target.closest('[data-knob]'); if (!e) return;
    ev.preventDefault();
    girar(e.dataset.knob, ev.deltaY < 0 ? 1 : -1, ev.shiftKey);
  }, { passive: false });
  document.querySelectorAll('[data-knob]').forEach(e => { e.setAttribute('title', 'Direita: aumenta · esquerda: diminui · Shift: passo maior · roda do mouse'); });

  // ---------- Comandos de voo ----------
  const FLAPS = [0, 10, 20, 30];
  // Mexer na manete desliga o autoacelerador (e, com ele, o modo guiado).
  const setThrottle = v => { if (s.ap.at) { s.ap.at = false; s.ap.atModo = ''; s.ap.atTO = false; } c.throttle = clamp(Math.round(v * 100) / 100, 0, 1); };
  const flapStep = dir => {
    const i = FLAPS.findIndex(f => f >= c.flapsCmd);
    c.flapsCmd = FLAPS[clamp((i < 0 ? FLAPS.length - 1 : i) + dir, 0, FLAPS.length - 1)];
  };
  const toggleGear = () => { c.gearDown = !c.gearDown; };
  const compensar = () => { sim.trim(); };
  const pausar = () => { Painel.loop.pausado = !Painel.loop.pausado; };
  const setTempo = x => { Painel.loop.escala = x; };

  // ---------- Teclado ----------
  // (Quando o CDU está com foco, ele recebe as teclas antes — ver cdu.js.)
  // Manche e pedais são "de mola": enquanto a tecla está pressionada o comando vai a ±0,5 (±1 com Shift);
  // ao soltar, volta a zero. No modelo, comando de profundor = razão de arfagem, então soltar mantém a atitude.
  const held = new Set();
  let forte = false, freioTecla = false;
  const ignorar = ev => ev.ctrlKey || ev.altKey || ev.metaKey || /^(INPUT|SELECT|TEXTAREA)$/.test(ev.target.tagName);
  const EIXOS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'z', 'x'];
  addEventListener('keydown', ev => {
    if (ignorar(ev)) return;
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    forte = ev.shiftKey;
    if (EIXOS.includes(k)) { held.add(k); ev.preventDefault(); return; }
    switch (k) {
      case 'PageUp': case '+': case '=': setThrottle(c.throttle + 0.05); break;
      case 'PageDown': case '-': setThrottle(c.throttle - 0.05); break;
      case 'f': flapStep(ev.shiftKey ? -1 : 1); break;
      case 'g': if (!ev.repeat) toggleGear(); break;
      case 'b': freioTecla = true; break;
      case 't': if (!ev.repeat) compensar(); break;
      case 'p': if (!ev.repeat) pausar(); break;
      case 'a': if (!ev.repeat) Painel.ap.botao(s, 'AP'); break;
      case 'o': if (!ev.repeat) Painel.ap.botao(s, 'TOGA'); break;
      case 'm': if (!ev.repeat) Painel.guiado.alternar(s, c); break;
      default: return;
    }
    ev.preventDefault();
  });
  addEventListener('keyup', ev => {
    const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    held.delete(k); forte = ev.shiftKey;
    if (k === 'b') freioTecla = false;
  });
  addEventListener('blur', () => { held.clear(); freioTecla = false; });
  let freioTravado = false;

  // Chamado a cada passo da simulação, antes de sim.step.
  function aplicar(dt) {
    const g = forte ? 1 : 0.5;
    const alvo = {
      elevator: (held.has('ArrowDown') ? g : 0) - (held.has('ArrowUp') ? g : 0),
      aileron: (held.has('ArrowRight') ? g : 0) - (held.has('ArrowLeft') ? g : 0),
      rudder: (held.has('x') ? g : 0) - (held.has('z') ? g : 0),
    };
    for (const eixo in alvo) c[eixo] += clamp(alvo[eixo] - c[eixo], -4 * dt, 4 * dt);
    c.brakes = freioTravado || freioTecla;
    return EIXOS.some(k => held.has(k)); // o piloto está no manche/pedais (desliga o piloto automático)
  }

  // ---------- Barra de comandos ----------
  const thr = $('b-thr'), thrV = $('b-thr-v');
  thr.addEventListener('input', () => setThrottle(thr.value / 100));
  document.querySelectorAll('[data-flap]').forEach(b => b.addEventListener('click', () => { c.flapsCmd = +b.dataset.flap; }));
  $('b-trem').addEventListener('click', toggleGear);
  $('b-freio').addEventListener('click', () => { freioTravado = !freioTravado; });
  $('b-pausa').addEventListener('click', pausar);

  // ---------- Voo guiado: rumo, altitude e velocidade digitados ----------
  const gIn = { hdg: $('g-hdg'), alt: $('g-alt'), ias: $('g-ias') };
  $('b-guiado').addEventListener('click', () => Painel.guiado.alternar(s, c));
  $('b-velauto').addEventListener('click', () => { s.guiado.velAuto = !s.guiado.velAuto; });
  Object.entries(gIn).forEach(([k, e]) => e.addEventListener('change', () => {
    const v = +e.value; if (e.value === '' || !isFinite(v)) return;
    const kn = KNOBS[k];
    s.sel[k] = k === 'hdg' ? mod(Math.round(v), 360) : clamp(Math.round(v / (k === 'alt' ? 100 : 1)) * (k === 'alt' ? 100 : 1), kn.min, kn.max);
    if (k === 'ias') s.guiado.velAuto = false;
    e.blur();
  }));
  Object.values(gIn).forEach(e => e.addEventListener('keydown', ev => { if (ev.key === 'Enter') e.dispatchEvent(new Event('change')); ev.stopPropagation(); }));
  // Pouso: aeroporto (ICAO) + POUSAR; com um pouso em curso, o botão o cancela.
  const gDest = $('g-dest');
  function pousar() {
    if (s.guiado.pouso) { Painel.guiado.cancelarPouso(s, 'pouso cancelado'); return; }
    const erro = Painel.guiado.pousar(s, c, gDest.value);
    if (erro) s.guiado.msg = erro;
    gDest.blur();
  }
  $('b-pousar').addEventListener('click', pousar);
  gDest.addEventListener('keydown', ev => { if (ev.key === 'Enter') pousar(); ev.stopPropagation(); });
  gDest.addEventListener('input', () => { gDest.value = gDest.value.toUpperCase(); });
  const nomesEtapa = { NAVEGAR: 'indo para a final', FINAL: 'na final', ARREDONDAR: 'arredondando', CORRIDA: 'freando', ARREMETIDA: 'arremetendo' };
  const nomesAT = { SPD: 'SPD', 'THR CLB': 'SUBIDA', 'THR DES': 'DESCIDA', 'THR TO': 'DECOLAGEM', IDLE: 'LENTA', RETARD: 'RECOLHIDA' };
  function sincronizarGuiado() {
    const G = s.guiado, a = s.ap;
    for (const k in gIn) {
      const v = k === 'hdg' ? String(Math.round(s.sel.hdg) || 360).padStart(3, '0') : String(Math.round(s.sel[k]));
      if (document.activeElement !== gIn[k] && gIn[k].value !== v) gIn[k].value = v;
    }
    setCls($('b-guiado'), 'on', G.on);
    setCls($('b-velauto'), 'on', G.velAuto);
    let st = '';
    if (G.on) {
      const dAlt = s.sel.alt - s.altInd;
      st = G.fase === 'SOLO' ? (s.sel.alt > s.altInd + 500 ? 'decolando…' : 'no solo: escolha uma altitude acima para decolar')
        : G.fase === 'DECOLAGEM' ? 'decolagem' : `${Math.abs(dAlt) < 100 ? 'nivelado' : dAlt > 0 ? '↑ subindo' : '↓ descendo'} · ${Math.abs(Painel.util.angDiff(s.heading, s.sel.hdg)) < 2 || a.lat !== 'HDG' ? (a.lat === 'HDG' ? 'no rumo' : a.lat) : 'em curva'}`;
      const P = G.pouso;
      if (P) st = `pouso ${P.apt} ${P.rw}${P.ils ? ` (ILS ${P.ils.id})` : ''}: ${nomesEtapa[P.etapa]}${P.x != null && P.x > 0 ? ` · ${P.x.toFixed(1)} NM` : ''}`;
      if (a.atModo) st += ` · A/T ${nomesAT[a.atModo] || a.atModo}`;
    }
    if (G.msg && !G.pouso) st = G.msg + (st ? ' · ' + st : '');
    setCls($('b-pousar'), 'on', !!G.pouso);
    if ($('g-status').textContent !== st) $('g-status').textContent = st;
  }
  document.addEventListener('click', ev => { if (ev.target.closest('.gear-lever')) toggleGear(); });
  // Painel de fogo (as duas cabines): corte de combustível, punho de fogo e descarga do extintor.
  document.addEventListener('click', ev => {
    const e = ev.target.closest('[data-corte],[data-punho],[data-descarga]'); if (!e) return;
    const i = +(e.dataset.corte ?? e.dataset.punho ?? e.dataset.descarga), m = s.motorCtl[i];
    if (e.dataset.corte != null) m.corte = !m.corte;
    else if (e.dataset.punho != null) m.punho = !m.punho;
    else sim.descarregar(i);
  });

  // ---------- Instrutor ----------
  const cen = $('cenarios');
  {
    const grupos = {};
    for (const [k, p] of Object.entries(sim.PRESETS)) (grupos[p.grupo || 'Outros'] = grupos[p.grupo || 'Outros'] || []).push(`<button data-cenario="${k}">${p.nome}</button>`);
    cen.innerHTML = Object.entries(grupos).map(([g, l]) => `<h4>${g}</h4>${l.join('')}`).join('');
  }
  cen.addEventListener('click', ev => { const b = ev.target.closest('[data-cenario]'); if (b) aplicarCenario(b.dataset.cenario); });
  // Montador de cenário: aeroporto, pista e situação (cenarios.js monta, aplica-se como qualquer outro).
  const mcApt = $('mc-apt'), mcRwy = $('mc-rwy'), mcSit = $('mc-sit'), mcMsg = $('mc-msg');
  if (mcApt && Painel.cenarios) {
    const C = Painel.cenarios;
    mcSit.innerHTML = Object.entries(C.SITUACOES).map(([k, t]) => `<option value="${k}">${t}</option>`).join('');
    const pistas = () => {
      const l = C.pistasDe(mcApt.value);
      mcRwy.innerHTML = l.length ? l.map(r => `<option>${r}</option>`).join('') : '<option value="">—</option>';
      const a = l.length && Painel.navdb.buscar(mcApt.value.toUpperCase());
      mcMsg.textContent = l.length ? a.nome : (mcApt.value.length >= 4 ? 'Aeroporto não encontrado na base' : '');
      mcMsg.classList.toggle('erro', !l.length);
    };
    mcApt.addEventListener('input', pistas); pistas();
    $('mc-ok').addEventListener('click', () => {
      const p = C.montar(mcApt.value, mcRwy.value, mcSit.value);
      if (typeof p === 'string') { mcMsg.textContent = p; mcMsg.classList.add('erro'); return; }
      sim.PRESETS._montado = p; aplicarCenario('_montado');
      mcMsg.textContent = p.nome; mcMsg.classList.remove('erro');
    });
  }
  // Cenários salvos (salvos.js): armazenamento local e arquivo .json.
  const sv = Painel.salvos, svLista = $('sv-lista'), svMsg = $('sv-msg');
  const svAviso = (txt, erro) => { svMsg.textContent = txt; svMsg.classList.toggle('erro', !!erro); };
  function svPreencher(sel) {
    const l = sv.listar();
    svLista.innerHTML = l.length ? l.map(x => `<option>${x.nome.replace(/[<&"]/g, ch => ({ '<': '&lt;', '&': '&amp;', '"': '&quot;' })[ch])}</option>`).join('')
      : '<option value="">(nenhum salvo)</option>';
    if (sel) svLista.value = sel;
    $('sv-carregar').disabled = $('sv-apagar').disabled = !l.length;
  }
  function svAplicar(o) {
    freioTravado = false;
    const nome = sv.restaurar(s, c, o);
    if (Painel.cdu && Painel.cdu.render) Painel.cdu.render();
    if (Painel.glass) Painel.glass.forcar();
    return nome;
  }
  $('sv-salvar').addEventListener('click', () => {
    const nome = $('sv-nome').value.trim() || `Cenário ${new Date().toLocaleString('pt-BR')}`;
    const ok = sv.guardar(sv.capturar(s, c, nome));
    svPreencher(nome);
    svAviso(ok ? `“${nome}” salvo neste navegador.` : 'O navegador não permitiu salvar aqui; use “Exportar arquivo”.', !ok);
  });
  $('sv-carregar').addEventListener('click', () => {
    const o = sv.listar().find(x => x.nome === svLista.value); if (!o) return;
    try { svAviso(`“${svAplicar(o)}” carregado.`); } catch (e) { svAviso('Não foi possível carregar: ' + e.message, true); }
  });
  $('sv-apagar').addEventListener('click', () => {
    const nome = svLista.value; if (!nome) return;
    sv.apagar(nome); svPreencher(); svAviso(`“${nome}” apagado.`);
  });
  $('sv-exportar').addEventListener('click', () => {
    const nome = $('sv-nome').value.trim() || 'cenario';
    const url = URL.createObjectURL(new Blob([JSON.stringify(sv.capturar(s, c, nome), null, 1)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url; a.download = nome.replace(/[^\w\-]+/g, '_') + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    svAviso('Arquivo gerado.');
  });
  $('sv-importar').addEventListener('click', () => $('sv-arquivo').click());
  $('sv-arquivo').addEventListener('change', ev => {
    const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try {
        const o = JSON.parse(r.result), nome = svAplicar(o);
        sv.guardar(o); svPreencher(nome);
        svAviso(`“${nome}” importado e carregado.`);
      } catch (e) { svAviso('Arquivo não aceito: ' + (e instanceof SyntaxError ? 'não é JSON válido' : e.message), true); }
    };
    r.readAsText(f);
  });
  svPreencher();

  $('sessao').addEventListener('click', ev => {
    const b = ev.target.closest('button'); if (!b) return;
    if (b.hasAttribute('data-pausa')) pausar(); else setTempo(+b.dataset.tempo);
  });
  document.querySelector('[data-acao="compensar"]').addEventListener('click', compensar);
  const envQnh = $('env-qnh'), envTer = $('env-terrain');
  // Carga e combustível: ZFW real e abastecimento (asas primeiro, o resto no tanque central).
  const cZfw = $('c-zfw'), cComb = $('c-comb'), cInfo = $('c-info'), KS = sim.K;
  cZfw.addEventListener('change', () => { s.zfw = clamp(Math.round(+cZfw.value || KS.ZFW_PADRAO), KS.BOW, KS.MZFW); sim.derived(); });
  cComb.addEventListener('change', () => {
    const cap = KS.CAP_TANQUE, tot = clamp(Math.round(+cComb.value || 0), 0, cap.l + cap.c + cap.r);
    const asa = Math.min(cap.l, tot / 2);
    s.tanks = { l: asa, c: tot - 2 * asa, r: asa }; s.fuelQty = tot; s.gw = s.zfw + tot;
  });
  const milhar = v => Math.round(v).toLocaleString('pt-BR');
  function sincronizarCarga() {
    if (document.activeElement !== cZfw) cZfw.value = s.zfw;
    if (document.activeElement !== cComb) cComb.value = Math.round(s.fuelQty);
    const t = `Peso bruto ${milhar(s.gw)} kg (máx. decolagem ${milhar(KS.MTOW)}, pouso ${milhar(KS.MLW)}, ZFW máx. ${milhar(KS.MZFW)}). ` +
      `Folha de carga para o aluno: ZFW ${milhar(s.zfw)} kg, combustível ${milhar(Math.round(s.fuelQty / 100) * 100)} kg.`;
    if (cInfo.textContent !== t) cInfo.textContent = t;
  }
  envQnh.addEventListener('change', () => { s.env.qnh = clamp(Math.round(+envQnh.value || 1013), 950, 1050); sim.derived(); });

  // Reposicionar a aeronave (mapa ou card "Posicionar por estação"). Se ficar abaixo do terreno, vai para o solo.
  function posicionar(lat, lon, alt, hdg) {
    Object.assign(s, { lat, lon });
    if (sim.ambiente.terreno) s.env.terrain = sim.ambiente.terreno(lat, lon);
    if (alt != null) s.altitude = alt;
    if (hdg != null) s.heading = mod(hdg, 360);
    if (s.altitude < s.env.terrain) s.altitude = s.env.terrain;
    if (s.altitude > s.env.terrain + 50 && s.ias < 120) s.ias = 160;
    const guiado = s.guiado.on;
    Painel.ap.reset(s); // altitude e rumo mudaram de repente: os modos não valem mais
    Painel.guiado.reset(s);
    sim.trim();
    Painel.sensores.reset(s, { tNav: s.sens.irs.tNav }); // sensores "reposicionados" junto (o IRS mantém o tempo em NAV)
    Painel.nav.update(s);
    if (guiado) Painel.guiado.ligar(s, c);
  }
  $('p-ok').addEventListener('click', () => {
    const db = Painel.navdb, id = $('p-id').value.trim().toUpperCase(), st = db.buscar(id), msg = $('p-msg');
    if (!st) { msg.textContent = `"${id}" não consta na base.`; return; }
    const rad = +$('p-rad').value || 0, dist = clamp(+$('p-dist').value || 0, 0, 200);
    // Radial do VOR usa a declinação da estação; para NDB e aeroporto, a variação magnética local.
    const decl = st.tipo === 'VOR' ? st.decl : db.varMag(st.lat, st.lon);
    const [la, lo] = db.destino(st.lat, st.lon, rad + decl, dist);
    posicionar(la, lo, clamp(+$('p-alt').value || 0, 0, 45000), +$('p-hdg').value || 0);
    msg.textContent = `Aeronave na radial ${String(Math.round(rad)).padStart(3, '0')} de ${st.id}, a ${dist} NM.`;
  });

  // Painel do piloto automático: botões de modo, FD, AP e YD.
  document.addEventListener('click', ev => {
    const e = ev.target.closest('[data-ap]'); if (e) Painel.ap.botao(s, e.dataset.ap);
  });

  // Seletores de fonte no HSI (NAV1 → NAV2 → FMS) e no RMI (ADF ↔ VOR), clicando nas janelas.
  document.addEventListener('click', ev => {
    const e = ev.target.closest('[data-src]'); if (!e) return;
    const k = e.dataset.src;
    if (k === 'hsi') { const o = ['NAV1', 'NAV2', 'FMS']; s.sel.hsiSrc = o[(o.indexOf(s.sel.hsiSrc) + 1) % o.length]; }
    else { const i = k === 'rmi1' ? 0 : 1, r = [...s.sel.rmi]; r[i] = r[i] === 'ADF' ? 'VOR' : 'ADF'; s.sel.rmi = r; }
    Painel.nav.update(s);
  });

  // ---------- Tempo ----------
  const tPreset = $('t-preset'), tIn = { isa: $('t-isa'), sd: $('t-sd'), sv: $('t-sv'), ad: $('t-ad'), av: $('t-av') };
  tPreset.innerHTML = Object.entries(Painel.tempo.PRESETS).map(([k, p]) => `<option value="${k}">${p.nome}</option>`).join('');
  const tTraf = $('t-trafego');
  tTraf.innerHTML = Object.entries(Painel.trafego.PRESETS).map(([k, p]) => `<option value="${k}">${p.nome}</option>`).join('');
  tTraf.addEventListener('change', () => Painel.trafego.aplicar(tTraf.value, s));
  tPreset.addEventListener('change', () => { Painel.tempo.aplicar(tPreset.value); sim.derived(); });
  const num = (e, a, b, def = 0) => clamp(Math.round(+e.value || def), a, b);
  Object.values(tIn).forEach(e => e.addEventListener('change', () => {
    const T = s.tempo;
    T.modo = 'manual'; // mexeu nos campos: o tempo passa a ser o digitado, igual em todo lugar
    T.isaDev = num(tIn.isa, -30, 30);
    T.vento.sup = { dir: mod(num(tIn.sd, 0, 360), 360), vel: num(tIn.sv, 0, 80) };
    T.vento.alt = { dir: mod(num(tIn.ad, 0, 360), 360), vel: num(tIn.av, 0, 150) };
    sim.derived();
  }));
  function sincronizarTempo() {
    const T = s.tempo, v = { isa: T.isaDev, sd: T.vento.sup.dir, sv: T.vento.sup.vel, ad: T.vento.alt.dir, av: T.vento.alt.vel };
    for (const k in tIn) if (document.activeElement !== tIn[k] && +tIn[k].value !== v[k]) tIn[k].value = v[k];
    if (tPreset.value !== T.preset) tPreset.value = T.preset;
    if (s.tcas && tTraf.value !== s.tcas.preset) tTraf.value = s.tcas.preset;
    const n = T.celulas.length, modo = { manual: 'Vento e temperatura iguais em todo lugar.', clima: 'Vento e temperatura da região onde a aeronave está (mudam com a posição).', real: 'Vento de superfície, temperatura e QNH do METAR mais próximo; vento em altitude pelo clima da região.' }[T.modo || 'manual'];
    const info = `${modo} ${n ? `${n} células de chuva (veja o mapa e o radar).` : 'Sem células de chuva.'} Isoterma de 0 °C a ${Math.round(Painel.tempo.isoterma0() / 100) * 100} ft.` +
      (T.metar ? ` METAR mais próximo (${T.metar.dist} NM): ${T.metar.texto}` : T.modo === 'real' ? ' Nenhum METAR a menos de 150 NM: vale o clima da região.' : '');
    if ($('t-info').textContent !== info) $('t-info').textContent = info;
  }

  // ---------- Falhas ----------
  const caixa = $('falhas');
  let grupo = '';
  caixa.innerHTML = Painel.sensores.FALHAS.map(f => {
    const h = f.grupo !== grupo ? `<h4>${(grupo = f.grupo)}</h4>` : '';
    return `${h}<label><input type="checkbox" data-falha="${f.k}">${f.nome}</label>`;
  }).join('');
  caixa.addEventListener('change', ev => {
    const e = ev.target.closest('[data-falha]'); if (!e) return;
    if (Painel.casos && Painel.casos.ativo(s)) return; // caso de diagnóstico: falhas ocultas
    if (e.checked) s.falhas[e.dataset.falha] = true; else delete s.falhas[e.dataset.falha];
  });
  $('f-limpar').addEventListener('click', () => { if (!(Painel.casos && Painel.casos.ativo(s))) s.falhas = {}; });
  function sincronizarFalhas() {
    const oculto = !!(Painel.casos && Painel.casos.ativo(s));
    caixa.classList.toggle('oculto', oculto);
    caixa.querySelectorAll('[data-falha]').forEach(e => {
      const on = !oculto && !!s.falhas[e.dataset.falha];
      if (e.disabled !== oculto) e.disabled = oculto;
      if (e.checked !== on) e.checked = on;
      setCls(e.parentNode, 'on', on);
    });
  }

  let falhasCenario = [];
  function aplicarCenario(nome) {
    freioTravado = false;
    const guiado = s.guiado.on, p = sim.PRESETS[nome];
    for (const k of falhasCenario) delete s.falhas[k]; // panes do cenário anterior saem junto com ele
    falhasCenario = Object.keys(p.falhas || {});
    sim.applyPreset(nome);
    Painel.ap.reset(s);
    Painel.nav.update(s);
    Painel.sensores.reset(s, { tNav: sim.PRESETS[nome].solo ? 0 : 2700 });
    Painel.trafego.aplicar(s.tcas ? s.tcas.preset : 'nenhum', s);
    Painel.guiado.reset(s);
    if (Painel.fmsSis) Painel.fmsSis.independente(s, false); // cenário novo: os dois FMS voltam a DUAL
    if (Painel.cpdlc) Painel.cpdlc.reset(s); // conexão com o controle cai; voo e modo do instrutor ficam
    if (Painel.fms) Painel.fms.update(s.fms, s);
    Object.assign(s.falhas, p.falhas || {});
    if (guiado) Painel.guiado.ligar(s, c); // o voo guiado continua ligado no novo cenário
    else if (p.final) p.final(s);          // cenários de operação: piloto automático já engatado
  }

  // ---------- Controle (CPDLC): o instrutor como controlador ----------
  const K = Painel.cpdlc;
  const ATC = {
    SUBIR: ['Subir para (nível)', 'FL370', v => { const a = Painel.fmsPerf.lerAltitude(v); return a ? { alt: a } : null; }],
    DESCER: ['Descer para (nível)', 'FL310', v => { const a = Painel.fmsPerf.lerAltitude(v); return a ? { alt: a } : null; }],
    DIRETO: ['Direto para (fixo)', 'INTOL', v => Painel.navdb.buscar(v) ? { fix: v } : null],
    ROTA: ['Rota da companhia', 'GRGL1', v => (Painel.ROTAS_CIA || {})[v] ? { cia: v } : null],
    OFFSET: ['Offset (E5 / D10)', 'D5', v => { const m = /^([ED])(\d{1,2})$/.exec(v); return m && +m[2] >= 1 && +m[2] <= 20 ? { lado: m[1], nm: +m[2] } : null; }],
    DESVIO: ['Desvio autorizado (E10 / D15)', 'E10', v => { const m = /^([ED])(\d{1,2})$/.exec(v); return m && +m[2] >= 1 ? { lado: m[1], nm: +m[2] } : null; }],
    VEL: ['Manter velocidade (kt)', '250', v => +v >= 100 && +v <= 340 ? { ias: Math.round(+v) } : null],
    SQUAWK: ['Código transponder', '4521', v => /^[0-7]{4}$/.test(v) ? { cod: v } : null],
    CONTATO: ['Chamar por voz (órgão frequência)', 'RECIFE 126.5', v => { const m = /^([A-Z ]+?)\s+(1[1-3]\d[.,]\d{1,3})$/.exec(v); return m ? { orgao: m[1], freq: +m[2].replace(',', '.') } : null; }],
    TEXTO: ['Texto livre', 'EXPECT HIGHER AT INTOL', v => v ? { txt: v.slice(0, 60) } : null],
  };
  const atcTipo = $('atc-tipo'), atcValor = $('atc-valor'), atcAuto = $('atc-auto');
  if (K && atcTipo) {
    atcTipo.innerHTML = Object.entries(ATC).map(([k, [n]]) => `<option value="${k}">${n}</option>`).join('');
    const exemplo = () => { atcValor.placeholder = 'ex.: ' + ATC[atcTipo.value][1]; };
    atcTipo.addEventListener('change', exemplo); exemplo();
    atcAuto.addEventListener('change', () => { K.estado(s).auto = atcAuto.value; });
    const enviarAtc = () => {
      const d = ATC[atcTipo.value][2](atcValor.value.trim().toUpperCase()), m = $('atc-msg');
      m.classList.toggle('erro', !d);
      if (!d) { m.textContent = 'Valor inválido (ex.: ' + ATC[atcTipo.value][1] + ')'; return; }
      K.enviar(s, atcTipo.value, d);
      m.textContent = K.conectado(s) && K.enlace(s) ? 'Enviada por dados: chega em alguns segundos.' : 'Sem conexão de dados: virou chamada de voz (SELCAL).';
      atcValor.value = '';
    };
    $('atc-enviar').addEventListener('click', enviarAtc);
    atcValor.addEventListener('keydown', ev => { if (ev.key === 'Enter') enviarAtc(); });
    $('atc-pend').addEventListener('click', ev => { const b = ev.target.closest('[data-atc]'); if (b) K.decidir(s, +b.dataset.id, b.dataset.atc === 'sim'); });
  }
  const escHtml = t => String(t).replace(/[<&"]/g, ch => ({ '<': '&lt;', '&': '&amp;', '"': '&quot;' })[ch]);
  let atcHtml = '';
  function sincronizarAtc() {
    if (!K || !atcTipo) return;
    const X = K.estado(s), lg = X.logon;
    const est = (lg.estado === 'ATIVO' ? `Aeronave ${X.voo} conectada a ${lg.centro} (${K.CENTROS[lg.centro].nome})` : lg.estado === 'ENVIADO' ? 'Logon a caminho' : lg.estado === 'REJEITADO' ? `Logon para ${lg.centro} sem resposta (centro errado para a região)` : 'Aeronave sem conexão CPDLC') +
      `. Região: ${X.centroAqui || '—'}. Enlace: ${X.enlace || 'nenhum'}.` + (X.adsc.ult ? ` ADS-C: ${X.adsc.n} relatório(s), último ${X.adsc.ult.hora} ${Math.round(X.adsc.ult.alt)} ft${X.adsc.ult.prox ? ', próximo ' + X.adsc.ult.prox : ''}.` : '') +
      (X.selcal ? ' Chamada de voz aguardando o piloto atender.' : '');
    if ($('atc-estado').textContent !== est) $('atc-estado').textContent = est;
    if (document.activeElement !== atcAuto && atcAuto.value !== X.auto) atcAuto.value = X.auto;
    const pend = X.auto === 'MANUAL' ? K.pendentes(s).map(m => `<div class="sv-row"><span>${escHtml(m.txt)}</span><button data-atc="sim" data-id="${m.id}">Aprovar</button><button data-atc="nao" data-id="${m.id}">Negar</button></div>`).join('') : '';
    const log = X.msgs.slice(0, 12).map(m => `<div><span>${m.hora} ${m.dir === 'U' ? '→ avião' : '← piloto'}</span> ${escHtml(m.txt)} <i>${m.via === 'VOZ' ? 'voz' : m.estado.toLowerCase()}${m.cumprida ? ' ✓' : ''}</i></div>`).join('') || '<div class="vazio">sem mensagens</div>';
    if (pend + log !== atcHtml) { atcHtml = pend + log; $('atc-pend').innerHTML = pend; $('atc-log').innerHTML = log; }
  }

  // Mostra na interface o estado atual dos comandos (também quando mudam pelo teclado).
  const setCls = (e, cls, on) => { if (e.classList.contains(cls) !== on) e.classList.toggle(cls, on); };
  function sincronizar() {
    const pct = Math.round(c.throttle * 100);
    if (document.activeElement !== thr && +thr.value !== pct) thr.value = pct;
    const t = pct + '%'; if (thrV.textContent !== t) thrV.textContent = t;
    document.querySelectorAll('[data-flap]').forEach(b => setCls(b, 'on', +b.dataset.flap === c.flapsCmd));
    const trem = c.gearDown ? 'TREM ▼' : 'TREM ▲'; if ($('b-trem').textContent !== trem) $('b-trem').textContent = trem;
    setCls($('b-freio'), 'warn', c.brakes);
    setCls(document.body, 'pausado', Painel.loop.pausado);
    document.querySelectorAll('#sessao [data-tempo]').forEach(b => setCls(b, 'on', +b.dataset.tempo === Painel.loop.escala));
    const sp = document.querySelector('#sessao [data-pausa]'); const tp = Painel.loop.pausado ? 'Continuar' : 'Pausar';
    if (sp.textContent !== tp) sp.textContent = tp;
    if (document.activeElement !== envQnh) envQnh.value = s.env.qnh;
    const ter = Math.round(s.env.terrain) + ' ft'; if (envTer.value !== ter) envTer.value = ter;
    sincronizarGuiado();
    if (document.getElementById('tab-instrutor').classList.contains('active')) { sincronizarTempo(); sincronizarFalhas(); sincronizarCarga(); sincronizarAtc(); }
  }

  Painel.ui = Object.assign(Painel.ui || {}, { aplicar, sincronizar, aplicarCenario, girar, posicionar });
})();
