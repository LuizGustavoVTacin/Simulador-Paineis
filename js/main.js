// Montagem do painel: abas, medidas da tela, instrumentos e laço de animação.
(function () {
  const sim = Painel.sim, G = Painel.gauges;

  // Altura real do cabeçalho em --hdr-h: ele quebra em mais linhas em telas estreitas,
  // e as abas usam essa medida para ocupar exatamente o resto da tela, sem rolagem.
  const hdr = document.querySelector('header');
  const setHdr = () => document.documentElement.style.setProperty('--hdr-h', hdr.offsetHeight + 'px');
  setHdr();
  new ResizeObserver(() => { setHdr(); dispatchEvent(new Event('painel:hdr')); }).observe(hdr);

  // ---------- Instrumentos, agrupados por aba (só a aba visível é redesenhada) ----------
  const porAba = {
    principal: [
      G.asi('asi'), G.adi('adi'), G.altimeter('alt'), G.rmi('rmi'), G.hsi('hsi'), G.ivsi('ivsi'),
      G.radAlt('ra'), G.clock('clock'),
      G.asi('sb-asi', { small: true }), G.adi('sb-adi', { std: true }), G.altimeter('sb-alt', { small: true, stby: true }), G.compass('compass'),
    ],
    motores: [
      ...[0, 1].flatMap(i => [G.n1(`n1-${i + 1}`, i), G.egt(`egt-${i + 1}`, i), G.n2(`n2-${i + 1}`, i), G.ff(`ff-${i + 1}`, i)]),
      G.oilP('oilp'), G.oilT('oilt'), G.oilQ('oilq'), G.vib('vib'),
      G.fuel('fq-l', 'l'), G.fuel('fq-c', 'c'), G.fuel('fq-r', 'r'), G.flaps('flaps'),
    ],
  };

  // ---------- Abas ----------
  // Outros módulos podem reagir ao evento "painel:aba" (ex.: pausar desenhos de abas ocultas).
  let abaAtiva = 'principal';
  const botoes = document.querySelectorAll('nav button[data-tab]');
  function abrirAba(nome) {
    abaAtiva = nome;
    botoes.forEach(b => b.classList.toggle('active', b.dataset.tab === nome));
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === 'tab-' + nome));
    document.dispatchEvent(new CustomEvent('painel:aba', { detail: nome }));
    redesenhar(sim.state, 10); // ao trocar de aba, os ponteiros já aparecem no lugar (sem animar desde o zero)
  }
  botoes.forEach(b => b.addEventListener('click', () => abrirAba(b.dataset.tab)));

  // Encaixe na tela: se a aba visível ainda passar da altura da janela (telas baixas, modo educativo estreitando a
  // largura), ela é reduzida proporcionalmente (CSS zoom) até caber, sem barra de rolagem. Recalcula ao trocar de
  // aba, ao mudar o tamanho da janela ou ao ligar/desligar a cabine glass e o modo educativo.
  // Busca binária pelo maior zoom que cabe (entre 50% e 100%): com zoom menor sobra largura e o conteúdo pode se
  // reorganizar (ex.: colunas da Manutenção), então a altura não cai na proporção do zoom.
  const raiz = document.scrollingElement || document.documentElement;
  const cabe = () => raiz.scrollHeight <= raiz.clientHeight && raiz.scrollWidth <= raiz.clientWidth;
  function encaixar() {
    const sec = document.getElementById('tab-' + abaAtiva); if (!sec) return;
    sec.style.zoom = '';
    if (cabe()) return;
    let lo = 0.5, hi = 1;
    for (let i = 0; i < 7; i++) {
      const z = (lo + hi) / 2;
      sec.style.zoom = z.toFixed(3);
      if (cabe()) lo = z; else hi = z;
    }
    sec.style.zoom = lo.toFixed(3);
    // Conferência: perto de uma quebra de linha (cabeçalho, colunas) a medida pode mudar entre uma tentativa e outra.
    for (let z = lo; !cabe() && z > 0.5; ) { z = Math.max(0.5, z - 0.02); sec.style.zoom = z.toFixed(3); }
  }
  let encaixePendente = 0;
  const pedirEncaixe = () => { cancelAnimationFrame(encaixePendente); encaixePendente = requestAnimationFrame(encaixar); };
  addEventListener('resize', pedirEncaixe);
  addEventListener('painel:hdr', pedirEncaixe); // o cabeçalho mudou de altura (quebrou em outra linha)
  document.addEventListener('painel:aba', pedirEncaixe);
  new MutationObserver(pedirEncaixe).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('load', pedirEncaixe);
  // O conteúdo da aba mudou de tamanho depois do encaixe (texto que chegou, colunas que se reorganizaram).
  const obsAba = new ResizeObserver(pedirEncaixe);
  document.querySelectorAll('.tab').forEach(t => obsAba.observe(t));

  // Mapa ao lado (protótipo): o cartão do mapa sai da aba Instrutor e fica numa coluna à esquerda, em qualquer aba.
  const doca = document.getElementById('doca-mapa'), bMapa = document.getElementById('mapa-toggle');
  const cartaoMapa = document.querySelector('.map-card'), casaMapa = cartaoMapa && cartaoMapa.parentNode;
  let mapaAoLado = false;
  function porMapaAoLado(on) {
    if (!doca || !cartaoMapa) return;
    mapaAoLado = on;
    if (on) doca.appendChild(cartaoMapa); else casaMapa.insertBefore(cartaoMapa, casaMapa.firstChild);
    const barra = document.getElementById('barra');
    if (barra) document.body.style.setProperty('--barra-h', barra.offsetHeight + 'px');
    document.body.classList.toggle('mapa-on', on);
    bMapa.setAttribute('aria-pressed', on);
    try { localStorage.setItem('painel.mapaAoLado', on ? '1' : ''); } catch (e) { /* file:// sem armazenamento */ }
  }
  if (bMapa) bMapa.addEventListener('click', () => porMapaAoLado(!mapaAoLado));
  const puxador = document.getElementById('doca-puxador');
  if (puxador) puxador.addEventListener('pointerdown', ev => {
    ev.preventDefault(); document.body.classList.add('mapa-arrasto');
    const mover = e => { document.body.style.setProperty('--mapa-larg', Math.max(300, Math.min(innerWidth - 500, e.clientX)) + 'px'); pedirEncaixe(); };
    const soltar = () => { document.body.classList.remove('mapa-arrasto'); removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar); };
    addEventListener('pointermove', mover); addEventListener('pointerup', soltar);
  });
  try { if (localStorage.getItem('painel.mapaAoLado')) porMapaAoLado(true); } catch (e) { /* idem */ }

  // Explicação do que está sob o mouse, na barra inferior.
  const tip = document.getElementById('tip');
  document.addEventListener('mouseover', e => { const t = e.target.closest('[data-tip]'); if (t) tip.innerHTML = t.dataset.tip; });

  // ---------- Laço de animação ----------
  // A física avança em passos fixos de 1/60 s (resultado igual em qualquer monitor);
  // os instrumentos são redesenhados uma vez por quadro, suavizados pelo tempo real decorrido.
  const DT = 1 / 60;
  const loop = Painel.loop = { pausado: false, escala: 1 };
  let acc = 0, ultimo, tMapa = 1;
  function redesenhar(s, dt) {
    (porAba[abaAtiva] || []).forEach(g => g.update(s, dt));
    Painel.paineis.update(s, dt);
    Painel.energia.update(s);
    Painel.radios.update();
    Painel.cdu.update(dt);
    Painel.abaSensores.update(dt);
    Painel.glass.update(s, dt, abaAtiva);
    Painel.ecl.render(s, dt);
    Painel.manut.render(s, dt); // aba Manutenção
    Painel.casos.render(s, dt); // casos de diagnóstico // lista de verificação eletrônica (aba Motores e sistemas)
    Painel.educativo.update(dt);
    Painel.tutorial.update(dt);
    if (abaAtiva === 'instrutor' || mapaAoLado) { tMapa += dt; if (tMapa > 0.1) { tMapa = 0; Painel.mapa.update(); } }
  }
  function quadro(t) {
    const dtReal = ultimo === undefined ? 0 : Math.min(0.1, (t - ultimo) / 1000);
    ultimo = t;
    if (!loop.pausado) {
      acc += dtReal * loop.escala;
      for (let n = 0; acc >= DT && n < 30; n++) {
        // Navegação a cada passo: o piloto automático segue os receptores mesmo com o tempo acelerado.
        Painel.fms.update(sim.state.fms, sim.state);
        Painel.nav.update(sim.state);
        const manual = Painel.ui.aplicar(DT);
        Painel.guiado.step(sim.state, sim.controls, DT, manual);
        Painel.ap.step(sim.state, sim.controls, DT, manual);
        sim.step(DT);
        sim.warnings();
        Painel.rastro.registrar(sim.state);
        Painel.tempo.update(sim.state, DT);
        Painel.sensores.update(sim.state, DT);
        Painel.fmsNav.update(sim.state, DT); // combustível calculado e sintonia automática
        Painel.fmsSis.update(sim.state); // respostas do datalink
        Painel.cpdlc.update(sim.state, DT); // CPDLC, ADS-C e enlace
        Painel.taws.update(sim.state, DT); // alerta de terreno
        Painel.manut.update(sim.state); // registro de falhas (a cada 0,5 s)
        Painel.trafego.update(sim.state, DT);
        acc -= DT;
      }
      if (acc > DT) acc = 0; // computador lento: descarta o atraso em vez de acumular
    }
    // Pausado ou entre passos: mantém a navegação em dia para os mostradores (ajustes de curso, sintonia).
    Painel.fms.update(sim.state.fms, sim.state);
    Painel.nav.update(sim.state);
    Painel.sensores.indicados(sim.state); // ajustes feitos com a simulação pausada (ex.: QNH)
    Painel.fmsPerf.update(sim.state); // mensagens do FMS
    Painel.audio.update(sim.state);
    if (!loop.pausado) Painel.taws.voz(sim.state, dtReal); // avisos falados do TAWS
    redesenhar(sim.state, dtReal);
    Painel.ui.sincronizar();
    requestAnimationFrame(quadro);
  }

  Painel.ui.aplicarCenario('aproximacao');
  redesenhar(sim.state, 10);
  requestAnimationFrame(quadro);

  Painel.ui = Object.assign(Painel.ui || {}, { abrirAba, encaixar });
})();
