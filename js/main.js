// Montagem do painel: abas, medidas da tela e (a partir da fase 1) o laço de animação.
(function () {
  // Altura real do cabeçalho em --hdr-h: ele quebra em mais linhas em telas estreitas,
  // e as abas usam essa medida para ocupar exatamente o resto da tela, sem rolagem.
  const hdr = document.querySelector('header');
  const setHdr = () => document.documentElement.style.setProperty('--hdr-h', hdr.offsetHeight + 'px');
  setHdr();
  new ResizeObserver(setHdr).observe(hdr);

  // Troca de abas. Outros módulos podem reagir ao evento "painel:aba" (ex.: pausar desenhos de abas ocultas).
  const botoes = document.querySelectorAll('nav button[data-tab]');
  function abrirAba(nome) {
    botoes.forEach(b => b.classList.toggle('active', b.dataset.tab === nome));
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + nome));
    document.dispatchEvent(new CustomEvent('painel:aba', { detail: nome }));
  }
  botoes.forEach(b => b.addEventListener('click', () => abrirAba(b.dataset.tab)));

  Painel.ui = Object.assign(Painel.ui || {}, { abrirAba });
})();
