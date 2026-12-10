// Rádios do pedestal: botões duplos de sintonia, tecla de troca (⇄) e escuta no painel de áudio.
// Escreve em state.radios (frequências) e Painel.audio.ouvir (o que se ouve); as janelas mostram o estado.
(function () {
  const s = Painel.sim.state;
  // Faixas e passos: COM 118–136,975 MHz em 25 kHz; NAV 108–117,95 MHz em 50 kHz; ADF 190–1.750 kHz.
  const TIPO = {
    com: { lo: 118, hi: 136, passo: 0.025, casas: 3 },
    nav: { lo: 108, hi: 117, passo: 0.05, casas: 2 },
    adf: { lo: 190, hi: 1750, casas: 0 },
  };
  const tipoDe = k => k.replace(/\d$/, '');
  const fmt = (k, v) => tipoDe(k) === 'adf' ? String(Math.round(v)).padStart(4, '0') : v.toFixed(TIPO[tipoDe(k)].casas);

  // Girar o botão duplo: anel externo = MHz (ADF: dezenas de kHz), centro = kHz (ADF: unidades).
  // Como nos rádios reais, os kHz "dão a volta" sem mudar os MHz.
  function girar(k, interno, dir, grande) {
    const r = s.radios[k], t = TIPO[tipoDe(k)];
    let v = r.s;
    if (tipoDe(k) === 'adf') {
      v = Math.min(t.hi, Math.max(t.lo, v + dir * (interno ? 1 : 10) * (grande ? 10 : 1)));
    } else if (interno) {
      const mhz = Math.floor(v + 1e-6), khz = Math.round((v - mhz) / t.passo);
      const n = Math.round(1 / t.passo);
      v = mhz + ((khz + dir * (grande ? 4 : 1)) % n + n) % n * t.passo;
    } else {
      const mhz = Math.floor(v + 1e-6), frac = v - mhz;
      let m = mhz + dir * (grande ? 5 : 1);
      if (m > t.hi) m = t.lo; if (m < t.lo) m = t.hi;
      v = m + frac;
    }
    r.s = +v.toFixed(3);
  }
  const trocar = k => { const r = s.radios[k]; [r.a, r.s] = [r.s, r.a]; };

  const cards = [...document.querySelectorAll('.radio[data-radio]')];
  cards.forEach(card => {
    const k = card.dataset.radio, knob = card.querySelector('.knob.dual'), xfer = card.querySelector('.xfer');
    const onde = ev => {
      const b = knob.getBoundingClientRect(), dx = ev.clientX - (b.left + b.width / 2), dy = ev.clientY - (b.top + b.height / 2);
      return { interno: Math.hypot(dx, dy) < b.width * 0.28, dir: dx >= 0 ? 1 : -1 };
    };
    knob.addEventListener('click', ev => { const w = onde(ev); girar(k, w.interno, w.dir, ev.shiftKey); });
    knob.addEventListener('wheel', ev => { ev.preventDefault(); girar(k, onde(ev).interno, ev.deltaY < 0 ? 1 : -1, ev.shiftKey); }, { passive: false });
    knob.title = 'Anel externo: MHz · centro: kHz. Clique à direita para aumentar, à esquerda para diminuir (Shift = passo maior) ou use a roda do mouse.';
    xfer.addEventListener('click', () => trocar(k));
    xfer.title = 'Troca a frequência de espera (STBY) com a ativa';
  });

  // Painel de áudio: "puxar" (clicar) liga/desliga a escuta de cada receptor.
  document.querySelectorAll('[data-ouvir]').forEach(vk => {
    const k = vk.dataset.ouvir, knob = vk.querySelector('.knob');
    knob.classList.toggle('on', Painel.audio.ouvir.has(k));
    vk.addEventListener('click', () => {
      const a = Painel.audio.ouvir;
      a.has(k) ? a.delete(k) : a.add(k);
      knob.classList.toggle('on', a.has(k));
    });
  });

  // ---------- Transponder ----------
  // Código octal de 4 dígitos (clique = +1, Shift/roda para baixo = −1) e modos STBY → ALT → TA → TA/RA.
  const MODOS_XP = ['STBY', 'ALT', 'TA', 'TA/RA'];
  const xp = document.getElementById('xpdr');
  const mudarDigito = (i, dir) => {
    const X = s.radios.xpdr, d = X.code.split('').map(Number);
    d[i] = (d[i] + dir + 8) % 8; X.code = d.join('');
  };
  if (xp) {
    xp.querySelectorAll('[data-xd]').forEach(e => {
      e.addEventListener('click', ev => mudarDigito(+e.dataset.xd, ev.shiftKey ? -1 : 1));
      e.addEventListener('wheel', ev => { ev.preventDefault(); mudarDigito(+e.dataset.xd, ev.deltaY < 0 ? 1 : -1); }, { passive: false });
    });
    xp.querySelector('.xp-modo').addEventListener('click', () => {
      const X = s.radios.xpdr; X.mode = MODOS_XP[(MODOS_XP.indexOf(X.mode) + 1) % MODOS_XP.length];
    });
    xp.querySelector('.xp-ident').addEventListener('click', () => { if (s.radios.xpdr.mode !== 'STBY') s.radios.xpdr.ident = 18; });
  }
  const xpDig = xp ? [...xp.querySelectorAll('[data-xd]')] : [], xpModo = xp && xp.querySelector('.xp-modo');
  const xpRply = xp && xp.querySelector('.xp-rply'), xpId = xp && xp.querySelector('.xp-ident');
  let modoHtml = '';
  function updateXpdr() {
    const X = s.radios.xpdr;
    xpDig.forEach((e, i) => { if (e.textContent !== X.code[i]) e.textContent = X.code[i]; });
    const h = MODOS_XP.map(m => m === X.mode ? `<b>${m}</b>` : m).join(' · ');
    if (h !== modoHtml) { xpModo.innerHTML = modoHtml = h; }
    // RPLY: pisca a cada resposta às interrogações dos radares (aqui, ~2 por segundo); aceso direto durante o IDENT.
    const resp = X.mode !== 'STBY' && (X.ident > 0 || (performance.now() / 250 | 0) % 2 === 0);
    xpRply.classList.toggle('g', resp);
    xpId.classList.toggle('on', X.ident > 0);
  }

  // Janelas: refletem o estado (inclusive mudanças feitas pelo CDU ou pelos cenários).
  const wins = cards.map(card => ({ k: card.dataset.radio, w: card.querySelectorAll('.rwin b') }));
  function update() {
    if (xp) updateXpdr();
    for (const { k, w } of wins) {
      const r = s.radios[k], a = fmt(k, r.a), b = fmt(k, r.s);
      if (w[0].textContent !== a) w[0].textContent = a;
      if (w[1].textContent !== b) w[1].textContent = b;
    }
  }

  // ---------- HF (SELCAL), SATCOM e DATALINK: estado das comunicações por dados (cpdlc.js) ----------
  const K = Painel.cpdlc, $ = id => document.getElementById(id);
  const selcal = $('hf-selcal'), satModo = $('sat-modo'), dlMsg = $('dl-msg');
  const cls = (e, c, on) => { if (e && e.classList.contains(c) !== on) e.classList.toggle(c, on); };
  const txt = (e, t) => { if (e && e.textContent !== t) e.textContent = t; };
  function atender() {
    const m = K.atenderSelcal(s); if (!m) return;
    const tip = $('tip'); if (tip) tip.innerHTML = `<b>Controle, por voz:</b> ${m.txt} <i>(${m.pt}; registrado no CDU, tecla ATC → REGISTRO)</i>`;
  }
  function verMensagem() {
    const C = Painel.cdu, a = K.abertas(s);
    if (!C) return;
    C.atcId = a.length ? a[a.length - 1].id : null; C.pagina = a.length || K.estado(s).msgs.length ? 'ATCMSG' : 'ATC'; C.sub = 0; C.render();
  }
  if (K && selcal) {
    selcal.addEventListener('click', atender);
    $('sat-call').addEventListener('click', atender);
    satModo.addEventListener('click', () => { const X = K.estado(s), o = ['AUTO', 'GEO', 'LEO']; X.satRede = o[(o.indexOf(X.satRede) + 1) % 3]; });
    dlMsg.addEventListener('click', verMensagem); $('dl-ver').addEventListener('click', verMensagem);
  }
  let tPisca = 0;
  function updateDados() {
    if (!K || !selcal) return;
    const X = K.estado(s), pisca = (tPisca = (tPisca + 1) % 40) < 20, semEnergia = !!(Painel.energia && !Painel.energia.ok(s));
    cls(selcal, 'a', !!X.selcal && pisca && !semEnergia);
    const rede = X.satRede, m = ['AUTO', 'GEO', 'LEO'].map(r => r === rede ? `<b>${r}</b>` : r).join(' · ');
    if (satModo.innerHTML !== m) satModo.innerHTML = m;
    txt($('sat-rede'), rede);
    cls($('sat-logon'), 'g', K.satOk(s) && !semEnergia);
    cls($('sat-call'), 'on', !!X.selcal && pisca && K.satOk(s));
    const lg = X.logon;
    txt($('dl-atc'), semEnergia ? '' : lg.estado === 'ATIVO' ? lg.centro : lg.estado === 'ENVIADO' ? 'LOGON' : '----');
    txt($('dl-enlace'), X.enlace ? 'ATC · ' + X.enlace : 'SEM ENLACE');
    cls($('dl-adsc'), 'g', X.adsc.ativo && !semEnergia);
    const ab = K.abertas(s).length > 0;
    cls(dlMsg, 'a', ab && (pisca || K.atrasada(s)) && !semEnergia);
    const hf = lg.centro && K.CENTROS[lg.centro] ? K.CENTROS[lg.centro].hf : K.CENTROS[X.centroAqui || 'SBAO'].hf;
    txt($('hf-freq'), semEnergia ? '' : hf.toFixed(3).padStart(6, '0'));
  }

  Painel.radios = { update() { update(); updateDados(); }, girar, trocar, fmt };
})();
