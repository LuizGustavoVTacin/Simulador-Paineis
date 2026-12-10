// Lista de verificação eletrônica (ECL, etapa Operação O4): de cada mensagem do CAS para o seu procedimento na tela.
// Itens "auto" se conferem sozinhos pelo ESTADO da aeronave (lista em malha fechada: verde quando a ação foi feita);
// itens manuais (decisões, conferências visuais) o piloto marca clicando. Procedimentos genéricos e didáticos,
// escritos para este simulador (regra 1: nada de manual de fabricante), na linha dos princípios do FAA
// (Airplane Flying Handbook, cap. de emergências; Advanced Avionics Handbook).
// Estado em s.ecl = { abertos: [ids], sel: id, man: { id: [bool] }, fech: { id: true } (fechadas com a mensagem ativa) }.
(function () {
  const ctl = (s, i) => s.motorCtl[i];
  const fogo = i => [
    ['Manete do motor ' + (i + 1), 'MARCHA LENTA'],
    ['Combustível ' + (i + 1), 'CORTAR', s => ctl(s, i).corte || ctl(s, i).punho],
    ['Punho de fogo ' + (i + 1), 'PUXAR', s => ctl(s, i).punho],
    ['Extintor ' + (i + 1), 'DESCARREGAR', s => !ctl(s, i).garrafa],
    ['Fogo', 'APAGADO', s => !s.falhas['fogo' + (i + 1)]],
    ['Pouso', 'AEROPORTO ADEQUADO MAIS PRÓXIMO'],
  ];
  const motor = i => [
    ['Manete do motor ' + (i + 1), 'MARCHA LENTA'],
    ['Combustível ' + (i + 1), 'CORTAR', s => ctl(s, i).corte || ctl(s, i).punho],
    ['Velocidade', 'DERIVA (CDU: MOTOR INOP)'],
    ['Religamento', 'SÓ SE NÃO HOUVER DANO'],
    ['Pouso', 'AEROPORTO ADEQUADO MAIS PRÓXIMO'],
  ];
  const oleo = i => [
    ['Manete do motor ' + (i + 1), 'MARCHA LENTA'],
    ['Pressão do óleo ' + (i + 1), 'CONFERIR', s => s.eng[i].oilP >= 15 || ctl(s, i).corte],
    ['Se continuar baixa: comb. ' + (i + 1), 'CORTAR', s => s.eng[i].oilP >= 15 || ctl(s, i).corte],
  ];
  const elt = s => Painel.energia.calcular(s);
  const ger = i => [['Motor ' + (i + 1), 'CONFERIR SE ESTÁ FUNCIONANDO'], ['Chave GER ' + (i + 1), 'OFF E ON (REARME)'],
    ['Barras CA', 'ALIMENTADAS PELA LIGAÇÃO', s => elt(s).ca[0] && elt(s).ca[1]], ['Cargas elétricas', 'REDUZIR SE NECESSÁRIO']];
  const barraCc = i => [['Sinótico ELÉTR', 'CONFERIR CARGAS PERDIDAS'], ['Seletores de fonte', 'LADO QUE FUNCIONA'], ['Pouso', 'AEROPORTO ADEQUADO MAIS PRÓXIMO']];
  const hid = i => [['Sinótico HIDR', 'CONFERIR SISTEMA ' + (i + 1)], ['Motor ' + (i + 1), 'CONFERIR N2'], ['Pouso', 'PREVER DISTÂNCIA MAIOR']];
  const adc = q => [
    [q, 'COMPARAR COM A RESERVA'],
    ['Seletor ADC', 'LADO QUE CONCORDA'],
    ['Se os dois suspeitos', 'ATITUDE E POTÊNCIA DE TABELA'],
  ];
  const PROCS = {
    fogo1: fogo(0), fogo2: fogo(1),
    estol: [
      ['Arfagem', 'REDUZIR ATÉ O AVISO PARAR', s => !s.warn.stall],
      ['Asas', 'NIVELAR', s => Math.abs(s.roll) < 10],
      ['Potência', 'MÁXIMA', s => Painel.sim.controls.throttle >= 0.95],
    ],
    sobrevel: [
      ['Potência', 'REDUZIR', s => Painel.sim.controls.throttle < 0.5 || !s.warn.overspeed],
      ['Velocidade', 'ABAIXO DA VMO/MMO', s => !s.warn.overspeed],
    ],
    trem: [
      ['Alavanca do trem', 'EMBAIXO', () => Painel.sim.controls.gearDown],
      ['Três verdes', 'CONFERIR', s => s.gearPos >= 1],
    ],
    tcasRa: [
      ['Piloto automático', 'DESLIGAR', s => !s.ap.ap],
      ['Ordem do RA', 'SEGUIR A FAIXA VERDE'],
      ['Conflito', 'LIVRE', s => !(s.tcas && s.tcas.ra)],
      ['Controle', 'AVISAR "TCAS RA"'],
    ],
    apDesl: [['Controle da aeronave', 'VOAR MANUAL'], ['Piloto automático', 'REENGATAR SE POSSÍVEL', s => !!s.ap.ap]],
    motor1: motor(0), motor2: motor(1),
    poleo1: oleo(0), poleo2: oleo(1),
    ger1: ger(0), ger2: ger(1), hid1: hid(0), hid2: hid(1),
    comb: [
      ['Combustível', 'TOTALIZADOR × CALCULADO'],
      ['Se houver vazamento', 'NÃO CRUZAR ALIMENTAÇÃO'],
      ['Pouso', 'AEROPORTO ADEQUADO (ALTERNADO)'],
    ],
    ahrs: [
      ['Seletor AHRS', '2', s => s.sel.ahrs === 2],
      ['Atitude no PFD', 'CONFERIR COM A RESERVA'],
      ['Piloto automático', 'REENGATAR', s => !!s.ap.ap],
    ],
    ahrs2: [['Seletor AHRS', '1', s => s.sel.ahrs !== 2], ['Sem reversão', 'ATENÇÃO À RESERVA']],
    cmpIas: adc('Velocidade'), cmpAlt: adc('Altitude'),
    cmpHdg: [['Rumo', 'COMPARAR COM A BÚSSOLA'], ['Seletor AHRS', 'LADO QUE CONCORDA']],
    mag: [['Seletor AHRS', '2 (OU RUMO PELA BÚSSOLA)', s => s.sel.ahrs === 2]],
    irs: [['Posição', 'CONFERIR FONTE (POS REF)'], ['Sem IRS', 'SEM REVERSÃO INERCIAL']],
    gps: [['Posição', 'CONFERIR FONTE E ANP'], ['Aproximação RNAV', 'NÃO INICIAR SE UNABLE']],
    raim: [['Posição', 'CONFERIR FONTE E ANP'], ['Aproximação RNAV', 'NÃO INICIAR SE UNABLE']],
    rnp: [['Controle', 'AVISAR "UNABLE RNP"'], ['Navegação', 'CONVENCIONAL OU VETORES']],
    nav1: [['Fonte do HSI', 'NAV 2 OU FMS', s => s.sel.hsiSrc !== 'NAV1']],
    nav2: [['Fonte do HSI', 'NAV 1 OU FMS', s => s.sel.hsiSrc !== 'NAV2']],
    adc1f: [['Seletor ADC', '2', s => s.sel.adc === 2], ['Velocidade e altitude', 'CONFERIR COM A RESERVA']],
    adc2f: [['Seletor ADC', '1', s => s.sel.adc !== 2], ['Velocidade e altitude', 'CONFERIR COM A RESERVA']],
    fms1f: [['Fonte FMS do AP', 'FMS 2', s => Painel.fmsSis.sis(s).fonte === 2], ['CDU', 'USAR O CDU 2']],
    fms2f: [['Fonte FMS do AP', 'FMS 1', s => Painel.fmsSis.sis(s).fonte !== 2], ['CDU', 'USAR O CDU 1']],
    fgc: [['Voo', 'MANUAL'], ['Diretor de voo', 'INDISPONÍVEL']],
    xpdr: [['Controle', 'AVISAR: SEM TRANSPONDER E TCAS'], ['Tráfego', 'VIGILÂNCIA VISUAL']],
    dl: [['Rota e ventos', 'PEDIR PELA VOZ (RÁDIO)']],
    ca1: [['Gerador e ligação CA', 'CONFERIR NO SINÓTICO'], ['Retificador 1', 'SEM ENTRADA']],
    ca2: [['Gerador e ligação CA', 'CONFERIR NO SINÓTICO'], ['Retificador 2', 'SEM ENTRADA']],
    tru1: [['Barra CC 1', 'ALIMENTADA PELA LIGAÇÃO', s => elt(s).cc[0]], ['Cargas', 'REDUZIR SE NECESSÁRIO']],
    tru2: [['Barra CC 2', 'ALIMENTADA PELA LIGAÇÃO', s => elt(s).cc[1]], ['Cargas', 'REDUZIR SE NECESSÁRIO']],
    cc1: barraCc(0), cc2: barraCc(1),
    soBat: [['Cargas', 'REDUZIR AO MÍNIMO'], ['Geradores', 'TENTAR REARMAR'], ['Pouso', 'O MAIS CEDO POSSÍVEL']],
    fmsGps: [['Posição do FMS', 'CONFERIR FONTE E ANP (POS REF)'], ['Aproximação RNAV', 'NÃO INICIAR SE UNABLE']],
    fmsIrs: [['Posição do FMS', 'CONFERIR FONTE (POS REF)'], ['Sem GPS e sem IRS', 'NAVEGAÇÃO CONVENCIONAL']],
    fmsFgc: [['Fonte FMS do AP', 'TROCAR', s => !Painel.fmsSis.inop(s)], ['LNAV / VNAV', 'REENGATAR']],
    taws: [['Relevo', 'ALTITUDES MÍNIMAS DAS CARTAS'], ['Voo à noite/IMC', 'REDOBRAR A ATENÇÃO']],
  };

  const ecl = s => s.ecl || (s.ecl = { abertos: [], sel: null, man: {}, fech: {} });

  // Um procedimento com o estado de cada item: { id, titulo, nivel, itens: [{ t, a, auto, feito }], completo, ativo }.
  function procedimento(s, id) {
    const P = PROCS[id]; if (!P) return null;
    const E = ecl(s), man = E.man[id] || (E.man[id] = P.map(() => false));
    const regra = Painel.alertas.REGRAS.find(r => r[0] === id);
    const itens = P.map(([t, a, f], i) => ({ t, a, auto: !!f, feito: f ? !!f(s) : man[i] }));
    // Em ordem: um item só conta depois dos anteriores (o primeiro pendente é o atual).
    const atual = itens.findIndex(x => !x.feito);
    return { id, titulo: regra ? regra[2] : id, nivel: regra ? regra[1] : 'a', itens, atual, completo: atual < 0, ativo: !!(regra && regra[3](s)) };
  }
  // Atualiza a fila: cada mensagem nova do CAS com procedimento abre a sua lista; as completas e sem mensagem saem.
  function update(s) {
    const E = ecl(s), ativas = new Set(Painel.alertas.lista(s).map(m => m.id));
    for (const id in E.fech) if (!ativas.has(id)) delete E.fech[id];
    for (const id of ativas) if (PROCS[id] && !E.abertos.includes(id) && !E.fech[id]) { E.abertos.push(id); E.man[id] = null; if (!E.sel) E.sel = id; }
    const ord = { w: 0, c: 1, a: 2 };
    E.abertos = E.abertos.filter(id => { const p = procedimento(s, id); return p.ativo || !p.completo || id === E.sel; })
      .sort((a, b) => ord[procedimento(s, a).nivel] - ord[procedimento(s, b).nivel]);
    if (E.sel && !E.abertos.includes(E.sel)) E.sel = E.abertos[0] || null;
    if (!E.sel) E.sel = E.abertos[0] || null;
  }
  function marcar(s, id, i) {
    const p = procedimento(s, id); if (!p || !p.itens[i] || p.itens[i].auto) return false;
    const m = ecl(s).man[id]; m[i] = !m[i]; return true;
  }
  function escolher(s, id) { if (ecl(s).abertos.includes(id)) ecl(s).sel = id; }
  function fechar(s, id) { const E = ecl(s); if (procedimento(s, id) && procedimento(s, id).ativo) E.fech[id] = true; E.abertos = E.abertos.filter(x => x !== id); if (E.sel === id) E.sel = E.abertos[0] || null; }

  // ---------- Tela (aba Motores e sistemas, nas duas cabines) ----------
  let el = null, tRender = 9, htmlAnt = '';
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  function render(s, dt) {
    if (typeof document === 'undefined') return;
    el = el || document.getElementById('ecl'); if (!el || !el.offsetParent) return;
    tRender += dt; if (tRender < 0.25) return; tRender = 0;
    update(s);
    const E = ecl(s), cls = { w: 'r', c: 'a', a: 'w' };
    const lista = E.abertos.map(id => {
      const p = procedimento(s, id);
      return `<div class="ecl-m ${cls[p.nivel]}${id === E.sel ? ' sel' : ''}" data-ecl-sel="${id}">${p.completo ? '✓ ' : ''}${esc(p.titulo)}</div>`;
    }).join('') || '<div class="ecl-vazio">nenhuma mensagem com procedimento</div>';
    let proc = '<div class="ecl-vazio">Quando o EICAS mostrar uma mensagem, o procedimento dela aparece aqui.</div>';
    const p = E.sel && procedimento(s, E.sel);
    if (p) {
      proc = `<div class="ecl-t ${cls[p.nivel]}">${esc(p.titulo)}</div>` + p.itens.map((x, i) =>
        `<div class="ecl-i${x.feito ? ' ok' : i === p.atual ? ' at' : ''}${x.auto ? '' : ' man'}" data-ecl-i="${i}"><span class="cx">${x.feito ? '✓' : ''}</span><span class="it">${esc(x.t)}</span><span class="pt"></span><span class="ac">${esc(x.a)}</span></div>`).join('') +
        `<div class="ecl-f">${p.completo ? '<b>LISTA COMPLETA</b>' : '<span>verde = conferido · <u>sublinhado</u>: clique para marcar</span>'}<button data-ecl-fechar="${p.id}">FECHAR</button></div>`;
    }
    const html = `<div class="ecl-l">${lista}</div><div class="ecl-p">${proc}</div>`;
    if (html !== htmlAnt) { el.querySelector('.ecl-c').innerHTML = html; htmlAnt = html; }
  }
  if (typeof document !== 'undefined') document.addEventListener('click', ev => {
    const s = Painel.sim.state;
    const a = ev.target.closest('[data-ecl-sel]'); if (a) { escolher(s, a.dataset.eclSel); tRender = 9; return; }
    const f = ev.target.closest('[data-ecl-fechar]'); if (f) { fechar(s, f.dataset.eclFechar); tRender = 9; return; }
    const i = ev.target.closest('[data-ecl-i]'); if (i && ecl(s).sel) { marcar(s, ecl(s).sel, +i.dataset.eclI); tRender = 9; }
  });

  Painel.ecl = { PROCS, ecl, procedimento, update, marcar, escolher, fechar, render };
})();
