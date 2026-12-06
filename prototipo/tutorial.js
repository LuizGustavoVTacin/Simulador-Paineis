// Modo Tutorial: atividades guiadas de familiarização.
// Também torna interativos, no protótipo, os rádios VHF (knob duplo + tecla ⇄) e o CDU do FMS (RTE/LEGS).
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // ======================= Rádios VHF interativos =======================
  // Knob duplo: anel externo = MHz, centro = kHz. Clique na metade direita aumenta, esquerda diminui; a roda do mouse também funciona.
  const radioCard = name => [...document.querySelectorAll('.radio')].find(r => (r.querySelector('.rname span') || {}).textContent === name);
  function makeTunable(card, kind) {
    if (!card) return;
    const [act, stby] = card.querySelectorAll('.rwin b'), knob = card.querySelector('.knob.dual'), xfer = card.querySelector('.xfer');
    if (!act || !stby || !knob || !xfer) return;
    const cfg = kind === 'COM' ? { lo: 118, hi: 136, step: 25, mod: 1000, dig: 3 } : { lo: 108, hi: 117, step: 5, mod: 100, dig: 2 };
    const turn = (inner, dir) => {
      let [m, k] = stby.textContent.split('.').map(Number);
      if (inner) k = ((k + dir * cfg.step) % cfg.mod + cfg.mod) % cfg.mod;          // kHz não “vira” os MHz, como nos rádios reais
      else m = m + dir > cfg.hi ? cfg.lo : m + dir < cfg.lo ? cfg.hi : m + dir;
      stby.textContent = m + '.' + String(k).padStart(cfg.dig, '0');
    };
    const where = ev => {
      const b = knob.getBoundingClientRect(), dx = ev.clientX - (b.left + b.width / 2), dy = ev.clientY - (b.top + b.height / 2);
      return { inner: Math.hypot(dx, dy) < b.width * 0.28, right: dx >= 0 };
    };
    knob.addEventListener('click', ev => { const w = where(ev); turn(w.inner, w.right ? 1 : -1); });
    knob.addEventListener('wheel', ev => { ev.preventDefault(); turn(where(ev).inner, ev.deltaY < 0 ? 1 : -1); }, { passive: false });
    xfer.addEventListener('click', () => { const a = act.textContent; act.textContent = stby.textContent; stby.textContent = a; });
    knob.title = 'Anel externo: MHz · centro: kHz. Clique à direita para aumentar, à esquerda para diminuir (ou use a roda do mouse).';
  }
  makeTunable(radioCard('VHF COM 1'), 'COM'); makeTunable(radioCard('VHF COM 2'), 'COM');
  makeTunable(radioCard('VHF NAV 1'), 'NAV'); makeTunable(radioCard('VHF NAV 2'), 'NAV');
  const com1 = () => { const b = radioCard('VHF COM 1').querySelectorAll('.rwin b'); return { act: b[0].textContent, stby: b[1].textContent }; };

  // ======================= CDU do FMS interativo =======================
  const cdu = document.querySelector('.cdu');
  const screen = cdu.querySelector('.screen');
  const progHtml = screen.innerHTML;
  const [lskL, lskR] = cdu.querySelectorAll('.lsk');
  const keyEl = name => [...cdu.querySelectorAll('.keys span')].find(k => k.textContent.trim() === name);
  const F = { page: 'PROG', scratch: '', msg: '', orig: '', dest: '', legs: [], mod: false, active: false, backup: null };
  const W = 24, lr = (l, r) => l + ' '.repeat(Math.max(1, W - l.length - r.length)) + r;
  const center = t => ' '.repeat(Math.max(0, (W - 3 - t.length) >> 1)) + t;
  const L = (t, cls) => cls ? `<span class="${cls}">${esc(t)}</span>` : esc(t);
  const scratchLine = () => F.msg ? L(F.msg, 'm') : esc(F.scratch);

  function render() {
    let lines;
    if (F.page === 'PROG') { screen.innerHTML = progHtml; return; }
    if (F.page === 'RTE') {
      const t = 'ROTA 1' + (F.mod ? ' MOD' : F.active ? ' ATIVA' : '');
      const leg = i => F.legs[i] ? L(lr(' DCT', F.legs[i] + ' ')) : L(lr(' -----', '----- '));
      lines = [L(center(t).padEnd(W - 3) + '1/1', 'c'), L(lr(' ORIGEM', 'DESTINO '), 's'), L(lr(' ' + (F.orig || '□□□□'), (F.dest || '□□□□') + ' ')),
        L(' VOO', 's'), ' --------', L(lr(' VIA', 'PARA '), 's'), leg(0), L(lr(' VIA', 'PARA '), 's'), F.legs[0] ? leg(1) : '', '',
        F.mod ? L('<CANCELAR', 'c') : F.active ? L(lr('', 'LEGS>'), 'c') : '', '-'.repeat(W), scratchLine()];
    } else if (F.page === 'LEGS') {
      const pts = F.active ? [F.orig, ...F.legs, F.dest] : [];
      lines = [L(center('LEGS ROTA 1').padEnd(W - 3) + '1/1', 'c')];
      if (!pts.length) lines.push('', L(' SEM ROTA ATIVA', 's'), L(' crie em RTE e use EXEC', 's'));
      pts.slice(0, 5).forEach((p, i) => { lines.push(L(i ? ' DCT' : ' ORIGEM', 's'), L(' ' + p, i === 1 ? 'm' : null)); });
      while (lines.length < 11) lines.push('');
      lines.push('-'.repeat(W), scratchLine());
    } else {
      lines = [L(center(F.page), 'c'), '', L(' PÁGINA NÃO SIMULADA', 's'), L(' NESTE PROTÓTIPO', 's'), '', '', '', '', '', '', '', '-'.repeat(W), scratchLine()];
    }
    screen.innerHTML = lines.join('\n');
    keyEl('EXEC').classList.toggle('lit', F.mod);
  }
  const startMod = () => { if (!F.mod) { F.backup = JSON.stringify({ orig: F.orig, dest: F.dest, legs: F.legs }); F.mod = true; } };
  const invalid = () => { F.msg = 'ENTRADA INVÁLIDA'; };
  function lsk(side, n) {
    if (F.page === 'RTE') {
      const sp = F.scratch;
      if (side === 'L' && n === 5 && F.mod) { Object.assign(F, JSON.parse(F.backup), { mod: false }); }
      else if (side === 'R' && n === 5 && F.active && !F.mod) F.page = 'LEGS';
      else if (!sp) return;
      else if (n === 1) { if (!/^[A-Z]{4}$/.test(sp)) invalid(); else { startMod(); F[side === 'L' ? 'orig' : 'dest'] = sp; F.scratch = ''; } }
      else if (side === 'R' && (n === 3 || n === 4)) {
        if (!/^[A-Z0-9]{2,5}$/.test(sp) || (n === 4 && !F.legs[0])) invalid();
        else { startMod(); F.legs[n - 3] = sp; F.scratch = ''; }
      } else invalid();
    } else if (F.page === 'LEGS' && side === 'R' && n === 5) F.page = 'RTE';
    render();
  }
  lskL.querySelectorAll('span').forEach((s, i) => s.addEventListener('click', () => lsk('L', i + 1)));
  lskR.querySelectorAll('span').forEach((s, i) => s.addEventListener('click', () => lsk('R', i + 1)));
  cdu.querySelectorAll('.keys span').forEach(k => k.addEventListener('click', () => {
    const n = k.textContent.trim();
    if (n === 'CLR') { if (F.msg) F.msg = ''; else F.scratch = F.scratch.slice(0, -1); }
    else if (n === 'EXEC') { if (F.mod) { F.mod = false; F.active = true; F.backup = null; } }
    else if (n === 'PREV' || n === 'NEXT') { /* uma página por função no protótipo */ }
    else F.page = n;
    render();
  }));
  cdu.querySelectorAll('.alpha span').forEach(k => k.addEventListener('click', () => {
    const c = k.textContent.trim();
    if (!c || c === '±') return;
    F.msg = ''; if (F.scratch.length < 12) F.scratch += c; render();
  }));
  window.CDU = F;
  const resetCDU = () => { Object.assign(F, { page: 'PROG', scratch: '', msg: '', orig: '', dest: '', legs: [], mod: false, active: false, backup: null }); render(); };

  // ======================= Atividades =======================
  const q = s => document.querySelector(s);
  const LESSONS = [
    {
      id: 'vhf', t: 'Setando a primeira frequência VHF', dur: '≈ 3 min', tab: 'pedestal',
      setup() { const b = radioCard('VHF COM 1').querySelectorAll('.rwin b'); b[0].textContent = '121.500'; b[1].textContent = '118.700'; },
      steps: [
        { target: () => radioCard('VHF COM 1'), text: 'Este é o rádio <b>VHF COM 1</b>, usado para falar com o controle de tráfego aéreo. Nesta atividade você vai sintonizar <b>119.750 MHz</b> — por exemplo, a frequência de uma torre.' },
        { target: () => radioCard('VHF COM 1').querySelector('.rwin'), text: 'A janela <b style="color:#ffb12b">ATIVA</b> (laranja) é a frequência em uso agora. A janela <b>STBY</b> (branca, ao lado) é a de espera: você prepara a próxima frequência nela <b>sem perder</b> a comunicação atual.' },
        { target: () => radioCard('VHF COM 1').querySelector('.knob.dual'), text: 'Use o <b>knob duplo</b>. O <b>anel externo</b> muda os MHz (antes do ponto). Clique na metade <b>direita</b> do anel para aumentar, na <b>esquerda</b> para diminuir — ou use a roda do mouse. Deixe o STBY em <kbd>119.xxx</kbd>.', check: () => com1().stby.startsWith('119.') },
        { target: () => radioCard('VHF COM 1').querySelector('.knob.dual'), text: 'Agora o <b>centro</b> do knob muda os kHz em passos de 25 kHz. Clique no centro (direita/esquerda) até o STBY mostrar <kbd>119.750</kbd>.', check: () => com1().stby === '119.750' },
        { target: () => radioCard('VHF COM 1').querySelector('.xfer'), text: 'Aperte a tecla <kbd>⇄</kbd> para trocar: 119.750 vira a frequência <b>ATIVA</b> e a anterior fica guardada em STBY — útil se precisar voltar.', check: () => com1().act === '119.750' },
        { target: () => radioCard('VHF COM 1'), text: '<b>Pronto! Você sintonizou sua primeira frequência.</b><br>Resumo: prepare em STBY, confira, e só então troque. Assim você nunca fica “sem rádio” enquanto gira o knob.<br><br>Quer saber mais? Ligue o <b>Modo educativo avançado</b> e passe o mouse no rádio: faixa de 118–137 MHz, modulação AM, alcance por linha de visada.' },
      ],
    },
    {
      id: 'fpl', t: 'Criando o primeiro plano de voo', dur: '≈ 6 min', tab: 'pedestal', setup: resetCDU,
      steps: [
        { target: () => cdu, text: 'Este é o <b>CDU</b>, o teclado e a tela do computador de gerenciamento de voo (FMS). Você vai criar a rota <b>SBGR → VRD → SBRJ</b>.<br>Partes: a tela; as <b>teclas laterais</b> (LSK) ao lado de cada linha; as teclas de página (RTE, LEGS…); o teclado; e a tecla <b>EXEC</b>.' },
        { target: () => keyEl('RTE'), text: 'Pressione <kbd>RTE</kbd> para abrir a página de rota.', check: () => F.page === 'RTE' },
        { target: () => q('.cdu .alpha'), text: 'Digite o código do aeroporto de origem: <kbd>S</kbd> <kbd>B</kbd> <kbd>G</kbd> <kbd>R</kbd>. As letras aparecem na última linha da tela — o <b>bloco de rascunho</b> (scratchpad). Errou? <kbd>CLR</kbd> apaga.', check: () => F.scratch === 'SBGR' || F.orig === 'SBGR' },
        { target: () => lskL.querySelectorAll('span')[0], text: 'Agora pressione a <b>1ª tecla lateral da esquerda</b>, ao lado de ORIGEM. O que está no rascunho “desce” para aquela linha.', check: () => F.orig === 'SBGR' },
        { target: () => lskR.querySelectorAll('span')[0], text: 'Faça o mesmo para o destino: digite <kbd>SBRJ</kbd> e pressione a <b>1ª tecla lateral da direita</b> (DESTINO).', check: () => F.dest === 'SBRJ' },
        { target: () => lskR.querySelectorAll('span')[2], text: 'Adicione um ponto no caminho: digite <kbd>VRD</kbd> (a estação VOR da região) e pressione a <b>3ª tecla lateral da direita</b> (PARA). O trecho até ele será direto (DCT).', check: () => F.legs.includes('VRD') },
        { target: () => keyEl('EXEC'), text: 'Repare: o título mudou para <b>ROTA 1 MOD</b> e a tecla EXEC acendeu. Nada foi ativado ainda — o FMS espera sua confirmação, para evitar mudanças acidentais. Pressione <kbd>EXEC</kbd>.', check: () => F.active && !F.mod },
        { target: () => keyEl('LEGS'), text: 'Rota ativa! Pressione <kbd>LEGS</kbd> para ver a sequência de pontos que o avião vai seguir. O ponto em magenta é o próximo.', check: () => F.page === 'LEGS' },
        { target: () => cdu, text: '<b>Parabéns, você criou seu primeiro plano de voo!</b><br>Resumo: <b>página</b> → <b>digitar no rascunho</b> → <b>tecla lateral</b> para inserir → <b>EXEC</b> para ativar.<br><br>No Modo educativo avançado, a ficha do FMS explica a base de dados, os sensores e como a rota alimenta o piloto automático.' },
      ],
    },
    { id: 'qnh', t: 'Ajustando o altímetro (QNH)', soon: true },
    { id: 'xpdr', t: 'Ligando o transponder e inserindo o código', soon: true },
    { id: 'ils', t: 'Sintonizando e identificando um ILS (código Morse)', soon: true },
    { id: 'irs', t: 'Alinhando o sistema inercial', soon: true },
    { id: 'wx', t: 'Usando o tilt do radar meteorológico', soon: true },
    { id: 'app', t: 'Armando uma aproximação no piloto automático', soon: true },
    { id: 'pfd', t: 'Lendo o PFD da cabine glass', soon: true },
  ];

  // ======================= Motor do tutorial =======================
  const box = $('tut'), body = $('tut-body'), foot = $('tut-foot'), title = $('tut-title'), stepLbl = $('tut-step'), btn = $('tut-toggle');
  const KEY = 'tutorial-concluidas';
  const doneSet = () => new Set(JSON.parse(localStorage.getItem(KEY) || '[]'));
  const markDone = id => { const s = doneSet(); s.add(id); localStorage.setItem(KEY, JSON.stringify([...s])); };
  let cur = null, idx = 0, ok = false, hl = null, timer = null;

  const highlight = e => { if (hl) hl.classList.remove('tut-hl'); hl = e || null; if (hl) { hl.classList.add('tut-hl'); hl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };
  const goTab = t => { const b = document.querySelector(`nav button[data-tab="${t}"]`); if (b && !b.classList.contains('active')) b.click(); };

  function menu() {
    cur = null; highlight(null); clearInterval(timer);
    title.textContent = 'Tutorial — familiarização'; stepLbl.textContent = '';
    const d = doneSet();
    body.innerHTML = '<p>Escolha uma atividade. Cada uma guia você passo a passo e só avança quando você faz a ação no painel.</p><div class="tut-list">' +
      LESSONS.map(l => `<button class="tut-lesson${l.soon ? ' soon' : ''}" data-id="${l.id}" ${l.soon ? 'disabled' : ''}><span>${l.t}</span><small>${l.soon ? 'em breve' : d.has(l.id) ? '<span class="ok">✓ concluída</span>' : l.dur}</small></button>`).join('') + '</div>';
    foot.innerHTML = '';
  }
  function start(id) {
    cur = LESSONS.find(l => l.id === id); idx = 0;
    goTab(cur.tab); if (cur.setup) cur.setup();
    step();
  }
  function step() {
    const s = cur.steps[idx]; ok = !s.check;
    title.textContent = cur.t; stepLbl.textContent = `passo ${idx + 1} de ${cur.steps.length}`;
    goTab(cur.tab); highlight(s.target && s.target());
    paint();
    clearInterval(timer);
    if (s.check) timer = setInterval(() => {
      if (!ok && s.check()) { ok = true; paint(); clearInterval(timer); setTimeout(() => { if (cur && cur.steps[idx] === s) next(); }, 900); }
    }, 200);
  }
  function paint() {
    const s = cur.steps[idx], last = idx === cur.steps.length - 1;
    body.innerHTML = s.text + (s.check ? (ok ? '<div class="done">✓ Feito!</div>' : '<div class="wait">Aguardando sua ação no painel…</div>') : '');
    foot.innerHTML = `<button id="tut-menu">Atividades</button><button id="tut-prev" ${idx ? '' : 'disabled'}>Voltar</button>` +
      `<button id="tut-next" class="pri" ${ok ? '' : 'disabled'}>${last ? 'Concluir' : 'Próximo'}</button>`;
  }
  function next() {
    if (idx < cur.steps.length - 1) { idx++; step(); }
    else { markDone(cur.id); menu(); }
  }
  foot.addEventListener('click', e => {
    const id = e.target.id;
    if (id === 'tut-menu') menu();
    else if (id === 'tut-prev' && idx > 0) { idx--; step(); }
    else if (id === 'tut-next' && ok) next();
  });
  body.addEventListener('click', e => { const b = e.target.closest('.tut-lesson'); if (b && !b.disabled) start(b.dataset.id); });
  const open = on => { box.hidden = !on; btn.setAttribute('aria-pressed', on); if (on) menu(); else { highlight(null); clearInterval(timer); } };
  btn.addEventListener('click', () => open(box.hidden));
  $('tut-close').addEventListener('click', () => open(false));

  // Arrastar o cartão pelo cabeçalho.
  $('tut-head').addEventListener('mousedown', e => {
    if (e.target.closest('button')) return;
    const r = box.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
    const mv = ev => { box.style.left = (ev.clientX - ox) + 'px'; box.style.top = (ev.clientY - oy) + 'px'; box.style.right = 'auto'; box.style.bottom = 'auto'; };
    const up = () => { removeEventListener('mousemove', mv); removeEventListener('mouseup', up); };
    addEventListener('mousemove', mv); addEventListener('mouseup', up);
  });
})();
