// Sistema elétrico (etapas Operação O5 e Diagnóstico D1): fontes, barramentos, disjuntores e a alimentação de cada
// componente da aviônica (LRU). Arquitetura genérica e fictícia (regra 1), no nível de operação e manutenção:
//
//   GER 1 ──► BARRA CA 1 ──► RETIF. 1 ──► BARRA CC 1 ──┐
//               │ (ligação automática: um gerador     │  ├─► BARRA ESSENCIAL ◄── BATERIA
//   GER 2 ──► BARRA CA 2 ──► RETIF. 2 ──► BARRA CC 2 ──┘       (a bateria só segura a essencial)
//
// - Um gerador alimenta as duas barras CA; um retificador alimenta as duas barras CC (ligações automáticas).
// - A chave BATERIA é a mestra; a chave AVIÔNICA liga o relé que leva energia aos componentes da aviônica.
// - Cada componente está numa barra e tem o seu disjuntor (s.elet.cb[id] === false = aberto/disparado).
// - Falhas (s.falhas): ger1/ger2, tru1/tru2, barraCa1/2, barraCc1/2, barraEss, e cb<ID> (disjuntor disparado).
// Estado: s.energia = { bat, avion } (chaves), s.elet = { ger: [sw1, sw2], cb: {} } e o resultado em s.elet.ok.
(function () {
  const sim = Painel.sim;

  // Componentes da aviônica: barra de alimentação e nome. "TELAS" representa as telas, o CDU e os rádios.
  const LRU = {
    TELAS: ['ESS', 'Telas, CDU e painéis dos rádios'],
    AHRS1: ['ESS', 'AHRS 1'], ADC1: ['ESS', 'ADC 1'], NAV1: ['ESS', 'Receptor NAV 1'], FMS1: ['ESS', 'FMS 1'],
    IRS: ['CC1', 'IRS'], GPS: ['CC1', 'GPS'], TAWS: ['CC1', 'TAWS'], ADF: ['CC1', 'Receptores ADF'], FGC: ['CC1', 'Computador do piloto automático (FGC)'],
    AHRS2: ['CC2', 'AHRS 2'], ADC2: ['CC2', 'ADC 2'], NAV2: ['CC2', 'Receptor NAV 2'], FMS2: ['CC2', 'FMS 2'],
    XPDR: ['CC2', 'Transponder e TCAS'], DATALINK: ['CC2', 'Datalink da companhia'],
  };
  const BARRAS = { ESS: 'BARRA ESSENCIAL', CC1: 'BARRA CC 1', CC2: 'BARRA CC 2' };

  const en = s => s.energia || (s.energia = { bat: true, avion: true });
  const el = s => s.elet || (s.elet = { ger: [true, true], cb: {}, ok: null });
  sim.state.energia = { bat: true, avion: true };
  sim.state.elet = { ger: [true, true], cb: {}, ok: null };

  // Calcula fontes e barras (barato: chamado sob demanda e guardado por passo).
  function calcular(s) {
    const E = en(s), L = el(s), f = s.falhas || {};
    const bat = !!E.bat;
    const ger = [0, 1].map(i => bat && L.ger[i] !== false && !!(s.eng && s.eng[i] && s.eng[i].running) && !f['ger' + (i + 1)]);
    const ca = [0, 1].map(i => !f['barraCa' + (i + 1)] && (ger[0] || ger[1]));
    const tru = [0, 1].map(i => ca[i] && !f['tru' + (i + 1)]);
    const cc = [0, 1].map(i => !f['barraCc' + (i + 1)] && (tru[0] || tru[1]));
    const ess = !f.barraEss && bat && (cc[0] || cc[1] || bat);
    const soBateria = ess && !cc[0] && !cc[1];
    return { bat, ger, ca, tru, cc, ess, soBateria, rele: bat && !!E.avion, barra: { ESS: ess, CC1: cc[0], CC2: cc[1] } };
  }
  const estado = s => calcular(s);
  // O componente recebe energia? (barra viva + relé da aviônica + disjuntor fechado)
  function alimentado(s, id) {
    const R = calcular(s), d = LRU[id]; if (!d) return true;
    return R.rele && R.barra[d[0]] && el(s).cb[id] !== false && !(s.falhas && s.falhas['cb' + id]);
  }
  const ok = s => alimentado(s, 'TELAS'); // telas acesas (compatível com a versão simples)
  function alternar(s, k) { const e = en(s); e[k] = !e[k]; return e[k]; }
  function gerador(s, i) { const L = el(s); L.ger[i] = L.ger[i] === false; return L.ger[i]; }
  // Disjuntor: puxar (abrir) ou rearmar. Um disjuntor disparado por falha (cb<ID>) só rearma depois que a falha sai.
  function disjuntor(s, id, fechado) { const L = el(s); L.cb[id] = fechado == null ? L.cb[id] === false : !!fechado; return L.cb[id] !== false; }
  const disjuntorFechado = (s, id) => el(s).cb[id] !== false && !(s.falhas && s.falhas['cb' + id]);

  // Página: apaga as telas e os rádios (classe no <body>) e acende as chaves.
  let els = null;
  const NOMES = { bat: 'BATERIA', avion: 'AVIÔNICA', ger1: 'GER 1', ger2: 'GER 2' };
  function update(s) {
    if (typeof document === 'undefined') return;
    const apagado = !ok(s);
    if (document.body.classList.contains('sem-energia') !== apagado) document.body.classList.toggle('sem-energia', apagado);
    els = els || [...document.querySelectorAll('[data-energia]')];
    const e = en(s), L = el(s);
    for (const b of els) {
      const k = b.dataset.energia, on = k.startsWith('ger') ? L.ger[+k[3] - 1] !== false : !!e[k];
      b.classList.toggle('on', on);
      const t = NOMES[k] + (on ? ' ON' : ' OFF');
      if (b.textContent !== t) b.textContent = t;
    }
  }
  if (typeof document !== 'undefined') document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-energia]'); if (!b) return;
    const k = b.dataset.energia;
    if (k.startsWith('ger')) gerador(sim.state, +k[3] - 1); else alternar(sim.state, k);
    update(sim.state);
  });
  Painel.energia = { LRU, BARRAS, ok, alternar, gerador, disjuntor, disjuntorFechado, alimentado, estado, calcular, update, en, el };
})();
