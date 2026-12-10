// Acessibilidade: controles do painel que não são <button> (botões giratórios, chaves, teclas do CDU, punhos de
// fogo…) passam a receber foco pelo Tab, com nome para leitores de tela. Com o foco num controle:
//   Enter/Espaço = clique · setas = girar (↑/→ aumenta, ↓/← diminui; Shift = passo maior).
// Nos botões duplos dos rádios: ←/→ giram o anel externo (MHz) e ↓/↑ o centro (kHz).
// Enquanto um controle está focado, as setas não movem os comandos de voo. Esc devolve o foco ao painel.
(function () {
  const PRESSIONAVEIS = ['[data-ap]', '[data-ouvir]', '[data-corte]', '[data-punho]', '[data-descarga]', '.gear-lever',
    '.master .mw', '.master .mc', '.taws-pnl .tb', '[data-fonte]', '[data-energia]', '[data-cb]', '[data-ecl-sel]', '[data-ecl-i]', '[data-cdu]', '[data-irs]', '[data-ahrs]', '[data-slew]', '.xp-modo', '.xp-ident', '.xfer', '[data-src]',
    '.cdu .keys span', '.cdu .alpha span', '.cdu .lsk span', '#wx-mode .btn'].join(',');
  const GIRATORIOS = '[data-knob], .knob.dual, [data-xd]';
  const TODOS = PRESSIONAVEIS + ',' + GIRATORIOS;
  const nativo = e => /^(BUTTON|INPUT|SELECT|TEXTAREA|A)$/.test(e.tagName);
  const titulo = e => { // nome do controle: texto próprio + título em negrito da dica do contêiner
    const t = e.closest('[data-tip]'), m = t && /<b>(.*?)<\/b>/.exec(t.dataset.tip);
    const b = m ? m[1].replace(/<[^>]+>/g, '') : '', txt = (e.textContent || '').trim();
    if (e.matches('[data-knob]')) return `Ajuste ${b || e.dataset.knob}`;
    if (e.matches('.knob.dual')) return `Sintonia ${b}`.trim();
    if (e.matches('[data-xd]')) return `Transponder, dígito ${+e.dataset.xd + 1}`;
    return txt && b && txt !== b ? `${b}: ${txt}` : txt || b || 'controle';
  };

  function preparar(raiz = document) {
    raiz.querySelectorAll(TODOS).forEach(e => {
      if (nativo(e) || e.dataset.a11y) return;
      e.dataset.a11y = '1';
      e.tabIndex = 0;
      e.setAttribute('role', e.matches(GIRATORIOS) ? 'spinbutton' : 'button');
      if (!e.hasAttribute('aria-label')) e.setAttribute('aria-label', titulo(e));
    });
  }

  // Clique sintético num ponto do elemento (fx, fy de 0 a 1), como se fosse o mouse.
  function clicar(e, fx = 0.5, fy = 0.5, shift = false) {
    const r = e.getBoundingClientRect();
    e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, shiftKey: shift,
      clientX: r.left + r.width * fx, clientY: r.top + r.height * fy }));
  }

  addEventListener('keydown', ev => {
    const e = document.activeElement;
    if (!e || !e.dataset || !e.dataset.a11y || ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const k = ev.key, giro = e.matches(GIRATORIOS);
    let feito = true;
    if (k === 'Escape') e.blur();
    else if (k === 'Enter' || k === ' ') clicar(e, giro && !e.matches('[data-xd]') ? 0.95 : 0.5, 0.5, ev.shiftKey);
    else if (giro && /^Arrow/.test(k)) {
      const mais = k === 'ArrowUp' || k === 'ArrowRight';
      if (e.matches('[data-xd]')) clicar(e, 0.5, 0.5, !mais);
      else if (e.matches('.knob.dual')) { // anel externo nas bordas; centro perto do meio
        const anel = k === 'ArrowLeft' || k === 'ArrowRight';
        clicar(e, anel ? (mais ? 0.97 : 0.03) : (mais ? 0.6 : 0.4), 0.5, ev.shiftKey);
      } else clicar(e, mais ? 0.95 : 0.05, 0.5, ev.shiftKey);
    } else feito = false;
    if (feito) { ev.preventDefault(); ev.stopImmediatePropagation(); }
  }, true);

  // A dica da barra inferior também acompanha o foco do teclado (não só o mouse).
  const tip = document.getElementById('tip');
  document.addEventListener('focusin', ev => { const t = ev.target.closest && ev.target.closest('[data-tip]'); if (t && tip) tip.innerHTML = t.dataset.tip; });

  // Abas como "tablist" para leitores de tela.
  const nav = document.querySelector('header nav');
  if (nav) {
    nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-label', 'Abas do simulador');
    const marcar = () => nav.querySelectorAll('button[data-tab]').forEach(b => {
      b.setAttribute('role', 'tab'); b.setAttribute('aria-controls', 'tab-' + b.dataset.tab);
      b.setAttribute('aria-selected', b.classList.contains('active'));
      const p = document.getElementById('tab-' + b.dataset.tab);
      if (p) { p.setAttribute('role', 'tabpanel'); p.setAttribute('aria-label', b.textContent.trim()); }
    });
    marcar();
    document.addEventListener('painel:aba', () => requestAnimationFrame(marcar));
  }

  preparar();
  Painel.acessibilidade = { preparar, titulo };
})();
