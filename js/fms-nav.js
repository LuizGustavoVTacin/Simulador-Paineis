// Navegação e combustível do FMS (etapa F4 do PLANO.md): sensores (inibir fontes e estações), RNP do piloto,
// atualização da posição, sintonia automática dos NAV, FIX INFO, monitoramento de combustível, alternado e
// aeroportos mais próximos, e motor inoperante (teto e velocidade de "drift down").
//
// Estado em s.fms.nav = { inib: { GPS, DMEDME, VORDME }, inibEst: [ids], rnp, auto: { nav1, nav2 }, autoFreq, fix }
// (lido também por sensores.js), s.fms.comb = { inicial, usado, tot } e s.fms.altn (aeroporto alternado).
// O offset lateral fica em fms.js (s.fms.offset), porque muda a orientação.
// Números da aeronave fictícios (regra 1).
(function () {
  const sim = Painel.sim, db = Painel.navdb, fms = Painel.fms, perf = Painel.fmsPerf;
  const { clamp, mod, angDiff } = Painel.util;

  const P = {
    DISC_KG: 250,          // diferença totalizador × calculado que dispara a mensagem
    SALTO_KG: 30,          // salto do totalizador num passo = abastecimento/ajuste do instrutor (não é vazamento)
    AUTO_S: 2,             // s entre escolhas da sintonia automática
    AUTO_ALC: 130,         // NM: VOR usados pela sintonia automática
    ILS_NM: 40,            // NM do destino em que o NAV 1 automático passa para o ILS da aproximação
    PISTA_MIN_M: 1600,     // pista mínima para os aeroportos mais próximos (m, entre cabeceiras)
    TETO1: 25000, TETO1_K: 0.6, // teto com um motor (fictício): 25.000 ft a 26 t, menos 0,6 ft por kg acima
    VDD_FATOR: 1.9,        // velocidade de drift down = 1,9 × estol limpo (fictício)
    SOBREVOO_NM: 10,       // atualização no sobrevoo: o fixo precisa estar a menos disso da posição do FMS
  };

  const novoNav = () => ({ inib: { GPS: false, DMEDME: false, VORDME: false }, inibEst: [], rnp: null,
    auto: { nav1: false, nav2: false }, autoFreq: {}, fix: null, tAuto: 99 });
  const nav = f => f.nav || (f.nav = novoNav());

  // ---------- Sensores ----------
  const FONTES = ['GPS', 'DMEDME', 'VORDME'];
  function inibir(f, fonte, on) { if (!FONTES.includes(fonte)) return 'ENTRADA INVÁLIDA'; nav(f).inib[fonte] = on == null ? !nav(f).inib[fonte] : !!on; return null; }
  function inibirEstacao(f, k, id) {
    const N = nav(f);
    if (id === 'DELETE') { N.inibEst.splice(k, 1); return null; }
    const x = db.buscar(id);
    if (!x || !(db.vor.includes(x) || db.dmeSo.includes(x))) return 'NÃO É VOR/DME';
    if (!N.inibEst.includes(id)) { if (k < N.inibEst.length) N.inibEst[k] = id; else if (N.inibEst.length < 2) N.inibEst.push(id); else return 'MÁXIMO 2 ESTAÇÕES'; }
    return null;
  }
  // RNP digitada pelo piloto (null = a da fase do voo).
  function setRnp(f, txt) {
    if (txt === 'DELETE') { nav(f).rnp = null; return null; }
    const v = +String(txt).replace(',', '.');
    if (!(v >= 0.1 && v <= 10)) return 'FORA DA FAIXA';
    nav(f).rnp = v; return null;
  }
  // Atualização da posição do FMS por uma fonte (GPS, DME/DME, VOR/DME) ou no sobrevoo de um fixo.
  function atualizarPos(s, fonte) {
    const S = s.sens; if (!S) return 'SEM SENSORES';
    const F = S.fusao;
    const src = { GPS: S.gps, DMEDME: S.dmedme, VORDME: S.vordme }[fonte];
    if (!src || !src.valid) return 'FONTE INVÁLIDA';
    F.err = { ...src.err }; F.anp = src.anp; F.irsAnt = S.irs.valid ? { ...S.irs.err } : null;
    return null;
  }
  function sobrevoo(s, id) {
    const x = db.buscar(id); if (!x) return 'NÃO CONSTA NA BASE';
    const S = s.sens; if (!S) return 'SEM SENSORES';
    const pos = s.posFms || s;
    if (db.distRumo(pos.lat, pos.lon, x.lat, x.lon).d > P.SOBREVOO_NM) return 'FIXO MUITO LONGE';
    // A posição do FMS passa a ser a do fixo (o erro é a distância real entre a aeronave e o fixo).
    const F = S.fusao, cosl = Math.max(0.2, Math.cos(s.lat * Math.PI / 180));
    F.err = { e: (x.lon - s.lon) * 60 * cosl, n: (x.lat - s.lat) * 60 };
    F.anp = Math.max(F.anp > 1 ? 1 : F.anp, 0.5); F.irsAnt = S.irs.valid ? { ...S.irs.err } : null;
    return null;
  }

  // ---------- Sintonia automática ----------
  // NAV 1: o ILS da aproximação perto do destino; antes, como o NAV 2, o melhor VOR com DME para a atualização
  // rho-theta (perto, à frente na rota, ouvido). O piloto que sintoniza à mão (CDU ou pedestal) passa para MAN.
  function iluDaAproximacao(f) {
    const p = f.plano || {}, apt = p.dest, app = p.procs && p.procs.app;
    const x = app && (fms.procedimentos(apt).app || []).find(a => a.nome === app);
    return x && x.ils ? db.ils.find(i => i.id === x.ils) : null;
  }
  function candidatosVor(s, f) {
    const pos = s.posFms || s, inib = nav(f).inibEst;
    const prox = f.ativo ? f.pontos.slice(f.idx, f.idx + 4).map(p => p.id) : [];
    return db.vor.filter(v => v.dme !== false && !inib.includes(v.id)).map(v => {
      const r = db.distRumo(pos.lat, pos.lon, v.lat, v.lon), los = Painel.nav.linhaDeVisada(s.altitude - (v.elev || 0));
      return { v, d: r.d, nota: r.d - (prox.includes(v.id) ? 40 : 0) };
    }).filter(c => c.d <= Math.min(P.AUTO_ALC, Painel.nav.linhaDeVisada(s.altitude - (c.v.elev || 0)))).sort((a, b) => a.nota - b.nota);
  }
  function sintoniaAuto(s, f) {
    const N = nav(f), R = s.radios;
    for (const k of ['nav1', 'nav2']) if (N.auto[k] && N.autoFreq[k] != null && Math.abs(R[k].a - N.autoFreq[k]) > 0.001) N.auto[k] = false; // mexeram à mão
    if (!N.auto.nav1 && !N.auto.nav2) return;
    const vors = candidatosVor(s, f);
    const usar = (k, freq, crs) => { R[k].a = freq; N.autoFreq[k] = freq; if (crs != null) s.sel[k === 'nav1' ? 'crs1' : 'crs2'] = crs; };
    let usado = null;
    if (N.auto.nav1) {
      const il = iluDaAproximacao(f), o = f.out || {};
      if (il && o.valid && o.distDest < P.ILS_NM) usar('nav1', il.freq, Math.round(mod(il.cursoV - db.varMag(il.lat, il.lon), 360)));
      else if (vors[0]) { usar('nav1', vors[0].v.freq); usado = vors[0].v.id; }
    }
    if (N.auto.nav2) { const c = vors.find(x => x.v.id !== usado) || vors[0]; if (c) usar('nav2', c.v.freq); }
  }
  function setAuto(f, s, k, on) {
    const N = nav(f); N.auto[k] = on == null ? !N.auto[k] : !!on; N.autoFreq[k] = null; N.tAuto = 99;
    if (N.auto[k]) sintoniaAuto(s, f);
  }

  // ---------- FIX INFO ----------
  // Fixo de referência, radial e/ou distância: onde a rota cruza a radial e o círculo, e o través do fixo
  // (distância pela rota, hora e altitude prevista pelo VNAV).
  function setFix(f, campo, txt) {
    const N = nav(f);
    if (campo === 'fix') {
      if (txt === 'DELETE') { N.fix = null; return null; }
      const x = db.buscar(txt); if (!x) return 'NÃO CONSTA NA BASE';
      N.fix = { id: x.id, lat: x.lat, lon: x.lon, decl: db.varMag(x.lat, x.lon), radial: null, dist: null }; return null;
    }
    if (!N.fix) return 'ENTRE O FIXO';
    if (txt === 'DELETE') { N.fix[campo] = null; return null; }
    const v = +txt;
    if (campo === 'radial') { if (!/^\d{1,3}$/.test(txt) || v > 360) return 'ENTRADA INVÁLIDA'; N.fix.radial = v % 360; return null; }
    if (!(v >= 1 && v <= 500)) return 'FORA DA FAIXA';
    N.fix.dist = v; return null;
  }
  // Trechos da rota à frente, da posição estimada (com distâncias acumuladas).
  function trechos(s, f) {
    const pos = s.posFms || s, L = [];
    if (!f.ativo || !f.pontos[f.idx]) return L;
    let a = { lat: pos.lat, lon: pos.lon }, d = 0;
    for (let k = f.idx; k < f.pontos.length; k++) {
      const b = f.pontos[k]; if (b.proc === 'MA') break;
      const r = db.distRumo(a.lat, a.lon, b.lat, b.lon);
      L.push({ a, b, d0: d, len: r.d, brg: r.b }); d += r.d; a = b;
    }
    return L;
  }
  const pontoNoTrecho = (t, x) => { const c = db.destino(t.a.lat, t.a.lon, t.brg, x); return { lat: c[0], lon: c[1] }; };
  function fixInfo(s, f) {
    const X = nav(f).fix; if (!X) return null;
    const pos = s.posFms || s, r = db.distRumo(X.lat, X.lon, pos.lat, pos.lon);
    const out = { id: X.id, radialAtual: Math.round(mod(r.b - X.decl, 360)) || 360, distAtual: r.d, radial: X.radial, dist: X.dist };
    const L = trechos(s, f);
    if (!L.length) return out;
    const V = Painel.vnav && Painel.vnav.estado(s);
    const altEm = d => {
      if (!V || !V.prev.length) return null;
      if (d <= V.prev[0].d) return s.altitude + (V.prev[0].alt - s.altitude) * d / Math.max(0.1, V.prev[0].d);
      for (let i = 1; i < V.prev.length; i++) if (d <= V.prev[i].d) return V.prev[i - 1].alt + (V.prev[i].alt - V.prev[i - 1].alt) * (d - V.prev[i - 1].d) / Math.max(0.1, V.prev[i].d - V.prev[i - 1].d);
      return null;
    };
    const cruzamento = d => d == null ? null : { d, eta: Painel.vnav ? Painel.vnav.hora(s) + d / Math.max(100, s.gs) * 3600 : null, alt: altEm(d) };
    // Varre a rota em passos de 0,5 NM procurando a mudança de lado (radial) ou de distância (círculo).
    const passo = 0.5;
    let antRad = null, antDist = null, dRad = null, dDist = null, trav = null;
    for (const t of L) for (let x = 0; x <= t.len; x += passo) {
      const p = pontoNoTrecho(t, Math.min(x, t.len)), q = db.distRumo(X.lat, X.lon, p.lat, p.lon), d = t.d0 + Math.min(x, t.len);
      if (X.radial != null) {
        const lado = angDiff(mod(X.radial + X.decl, 360), q.b);
        if (antRad != null && dRad == null && Math.sign(lado) !== Math.sign(antRad) && Math.abs(lado) < 90) dRad = d;
        antRad = lado;
      }
      if (X.dist != null) {
        if (antDist != null && dDist == null && Math.sign(q.d - X.dist) !== Math.sign(antDist - X.dist)) dDist = d;
        antDist = q.d;
      }
      if (!trav || q.d < trav.dFix) trav = { d, dFix: q.d };
    }
    out.cruzaRadial = cruzamento(dRad);
    out.cruzaDist = cruzamento(dDist);
    out.traves = trav && trav.d > 0.6 && trav.d < L[L.length - 1].d0 + L[L.length - 1].len - 0.6 ? Object.assign(cruzamento(trav.d), { dFix: trav.dFix }) : null;
    return out;
  }

  // ---------- Combustível ----------
  // Calculado = inicial − queimado (integrado do fluxo dos motores). Um vazamento não passa pelos motores: o
  // totalizador cai mais que o calculado. Mudanças bruscas (abastecimento, instrutor) reajustam o inicial.
  function combustivel(s, f, dt) {
    const C = f.comb || (f.comb = { inicial: s.fuelQty, usado: 0, tot: s.fuelQty });
    const esperado = C.tot - s.fuelFlow / 3600 * dt;
    if (Math.abs(s.fuelQty - esperado) > P.SALTO_KG) C.inicial += s.fuelQty - esperado; // abasteceu / instrutor
    C.usado += s.fuelFlow / 3600 * dt;
    C.tot = s.fuelQty;
  }
  function comb(s, f) {
    const C = f.comb || { inicial: s.fuelQty, usado: 0 };
    const calc = C.inicial - C.usado;
    return { tot: s.fuelQty, calc, usado: C.usado, dif: s.fuelQty - calc };
  }

  // ---------- Alternado e mais próximos ----------
  // Pistas: pares de cabeceiras opostas (designadores com 18 de diferença) dão o comprimento.
  function maiorPista(a) {
    const P2 = a.pistas || {}, ids = Object.keys(P2);
    const suf = x => x.replace(/^\d+/, ''), oposto = { L: 'R', R: 'L', C: 'C', '': '' };
    let m = 0;
    for (const x of ids) for (const y of ids)
      if (parseInt(y, 10) - parseInt(x, 10) === 18 && oposto[suf(x)] === suf(y))
        m = Math.max(m, db.distRumo(P2[x][0], P2[x][1], P2[y][0], P2[y][1]).d * 1852);
    return m;
  }
  // Combustível para ir de "de" (lat/lon/elevação) até o aeroporto, num nível adequado à distância.
  function viagemPara(s, f, de, x, gw) {
    const d = db.distRumo(de.lat, de.lon, x.lat, x.lon).d;
    const crz = clamp(Math.round((d * 120 + 5000) / 1000) * 1000, 6000, 25000);
    const v = perf.viagem(d, de.alt, crz, gw, (f.init || {}).ci != null ? f.init.ci : 40, x.elev || 0);
    return { d, min: v.min, kg: v.kg };
  }
  function setAltn(f, id) {
    if (id === 'DELETE') { f.altn = null; return null; }
    const x = db.buscar(id); if (!x || x.tipo !== 'APT') return 'NÃO É AEROPORTO';
    f.altn = x.id; return null;
  }
  // Alternado: distância e combustível do destino até ele, e o que sobra ao chegar.
  function alternado(s, f) {
    if (!f.altn) return null;
    const x = db.buscar(f.altn), dest = db.buscar((f.plano || {}).dest || '');
    const p = perf.previsao(f, s);
    if (!x || !dest || !p) return { id: f.altn };
    const v = viagemPara(s, f, { lat: dest.lat, lon: dest.lon, alt: (dest.elev || 0) + 1500 }, x, p.gwPouso);
    return { id: f.altn, d: v.d, min: v.min, kg: v.kg, efob: p.efob - v.kg };
  }
  // Os mais próximos da posição (pista ≥ 1.600 m), com rumo, distância, tempo e combustível na chegada (direto).
  function maisProximos(s, f, n = 3) {
    const pos = s.posFms || s, gw = perf.gwFms(f, s) || s.gw;
    return db.aeroportos.map(a => ({ a, d: db.distRumo(pos.lat, pos.lon, a.lat, a.lon).d }))
      .filter(c => c.d > 2).sort((p, q) => p.d - q.d).slice(0, 25)
      .filter(c => maiorPista(c.a) >= P.PISTA_MIN_M).slice(0, n)
      .map(c => {
        const r = db.distRumo(pos.lat, pos.lon, c.a.lat, c.a.lon), v = viagemPara(s, f, { lat: pos.lat, lon: pos.lon, alt: s.altitude }, c.a, gw);
        return { id: c.a.id, nome: c.a.nome, d: r.d, rumo: Math.round(mod(r.b - s.varMag, 360)) || 360, min: v.min, efob: s.fuelQty - v.kg };
      });
  }
  // Desviar: nova rota (MOD) direto da posição para o aeroporto, sem procedimentos; EXEC confirma.
  function desviar(f, s, id) {
    const x = db.buscar(id); if (!x || x.tipo !== 'APT') return 'NÃO É AEROPORTO';
    fms.editar(f, m => { const orig = m.orig; Object.assign(m, fms.planoVazio(), { orig, dest: x.id }); });
    fms.diretoPara(f, s, x.id);
    return null;
  }

  // ---------- Motor inoperante ----------
  // Teto com um motor e velocidade de drift down (tabela fictícia, regra 1); o VNAV desce para ele se aceito.
  const motorInop = s => sim.motoresBons() < 2 && s.altitude > s.env.terrain + 50;
  function teto1(gw) { return Math.floor((P.TETO1 - Math.max(0, gw - 26000) * P.TETO1_K) / 100) * 100; }
  const vDriftDown = gw => Math.round(sim.vEstol(0, 0, gw) * P.VDD_FATOR);
  function driftDown(f, s) {
    const gw = perf.gwFms(f, s) || s.gw, I = f.init || (f.init = perf.novoInit());
    I.crz = Math.floor(teto1(gw) / 1000) * 1000; I.vcrz = vDriftDown(gw);
    if (Painel.vnav) Painel.vnav.invalidar();
    return null;
  }

  // ---------- Desenho: trajetória do offset ----------
  // Segmentos paralelos às pernas com offset (para o ND e o mapa).
  function offsetSegmentos(s, f) {
    if (!f.offset || !f.ativo) return [];
    const off = f.offset.lado === 'D' ? f.offset.nm : -f.offset.nm, seg = [];
    for (let k = Math.max(1, f.idx); k < f.pontos.length; k++) {
      const a = k === f.idx && f.de ? f.de : f.pontos[k - 1], b = f.pontos[k];
      if (!fms.pernaComOffset(a, b)) break;
      const r = db.distRumo(a.lat, a.lon, b.lat, b.lon), lado = mod(r.b + (off > 0 ? 90 : -90), 360), m = Math.abs(off);
      seg.push([db.destino(a.lat, a.lon, lado, m), db.destino(b.lat, b.lon, lado, m)]);
    }
    return seg;
  }

  // ---------- Atualização (a cada passo da física) ----------
  function update(s, dt) {
    const f = s.fms; if (!f) return;
    combustivel(s, f, dt);
    const N = nav(f);
    N.tAuto += dt;
    if (N.tAuto >= P.AUTO_S) { N.tAuto = 0; sintoniaAuto(s, f); }
  }

  // ---------- Mensagens ----------
  perf.MSGS.push(
    { k: 'combDisc', t: 'DISCREPÂNCIA DE COMBUSTÍVEL', c: (s, f) => !!f.comb && comb(s, f).dif < -P.DISC_KG },
    { k: 'altn', t: 'COMB INSUFICIENTE ALTN', c: (s, f) => { const a = f.altn && (f.init || {}).reserva != null && alternado(s, f); return !!a && a.efob != null && a.efob < f.init.reserva; } },
    { k: 'motor', t: 'MOTOR INOP: DRIFT DOWN', c: (s, f) => motorInop(s) && s.altitude > teto1(perf.gwFms(f, s) || s.gw) + 500 },
  );
  perf.EVENTOS.offFim = 'OFFSET TERMINADO';

  Painel.fmsNav = { P, nav, novoNav, inibir, inibirEstacao, setRnp, atualizarPos, sobrevoo, sintoniaAuto, setAuto, setFix, fixInfo,
    comb, setAltn, alternado, maisProximos, maiorPista, desviar, motorInop, teto1, vDriftDown, driftDown, offsetSegmentos, update };
})();
