// Energia elétrica, versão simples (etapa Operação O5): chave da BATERIA e chave da AVIÔNICA.
// Sem as duas ligadas, a aviônica fica apagada: telas, CDU, rádios, IRS, GPS, AHRS, receptores, CAS, TAWS e piloto
// automático. Os instrumentos de reserva e a bússola (independentes) continuam. Barramentos, geradores e disjuntores
// ficam para a etapa Diagnóstico. Estado em s.energia = { bat, avion }.
(function () {
  const sim = Painel.sim;
  const en = s => s.energia || (s.energia = { bat: true, avion: true });
  sim.state.energia = { bat: true, avion: true };
  const ok = s => { const e = en(s); return !!(e.bat && e.avion); };
  function alternar(s, k) { const e = en(s); e[k] = !e[k]; return e[k]; }
  // Página: apaga as telas e os rádios (classe no <body>) e acende as chaves.
  let els = null;
  function update(s) {
    if (typeof document === 'undefined') return;
    const apagado = !ok(s);
    if (document.body.classList.contains('sem-energia') !== apagado) document.body.classList.toggle('sem-energia', apagado);
    els = els || [...document.querySelectorAll('[data-energia]')];
    const e = en(s);
    for (const b of els) {
      const on = !!e[b.dataset.energia];
      b.classList.toggle('on', on);
      const t = (b.dataset.energia === 'bat' ? 'BATERIA' : 'AVIÔNICA') + (on ? ' ON' : ' OFF');
      if (b.textContent !== t) b.textContent = t;
    }
  }
  if (typeof document !== 'undefined') document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-energia]'); if (b) { alternar(sim.state, b.dataset.energia); update(sim.state); }
  });
  Painel.energia = { ok, alternar, update, en };
})();
