// FMS: inicialização e desempenho (etapa F1 do PLANO.md). Cálculos puros, testáveis sem página; o CDU (cdu.js) só
// mostra e recebe os dados. Tudo fica em s.fms.init (entradas do piloto) e s.fms.msgs (fila de mensagens).
//
// Os números de desempenho saem do PRÓPRIO modelo de voo (sim.js: estol pelo peso, razão de subida e fluxo de
// combustível) ou de fórmulas fictícias declaradas aqui. Nada vem de aeronaves reais (regra 1 do CLAUDE.md).
//
// s.fms.init = {
//   base:    { ativa, prox }         → ciclos AIRAC instalados (número do ciclo desde a referência)
//   zfw, reserva, ci, crz            → PERF INIT (kg, kg, 0–999, pés); null = não preenchido
//   to:      { flaps }               → TAKEOFF REF (velocidades aceitas vão para s.sel.v1/vr/v2)
//   app:     { flaps, vref }         → APPROACH REF (VREF aceita vai para s.sel.vref)
// }
// O peso que o FMS usa é ZFW DIGITADO + combustível medido: um ZFW errado dá velocidades erradas (exercício).
(function () {
  const sim = Painel.sim, db = Painel.navdb;
  const { clamp } = Painel.util;
  const K = sim.K;

  const P = {
    AIRAC_REF: Date.UTC(2025, 0, 23), // ciclo AIRAC 2501 (os ciclos têm 28 dias)
    DIA: 864e5,
    TETO: 41000,                      // teto fictício da aeronave (ft)
    MAX_K: 0.55,                      // ft de teto perdidos por kg acima de 26.000 kg (tabela fictícia)
    OPT_MARGEM: 2000,                 // altitude ótima ≈ 2.000 ft abaixo da máxima
    VENTO_MED_NM: 200, VENTO_MED_FT: 2000, // vento medido: vale até esta distância, se a esta margem do nível de cruzeiro
    VR_MIN: 120, VREF_MIN: 120,       // mínimos fictícios (controle no solo e no ar)
    VERIF_POS_NM: 5,                  // diferença IRS × GPS que dispara VERIFIQUE POSIÇÃO
    DESC_NM_POR_1000: 3,              // descida: 3 NM por 1.000 ft
  };
  const MESES = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];

  function novoInit() {
    // vclb/vcrz/vdes, ventoCrz, ventosDes e rta: páginas VNAV (vnav.js).
    return { base: null, zfw: null, reserva: null, ci: null, crz: null, to: { flaps: null }, app: { flaps: null, vref: null },
      vclb: null, vcrz: null, vdes: null, ventoCrz: null, ventosDes: [null, null, null], rta: null };
  }
  const init = f => f.init || (f.init = novoInit());
  const noSolo = s => s.altitude <= s.env.terrain + 1;

  // ---------- Base de dados: ciclos AIRAC ----------
  function ciclo(k) {
    const ini = new Date(P.AIRAC_REF + k * 28 * P.DIA), fim = new Date(ini.getTime() + 27 * P.DIA);
    const ano = ini.getUTCFullYear();
    const primeiro = P.AIRAC_REF + Math.ceil((Date.UTC(ano, 0, 1) - P.AIRAC_REF) / (28 * P.DIA)) * 28 * P.DIA;
    const n = Math.round((ini.getTime() - primeiro) / (28 * P.DIA)) + 1;
    const d = x => String(x.getUTCDate()).padStart(2, '0') + MESES[x.getUTCMonth()];
    return { k, id: String(ano % 100).padStart(2, '0') + String(n).padStart(2, '0'), ini, fim,
      texto: `${d(ini)}-${d(fim)}/${String(fim.getUTCFullYear() % 100).padStart(2, '0')}` };
  }
  const cicloEm = (agora = Date.now()) => Math.floor((agora - P.AIRAC_REF) / (28 * P.DIA));
  function base(f, agora) {
    const I = init(f);
    if (!I.base) { const k = cicloEm(agora); I.base = { ativa: k, prox: k + 1 }; }
    return I.base;
  }
  const baseVencida = (f, agora = Date.now()) => base(f, agora).ativa !== cicloEm(agora);
  // A troca de base só pode ser feita no solo.
  function trocarBase(f, s) {
    if (!noSolo(s)) return 'SÓ NO SOLO';
    const b = base(f); [b.ativa, b.prox] = [b.prox, b.ativa];
    return null;
  }

  // ---------- Velocidades e altitudes ----------
  // Velocidades econômicas pelo cost index (custo do tempo ÷ custo do combustível): 0 = mais lento e econômico.
  function econ(ci) {
    const c = clamp(ci == null ? 0 : ci, 0, 999), x = Math.min(c, 200) / 200; // acima de 200 quase não muda
    return {
      clbIas: Math.round(250 + 45 * x), clbMach: +(0.68 + 0.06 * x).toFixed(2),
      crzMach: +(0.70 + 0.08 * x).toFixed(2),
      desIas: Math.round(250 + 60 * x), desMach: +(0.70 + 0.08 * x).toFixed(2),
    };
  }
  // IAS de cruzeiro numa altitude (Mach econômica, sem passar da Vmo/Mmo).
  const iasCruzeiro = (alt, ci) => Math.min(sim.iasParaMach(econ(ci).crzMach, alt), sim.vmoAt(alt) - 10, 280);
  function altitudes(gw) {
    const max = Math.min(P.TETO, Math.floor((P.TETO - Math.max(0, gw - 26000) * P.MAX_K) / 100) * 100);
    return { max, opt: Math.floor((max - P.OPT_MARGEM) / 100) * 100 };
  }
  // Pista de decolagem do plano (origem + pista escolhida em DEP/ARR): comprimento entre as cabeceiras, em metros.
  const numPista = k => +String(k).replace(/\D/g, '');
  function pistaDecolagem(f) {
    const p = f.mod || f.plano, rw = p && p.procs && p.procs.pistaDep, apt = p && p.orig && db.buscar(p.orig);
    const pis = apt && apt.pistas; if (!rw || !pis || !pis[rw]) return null;
    const n = (numPista(rw) + 17) % 36 + 1, lado = { L: 'R', R: 'L', C: 'C' }[String(rw).slice(-1)] || '';
    const op = Object.keys(pis).find(k => numPista(k) === n && k.replace(/[\d~]/g, '') === lado); if (!op) return null;
    const d = db.distRumo(pis[rw][0], pis[rw][1], pis[op][0], pis[op][1]).d;
    return { apt: apt.id, rw, m: Math.round(d * 1852), elev: pis[rw][2] != null ? pis[rw][2] : apt.elev || 0 };
  }
  // Distância de aceleração e parada (m): acelera com os dois motores até V1, 2 s de reação e freia com a manete
  // atrás. Mesmas contas do modelo de voo no solo (sim.js), sem vento nem reversores.
  function acelParada(v1, flaps, gw, elev = 0) {
    const fp = sim.fatorPeso(gw), tf = sim.tasFactor(elev), dt = 0.1, KM = 1852 / 3600;
    let d = 0;
    for (let v = 0; v < v1;) { d += v * tf * dt * KM; v += (sim.K.THRUST_MAX * sim.lapse(elev) - sim.dragAt(v, 0, flaps, 1) - sim.K.GROUND_FRICTION) / fp * dt; }
    d += v1 * tf * 2 * KM;
    for (let v = v1; v > 0;) { d += v * tf * dt * KM; v -= (sim.dragAt(v, 0, flaps, 1) + sim.K.GROUND_FRICTION + sim.K.BRAKE) / fp * dt; }
    return Math.round(d);
  }
  // V1 normal = VR − 3. Com a pista conhecida, a V1 baixa até a aceleração-parada caber (piso: VR − 25); se nem assim
  // couber, "curta" = true (peso demais para a pista).
  function vDecolagem(flaps, gw, pista) {
    const vr = Math.max(P.VR_MIN, Math.round(sim.vEstol(flaps, 0, gw) * 1.35));
    const r = { v1: vr - 3, vr, v2: vr + 8 };
    if (pista) {
      while (r.v1 > vr - 25 && acelParada(r.v1, flaps, gw, pista.elev) > pista.m) r.v1--;
      r.asd = acelParada(r.v1, flaps, gw, pista.elev); r.curta = r.asd > pista.m; r.limitada = r.v1 < vr - 3;
    }
    return r;
  }
  // VREF: 1,45 × o estol do modelo (o estol do sim.js é o do ângulo de ataque crítico, sem margem de rajada), o que
  // deixa a aproximação compatível com o voo guiado e com a estabilidade do modelo.
  const vref = (flaps, gw) => Math.max(P.VREF_MIN, Math.round(sim.vEstol(flaps, 0, gw) * 1.45));

  // Peso conhecido pelo FMS: ZFW digitado + combustível medido (null sem ZFW).
  const gwFms = (f, s) => init(f).zfw == null ? null : init(f).zfw + s.fuelQty;

  // ---------- Previsões ----------
  // Combustível e tempo para voar "dist" NM a partir da altitude atual: subida com empuxo máximo até o nível de
  // cruzeiro, cruzeiro na Mach econômica e descida em marcha lenta (3 NM por 1.000 ft). Sem vento (chega na F3).
  function viagem(dist, alt0, crz, gw, ci, elevDest = 0, opc = {}) {
    const E = econ(ci);
    let t = 0, kg = 0, resto = dist;
    // Descida
    const altDes = Math.max(alt0, crz), hDes = Math.max(0, altDes - elevDest);
    let dDes = hDes / 1000 * P.DESC_NM_POR_1000;
    // Subida
    let dClb = 0, tClb = 0, kgClb = 0;
    if (crz > alt0 + 300) {
      const meio = (alt0 + crz) / 2, ias = Math.min(E.clbIas, sim.iasParaMach(E.clbMach, meio));
      const roc = Math.max(500, sim.razaoSubida(ias, meio, gw));
      tClb = (crz - alt0) / roc;                         // min
      dClb = sim.tas(ias, meio) * tClb / 60;
      kgClb = sim.fluxoMax(meio) * tClb / 60;
    }
    // Rota curta: subida e descida não cabem; corta as duas na proporção.
    if (dClb + dDes > dist && dClb + dDes > 0) {
      const r = dist / (dClb + dDes); dClb *= r; tClb *= r; kgClb *= r; dDes *= r;
    }
    t += tClb; kg += kgClb; resto -= dClb + dDes;
    // Cruzeiro
    // opc.proa: vento de proa (+) ou cauda (−) no cruzeiro, em kt (VNAV, F3); opc.iasCrz: velocidade selecionada.
    const altC = Math.max(alt0, crz), iasC = opc.iasCrz || iasCruzeiro(altC, ci);
    const tasC = Math.max(150, sim.tas(iasC, altC)), gsC = Math.max(100, tasC - (opc.proa || 0));
    const ffC = sim.fluxoNivelado(iasC, altC, gw - kg) || sim.fluxoMax(altC);
    const tC = Math.max(0, resto) / gsC * 60;
    t += tC; kg += ffC * tC / 60;
    // Descida (marcha lenta, TAS média no meio da descida)
    const meioD = (altC + elevDest) / 2, tasD = Math.max(150, sim.tas(Math.min(E.desIas, 250), meioD));
    const tD = dDes / tasD * 60;
    t += tD; kg += sim.fluxoMinimo(meioD) * tD / 60;
    return { min: t, kg };
  }

  // Distância até o destino: pela rota ativa (do ponto atual) ou, sem rota ativa, pela rota inteira.
  function distDestino(f, s) {
    if (f.ativo && f.out && f.out.valid) return f.out.distDest;
    const pts = f.ativo ? f.pontos : Painel.fms.resolve(f.mod || f.plano);
    if (pts.length < 2) return null;
    let d = 0; for (let k = 0; k < pts.length - 1; k++) d += db.distRumo(pts[k].lat, pts[k].lon, pts[k + 1].lat, pts[k + 1].lon).d;
    return d;
  }
  // Vento que o FMS mede agora (TAS e rumo × velocidade e trajetória no solo): só em voo. Direção verdadeira, de onde sopra.
  const ventoMedido = s => noSolo(s) || !(s.windSpd >= 1) ? null : { dir: s.windDir, vel: s.windSpd };
  // Componente de proa (+) para uma previsão de "dist" NM no rumo verdadeiro "trk". Perto do nível de cruzeiro, o
  // vento MEDIDO vale para os próximos 200 NM e o digitado (VNAV CRZ) para o resto; sem vento digitado, o medido
  // vale para tudo. Longe do nível de cruzeiro (subida/descida), só o digitado.
  function ventoPrevisto(f, s, trk, dist, crz) {
    const I = init(f), comp = w => (w ? w.vel * Math.cos((w.dir - trk) * Math.PI / 180) : 0);
    const med = crz != null && s.altitude >= crz - P.VENTO_MED_FT ? ventoMedido(s) : null;
    if (!med) return comp(I.ventoCrz);
    if (!I.ventoCrz || !(dist > P.VENTO_MED_NM)) return comp(med);
    return (comp(med) * P.VENTO_MED_NM + comp(I.ventoCrz) * (dist - P.VENTO_MED_NM)) / dist;
  }
  // Previsão no destino: distância, tempo (min), combustível previsto na chegada (EFOB) e peso de pouso.
  function prever(f, s) {
    const I = init(f), gw = gwFms(f, s), p = f.mod || f.plano;
    const dist = distDestino(f, s);
    if (dist == null || gw == null) return null;
    const dest = p.dest && db.buscar(p.dest), elev = dest && dest.elev != null ? dest.elev : 0;
    const crz = I.crz != null ? I.crz : Math.max(s.altitude, 10000);
    // Vento de cruzeiro: componente na direção do destino (ver ventoPrevisto).
    let proa = 0;
    if (dest) { const pos = s.posFms || s; proa = ventoPrevisto(f, s, db.distRumo(pos.lat, pos.lon, dest.lat, dest.lon).b, dist, crz); }
    const v = viagem(dist, s.altitude, crz, gw, I.ci, elev, { proa, iasCrz: I.vcrz });
    return { dist, min: v.min, kg: v.kg, efob: s.fuelQty - v.kg, gwPouso: gw - v.kg };
  }

  // ---------- Entradas (validação; devolvem a mensagem de erro ou null) ----------
  function apagarVelocidades(f, s) {
    if (s.sel.v1 == null && s.sel.vr == null && s.sel.v2 == null) return;
    s.sel.v1 = s.sel.vr = s.sel.v2 = null;
    if (noSolo(s)) evento(f, 'vDel');
  }
  function setZfw(f, s, kg) {
    if (!(kg >= K.BOW && kg <= K.MZFW)) return 'FORA DA FAIXA';
    init(f).zfw = Math.round(kg); apagarVelocidades(f, s); return null;
  }
  // Peso bruto digitado: o FMS calcula o ZFW (peso bruto − combustível).
  const setGw = (f, s, kg) => setZfw(f, s, kg - s.fuelQty);
  function setReserva(f, kg) { if (!(kg >= 0 && kg <= 5000)) return 'FORA DA FAIXA'; init(f).reserva = Math.round(kg); return null; }
  function setCi(f, ci) { if (!(ci >= 0 && ci <= 999) || ci % 1) return 'FORA DA FAIXA'; init(f).ci = ci; return null; }
  // Nível de cruzeiro: "FL350", "350" (nível) ou "35000" (pés).
  function lerAltitude(txt) {
    const m = /^(FL)?(\d{2,5})$/.exec(String(txt).trim().toUpperCase()); if (!m) return null;
    const n = +m[2];
    return m[1] || n < 1000 ? n * 100 : n;
  }
  function setCrz(f, txt) {
    const ft = lerAltitude(txt);
    if (ft == null || ft < 1000 || ft > P.TETO) return 'FORA DA FAIXA';
    init(f).crz = ft; return null;
  }
  function setFlapsDecolagem(f, s, fl) {
    if (fl !== 10 && fl !== 20) return 'FLAPS 10 OU 20';
    init(f).to.flaps = fl; apagarVelocidades(f, s); return null;
  }
  // Aceita a velocidade calculada (valor null) ou uma digitada pelo piloto.
  function aceitarVelocidade(f, s, qual, valor) {
    const I = init(f), gw = gwFms(f, s);
    if (valor == null) {
      if (gw == null || !I.to.flaps) return 'FALTA ZFW OU FLAPS';
      const d = vDecolagem(I.to.flaps, gw, pistaDecolagem(f));
      if (d.curta) evento(f, 'pistaCurta');
      valor = d[qual];
    }
    if (!(valor >= 80 && valor <= 200)) return 'FORA DA FAIXA';
    s.sel[qual] = Math.round(valor);
    if (s.sel.v1 != null && s.sel.vr != null && s.sel.v1 > s.sel.vr) { s.sel[qual] = null; return 'V1 MAIOR QUE VR'; }
    return null;
  }
  function aceitarVref(f, s, flaps) {
    const prev = prever(f, s), gw = prev ? prev.gwPouso : gwFms(f, s);
    if (gw == null) return 'FALTA ZFW';
    const I = init(f);
    I.app.flaps = flaps; I.app.vref = vref(flaps, gw); s.sel.vref = I.app.vref;
    return null;
  }

  // Posição do IRS digitada no POS INIT: "S2326.1W04628.4" (graus e minutos).
  function lerCoord(txt) {
    const m = /^([NS])(\d{2})(\d{2}(?:\.\d+)?)([EW])(\d{3})(\d{2}(?:\.\d+)?)$/.exec(String(txt).replace(/[°\s]/g, '').toUpperCase());
    if (!m || +m[3] >= 60 || +m[6] >= 60) return null;
    const lat = (+m[2] + m[3] / 60) * (m[1] === 'S' ? -1 : 1), lon = (+m[5] + m[6] / 60) * (m[4] === 'W' ? -1 : 1);
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat, lon };
  }
  const fmtCoord = (lat, lon) => {
    const g = (v, n, ns) => { const a = Math.abs(v), d = Math.floor(a); let mi = (a - d) * 60; return `${v < 0 ? ns[1] : ns[0]}${String(d).padStart(n, '0')}${mi.toFixed(1).padStart(4, '0')}`; };
    return g(lat, 2, 'NS') + g(lon, 3, 'EW');
  };

  // Previsões para as páginas, recalculadas no máximo 2 vezes por segundo (a conta da viagem é pequena, mas a
  // página PROG e as mensagens a pedem a cada quadro).
  let cache = { t: -1, f: null, v: null };
  function previsao(f, s) {
    const t = s.sens ? s.sens.t : 0;
    if (cache.f !== f || Math.abs(t - cache.t) > 0.5 || cache.t < 0) cache = { t, f, v: prever(f, s) };
    return cache.v;
  }

  // ---------- Mensagens do FMS ----------
  // Cada mensagem aparece no rascunho do CDU enquanto a condição valer; CLR a apaga até a condição sumir e voltar.
  // As de evento (ex.: velocidades apagadas) ficam até o CLR.
  const MSGS = [
    { k: 'irsPos', t: 'ENTRE POSIÇÃO DO IRS', c: s => !!s.sens && s.sens.irs.estado === 'ALIGN' && !s.sens.irs.posOk },
    { k: 'base', t: 'BASE DE DADOS VENCIDA', c: (s, f) => baseVencida(f) },
    { k: 'pos', t: 'VERIFIQUE POSIÇÃO', c: s => !!s.sens && s.sens.fusao.gpsIrs != null && s.sens.fusao.gpsIrs > P.VERIF_POS_NM },
    { k: 'rnp', t: 'UNABLE RNP', c: s => !!(s.sens && s.sens.fusao.unable) },
    { k: 'mtow', t: 'PESO ACIMA DO MÁXIMO', c: (s, f) => noSolo(s) && gwFms(f, s) != null && gwFms(f, s) > K.MTOW },
    { k: 'maxAlt', t: 'NÍVEL ACIMA DO MÁXIMO', c: (s, f) => init(f).crz != null && gwFms(f, s) != null && init(f).crz > altitudes(gwFms(f, s)).max },
    { k: 'comb', t: 'COMBUSTÍVEL INSUFICIENTE', c: (s, f) => { const p = init(f).reserva != null && previsao(f, s); return !!p && p.efob < init(f).reserva; } },
  ];
  const EVENTOS = { vDel: 'VELOCIDADES DE DECOLAGEM APAGADAS', pistaCurta: 'PISTA CURTA PARA O PESO' };
  const fila = f => f.msgs || (f.msgs = { lista: [], apagadas: {} });
  function evento(f, k) { const M = fila(f); if (!M.lista.includes(k)) M.lista.unshift(k); }
  function update(s) {
    const f = s.fms; if (!f) return;
    const M = fila(f);
    for (const m of MSGS) {
      const on = m.c(s, f);
      if (on && !M.lista.includes(m.k) && !M.apagadas[m.k]) M.lista.push(m.k);
      if (!on) { M.lista = M.lista.filter(k => k !== m.k); delete M.apagadas[m.k]; }
    }
  }
  const textoMsg = k => EVENTOS[k] || (MSGS.find(m => m.k === k) || {}).t || k;
  const msgAtual = f => { const M = fila(f); return M.lista.length ? { k: M.lista[0], texto: textoMsg(M.lista[0]) } : null; };
  function apagarMsg(f) {
    const M = fila(f), k = M.lista.shift();
    if (k && !EVENTOS[k]) M.apagadas[k] = true;
  }

  // Inicialização "já feita pela tripulação" (cenários em voo).
  function preencher(f, s, o = {}) {
    const I = init(f);
    base(f);
    I.zfw = s.zfw; I.reserva = o.reserva != null ? o.reserva : 1200; I.ci = o.ci != null ? o.ci : 40;
    I.crz = o.crz != null ? o.crz : Math.max(10000, s.sel.alt, Math.round(s.altitude / 1000) * 1000);
  }

  if (sim.state.fms) init(sim.state.fms);
  Painel.fmsPerf = { P, novoInit, ciclo, cicloEm, base, baseVencida, trocarBase, econ, iasCruzeiro, altitudes, ventoMedido, ventoPrevisto, vDecolagem, pistaDecolagem, acelParada, vref,
    gwFms, viagem, prever, previsao, setZfw, setGw, setReserva, setCi, setCrz, lerAltitude, setFlapsDecolagem, aceitarVelocidade,
    aceitarVref, lerCoord, fmtCoord, update, msgAtual, apagarMsg, evento, preencher, MSGS, EVENTOS };
})();
