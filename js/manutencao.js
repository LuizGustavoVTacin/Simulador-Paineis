// Manutenção (etapa Diagnóstico D3): painel de disjuntores, teste (BITE) e troca de componentes, teste e reparo das
// ligações de dados, e o registro de falhas. Nível de operação/manutenção, genérico (regra 1).
//
// O registro anota SINTOMAS do ponto de vista de quem recebe o dado ("TELAS: SEM DADOS DO ADC 2") e eventos do
// sistema elétrico; não diz a causa. A causa se descobre combinando: energia na barra, disjuntor, teste do componente
// e teste da ligação. Cada ação fica em s.manut.acoes (usado na avaliação dos casos, D4).
// Estado: s.manut = { log: [{ t, txt }], acoes: [{ t, tipo, id, res }], vistos: {}, res: {} }.
(function () {
  const sim = Painel.sim;
  const EN = () => Painel.energia, DD = () => Painel.dados;

  // Falhas INTERNAS de cada componente (as que o teste acusa e a troca resolve). Pitot/estática, sinal de GPS e
  // enlace do datalink são externos: o componente passa no teste.
  const INTERNAS = {
    AHRS1: ['ahrs', 'mag'], AHRS2: ['ahrs2'], ADC1: ['adc1'], ADC2: ['adc2'], NAV1: ['nav1'], NAV2: ['nav2'], ADF: ['adf'],
    FMS1: ['fms1'], FMS2: ['fms2'], IRS: ['irs', 'irsDeriva'], GPS: [], TAWS: ['taws'], FGC: [], XPDR: [], DATALINK: [], TELAS: [],
  };
  // Fontes e barras do sistema elétrico: testáveis e substituíveis/reparáveis como os componentes.
  const FONTES = {
    GER1: ['ger1', 'Gerador 1'], GER2: ['ger2', 'Gerador 2'], TRU1: ['tru1', 'Retificador 1'], TRU2: ['tru2', 'Retificador 2'],
    BARCA1: ['barraCa1', 'Barra CA 1'], BARCA2: ['barraCa2', 'Barra CA 2'], BARCC1: ['barraCc1', 'Barra CC 1'], BARCC2: ['barraCc2', 'Barra CC 2'],
    BARESS: ['barraEss', 'Barra essencial'],
  };
  const ehBarra = id => id.startsWith('BAR');
  const NOME = id => FONTES[id] ? FONTES[id][1] : (EN().LRU[id] || [0, id])[1];

  const novo = () => ({ log: [], acoes: [], vistos: {}, res: {}, ultimo: 0 });
  const M = s => s.manut || (s.manut = novo());
  sim.state.manut = novo();
  const agora = s => (s.sens && s.sens.t) || 0;
  const hora = s => Painel.vnav ? Painel.vnav.fmtHora(Painel.vnav.hora(s), true) : Math.round(agora(s)) + ' s';
  function anotar(s, txt) { M(s).log.unshift({ t: hora(s), txt }); if (M(s).log.length > 60) M(s).log.length = 60; }
  function acao(s, tipo, id, res) { M(s).acoes.push({ t: agora(s), tipo, id, res }); }

  // ---------- Teste (BITE) e troca de componentes ----------
  function testar(s, id) {
    let res;
    if (FONTES[id]) res = s.falhas[FONTES[id][0]] ? (ehBarra(id) ? 'CURTO' : 'FALHA INTERNA') : 'OK';
    else if (!EN().alimentado(s, id)) res = 'SEM ENERGIA';
    else if ((INTERNAS[id] || []).some(k => s.falhas[k])) res = 'FALHA INTERNA';
    else res = 'OK';
    M(s).res[id] = res; acao(s, 'teste', id, res); anotar(s, `TESTE ${NOME(id)}: ${res}`);
    return res;
  }
  // Trocar um componente (ou reparar uma barra). Um componente em curto leva o curto junto: o disjuntor dele volta a
  // poder ser rearmado (continua aberto até alguém rearmar).
  function trocar(s, id) {
    const ks = FONTES[id] ? [FONTES[id][0]] : (INTERNAS[id] || []);
    const tinha = ks.some(k => s.falhas[k]) || !!s.falhas['cb' + id];
    ks.forEach(k => delete s.falhas[k]);
    if (s.falhas['cb' + id]) { delete s.falhas['cb' + id]; EN().disjuntor(s, id, false); }
    delete M(s).res[id]; acao(s, 'troca', id, tinha ? 'defeituoso' : 'bom'); anotar(s, `${ehBarra(id) ? 'REPARO' : 'TROCA'} ${NOME(id)}`);
    return tinha;
  }
  // ---------- Ligações de dados ----------
  function testarLigacao(s, id) {
    const L = DD().LIGACOES[id];
    const res = !DD().intacta(s, id) ? 'INTERROMPIDA' : !EN().alimentado(s, L[0]) ? 'ORIGEM SEM ENERGIA' : 'OK';
    M(s).res['bus' + id] = res; acao(s, 'testeLig', id, res); anotar(s, `TESTE LIGAÇÃO ${L[2].split(' (')[0]}: ${res}`);
    return res;
  }
  function repararLigacao(s, id) {
    const tinha = !DD().intacta(s, id);
    delete s.falhas['bus' + id]; delete M(s).res['bus' + id];
    acao(s, 'reparo', id, tinha ? 'interrompida' : 'boa'); anotar(s, `REPARO LIGAÇÃO ${DD().LIGACOES[id][2].split(' (')[0]}`);
    return tinha;
  }
  // ---------- Disjuntores ----------
  function disjuntor(s, id, fechar) {
    const E = EN(), antes = E.disjuntorFechado(s, id);
    E.disjuntor(s, id, fechar);
    const depois = E.disjuntorFechado(s, id);
    acao(s, fechar ? 'rearme' : 'puxa', id, depois ? 'fechado' : 'aberto');
    if (fechar && !depois) anotar(s, `DISJUNTOR ${id}: DISPARA DE NOVO (curto na carga)`);
    else if (antes !== depois) anotar(s, `DISJUNTOR ${id}: ${depois ? 'REARMADO' : 'PUXADO'}`);
    return depois;
  }

  // ---------- Sintomas (o que o registro anota) ----------
  function sintomas(s) {
    const out = {}, E = EN(), R = E.calcular(s), D = DD();
    if (!R.bat) return out;
    [0, 1].forEach(i => {
      if (!R.ger[i]) out['ger' + i] = `ELÉTRICO: GERADOR ${i + 1} FORA DA BARRA`;
      if (!R.ca[i]) out['ca' + i] = `ELÉTRICO: BARRA CA ${i + 1} SEM TENSÃO`;
      if (R.ca[i] && !R.tru[i]) out['tru' + i] = `ELÉTRICO: RETIF. ${i + 1} SEM SAÍDA`;
      if (!R.cc[i]) out['cc' + i] = `ELÉTRICO: BARRA CC ${i + 1} SEM TENSÃO`;
    });
    if (!R.ess) out.ess = 'ELÉTRICO: BARRA ESSENCIAL SEM TENSÃO';
    if (!R.rele) return out;
    for (const [id, [de, para]] of Object.entries(D.LIGACOES)) {
      if (!E.alimentado(s, para === 'FMS' ? 'FMS1' : para)) continue; // quem recebe está apagado: não anota
      const semDado = !D.chega(s, id) || (INTERNAS[de] || []).some(k => s.falhas[k]);
      if (semDado) out['d' + id] = `${para === 'FGC' ? 'AP' : para}: SEM DADOS DO ${NOME(de).replace('Receptor ', '')}`;
    }
    // Sistemas sem ligação de dados modelada: anotados como inoperantes.
    for (const id of ['TAWS', 'XPDR', 'DATALINK', 'ADF', 'FGC'])
      if (!E.alimentado(s, id) || (INTERNAS[id] || []).some(k => s.falhas[k])) out['i' + id] = `SISTEMA: ${NOME(id).toUpperCase()} INOPERANTE`;
    for (const id of Object.keys(E.LRU)) if (!E.disjuntorFechado(s, id)) out['cb' + id] = `DISJUNTOR ${id} ABERTO`;
    return out;
  }
  function update(s) {
    const m = M(s);
    if (agora(s) - m.ultimo < 0.5) return;
    m.ultimo = agora(s);
    const atual = sintomas(s);
    for (const [k, txt] of Object.entries(atual)) if (!m.vistos[k]) anotar(s, txt);
    for (const k of Object.keys(m.vistos)) if (!atual[k]) anotar(s, m.vistos[k] + ' — NORMALIZADO');
    m.vistos = atual;
  }

  // ---------- Tela (aba Manutenção) ----------
  let raiz = null, tR = 9, htmlAnt = '';
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const cor = r => r === 'OK' ? 'ok' : r ? 'mau' : '';
  function render(s, dt) {
    if (typeof document === 'undefined') return;
    raiz = raiz || document.getElementById('manut'); if (!raiz || !raiz.offsetParent) return;
    tR += dt; if (tR < 0.3) return; tR = 0;
    update(s);
    const E = EN(), R = E.calcular(s), m = M(s);
    const barras = Object.entries(E.BARRAS).map(([b, nome]) => {
      const cbs = Object.entries(E.LRU).filter(x => x[1][0] === b).map(([id]) => {
        const f = E.disjuntorFechado(s, id);
        return `<span class="cb${f ? '' : ' out'}" data-cb="${id}" title="${esc(NOME(id))}"><i></i>${id}</span>`;
      }).join('');
      return `<div class="cb-barra"><b class="${R.barra[b] ? 'viva' : 'morta'}">${nome} ${R.barra[b] ? '28V' : '0V'}</b><div class="cb-l">${cbs}</div></div>`;
    }).join('');
    const lrus = Object.entries(E.LRU).map(([id, [b, nome]]) => {
      const pw = E.alimentado(s, id), r = m.res[id] || '';
      return `<tr><td>${esc(nome)}</td><td>${b}</td><td class="${pw ? 'ok' : 'mau'}">${pw ? 'SIM' : 'NÃO'}</td><td class="${cor(r)}">${r || '—'}</td>` +
        `<td><button data-mt="teste" data-id="${id}">TESTAR</button><button data-mt="troca" data-id="${id}">TROCAR</button></td></tr>`;
    }).join('');
    const ligs = Object.entries(DD().LIGACOES).map(([id, [, , d]]) => {
      const r = m.res['bus' + id] || '';
      return `<tr><td>${esc(d)}</td><td class="${cor(r)}">${r || '—'}</td><td><button data-mt="testeLig" data-id="${id}">TESTAR</button><button data-mt="reparo" data-id="${id}">REPARAR</button></td></tr>`;
    }).join('');
    const fontes = Object.entries(FONTES).map(([id, [, nome]]) => {
      const r = m.res[id] || '';
      return `<tr><td>${esc(nome)}</td><td class="${cor(r)}">${r || '—'}</td><td><button data-mt="teste" data-id="${id}">TESTAR</button><button data-mt="troca" data-id="${id}">${ehBarra(id) ? 'REPARAR' : 'TROCAR'}</button></td></tr>`;
    }).join('');
    const log = m.log.map(x => `<div><span>${x.t}</span> ${esc(x.txt)}</div>`).join('') || '<div class="vazio">sem registros</div>';
    const html = `<div class="mt-col"><h3>DISJUNTORES</h3><p class="mt-dica">Clique para puxar ou rearmar. Colar branco à mostra = aberto.</p>${barras}` +
      `<h3>REGISTRO DE FALHAS</h3><div class="mt-log">${log}</div></div>` +
      `<div class="mt-col"><h3>COMPONENTES</h3><table class="mt-t"><tr><th>Componente</th><th>Barra</th><th>Energia</th><th>Teste</th><th></th></tr>${lrus}</table></div>` +
      `<div class="mt-col"><h3>FONTES E BARRAS</h3><table class="mt-t"><tr><th>Item</th><th>Teste</th><th></th></tr>${fontes}</table>` +
      `<h3>LIGAÇÕES DE DADOS</h3><table class="mt-t"><tr><th>Ligação</th><th>Teste</th><th></th></tr>${ligs}</table></div>`;
    if (html !== htmlAnt) { raiz.innerHTML = html; htmlAnt = html; }
  }
  if (typeof document !== 'undefined') document.addEventListener('click', ev => {
    const s = sim.state;
    const cb = ev.target.closest('[data-cb]');
    if (cb) { disjuntor(s, cb.dataset.cb, !EN().disjuntorFechado(s, cb.dataset.cb)); tR = 9; return; }
    const b = ev.target.closest('[data-mt]'); if (!b) return;
    const id = b.dataset.id;
    ({ teste: testar, troca: trocar, testeLig: testarLigacao, reparo: repararLigacao })[b.dataset.mt](s, id);
    tR = 9;
  });

  Painel.manut = { INTERNAS, FONTES, NOME, M, novo, testar, trocar, testarLigacao, repararLigacao, disjuntor, sintomas, update, render, anotar };
})();
