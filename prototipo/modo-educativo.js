// Modo educativo avançado: barra lateral com fichas detalhadas (conteúdo em conteudo-educativo.js).
// Passar o mouse mostra a ficha; clicar fixa (Esc ou novo clique solta). As fichas relacionadas e o
// índice permitem chegar a conceitos que não têm um instrumento próprio no painel.
(function () {
  const EDU = window.EDU, CATS = window.EDU_CATS;
  const body = document.body;
  const btn = document.getElementById('edu-toggle');
  const out = document.getElementById('edu-body');
  const idx = document.getElementById('edu-index');
  const pinTag = document.getElementById('edu-pin');

  // ---------- Liga cada elemento do painel à sua ficha ----------
  const MAP = [
    ['#asi', 'asi'], ['#adi', 'adi'], ['#alt', 'alt'], ['#ivsi', 'ivsi'], ['#hsi', 'hsi'], ['#rmi', 'rmi'],
    ['#ra', 'ra'], ['#clock', 'relogio'], ['.mkr', 'mkr'], ['#sb-asi, #sb-adi, #sb-alt', 'standby'],
    ['#compass', 'compass'], ['.fgp-sec, .annun', 'piloto-automatico'],
    ['#n1-1, #n1-2, #n2-1, #n2-2', 'turbofan'], ['#egt-1, #egt-2', 'egt'],
    ['#ff-1, #ff-2, #fq-l, #fq-c, #fq-r', 'combustivel'], ['#oilp, #oilt, #oilq', 'oleo'], ['#vib', 'vibracao'],
    ['.master, .warn-grid', 'alertas'], ['.gear', 'trem'], ['#flaps', 'flaps'], ['.cdu', 'fms'],
  ];
  for (const [sel, key] of MAP) document.querySelectorAll(sel).forEach(e => { if (!e.dataset.edu) e.dataset.edu = key; });

  const byText = (sel, textSel, table) => document.querySelectorAll(sel).forEach(e => {
    const t = (e.querySelector(textSel) || e).textContent.trim().toUpperCase();
    for (const prefix in table) if (t.startsWith(prefix)) { e.dataset.edu = table[prefix]; break; }
  });
  byText('.radio', '.rname span', {
    'VHF COM': 'vhfcom', 'VHF NAV': 'vhfnav', 'ADF': 'adf', 'HF': 'hf', 'TRANSPONDER': 'xpdr',
    'PAINEL DE ÁUDIO': 'acp', 'SATCOM': 'satcom', 'DATALINK': 'cpdlc',
  });
  byText('.annun .alamp', null, { 'LOC': 'ils', 'GS': 'ils', 'LNAV': 'pbn' });
  byText('.fgp-sec', '.lab', { 'FMS': 'fms' });
  byText('#tab-instrutor .card', 'h3', { 'CLIMA': 'metar' });

  // ---------- Índice de conceitos ----------
  idx.innerHTML = '<option value="">— Todos os conceitos —</option>' + CATS.map(c =>
    `<optgroup label="${c}">` + Object.keys(EDU).filter(k => EDU[k].cat === c)
      .sort((a, b) => EDU[a].t.localeCompare(EDU[b].t, 'pt'))
      .map(k => `<option value="${k}">${EDU[k].t}</option>`).join('') + '</optgroup>').join('');

  // ---------- Renderização ----------
  const list = a => '<ul>' + a.map(x => `<li>${x}</li>`).join('') + '</ul>';
  function render(k) {
    const d = EDU[k];
    if (!d) return;
    let h = `<span class="cat">${d.cat}</span><h2>${d.t}</h2><p class="lead">${d.resumo}</p>`;
    if (d.sinais) h += '<h3>Sinais, frequências e números</h3><table>' + d.sinais.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('') + '</table>';
    if (d.envia || d.recebe) h += `<h3>Fluxo de dados</h3><div class="flow"><div class="tx"><b>A AERONAVE ENVIA ↑</b>${list(d.envia || ['—'])}</div><div class="rx"><b>A AERONAVE RECEBE ↓</b>${list(d.recebe || ['—'])}</div></div>`;
    if (d.fisica) h += '<h3>O que acontece fisicamente</h3>' + d.fisica.map(p => `<p>${p}</p>`).join('');
    if (d.historia) h += '<h3>História</h3><ul class="timeline">' + d.historia.map(([y, f]) => `<li><span class="yr">${y}</span>${f}</li>`).join('') + '</ul>';
    if (d.limites) h += '<h3>Limitações e erros comuns</h3>' + list(d.limites);
    if (d.rel) h += '<h3>Conceitos relacionados</h3><div class="chips">' + d.rel.filter(r => EDU[r]).map(r => `<button data-k="${r}">${EDU[r].t}</button>`).join('') + '</div>';
    if (d.fontes) h += '<h3>Para aprofundar (fontes públicas)</h3>' + list(d.fontes);
    out.innerHTML = h;
    out.scrollTop = 0;
    idx.value = k;
  }
  function renderBasic(tipHtml) {
    out.innerHTML = `<span class="cat">Explicação básica</span><p class="lead">${tipHtml}</p><p style="color:#888">A ficha detalhada deste item ainda não foi escrita. Use o índice acima para explorar os conceitos disponíveis.</p>`;
    idx.value = '';
  }
  function renderIntro() {
    out.innerHTML = `<h2>Modo educativo avançado</h2>
      <p class="lead">Passe o mouse sobre qualquer instrumento, rádio ou controle para ver o que acontece fisicamente: sinais e frequências, o que a aeronave envia e recebe, história e limitações.</p>
      <ul><li><b>Clique</b> num item para fixar a explicação enquanto lê (Esc ou novo clique solta).</li>
      <li>Use os <b>conceitos relacionados</b> para navegar entre assuntos.</li>
      <li>O <b>índice</b> acima lista todos os conceitos, inclusive os que não têm um instrumento próprio, como FANS 1/A, ATN B1/B2, ADS-C, Inmarsat, Iridium, LPV e RNP AR.</li>
      <li>Dica: no Pedestal, os cards <b>SATCOM</b> e <b>DATALINK</b> levam aos conceitos de enlace de dados.</li></ul>`;
    idx.value = '';
  }

  // ---------- Interação ----------
  let pinned = null, hl = null;
  const highlight = e => { if (hl) hl.classList.remove('edu-hl'); hl = e; if (e) e.classList.add('edu-hl'); };
  const setPin = (key, e) => { pinned = key; pinTag.hidden = !key; if (!key) highlight(null); else highlight(e || null); };

  document.addEventListener('mouseover', ev => {
    if (!body.classList.contains('edu-on') || pinned || ev.target.closest('#edu')) return;
    const e = ev.target.closest('[data-edu]');
    if (e && EDU[e.dataset.edu]) { if (e !== hl) { render(e.dataset.edu); highlight(e); } return; }
    const t = ev.target.closest('[data-tip]');
    if (t) { renderBasic(t.dataset.tip); highlight(null); }
  });

  document.addEventListener('click', ev => {
    if (!body.classList.contains('edu-on')) return;
    const chip = ev.target.closest('#edu .chips button');
    if (chip) { render(chip.dataset.k); setPin(chip.dataset.k); return; }
    if (ev.target.closest('#edu, header, nav')) return;
    const e = ev.target.closest('[data-edu]');
    if (!e || !EDU[e.dataset.edu]) return;
    if (pinned && hl === e) { setPin(null); return; }
    render(e.dataset.edu); setPin(e.dataset.edu, e);
  });

  idx.addEventListener('change', () => { if (idx.value) { render(idx.value); setPin(idx.value); } else { setPin(null); renderIntro(); } });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && pinned) setPin(null); });

  btn.addEventListener('click', () => {
    const on = body.classList.toggle('edu-on');
    btn.setAttribute('aria-pressed', on);
    if (on) renderIntro(); else setPin(null);
  });
})();
