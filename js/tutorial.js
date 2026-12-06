// Motor do tutorial: janela flutuante (arrastável), lista de atividades, destaque do alvo de cada passo e avanço
// automático quando a verificação do passo (que lê o estado da simulação) fica verdadeira. Atividades: atividades.js.
(function () {
  const $ = id => document.getElementById(id);
  const box = $('tut'); if (!box) return;
  const LISTA = Painel.atividades.LISTA, s = () => Painel.sim.state;
  const corpo = $('tut-body'), pe = $('tut-foot'), titulo = $('tut-title'), passoLbl = $('tut-step'), btn = $('tut-toggle');
  const KEY = 'tutorial-concluidas';
  const lerFeitas = () => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch (e) { return new Set(); } };
  const marcarFeita = id => { try { const f = lerFeitas(); f.add(id); localStorage.setItem(KEY, JSON.stringify([...f])); } catch (e) { /* armazenamento indisponível (file://): ignora */ } };
  const ctx = { cenario: nome => Painel.ui.aplicarCenario(nome) };
  let atual = null, idx = 0, ok = false, hl = null, tCheck = 0, tAvanco = 0;

  const destacar = e => {
    if (hl) hl.classList.remove('tut-hl');
    hl = e || null;
    if (hl) hl.classList.add('tut-hl');
  };
  const alvoDe = p => !p.alvo ? null : typeof p.alvo === 'function' ? p.alvo() : document.querySelector(p.alvo);
  const irAba = t => { if (t) Painel.ui.abrirAba(t); };

  function menu() {
    atual = null; destacar(null);
    titulo.textContent = 'Tutorial — familiarização'; passoLbl.textContent = '';
    const f = lerFeitas();
    corpo.innerHTML = '<p>Escolha uma atividade. Cada uma prepara a situação, guia você passo a passo e só avança quando você faz a ação no painel (a simulação confere o resultado).</p><div class="tut-list">' +
      LISTA.map(l => `<button class="tut-lesson" data-id="${l.id}"><span>${l.t}</span><small>${f.has(l.id) ? '<span class="ok">✓ concluída</span>' : l.dur}</small></button>`).join('') + '</div>';
    pe.innerHTML = '';
  }
  function iniciar(id) {
    atual = LISTA.find(l => l.id === id); idx = 0;
    const glass = document.body.classList.contains('glass');
    if (atual.cabine === 'analogica' && glass) $('glass-toggle').click();
    atual.setup(ctx, s());
    if (Painel.cdu && Painel.cdu.render) Painel.cdu.render();
    if (Painel.glass) Painel.glass.forcar();
    passo();
  }
  function passo() {
    const p = atual.steps[idx];
    ok = !p.check; tAvanco = 0;
    titulo.textContent = atual.t; passoLbl.textContent = `passo ${idx + 1} de ${atual.steps.length}`;
    irAba(p.tab || atual.tab);
    destacar(alvoDe(p));
    pintar();
  }
  function pintar() {
    const p = atual.steps[idx], ultimo = idx === atual.steps.length - 1;
    corpo.innerHTML = p.texto + (p.check ? (ok ? '<div class="done">✓ Feito!</div>' : '<div class="wait">Aguardando sua ação no painel…</div>') : '');
    pe.innerHTML = `<button id="tut-menu">Atividades</button><button id="tut-prev" ${idx ? '' : 'disabled'}>Voltar</button>` +
      `<button id="tut-next" class="pri" ${ok ? '' : 'disabled'}>${ultimo ? 'Concluir' : 'Próximo'}</button>`;
  }
  function proximo() {
    if (idx < atual.steps.length - 1) { idx++; passo(); }
    else { marcarFeita(atual.id); menu(); }
  }
  // Chamado pelo laço principal: confere a ação do passo 5 vezes por segundo; avança ~0,9 s depois de cumprida.
  function update(dt) {
    if (!atual || box.hidden) return;
    const p = atual.steps[idx];
    if (!p.check) return;
    if (!ok) {
      tCheck += dt; if (tCheck < 0.2) return; tCheck = 0;
      let feito = false;
      try { feito = !!p.check(s()); } catch (e) { feito = false; }
      if (feito) { ok = true; pintar(); }
    } else if ((tAvanco += dt) > 0.9) proximo();
  }

  pe.addEventListener('click', e => {
    const id = e.target.id;
    if (id === 'tut-menu') menu();
    else if (id === 'tut-prev' && idx > 0) { idx--; passo(); }
    else if (id === 'tut-next' && ok) proximo();
  });
  corpo.addEventListener('click', e => { const b = e.target.closest('.tut-lesson'); if (b) iniciar(b.dataset.id); });
  const abrir = on => { box.hidden = !on; btn.setAttribute('aria-pressed', on); if (on) menu(); else { atual = null; destacar(null); } };
  btn.addEventListener('click', () => abrir(box.hidden));
  $('tut-close').addEventListener('click', () => abrir(false));

  // Arrastar a janela pelo cabeçalho.
  $('tut-head').addEventListener('mousedown', e => {
    if (e.target.closest('button')) return;
    const r = box.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
    const mv = ev => Object.assign(box.style, { left: (ev.clientX - ox) + 'px', top: (ev.clientY - oy) + 'px', right: 'auto', bottom: 'auto' });
    const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  });

  Painel.tutorial = { update, iniciar, abrir, get atual() { return atual; }, get passo() { return idx; } };
})();
