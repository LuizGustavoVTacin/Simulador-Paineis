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

  // Janelas: refletem o estado (inclusive mudanças feitas pelo CDU ou pelos cenários).
  const wins = cards.map(card => ({ k: card.dataset.radio, w: card.querySelectorAll('.rwin b') }));
  function update() {
    for (const { k, w } of wins) {
      const r = s.radios[k], a = fmt(k, r.a), b = fmt(k, r.s);
      if (w[0].textContent !== a) w[0].textContent = a;
      if (w[1].textContent !== b) w[1].textContent = b;
    }
  }

  Painel.radios = { update, girar, trocar, fmt };
})();
