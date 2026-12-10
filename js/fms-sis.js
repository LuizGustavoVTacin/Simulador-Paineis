// Integração do FMS (etapa F5 do PLANO.md): sistema duplo (FMS 1 e FMS 2), datalink da companhia (conceitual:
// rota e ventos) e correção de temperatura fria nas altitudes da aproximação.
//
// FMS duplo: os dois computadores trabalham sincronizados (DUAL) com os mesmos dados (s.fms). Cada CDU conversa com
// o seu (CDU 1 → FMS 1, CDU 2 → FMS 2). Uma falha (s.falhas.fms1/fms2) apaga o CDU daquele lado; se for o FMS que
// guia o piloto automático (s.fmsSis.fonte, botão FMS 1/2 no painel), o LNAV e o VNAV perdem a orientação até o piloto
// trocar a fonte para o outro, que tem os mesmos dados.
//
// Modo INDEPENDENTE: cada FMS passa a ter os seus dados e o que se digita num CDU não vai para o outro lado. s.fms é
// sempre o FMS da FONTE do piloto automático; o outro fica em s.fmsSis.outro (null em DUAL). Trocar a fonte troca os
// dois de lugar, e o avião passa a seguir a rota do outro. COPIAR leva os dados de um para o outro; voltar a DUAL
// copia os da fonte. O CDU do lado que não é a fonte trabalha com s.fms trocado temporariamente (comLado).
//
// Datalink (AOC, conceitual): pedidos ao "despacho" da companhia fictícia; a resposta chega depois de alguns segundos
// e fica pendente até o piloto aceitar: a rota entra como alteração (MOD, EXEC confirma); os ventos vão para as
// páginas VNAV. Sem nenhum produto ou serviço real (o enlace é genérico: VHF ou satélite).
//
// Correção de temperatura fria (ICAO Doc 8168, vol. I, parte III, seção 1, cap. 4, fórmula aproximada):
//   ΔH = H × (15 − t0) / (273 + t0 − 0,5 × L0 × (H + h_aer)),  t0 = temperatura do aeródromo levada ao nível do mar
//   (t + L0 × h_aer), L0 = 0,00198 °C/ft, H = altura acima do aeródromo. Só corrige para cima (frio).
(function () {
  const sim = Painel.sim, db = Painel.navdb, fms = Painel.fms, perf = Painel.fmsPerf;
  const { clamp } = Painel.util;

  const P = { DL_ATRASO: 20, L0: 0.00198 };
  const novoSis = () => ({ fonte: 1 });
  const sis = s => s.fmsSis || (s.fmsSis = novoSis());
  sim.state.fmsSis = novoSis();

  // ---------- FMS duplo ----------
  const falhou = (s, n) => !!(s.falhas && s.falhas['fms' + n]) || !!(Painel.energia && !Painel.energia.alimentado(s, 'FMS' + n));
  // O FMS que guia o AP está em pane, ou o dado dele não chega ao piloto automático (barramento, dados.js).
  const inop = s => falhou(s, sis(s).fonte) || !!(Painel.dados && !Painel.dados.intacta(s, 'FMS' + sis(s).fonte + '-FGC'));
  const modo = s => falhou(s, 1) && falhou(s, 2) ? 'SEM FMS' : falhou(s, 1) || falhou(s, 2) ? `SINGLE (FMS ${falhou(s, 1) ? 2 : 1})` : sis(s).outro ? 'INDEPENDENTE' : 'DUAL';
  function trocarFonte(s) {
    const S = sis(s); S.fonte = 3 - S.fonte;
    if (S.outro) [s.fms, S.outro] = [S.outro, s.fms]; // independentes: o AP passa a seguir os dados do outro FMS
    return S.fonte;
  }

  // ---------- Modo independente ----------
  const clonar = f => JSON.parse(JSON.stringify(f));
  const indep = s => !!sis(s).outro;
  // Enquanto um CDU do lado que não é a fonte trabalha (comLado), s.fms e S.outro ficam TROCADOS (S.trocado).
  const daFonte = s => (sis(s).trocado ? sis(s).outro : s.fms), doOutro = s => (sis(s).trocado ? s.fms : sis(s).outro);
  function por(s, fonte, outro) { const S = sis(s); if (S.trocado) { s.fms = outro; S.outro = fonte; } else { s.fms = fonte; S.outro = outro; } }
  function independente(s, on) {
    const S = sis(s);
    if (on && !S.outro) { if (falhou(s, 1) || falhou(s, 2)) return 'FMS EM PANE'; S.outro = clonar(s.fms); }
    else if (!on && S.outro) { s.fms = daFonte(s); S.outro = null; S.trocado = false; } // volta a DUAL com os dados do FMS da fonte
    return null;
  }
  // FMS de um lado (1 ou 2).
  const doLado = (s, n) => (indep(s) && n !== sis(s).fonte ? doOutro(s) : daFonte(s));
  // Copia os dados do FMS "de" para o outro (continuam independentes, agora iguais).
  function copiar(s, de) {
    const S = sis(s);
    if (!S.outro) return 'FMS JÁ SINCRONIZADOS';
    if (falhou(s, 1) || falhou(s, 2)) return 'FMS EM PANE';
    if (de === S.fonte) por(s, daFonte(s), clonar(daFonte(s))); else por(s, clonar(doOutro(s)), doOutro(s));
    return null;
  }
  // O que o piloto compararia: rota, procedimentos, ponto ativo e nível de cruzeiro.
  const resumo = f => JSON.stringify([f.plano.orig, f.plano.dest, f.plano.wps, f.plano.procs, !!f.mod, f.ativo && f.pontos[f.idx] ? f.pontos[f.idx].id : null, f.init ? f.init.crz : null]);
  const diferentes = s => indep(s) && resumo(s.fms) !== resumo(sis(s).outro);
  // Executa "fn" com s.fms = FMS do lado n (as páginas do CDU e os módulos que elas chamam leem s.fms).
  function comLado(s, n, fn) {
    const S = sis(s);
    if (!S.outro || S.trocado || n === S.fonte) return fn();
    [s.fms, S.outro] = [S.outro, s.fms]; S.trocado = true;
    try { return fn(); } finally { if (S.trocado) { [s.fms, S.outro] = [S.outro, s.fms]; S.trocado = false; } }
  }

  // ---------- Datalink ----------
  // f.dl = { pedidos: { rota, ventos } (cada um { t, orig, dest }), rota: { codigo }, ventos: { crz, des }, log };
  // s.sens.t é o relógio simulado.
  const dl = f => f.dl || (f.dl = { pedidos: {}, rota: null, ventos: null, log: [] });
  const agora = s => (s.sens ? s.sens.t : 0);
  const linkOk = s => !(s.falhas && s.falhas.datalink) && !(Painel.energia && !Painel.energia.alimentado(s, 'DATALINK'));
  function pedir(f, s, tipo) {
    if (!linkOk(s)) return 'SEM DATALINK';
    const D = dl(f), p = f.mod || f.plano;
    if (tipo === 'rota' && (!p.orig || !p.dest)) return 'ENTRE ORIGEM E DESTINO';
    if (tipo === 'ventos' && !(f.init && f.init.crz)) return 'ENTRE O NÍVEL DE CRUZEIRO';
    D.pedidos[tipo] = { tipo, t: agora(s), orig: p.orig, dest: p.dest };
    D.log.unshift(`${tipo === 'rota' ? 'PEDIDO ROTA' : 'PEDIDO VENTOS'}`);
    return null;
  }
  // Resposta do despacho: a rota da companhia para o par origem/destino e os ventos do modelo de tempo.
  function responder(f, s) {
    const D = dl(f);
    for (const q of Object.values(D.pedidos)) if (q && agora(s) - q.t >= P.DL_ATRASO && linkOk(s)) { D.pedidos[q.tipo] = null; resposta(f, s, D, q); }
  }
  function resposta(f, s, D, q) {
    if (q.tipo === 'rota') {
      const r = Object.entries(Painel.ROTAS_CIA || {}).find(([, x]) => x.orig === q.orig && x.dest === q.dest);
      D.rota = r ? { codigo: r[0], orig: q.orig, dest: q.dest } : { erro: 'SEM ROTA DA CIA', orig: q.orig, dest: q.dest };
      D.log.unshift(r ? `ROTA ${r[0]} RECEBIDA` : 'SEM ROTA DA CIA');
      perf.evento(f, 'dlRota');
    } else {
      const crz = f.init.crz, T = Painel.tempo;
      const camada = alt => ({ alt, ...arred(T.vento(alt, 0)) });
      const alts = [crz, Math.round(Math.max(12000, crz * 0.6) / 1000) * 1000, 6000];
      D.ventos = { crz: arred(T.vento(crz, 0)), des: alts.map(camada) };
      D.log.unshift('VENTOS RECEBIDOS');
      perf.evento(f, 'dlVento');
    }
  }
  const arred = w => ({ dir: Math.round(w.dir / 10) * 10 % 360, vel: Math.round(w.vel) });
  function aceitarRota(f, s) {
    const D = dl(f); if (!D.rota) return 'SEM ROTA RECEBIDA';
    if (D.rota.erro) { D.rota = null; return null; }
    const e = fms.rotaDaCia(f, D.rota.codigo); if (e) return e;
    D.rota = null; return null;
  }
  function aceitarVentos(f) {
    const D = dl(f); if (!D.ventos) return 'SEM VENTOS RECEBIDOS';
    const I = f.init || (f.init = perf.novoInit());
    I.ventoCrz = D.ventos.crz; I.ventosDes = D.ventos.des.map(x => ({ ...x }));
    D.ventos = null; if (Painel.vnav) Painel.vnav.invalidar();
    return null;
  }
  function recusar(f, tipo) { dl(f)[tipo] = null; return null; }

  // ---------- Correção de temperatura fria ----------
  function correcaoFrio(H, t, elev) {
    if (t == null || H <= 0) return 0;
    const t0 = t + P.L0 * elev;
    if (t0 >= 15) return 0;
    return Math.ceil(H * (15 - t0) / (273 + t0 - 0.5 * P.L0 * (H + elev)) / 10) * 10;
  }
  // Temperatura do destino (APPROACH REF) e restrição corrigida de um ponto da aproximação (cabeceira não).
  function setTemp(f, txt) {
    const I = f.init || (f.init = perf.novoInit());
    if (txt === 'DELETE') { I.app.temp = null; if (Painel.vnav) Painel.vnav.invalidar(); return null; }
    const m = /^([+-]?)(\d{1,2})$/.exec(String(txt).replace('M', '-'));
    if (!m) return 'FORMATO: -15 OU M15';
    const t = (m[1] === '-' ? -1 : 1) * +m[2];
    if (t < -60 || t > 50) return 'FORA DA FAIXA';
    I.app.temp = t; if (Painel.vnav) Painel.vnav.invalidar(); return null;
  }
  function elevDestino(f) { const d = db.buscar(((f.mod || f.plano) || {}).dest || ''); return d && d.elev != null ? d.elev : 0; }
  // r: restrição { tipo, a1, a2, vel }; devolve uma cópia corrigida (ou a mesma, sem temperatura / sem frio).
  function restrCorrigida(f, r, p) {
    const t = f.init && f.init.app && f.init.app.temp;
    if (t == null || !r || !p || p.proc !== 'APP' || p.tipo === 'RWY' || r.a1 == null) return r;
    const elev = elevDestino(f), c = h => h == null ? h : h + correcaoFrio(h - elev, t, elev);
    const x = { ...r, a1: c(r.a1), a2: c(r.a2) };
    return x.a1 === r.a1 && x.a2 === r.a2 ? r : Object.assign(x, { frio: true });
  }

  function update(s) {
    if (s.fms) responder(s.fms, s);
    const S = sis(s);
    if (S.outro) { // o outro FMS também navega (sequencia a rota dele) e recebe o datalink
      if (!falhou(s, 3 - S.fonte)) fms.update(S.outro, s);
      responder(S.outro, s);
    }
  }

  perf.EVENTOS.dlRota = 'DATALINK: ROTA RECEBIDA';
  perf.EVENTOS.dlVento = 'DATALINK: VENTOS RECEBIDOS';
  perf.MSGS.push({ k: 'fmsDif', t: 'FMS 1 E 2 DIFERENTES', c: s => diferentes(s) });
  perf.MSGS.push({ k: 'fmsInop', t: 'FMS FONTE EM PANE: TROQUE', c: s => inop(s) && !(falhou(s, 1) && falhou(s, 2)) });

  Painel.fmsSis = { P, sis, falhou, inop, modo, trocarFonte, indep, independente, doLado, copiar, diferentes, comLado, dl, pedir, responder, aceitarRota, aceitarVentos, recusar, linkOk,
    correcaoFrio, setTemp, restrCorrigida, update };
})();
