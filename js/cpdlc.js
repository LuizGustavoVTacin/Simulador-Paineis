// Comunicações por dados com o controle de tráfego: CPDLC (mensagens de texto padronizadas) e ADS-C (relatórios
// automáticos de posição por contrato), mais o enlace que as leva (VHF perto de terra, satélite longe) e a chamada
// SELCAL no HF quando não há enlace de dados. Conceitual e genérico (regra 1): sem telas nem produtos de fabricante.
//
// Os textos das mensagens seguem o conjunto padronizado em inglês (ICAO Doc 4444, apêndice 5; GOLD, Doc 10037), que é
// o que a tripulação lê de verdade; a tradução aparece em letra pequena no CDU. Os centros são os ACC brasileiros pelos
// seus indicadores públicos, com fronteiras MUITO simplificadas (didático). As frequências de HF são fictícias.
//
// s.cpdlc = {
//   voo:      identificação do voo usada no logon (ex.: "PNL123")
//   logon:    { estado: 'OFF' | 'ENVIADO' | 'ATIVO' | 'REJEITADO', centro, t }
//   prox:     próximo centro (NEXT DATA AUTHORITY), anunciado antes da fronteira
//   enlace:   'VHF' | 'SAT' | null (o meio em uso; null = sem enlace de dados)
//   satRede:  'AUTO' | 'GEO' | 'LEO' (seletor do painel SATCOM; só informativo)
//   adsc:     { on (armado pelo piloto), ativo (contrato em vigor), tUlt, n, ult: { hora, lat, lon, alt, prox } }
//   msgs:     lista (mais nova primeiro) de { id, dir: 'U' (do controle) | 'D' (do piloto), t, hora, tipo, dados, txt, pt,
//             resp: 'WU' | 'R' | 'N', estado, ref, via: 'CPDLC' | 'VOZ', cumprida, tResp }
//             estado de uma 'U': 'ABERTA' | 'STANDBY' | 'WILCO' | 'UNABLE' | 'ROGER' | 'LIDA';
//             de uma 'D': 'ENVIANDO' | 'ENVIADA' | 'RESPONDIDA'
//   fila:     mensagens a caminho { em (hora simulada da entrega), m }
//   pend:     pedidos do piloto aguardando o controle { em, id }
//   auto:     como o controle responde aos pedidos: 'APROVA' | 'NEGA' | 'MANUAL' (instrutor)
//   selcal:   chamada de voz pendente { txt, pt, t } (lâmpada SELCAL piscando)
// }
(function () {
  const sim = Painel.sim, db = Painel.navdb, fms = Painel.fms, perf = Painel.fmsPerf;

  const P = {
    VHF_NM: 200,        // alcance do enlace de dados por VHF a partir de um aeroporto da base (linha de visada, FL alto)
    T_VHF: 4, T_SAT: 10, // atraso de entrega (s) por VHF e por satélite
    T_LOGON: 12,        // tempo até o centro aceitar o logon
    T_ATC: 25,          // tempo que o controlador leva para responder a um pedido
    T_RESPOSTA: 120,    // depois disso, mensagem aberta sem resposta vira alerta âmbar
    ADSC_S: 300,        // intervalo do relatório periódico do ADS-C
    OCEANO_NM: 150,     // mais longe que isso de qualquer aeroporto, sobre o mar: espaço oceânico
    PREVISAO_S: 300,    // o próximo centro é anunciado com esta antecedência
  };
  const CENTROS = {
    SBAO: { nome: 'ATLÂNTICO', hf: 8.855 },
    SBAZ: { nome: 'AMAZÔNICO', hf: 8.855 },
    SBRE: { nome: 'RECIFE', hf: 6.649 },
    SBBS: { nome: 'BRASÍLIA', hf: 10.096 },
    SBCW: { nome: 'CURITIBA', hf: 5.526 },
  };

  const novo = () => ({ voo: '', logon: { estado: 'OFF', centro: null, t: 0 }, prox: null, enlace: null, satRede: 'AUTO',
    adsc: { on: true, ativo: false, tUlt: 0, n: 0, ult: null }, msgs: [], fila: [], pend: [], seq: 0, auto: 'APROVA', selcal: null,
    dApt: 0, tGeo: 99, idxAnt: null });
  const C = s => s.cpdlc || (s.cpdlc = novo());
  sim.state.cpdlc = novo();
  const agora = s => (s.sens ? s.sens.t : 0);
  const hora = s => (Painel.vnav ? Painel.vnav.fmtHora(Painel.vnav.hora(s)) : '');
  const fl = ft => (ft >= 10000 ? 'FL' + String(Math.round(ft / 100)).padStart(3, '0') : Math.round(ft) + ' FT');
  const lado = l => (l === 'E' ? 'LEFT' : 'RIGHT'), ladoPt = l => (l === 'E' ? 'à esquerda' : 'à direita');

  // ---------- Geografia: centro responsável e distância ao aeroporto mais próximo ----------
  function distAeroporto(lat, lon) {
    let m = 1e9;
    for (const a of db.aeroportos) { const d = db.distRumo(lat, lon, a.lat, a.lon).d; if (d < m) m = d; }
    return m;
  }
  function centroEm(lat, lon) {
    if (db.mar(lat, lon) && distAeroporto(lat, lon) > P.OCEANO_NM) return 'SBAO';
    if (lat > -12 && lon < -44) return 'SBAZ';
    if (lat > -18.5 && lon >= -44) return 'SBRE';
    return lat < -20.5 ? 'SBCW' : 'SBBS';
  }

  // ---------- Enlace ----------
  const comEnergia = s => !(Painel.energia && !Painel.energia.alimentado(s, 'DATALINK'));
  const dlOk = s => comEnergia(s) && !(s.falhas && s.falhas.datalink);
  const satOk = s => comEnergia(s) && !(s.falhas && s.falhas.satcom);
  function enlace(s) {
    if (!dlOk(s)) return null;
    if (C(s).dApt <= P.VHF_NM && !(s.falhas && s.falhas.vhfDados)) return 'VHF';
    return satOk(s) ? 'SAT' : null;
  }
  const atraso = s => (C(s).enlace === 'SAT' ? P.T_SAT : P.T_VHF);
  const conectado = s => C(s).logon.estado === 'ATIVO';

  // ---------- Catálogo de mensagens ----------
  // txt: texto padronizado; pt: tradução; resp: resposta esperada; carga: o que CARREGAR faz no FMS;
  // ok(s, d): a instrução foi cumprida? (malha fechada, para o instrutor e para as atividades)
  const f = s => s.fms;
  const UP = {
    SUBIR: { txt: d => `CLIMB TO AND MAINTAIN ${fl(d.alt)}`, pt: d => `Suba e mantenha ${fl(d.alt)}`, resp: 'WU', carga: 'crz', ok: (s, d) => s.sel.alt === d.alt },
    DESCER: { txt: d => `DESCEND TO AND MAINTAIN ${fl(d.alt)}`, pt: d => `Desça e mantenha ${fl(d.alt)}`, resp: 'WU', carga: 'crz', ok: (s, d) => s.sel.alt === d.alt },
    DIRETO: { txt: d => `PROCEED DIRECT TO ${d.fix}`, pt: d => `Prossiga direto para ${d.fix}`, resp: 'WU', carga: 'direto',
      ok: (s, d) => { const F = f(s); return !!F && F.ativo && !F.mod && !!F.pontos[F.idx] && F.pontos[F.idx].id === d.fix && !!F.de && F.de.id === 'PPOS'; } },
    ROTA: { txt: d => `CLEARED ROUTE ${d.cia}`, pt: d => `Autorizado pela rota ${d.cia}`, resp: 'WU', carga: 'rota', ok: (s, d) => { const F = f(s); return !!F && !F.mod && F.plano.cia === d.cia; } },
    OFFSET: { txt: d => `OFFSET ${d.nm} NM ${lado(d.lado)} OF ROUTE`, pt: d => `Voe paralelo, ${d.nm} NM ${ladoPt(d.lado)} da rota`, resp: 'WU', carga: 'offset',
      ok: (s, d) => { const o = f(s) && f(s).offset; return !!o && o.nm === d.nm && o.lado === d.lado; } },
    DESVIO: { txt: d => `CLEARED TO DEVIATE UP TO ${d.nm} NM ${lado(d.lado)} OF ROUTE`, pt: d => `Autorizado a desviar até ${d.nm} NM ${ladoPt(d.lado)} da rota`, resp: 'WU' },
    VEL: { txt: d => `MAINTAIN ${d.ias} KT`, pt: d => `Mantenha ${d.ias} kt`, resp: 'WU', ok: (s, d) => s.sel.ias === d.ias },
    SQUAWK: { txt: d => `SQUAWK ${d.cod}`, pt: d => `Transponder em ${d.cod}`, resp: 'WU', ok: (s, d) => s.radios.xpdr.code === d.cod },
    CONTATO: { txt: d => `CONTACT ${d.orgao} ${d.freq.toFixed(3)}`, pt: d => `Chame ${d.orgao} em ${d.freq.toFixed(3).replace('.', ',')} (voz)`, resp: 'WU', ok: (s, d) => Math.abs(s.radios.com1.a - d.freq) < 0.004 },
    TEXTO: { txt: d => d.txt, pt: () => 'Texto livre', resp: 'R' },
    NDA: { txt: d => `NEXT DATA AUTHORITY ${d.centro}`, pt: d => `Próximo centro: ${d.centro} (${CENTROS[d.centro].nome}). A conexão passa sozinha.`, resp: 'N' },
    FIM: { txt: () => 'END SERVICE', pt: () => 'Fim do serviço deste centro', resp: 'N' },
    ATUAL: { txt: d => `CURRENT ATC UNIT ${d.centro} ${CENTROS[d.centro].nome}`, pt: d => `Conectado ao centro ${CENTROS[d.centro].nome}`, resp: 'N' },
    UNABLE: { txt: d => 'UNABLE' + (d.motivo ? ' DUE TO ' + d.motivo : ''), pt: d => 'Pedido negado' + (d.motivo === 'TRAFFIC' ? ' por causa do tráfego' : ''), resp: 'N' },
    STANDBY: { txt: () => 'STANDBY', pt: () => 'Aguarde a resposta', resp: 'N' },
    ROGER: { txt: () => 'ROGER', pt: () => 'Recebido', resp: 'N' },
  };
  const DN = {
    NIVEL: { txt: d => `REQUEST ${fl(d.alt)}`, pt: d => `Peço ${fl(d.alt)}`, resp: (s, d) => [d.alt >= s.altitude ? 'SUBIR' : 'DESCER', { alt: d.alt }] },
    DIRETO: { txt: d => `REQUEST DIRECT TO ${d.fix}`, pt: d => `Peço direto para ${d.fix}`, resp: (s, d) => ['DIRETO', { fix: d.fix }] },
    DESVIO: { txt: d => `REQUEST WEATHER DEVIATION UP TO ${d.nm} NM ${lado(d.lado)} OF ROUTE`, pt: d => `Peço desviar do tempo até ${d.nm} NM ${ladoPt(d.lado)}`, resp: (s, d) => ['DESVIO', { nm: d.nm, lado: d.lado }] },
    VEL: { txt: d => `REQUEST ${d.ias} KT`, pt: d => `Peço ${d.ias} kt`, resp: (s, d) => ['VEL', { ias: d.ias }] },
    POS: { txt: d => `POSITION ${d.pos} AT ${d.hora} ${fl(d.alt)}` + (d.prox ? ` NEXT ${d.prox}` : ''), pt: () => 'Relatório de posição', resp: () => ['ROGER', {}] },
    TEXTO: { txt: d => d.txt, pt: () => 'Texto livre', resp: () => ['ROGER', {}] },
    WILCO: { txt: () => 'WILCO', pt: () => 'Cumprirei' }, UNABLE: { txt: () => 'UNABLE', pt: () => 'Não posso cumprir' },
    STANDBY: { txt: () => 'STANDBY', pt: () => 'Aguarde' }, ROGER: { txt: () => 'ROGER', pt: () => 'Recebido' },
  };

  // ---------- Fila e registro ----------
  function nova(s, dir, tipo, dados, extra) {
    const X = C(s), def = (dir === 'U' ? UP : DN)[tipo];
    const m = Object.assign({ id: ++X.seq, dir, tipo, dados: dados || {}, txt: def.txt(dados || {}), pt: def.pt(dados || {}), via: 'CPDLC', ref: null }, extra);
    if (dir === 'U') { m.resp = def.resp; m.estado = def.resp === 'N' ? 'LIDA' : 'ABERTA'; m.carregavel = !!def.carga; }
    else m.estado = 'ENVIANDO';
    return m;
  }
  // Coloca a mensagem a caminho; ela entra no registro quando o enlace a entrega.
  function despachar(s, m, espera = 0) { C(s).fila.push({ em: agora(s) + espera + atraso(s), m }); return m; }
  function entregar(s, m) {
    const X = C(s);
    m.t = agora(s); m.hora = hora(s);
    if (m.dir === 'U') {
      X.msgs.unshift(m);
      if (m.ref) { const p = X.msgs.find(x => x.id === m.ref); if (p && p.dir === 'D' && m.tipo !== 'STANDBY') p.estado = 'RESPONDIDA'; }
      if (m.resp !== 'N' && s.fms) perf.evento(s.fms, 'atcMsg');
    } else { // chegou ao controle
      m.estado = DN[m.tipo].resp ? 'ENVIADA' : 'RESPONDIDA';
      if (DN[m.tipo].resp) X.pend.push({ em: agora(s) + P.T_ATC, id: m.id });
    }
    if (X.msgs.length > 40) X.msgs.length = 40;
  }
  const msg = (s, id) => C(s).msgs.find(m => m.id === id);
  const abertas = s => C(s).msgs.filter(m => m.dir === 'U' && (m.estado === 'ABERTA' || m.estado === 'STANDBY'));
  const atrasada = s => abertas(s).some(m => agora(s) - m.t > P.T_RESPOSTA);

  // ---------- Ações do piloto ----------
  function setVoo(s, txt) {
    if (txt === 'DELETE') { C(s).voo = ''; return null; }
    if (!/^[A-Z]{2,3}\d{1,4}[A-Z]?$/.test(txt)) return 'FORMATO: PNL123';
    C(s).voo = txt; return null;
  }
  function logon(s, centro) {
    const X = C(s);
    centro = String(centro || '').toUpperCase();
    if (!CENTROS[centro]) return 'CENTRO DESCONHECIDO';
    if (!X.voo) return 'ENTRE O NÚMERO DO VOO';
    if (!enlace(s)) return 'SEM ENLACE DE DADOS';
    X.logon = { estado: 'ENVIADO', centro, t: agora(s) }; X.prox = null; X.adsc.ativo = false;
    return null;
  }
  function logoff(s) { const X = C(s); X.logon = { estado: 'OFF', centro: null, t: 0 }; X.prox = null; X.adsc.ativo = false; }
  function armarAdsc(s, on) { const A = C(s).adsc; A.on = on != null ? on : !A.on; if (!A.on) A.ativo = false; }

  // Resposta a uma mensagem do controle: 'WILCO' | 'UNABLE' | 'STANDBY' | 'ROGER'.
  function responder(s, id, r) {
    const m = msg(s, id);
    if (!m || m.dir !== 'U' || !['ABERTA', 'STANDBY'].includes(m.estado)) return 'SEM MENSAGEM ABERTA';
    if (m.via === 'CPDLC' && !conectado(s)) return 'SEM CONEXÃO';
    if (!enlace(s)) return 'SEM ENLACE DE DADOS';
    if (m.resp === 'R' ? r !== 'ROGER' && r !== 'STANDBY' : !['WILCO', 'UNABLE', 'STANDBY'].includes(r)) return 'RESPOSTA INVÁLIDA';
    m.estado = r; m.tResp = agora(s) - m.t;
    despachar(s, nova(s, 'D', r, {}, { ref: id }));
    return null;
  }
  // CARREGAR: leva o conteúdo da autorização para o FMS (rota e direto ficam como alteração: EXEC confirma).
  function carregar(s, id) {
    const m = msg(s, id), F = s.fms;
    if (!m || !m.carregavel) return 'NADA A CARREGAR';
    const d = m.dados, c = UP[m.tipo].carga;
    if (c === 'crz') return perf.setCrz(F, fl(d.alt).replace(' FT', ''));
    if (c === 'direto') return fms.diretoPara(F, s, d.fix) ? null : 'NÃO CONSTA NA BASE';
    if (c === 'rota') return fms.rotaDaCia(F, d.cia);
    if (c === 'offset') return fms.setOffset(F, d.lado + d.nm);
    return 'NADA A CARREGAR';
  }
  // Pedido ou relatório do piloto. dados conforme o tipo; devolve a mensagem de erro ou null.
  function pedir(s, tipo, dados) {
    if (!DN[tipo]) return 'PEDIDO DESCONHECIDO';
    if (!conectado(s)) return 'SEM CONEXÃO ATC';
    if (!enlace(s)) return 'SEM ENLACE DE DADOS';
    if (tipo === 'POS') {
      const F = s.fms, p = s.posFms || s, prox = F && F.ativo && F.pontos[F.idx] ? F.pontos[F.idx].id : null;
      dados = { pos: perf.fmtCoord ? perf.fmtCoord(p.lat, p.lon) : '', hora: hora(s), alt: Math.round((s.altInd != null ? s.altInd : s.altitude) / 100) * 100, prox };
    }
    const m = nova(s, 'D', tipo, dados);
    C(s).msgs.unshift(m); m.t = agora(s); m.hora = hora(s);
    C(s).fila.push({ em: agora(s) + atraso(s), m, registrada: true });
    return null;
  }

  // ---------- Controle (instrutor ou automático) ----------
  // Mensagem do controle para a aeronave. Sem conexão CPDLC, vira chamada de voz (SELCAL no HF / satélite).
  function enviar(s, tipo, dados, ref) {
    if (!UP[tipo]) return 'MENSAGEM DESCONHECIDA';
    const X = C(s);
    if (!conectado(s) || !enlace(s)) {
      X.selcal = { tipo, dados: dados || {}, txt: UP[tipo].txt(dados || {}), pt: UP[tipo].pt(dados || {}), t: agora(s) };
      return null;
    }
    despachar(s, nova(s, 'U', tipo, dados, { ref: ref || null }));
    return null;
  }
  // Resposta do controle a um pedido do piloto (aprova = a autorização correspondente).
  function decidir(s, id, aprova, motivo) {
    const X = C(s), m = msg(s, id); if (!m || m.dir !== 'D' || m.estado !== 'ENVIADA') return;
    X.pend = X.pend.filter(p => p.id !== id);
    if (!aprova) { despachar(s, nova(s, 'U', 'UNABLE', { motivo: motivo || 'TRAFFIC' }, { ref: id })); return; }
    const [tipo, dados] = DN[m.tipo].resp(s, m.dados);
    despachar(s, nova(s, 'U', tipo, dados, { ref: id }));
  }
  const pendentes = s => C(s).msgs.filter(m => m.dir === 'D' && m.estado === 'ENVIADA' && DN[m.tipo].resp);
  // Atende a chamada de voz (SELCAL no HF ou chamada por satélite): a instrução entra no registro como lida por voz.
  function atenderSelcal(s) {
    const X = C(s), c = X.selcal; if (!c) return null;
    const m = nova(s, 'U', c.tipo, c.dados, { via: 'VOZ' });
    m.estado = 'LIDA'; m.resp = 'N'; m.carregavel = false; m.t = agora(s); m.hora = hora(s);
    X.msgs.unshift(m); X.selcal = null;
    return m;
  }

  // ---------- Atualização (a cada passo da física) ----------
  function relatorioAdsc(s, motivo) {
    const A = C(s).adsc, F = s.fms, p = s.posFms || s;
    A.tUlt = agora(s); A.n++;
    A.ult = { hora: hora(s), lat: p.lat, lon: p.lon, alt: Math.round(s.altitude / 100) * 100, prox: F && F.ativo && F.pontos[F.idx] ? F.pontos[F.idx].id : null, motivo };
  }
  function update(s, dt) {
    const X = C(s), t = agora(s);
    X.tGeo += dt;
    if (X.tGeo >= 2) { // geografia: barata, mas não precisa ser a cada passo
      X.tGeo = 0;
      X.dApt = distAeroporto(s.lat, s.lon);
      X.centroAqui = centroEm(s.lat, s.lon);
      // Onde a aeronave estará daqui a alguns minutos (para anunciar o próximo centro).
      const gs = s.gs != null ? s.gs : s.ias, trk = (s.trk != null ? s.trk : s.heading + (s.varMag || 0)); // trajetória verdadeira
      const [la, lo] = db.destino(s.lat, s.lon, trk, gs * P.PREVISAO_S / 3600);
      X.centroFrente = centroEm(la, lo);
    }
    X.enlace = enlace(s);
    if (!comEnergia(s)) { if (X.logon.estado !== 'OFF') logoff(s); X.fila = []; X.pend = []; return; }

    // Logon: aceito pelo centro da região ou pelo próximo; outro centro não responde.
    const Lg = X.logon;
    if (Lg.estado === 'ENVIADO' && t - Lg.t >= P.T_LOGON && X.enlace) {
      if (Lg.centro === X.centroAqui || Lg.centro === X.centroFrente) {
        Lg.estado = 'ATIVO';
        despachar(s, nova(s, 'U', 'ATUAL', { centro: Lg.centro }));
        if (X.adsc.on) { X.adsc.ativo = true; relatorioAdsc(s, 'CONTRATO'); }
      } else Lg.estado = 'REJEITADO';
    }
    // Troca de centro: anúncio antes da fronteira e passagem automática ao cruzá-la.
    if (Lg.estado === 'ATIVO' && X.enlace) {
      const outro = X.centroAqui && X.centroAqui !== Lg.centro ? X.centroAqui : X.centroFrente; // já cruzou (reposicionada) ou vai cruzar
      if (!X.prox && outro && outro !== Lg.centro) { X.prox = outro; despachar(s, nova(s, 'U', 'NDA', { centro: X.prox })); }
      if (X.prox && X.centroAqui === X.prox) {
        despachar(s, nova(s, 'U', 'FIM', {}));
        Lg.centro = X.prox; X.prox = null;
        despachar(s, nova(s, 'U', 'ATUAL', { centro: Lg.centro }), 3);
      }
      if (X.prox && X.centroFrente === Lg.centro && X.centroAqui === Lg.centro) X.prox = null; // voltou atrás
    }
    // ADS-C: periódico e ao passar por um ponto da rota.
    const A = X.adsc;
    if (Lg.estado === 'ATIVO' && A.on && X.enlace) {
      if (!A.ativo) { A.ativo = true; relatorioAdsc(s, 'CONTRATO'); }
      const idx = s.fms && s.fms.ativo ? s.fms.idx : null;
      if (X.idxAnt != null && idx != null && idx !== X.idxAnt) relatorioAdsc(s, 'PONTO');
      else if (t - A.tUlt >= P.ADSC_S) relatorioAdsc(s, 'PERIÓDICO');
      X.idxAnt = idx;
    } else if (Lg.estado !== 'ATIVO') A.ativo = false;

    // Entregas (só com enlace; sem ele, as mensagens esperam).
    if (X.enlace) {
      for (const q of X.fila.filter(q => t >= q.em)) {
        X.fila.splice(X.fila.indexOf(q), 1);
        if (q.registrada) { q.m.estado = DN[q.m.tipo].resp ? 'ENVIADA' : 'RESPONDIDA'; if (DN[q.m.tipo].resp) X.pend.push({ em: t + P.T_ATC, id: q.m.id }); }
        else if (q.m.dir === 'U') entregar(s, q.m);
        // respostas WILCO/UNABLE/ROGER do piloto não entram no registro como linha própria: o estado da mensagem já mostra
      }
      // O controle responde aos pedidos.
      if (X.auto !== 'MANUAL') for (const p of X.pend.filter(p => t >= p.em)) decidir(s, p.id, X.auto === 'APROVA');
    }
    // O aviso MENSAGEM ATC do CDU sai sozinho quando não há mais mensagem aberta.
    if (s.fms && s.fms.msgs && !abertas(s).length) { const i = s.fms.msgs.lista.indexOf('atcMsg'); if (i >= 0) s.fms.msgs.lista.splice(i, 1); }
    // Malha fechada: a instrução aceita foi cumprida?
    for (const m of X.msgs) if (m.dir === 'U' && m.estado === 'WILCO' && !m.cumprida && UP[m.tipo].ok && UP[m.tipo].ok(s, m.dados)) m.cumprida = true;
  }

  if (perf.EVENTOS) perf.EVENTOS.atcMsg = 'MENSAGEM ATC';
  const reset = s => { s.cpdlc = Object.assign(novo(), { voo: C(s).voo, auto: C(s).auto, satRede: C(s).satRede }); };

  Painel.cpdlc = { P, CENTROS, UP, DN, novo, reset, estado: C, centroEm, distAeroporto, enlace, satOk, dlOk, conectado, setVoo, logon, logoff, armarAdsc,
    responder, carregar, pedir, enviar, decidir, pendentes, atenderSelcal, abertas, atrasada, msg, update };
})();
