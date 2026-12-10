// Casos de diagnóstico com avaliação (etapa Diagnóstico D4). Cada caso coloca o avião no solo com uma pane escondida
// e um relato da tripulação. O aluno investiga (EICAS, sinóticos, aba Manutenção), conserta e ENTREGA, dizendo a
// causa raiz. Nota: começa em 100; trocas/reparos desnecessários −15 cada; causa errada −30; testes além de 12, −2
// cada. Avião não consertado = sem nota. Enquanto o caso está aberto, o quadro de falhas do instrutor fica oculto.
// Estado: s.caso = { id, t0, ativo, resultado }.
(function () {
  const sim = Painel.sim;
  const MT = () => Painel.manut;

  const CASOS = [
    { id: 'adc2int', t: 'Bandeiras do lado 2 (I)', nivel: 'básico',
      relato: 'Relato da tripulação: "Ao selecionar o ADC 2, bandeiras IAS e ALT. EICAS: ADC 2 FALHA. Lado 1 normal."',
      pane: s => { s.falhas.adc2 = true; }, causa: 'lru:ADC2' },
    { id: 'adc2lig', t: 'Bandeiras do lado 2 (II)', nivel: 'básico',
      relato: 'Relato da tripulação: "Ao selecionar o ADC 2, bandeiras IAS e ALT. EICAS: ADC 2 FALHA. Já aconteceu antes; trocaram o ADC 2 no mês passado."',
      pane: s => { s.falhas['busADC2-TELAS'] = true; }, causa: 'lig:ADC2-TELAS' },
    { id: 'gpscb', t: 'FMS sem GPS depois da manutenção', nivel: 'básico',
      relato: 'Relato da tripulação: "Na preparação, GPS SEM POSIÇÃO no EICAS; a posição do FMS só pelo IRS. O avião acabou de sair de uma inspeção."',
      pane: s => { Painel.energia.disjuntor(s, 'GPS', false); }, causa: 'cb:GPS' },
    { id: 'tawscurto', t: 'TAWS que não volta', nivel: 'intermediário',
      relato: 'Relato da tripulação: "TAWS FALHA em voo. O disjuntor estava disparado; rearmamos uma vez e disparou de novo."',
      pane: s => { s.falhas.cbTAWS = true; s.falhas.taws = true; }, causa: 'lru:TAWS' },
    { id: 'ger1', t: 'Uma mensagem elétrica só', nivel: 'intermediário',
      relato: 'Relato da tripulação: "GERADOR 1 no EICAS no cruzeiro. Nenhum sistema perdido. Religamos a chave GER 1 e não voltou."',
      pane: s => { s.falhas.ger1 = true; }, causa: 'fonte:GER1' },
    { id: 'lado2', t: 'Meio avião apagado', nivel: 'avançado',
      relato: 'Relato da tripulação: "De uma vez: AHRS 2, ADC 2, NAV 2, FMS 2, TRANSPONDER e DATALINK FALHA. O lado 1 normal."',
      pane: s => { s.falhas.barraCc2 = true; }, causa: 'fonte:BARCC2' },
    { id: 'fmsap', t: 'LNAV que não engata', nivel: 'avançado',
      relato: 'Relato da tripulação: "Com a fonte FMS 1, o LNAV não engata e aparece AP SEM DADOS DO FMS. Com a fonte FMS 2, tudo normal. O CDU 1 funciona."',
      pane: s => { s.falhas['busFMS1-FGC'] = true; }, causa: 'lig:FMS1-FGC' },
  ];

  // Todas as causas possíveis (lista da entrega): componentes, disjuntores, ligações, fontes e barras.
  function causas() {
    const E = Painel.energia, D = Painel.dados, F = MT().FONTES, out = [];
    for (const id in E.LRU) out.push(['lru:' + id, 'Componente: ' + E.LRU[id][1]]);
    for (const id in E.LRU) out.push(['cb:' + id, 'Disjuntor aberto: ' + id]);
    for (const id in D.LIGACOES) out.push(['lig:' + id, 'Ligação: ' + D.LIGACOES[id][2].split(' (')[0]]);
    for (const id in F) out.push(['fonte:' + id, (id.startsWith('BAR') ? 'Barra: ' : 'Fonte: ') + F[id][1]]);
    return out;
  }

  const ativo = s => !!(s.caso && s.caso.ativo);
  function iniciar(s, id) {
    const C = CASOS.find(c => c.id === id); if (!C) return 'CASO INEXISTENTE';
    if (Painel.ui && Painel.ui.aplicarCenario) Painel.ui.aplicarCenario('solo'); else sim.applyPreset('solo');
    s.falhas = {}; s.manut = MT().novo(); Object.assign(s.sel, { adc: 1, ahrs: 1 }); s.fmsSis = { fonte: 1 };
    C.pane(s);
    s.caso = { id, t0: (s.sens && s.sens.t) || 0, ativo: true, resultado: null };
    return null;
  }
  // O avião está bom? Nenhum sintoma no registro e nenhuma falha que o caso escondeu.
  const consertado = s => Object.keys(MT().sintomas(s)).length === 0;
  function entregar(s, causa) {
    if (!ativo(s)) return null;
    const C = CASOS.find(c => c.id === s.caso.id), A = MT().M(s).acoes;
    const desnec = A.filter(a => (a.tipo === 'troca' && a.res === 'bom') || (a.tipo === 'reparo' && a.res === 'boa')).length;
    const testes = A.filter(a => a.tipo === 'teste' || a.tipo === 'testeLig').length;
    const ok = consertado(s), certa = causa === C.causa;
    const nota = !ok ? 0 : Math.max(0, 100 - 15 * desnec - (certa ? 0 : 30) - 2 * Math.max(0, testes - 12));
    const nome = k => (causas().find(x => x[0] === k) || [k, k])[1];
    const R = { ok, certa, nota, desnec, testes, causa: nome(C.causa), escolhida: nome(causa),
      tempo: Math.round(((s.sens && s.sens.t) || 0) - s.caso.t0) };
    s.caso.ativo = false; s.caso.resultado = R;
    return R;
  }
  function desistir(s) { if (ativo(s)) { s.caso.ativo = false; s.caso.resultado = { desistiu: true, causa: (causas().find(x => x[0] === CASOS.find(c => c.id === s.caso.id).causa) || [])[1] }; } }

  // ---------- Tela (topo da aba Manutenção) ----------
  let el = null, htmlAnt = '', tR = 9;
  const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  function render(s, dt) {
    if (typeof document === 'undefined') return;
    el = el || document.getElementById('casos'); if (!el || !el.offsetParent) return;
    tR += dt; if (tR < 0.5) return; tR = 0;
    const c = s.caso, C = c && CASOS.find(x => x.id === c.id);
    let html;
    if (ativo(s)) {
      const min = Math.floor(((s.sens.t || 0) - c.t0) / 60);
      html = `<div class="cs-rel"><b>${esc(C.t)}</b> <small>(${C.nivel} · ${min} min)</small><br>${esc(C.relato)}</div>` +
        `<div class="cs-ent">Causa raiz: <select id="cs-causa"><option value="">— escolha —</option>${causas().map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select>` +
        `<button data-cs="entregar">ENTREGAR O AVIÃO</button><button data-cs="desistir">DESISTIR</button></div>`;
    } else {
      const R = c && c.resultado;
      const res = !R ? '' : R.desistiu ? `<div class="cs-res">Caso encerrado sem entrega. Causa: <b>${esc(R.causa)}</b>.</div>` :
        `<div class="cs-res ${R.nota >= 70 ? '' : 'mau'}"><b>Nota ${R.nota}</b> — ${R.ok ? 'avião consertado' : 'o avião NÃO está consertado (ainda há sintomas no registro)'}; causa ${R.certa ? 'certa' : `errada (era: ${esc(R.causa)}; você disse: ${esc(R.escolhida)})`}; ` +
        `${R.desnec} troca(s)/reparo(s) desnecessário(s); ${R.testes} teste(s); ${Math.round(R.tempo / 60)} min.</div>`;
      html = `<div class="cs-esc">Caso: <select id="cs-id">${CASOS.map(x => `<option value="${x.id}">${esc(x.t)} (${x.nivel})</option>`).join('')}</select>` +
        `<button data-cs="iniciar">INICIAR</button> <small>O avião vai para o solo em Guarulhos com uma pane escondida. Investigue, conserte e entregue.</small></div>${res}`;
    }
    if (html !== htmlAnt) { el.innerHTML = html; htmlAnt = html; }
  }
  if (typeof document !== 'undefined') document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-cs]'); if (!b) return;
    const s = sim.state, k = b.dataset.cs;
    if (k === 'iniciar') iniciar(s, document.getElementById('cs-id').value);
    if (k === 'entregar') { const v = document.getElementById('cs-causa').value; if (!v) return; entregar(s, v); }
    if (k === 'desistir') desistir(s);
    tR = 9; htmlAnt = '';
  });

  Painel.casos = { CASOS, causas, iniciar, entregar, desistir, ativo, consertado, render };
})();
