// Áudio da cabine, gerado no navegador (Web Audio, sem arquivos): identificação Morse das estações sintonizadas
// e tons dos marcadores do ILS. O que se ouve é escolhido no painel de áudio (linha OUVIR), como na aeronave.
(function () {
  const MORSE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..',
    M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..',
    0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.' };
  const PONTO = 0.12;            // duração do ponto (s): ~10 palavras por minuto, ritmo típico de identificação
  const TOM_ID = 1020;           // Hz: tom de identificação de VOR, ILS e NDB
  const INTERVALO = { VOR: 9, ILS: 7, NDB: 8 }; // s entre repetições da identificação
  // Marcadores: externo 400 Hz em traços; médio 1.300 Hz ponto-traço; interno 3.000 Hz em pontos.
  const MKR = { o: { f: 400, pad: [[0.375, 0.125]] }, m: { f: 1300, pad: [[0.125, 0.125], [0.375, 0.125]] }, i: { f: 3000, pad: [[0.083, 0.083]] } };

  const A = { ctx: null, saida: null, ouvir: new Set(['nav1', 'mkr']), volume: 0.12 };
  const proximo = {}, ultimaEstacao = {}, mkrAte = { o: 0, m: 0, i: 0 };

  // O navegador só libera o áudio depois de uma ação do usuário.
  function liberar() {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    A.ctx = new C();
    A.saida = A.ctx.createGain(); A.saida.gain.value = A.volume; A.saida.connect(A.ctx.destination);
  }
  ['pointerdown', 'keydown'].forEach(ev => addEventListener(ev, liberar, { capture: true }));

  // Toca uma sequência de [duração ligada, duração desligada] a partir do instante t0.
  function tocar(freq, seq, t0, nivel = 1) {
    const o = A.ctx.createOscillator(), g = A.ctx.createGain();
    o.frequency.value = freq; o.type = 'sine'; g.gain.value = 0;
    o.connect(g); g.connect(A.saida);
    let t = t0;
    for (const [on, off] of seq) {
      g.gain.setTargetAtTime(nivel, t, 0.004);
      g.gain.setTargetAtTime(0, t + on, 0.004);
      t += on + off;
    }
    o.start(t0); o.stop(t + 0.05);
    return t;
  }
  function morse(texto) {
    const seq = [];
    [...texto.toUpperCase()].forEach((ch, i, arr) => {
      const cod = MORSE[ch] || '';
      [...cod].forEach((sym, k) => seq.push([sym === '.' ? PONTO : 3 * PONTO, k < cod.length - 1 ? PONTO : (i < arr.length - 1 ? 3 * PONTO : 0)]));
    });
    return seq;
  }

  function update(s) {
    if (!A.ctx || A.ctx.state !== 'running') return;
    const agora = A.ctx.currentTime;
    for (const k of ['nav1', 'nav2', 'adf1', 'adf2']) {
      const r = s[k];
      // Identificação: VOR/ILS com sinal válido; ADF com NDB recebido.
      const ok = r && (r.valid || (r.dmeValid && r.tipo === 'DME')) && A.ouvir.has(k);
      const id = ok ? r.id : null;
      if (id !== ultimaEstacao[k]) { ultimaEstacao[k] = id; proximo[k] = agora + 0.6; }
      if (!id || agora < (proximo[k] || 0)) continue;
      const tipo = k.startsWith('adf') ? 'NDB' : (r.tipo === 'ILS' ? 'ILS' : 'VOR');
      const fim = tocar(TOM_ID, morse(id), agora + 0.05, k.startsWith('adf') ? 0.7 : 1);
      proximo[k] = fim + INTERVALO[tipo];
    }
    // Marcadores: tom contínuo, agendado em blocos curtos enquanto a aeronave está sobre eles.
    const mk = s.markers || {};
    for (const m of ['o', 'm', 'i']) {
      if (!mk[m] || !A.ouvir.has('mkr')) { mkrAte[m] = 0; continue; }
      if (mkrAte[m] - agora > 0.3) continue;
      const ini = Math.max(agora + 0.02, mkrAte[m]), bloco = [];
      let dur = 0;
      while (dur < 0.6) for (const p of MKR[m].pad) { bloco.push(p); dur += p[0] + p[1]; }
      mkrAte[m] = tocar(MKR[m].f, bloco, ini, 0.6);
    }
  }

  Painel.audio = Object.assign(A, { update, liberar });
})();
