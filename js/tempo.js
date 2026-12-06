// Tempo "verdade" da simulação (definido pelo instrutor): vento em camadas, temperatura (desvio da ISA) e células
// de chuva em posições reais. É o que existe lá fora; os sensores e o radar medem isso, com seus erros.
// Também guarda o litoral (mar × terra, para o eco de solo do radar) e um cache do relevo.
//
// Três modos:
//  - manual: vento e temperatura fixos, iguais em todo lugar (os campos do instrutor);
//  - clima:  vento e temperatura típicos da REGIÃO onde a aeronave está (variam com a latitude), recalculados
//            a cada segundo; as situações regionais (Amazônia, Sul, Nordeste) usam este modo;
//  - real:   o tempo observado (METAR) da fotografia js/tempo-real.js (ferramentas/baixar-tempo.py): vento de
//            superfície, temperatura e QNH das estações mais próximas, e células de chuva estimadas a partir do
//            tempo presente de cada METAR. O vento em altitude segue o clima da região (o METAR não o informa).
//
// s.tempo = {
//   preset: nome do conjunto escolhido;  modo: 'manual' | 'clima' | 'real'
//   metar:  no modo real, o METAR mais próximo { id, dist, texto }
//   vento:  { sup: { dir, vel }, alt: { dir, vel } }  → direção DE ONDE sopra (verdadeira) e velocidade (kt).
//           "sup" vale até 2.000 ft acima do terreno; "alt" a partir de FL200; entre os dois, interpolação.
//   isaDev: desvio da temperatura em relação à atmosfera padrão (°C)
//   celulas: [{ id, lat, lon, r (NM), dbz (núcleo), top (ft) }]
// }
(function () {
  const sim = Painel.sim, db = Painel.navdb;
  const { clamp, mod } = Painel.util;
  const D2R = Math.PI / 180;

  // ---------- Litoral (aproximado, para o radar): pontos [lon, lat] de oeste para leste; ao sul da linha = mar ----------
  // Simplificação grosseira (baías e ilhas ignoradas), suficiente para distinguir eco de mar e de terra.
  const LITORAL = [[-48.6, -25.9], [-47.9, -25.0], [-47.5, -24.7], [-47.0, -24.3], [-46.6, -24.1], [-46.33, -23.98],
    [-46.1, -23.86], [-45.7, -23.80], [-45.4, -23.83], [-45.2, -23.62], [-45.05, -23.45], [-44.7, -23.24],
    [-44.3, -23.03], [-44.0, -22.98], [-43.7, -23.02], [-43.4, -23.03], [-43.2, -22.98], [-43.1, -22.95],
    [-42.6, -22.95], [-42.0, -22.92], [-41.0, -22.3]];
  function latLitoral(lon) {
    if (lon <= LITORAL[0][0]) return LITORAL[0][1];
    for (let i = 1; i < LITORAL.length; i++) {
      const [x1, y1] = LITORAL[i];
      if (lon <= x1) { const [x0, y0] = LITORAL[i - 1]; return y0 + (y1 - y0) * (lon - x0) / (x1 - x0); }
    }
    return LITORAL[LITORAL.length - 1][1];
  }
  // Com a base do Brasil, o litoral vem da grade de relevo (o país inteiro); sem ela, da linha acima.
  const agua = (lat, lon) => { const m = db.mar && db.mar(lat, lon); return m == null ? lat < latLitoral(lon) : m; };

  // ---------- Relevo em cache (grade de 0,05°): o radar consulta o terreno milhares de vezes por varredura ----------
  const cacheRelevo = new Map();
  function relevo(lat, lon) {
    if (agua(lat, lon)) return 0;
    const i = Math.round(lat * 20), j = Math.round(lon * 20), k = i * 10000 + j;
    let v = cacheRelevo.get(k);
    if (v === undefined) { v = db.terreno(i / 20, j / 20); cacheRelevo.set(k, v); }
    return v;
  }

  // ---------- Clima típico por região (didático, valores médios aproximados) ----------
  // Faixas de latitude: vento de superfície, vento em altitude (FL200 para cima) e desvio da ISA.
  //  - Norte/equador: alísios de leste e ar quente;  - Centro: leste fraco embaixo, oeste em cima;
  //  - Sudeste: brisa de leste no litoral e oeste moderado em altitude;  - Sul: norte antes das frentes e a corrente
  //    de jato subtropical (oeste forte) em altitude, ar mais frio.
  const CLIMA = [ // [lat, sup dir, sup vel, alt dir, alt vel, isaDev]
    [5, 70, 10, 90, 15, 8], [-5, 80, 10, 90, 12, 9], [-12, 80, 7, 120, 10, 9], [-18, 70, 6, 280, 20, 7],
    [-23, 90, 7, 270, 35, 5], [-28, 20, 9, 270, 55, 3], [-34, 330, 12, 270, 70, 1],
  ];
  const vetor = (dir, vel) => [vel * Math.cos(dir * D2R), vel * Math.sin(dir * D2R)];
  const deVetor = (n, e) => { const vel = Math.hypot(n, e); return { dir: vel > 0.01 ? Math.round(mod(Math.atan2(e, n) / D2R, 360)) : 0, vel: Math.round(vel) }; };
  function clima(lat, lon) {
    let i = CLIMA.findIndex(f => lat >= f[0]);
    if (i <= 0) i = i < 0 ? CLIMA.length - 1 : 1;
    const a = CLIMA[i - 1], b = CLIMA[i], f = clamp((a[0] - lat) / (a[0] - b[0]), 0, 1);
    const mix = (d1, v1, d2, v2) => { const [n1, e1] = vetor(d1, v1), [n2, e2] = vetor(d2, v2); return deVetor(n1 + (n2 - n1) * f, e1 + (e2 - e1) * f); };
    let sup = mix(a[1], a[2], b[1], b[2]);
    // Litoral do Nordeste: alísios de sudeste mais fortes perto da costa.
    const w = clamp((lon + 41) / 4, 0, 1) * clamp((lat + 18) / 6, 0, 1);
    if (w > 0) { const [n, e] = vetor(sup.dir, sup.vel), [n2, e2] = vetor(120, 13); sup = deVetor(n + (n2 - n) * w, e + (e2 - e) * w); }
    return { sup, alt: mix(a[3], a[4], b[3], b[4]), isaDev: Math.round(a[5] + (b[5] - a[5]) * f) };
  }

  // ---------- Tempo observado (METAR) ----------
  const REAL = typeof Painel.tempoReal === 'object' ? Painel.tempoReal : null;
  const metars = REAL ? REAL.metars.map(([id, lat, lon, elev, obs, wdir, wspd, gust, temp, dewp, qnh, wx, texto]) =>
    ({ id, lat, lon, elev, obs, wdir, wspd, gust, temp, dewp, qnh, wx, texto })) : [];
  // Média das estações até 150 NM, com peso 1/d² (a mais próxima manda). null = nenhuma por perto.
  function observado(lat, lon) {
    const perto = metars.map(m => ({ m, d: Math.max(1, db.distRumo(lat, lon, m.lat, m.lon).d) })).filter(x => x.d <= 150).sort((a, b) => a.d - b.d);
    if (!perto.length) return null;
    let sp = 0, n = 0, e = 0, sv = 0, dev = 0, sd = 0, q = 0, sq = 0;
    for (const { m, d } of perto) {
      const p = 1 / (d * d);
      if (m.wspd != null) { const [vn, ve] = m.wdir == null ? [0, 0] : vetor(m.wdir, m.wspd); n += vn * p; e += ve * p; sv += p; }
      if (m.temp != null) { dev += (m.temp - (15 - 1.98 * m.elev / 1000)) * p; sd += p; }
      if (m.qnh != null) { q += m.qnh * p; sq += p; }
      sp += p;
    }
    return { sup: sv ? deVetor(n / sv, e / sv) : null, isaDev: sd ? Math.round(dev / sd) : null, qnh: sq ? Math.round(q / sq) : null,
      prox: perto[0] };
  }
  // Células de chuva estimadas a partir do METAR: o METAR diz O QUE acontece na estação (e "nas vizinhanças",
  // sem dizer para que lado), não a forma nem o tamanho da chuva. Topo pela latitude (convecção mais alta nos
  // trópicos). As posições "nas vizinhanças" saem do indicador da estação, para serem sempre as mesmas.
  const hash = str => { let h = 7; for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) | 0; return Math.abs(h); };
  // Com as células do satélite: o METAR só acrescenta o que o satélite não vê (chuva de nuvens baixas) ou o que
  // ele não pegou (trovoada ou pancada sem célula do satélite a menos de 20 NM).
  function celulasMetar(satelite = []) {
    const out = [];
    const coberta = (la, lo) => satelite.some(c => db.distRumo(la, lo, c.lat, c.lon).d < 20);
    for (const m of metars) {
      const corpo = m.texto.split(/ (TEMPO|BECMG|NOSIG|RMK) /)[0], wx = ' ' + m.wx + ' ', h = hash(m.id);
      const topo = (m.lat > -15 ? 45000 : m.lat > -25 ? 40000 : 36000) + (h % 5 - 2) * 1000;
      const em = (r, dbz, top, lado) => {
        const [la, lo] = lado ? db.destino(m.lat, m.lon, (h * 37 + lado * 120) % 360, 8) : [m.lat, m.lon];
        if (top > 20000 && coberta(la, lo)) return; // convectiva já vista pelo satélite
        out.push({ id: m.id + (lado ? '-VC' : ''), lat: la, lon: lo, r, dbz, top, metar: true });
      };
      if (/ \+TS/.test(wx)) em(7, 55, topo + 2000);
      else if (/ (-)?TS/.test(wx)) em(6, /-TS/.test(wx) ? 46 : 50, topo);
      else if (/ \+SH/.test(wx)) em(5, 44, topo - 8000);
      else if (/ (-)?SH/.test(wx)) em(4, /-SH/.test(wx) ? 32 : 38, topo - 12000);
      else if (/ \+RA/.test(wx)) em(12, 40, 20000);
      else if (/ RA/.test(wx)) em(14, 32, 18000);
      else if (/ (-RA|DZ|-DZ)/.test(wx)) em(15, 24, 15000);
      else if (/\d{3}CB/.test(corpo)) em(4, 40, topo - 4000);
      else if (/\d{3}TCU/.test(corpo)) em(3, 30, 25000);
      if (/ VCTS/.test(wx)) em(5, 46, topo, 1);
      else if (/ VCSH/.test(wx)) em(4, 34, topo - 12000, 2);
    }
    return out;
  }

  // Células convectivas estimadas pelo satélite GOES-19 (ferramentas/goes.py), quando a fotografia as tem.
  const GOES = REAL && REAL.goes ? REAL.goes : null;
  const celulasSatelite = () => GOES ? GOES.celulas.map(([lat, lon, r, dbz, top], i) => ({ id: 'G' + (i + 1), lat, lon, r, dbz, top, sat: true })) : [];

  // Gerador repetível para espalhar células nas situações regionais.
  const sorteio = semente => () => { semente = (semente * 1103515245 + 12345) & 0x7fffffff; return semente / 0x7fffffff; };
  function espalhar(lat, lon, n, raio, dbz0, dbz1, top0, top1, semente) {
    const r = sorteio(semente);
    return Array.from({ length: n }, (_, i) => {
      const [la, lo] = db.destino(lat, lon, r() * 360, raio * Math.sqrt(r()));
      return { id: 'R' + (i + 1), lat: la, lon: lo, r: 3 + r() * 5, dbz: Math.round(dbz0 + r() * (dbz1 - dbz0)), top: Math.round((top0 + r() * (top1 - top0)) / 1000) * 1000 };
    });
  }
  // Linha de células de A para B (frente, linha de instabilidade).
  function linha(a, b, n, dbz0, dbz1, top0, top1, semente) {
    const r = sorteio(semente), dr = db.distRumo(a.lat, a.lon, b.lat, b.lon);
    return Array.from({ length: n }, (_, i) => {
      const [la, lo] = db.destino(a.lat, a.lon, dr.b, dr.d * (i + 0.5) / n);
      const [la2, lo2] = db.destino(la, lo, dr.b + 90, (r() - 0.5) * 20);
      return { id: 'L' + (i + 1), lat: la2, lon: lo2, r: 5 + r() * 4, dbz: Math.round(dbz0 + r() * (dbz1 - dbz0)), top: Math.round((top0 + r() * (top1 - top0)) / 1000) * 1000 };
    });
  }
  const apt = id => db.buscar(id) || { lat: 0, lon: 0 };

  // ---------- Conjuntos de tempo ----------
  // Células posicionadas em relação a lugares da base (rumo verdadeiro e distância em NM).
  const perto = (id, rumo, dist) => { const p = db.buscar(id); return db.destino(p.lat, p.lon, rumo, dist); };
  const celula = (id, [lat, lon], r, dbz, top) => ({ id, lat, lon, r, dbz, top });
  const PRESETS = {
    calmo: { nome: 'Calmo (sem vento, ISA, sem nuvens)', modo: 'manual', vento: { sup: { dir: 0, vel: 0 }, alt: { dir: 0, vel: 0 } }, isaDev: 0, celulas: () => [] },
    bom: { nome: 'Bom tempo, vento fraco', modo: 'manual', vento: { sup: { dir: 90, vel: 8 }, alt: { dir: 260, vel: 30 } }, isaDev: 5, celulas: () => [] },
    trovoadas: { nome: 'Trovoadas isoladas em Guarulhos', modo: 'manual', vento: { sup: { dir: 330, vel: 12 }, alt: { dir: 290, vel: 35 } }, isaDev: 10,
      celulas: () => [
        // Longe das finais do 10L de SBGR (que chega pelo oeste-sudoeste) e do 17R de Congonhas (que chega pelo norte).
        celula('C1', perto('SBGR', 300, 12), 4.5, 56, 42000), // forte, sobre a Serra da Cantareira
        celula('C2', perto('SBGR', 302, 22), 5, 48, 36000),   // atrás da primeira (vista do sudeste): aparece atenuada
        celula('C3', perto('SBGR', 120, 18), 6, 44, 34000),
        celula('C4', perto('SBGR', 20, 22), 8, 30, 18000),    // chuva fraca e rasa
      ] },
    frente: { nome: 'Frente fria na rota São Paulo – Rio', modo: 'manual', vento: { sup: { dir: 200, vel: 15 }, alt: { dir: 280, vel: 55 } }, isaDev: 3,
      celulas: () => [
        celula('F1', perto('PAI', 230, 45), 6, 50, 40000), celula('F2', perto('PAI', 215, 35), 6, 46, 38000),
        celula('F3', perto('PAI', 195, 28), 5, 53, 43000), celula('F4', perto('PAI', 175, 25), 7, 42, 33000),
        celula('F5', perto('PAI', 155, 30), 6, 47, 37000), celula('F6', perto('PAI', 250, 60), 9, 32, 22000),
      ] },
    clima: { nome: 'Clima típico da região (vento e temperatura mudam com a posição)', modo: 'clima', celulas: () => [] },
    perto: { nome: 'Trovoadas isoladas à frente da aeronave (qualquer região)', modo: 'clima',
      celulas: s => { const [la, lo] = db.destino(s.lat, s.lon, s.trk, 45); return espalhar(la, lo, 6, 35, 38, 56, 34000, 45000, 7); } },
    amazonia: { nome: 'Tarde convectiva na Amazônia (Manaus)', modo: 'clima',
      celulas: () => espalhar(apt('SBMN').lat, apt('SBMN').lon, 14, 140, 40, 58, 42000, 52000, 11) },
    sul: { nome: 'Frente fria no Sul (Porto Alegre – Curitiba)', modo: 'clima',
      celulas: () => linha(apt('SBPA'), apt('SBCT'), 9, 40, 55, 34000, 42000, 23) },
    nordeste: { nome: 'Zona de convergência no Norte/Nordeste (São Luís – Fortaleza)', modo: 'clima',
      celulas: () => linha(apt('SBSL'), apt('SBFZ'), 8, 38, 52, 40000, 48000, 31) },
    ...(REAL ? { real: { nome: `Tempo real: METAR de ${REAL.obtido.slice(8, 10)}/${REAL.obtido.slice(11, 16).replace(':', '')}Z (${metars.length} estações)` +
        (GOES ? ` + satélite ${GOES.hora.slice(11, 16).replace(':', '')}Z` : ''), modo: 'real',
      celulas: () => { const g = celulasSatelite(); return [...g, ...celulasMetar(g)]; } } } : {}),
  };

  function aplicar(nome) {
    const p = PRESETS[nome], s = sim.state; if (!p) return;
    s.tempo = { preset: nome, modo: p.modo, vento: JSON.parse(JSON.stringify(p.vento || { sup: { dir: 0, vel: 0 }, alt: { dir: 0, vel: 0 } })),
      isaDev: p.isaDev || 0, celulas: p.celulas(s), metar: null, tLocal: 99 };
    update(s, 0, true);
  }

  // Modos clima e real: vento, temperatura (e QNH, no real) do lugar onde a aeronave está, uma vez por segundo.
  // Também separa as células a menos de 300 NM da aeronave: com o satélite são centenas, e o radar consulta a
  // refletividade milhares de vezes por varredura.
  // Ciclo de vida das células (didático): andam com o vento de 18.000 ft (o "vento de condução" da convecção),
  // vivem de 40 a 120 min (as do satélite, sistemas maiores, de 60 a 180 min) e então enfraquecem em 15 min até
  // sumir: o núcleo perde até 25 dBZ, o topo baixa e a célula encolhe. Nas situações sintéticas, uma nova célula
  // nasce perto de onde a anterior nasceu (a região continua convectiva); no tempo real, não: a fotografia
  // envelhece e é preciso baixá-la de novo.
  const K_CEL = { altVento: 18000, vidaMin: 2400, vidaMax: 7200, vidaSatMin: 3600, vidaSatMax: 10800, fim: 900, perda: 25 };
  function hashId(id) { let h = 7; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) & 0x7fffffff; return h; }
  function vidaCelulas(T, passo) {
    if (!passo || !T.celulas.length) return;
    const w = vento(K_CEL.altVento), rumo = (w.dir + 180) % 360, nm = w.vel * passo / 3600;
    const real = T.modo === 'real';
    T.celulas = T.celulas.filter(c => {
      if (!c.ciclo) {
        const r = sorteio(hashId(c.id) + 1); r();
        const [v0, v1] = c.sat ? [K_CEL.vidaSatMin, K_CEL.vidaSatMax] : [K_CEL.vidaMin, K_CEL.vidaMax];
        c.ciclo = { idade: r() * v0 * 0.5, vida: v0 + r() * (v1 - v0), dbz: c.dbz, top: c.top, r: c.r, lat: c.lat, lon: c.lon, n: 0 };
      }
      const k = c.ciclo;
      k.idade += passo;
      if (nm > 1e-4) [c.lat, c.lon] = db.destino(c.lat, c.lon, rumo, nm);
      const f = Math.max(0, Math.min(1, (k.idade - k.vida) / K_CEL.fim)); // 0 = madura; 1 = dissipada
      if (f >= 1) {
        if (real) return false;
        // Renasce perto do ponto de origem, com a intensidade original.
        const r = sorteio(hashId(c.id) + 97 * ++k.n); r();
        [c.lat, c.lon] = db.destino(k.lat, k.lon, r() * 360, r() * 15);
        k.idade = 0; k.vida = K_CEL.vidaMin + r() * (K_CEL.vidaMax - K_CEL.vidaMin);
        c.dbz = k.dbz; c.top = k.top; c.r = k.r;
        return true;
      }
      c.dbz = Math.round(k.dbz - K_CEL.perda * f);
      c.top = Math.round((k.top - (k.top - 15000) * 0.5 * f) / 100) * 100;
      c.r = k.r * (1 - 0.4 * f);
      return true;
    });
  }

  function update(s, dt, ja) {
    const T = s.tempo; if (!T) return;
    T.tLocal = (T.tLocal || 0) + dt;
    if (!ja && T.tLocal < 1) return;
    const passo = ja ? 0 : T.tLocal;
    T.tLocal = 0;
    vidaCelulas(T, passo);
    T.perto = T.celulas.filter(c => db.distRumo(s.lat, s.lon, c.lat, c.lon).d < 300 + c.r);
    T.pertoDe = T.celulas;
    if (!T.modo || T.modo === 'manual') return;
    const c = clima(s.lat, s.lon);
    let sup = c.sup, isa = c.isaDev;
    T.metar = null;
    if (T.modo === 'real') {
      const o = observado(s.lat, s.lon);
      if (o) {
        if (o.sup) sup = o.sup;
        // A superfície esquenta (ou esfria) bem mais que o ar em altitude: só 40 % do desvio medido no METAR
        // entra no desvio da ISA usado em todas as altitudes.
        if (o.isaDev != null) isa = Math.round(c.isaDev + 0.4 * (o.isaDev - c.isaDev));
        if (o.qnh != null) s.env.qnh = o.qnh;
        T.metar = { id: o.prox.m.id, dist: Math.round(o.prox.d), texto: o.prox.m.texto };
      }
    }
    T.vento.sup = sup; T.vento.alt = c.alt; T.isaDev = isa;
  }

  // ---------- Consultas ----------
  // Vento na altitude h (ft) sobre um terreno de elevação "ter": interpolação vetorial entre as camadas.
  function vento(h, ter = 0) {
    const v = sim.state.tempo.vento, f = clamp((h - ter - 2000) / (20000 - ter - 2000), 0, 1);
    const comp = c => [c.vel * Math.cos(c.dir * D2R), c.vel * Math.sin(c.dir * D2R)];
    const [n0, e0] = comp(v.sup), [n1, e1] = comp(v.alt);
    const n = n0 + (n1 - n0) * f, e = e0 + (e1 - e0) * f, vel = Math.hypot(n, e);
    return { dir: vel > 0.01 ? mod(Math.atan2(e, n) / D2R, 360) : 0, vel };
  }

  // Temperatura (°C) e altura da isoterma de 0 °C (ft), pela ISA com o desvio do instrutor.
  const temperatura = h => Math.max(-56.5, 15 - 1.98 * h / 1000) + sim.state.tempo.isaDev;
  const isoterma0 = () => (15 + sim.state.tempo.isaDev) / 1.98 * 1000;

  // Células consideradas pelo radar e pela turbulência: as próximas da aeronave (se a lista ainda é a atual).
  const celulasUsadas = () => { const T = sim.state.tempo; return T.perto && T.pertoDe === T.celulas ? T.perto : T.celulas; };

  // Refletividade (dBZ) da chuva num ponto (lat, lon, altitude ft). -99 = nada.
  function dbz(lat, lon, h) {
    let best = -99;
    const cosl = Math.cos(lat * D2R), frz = isoterma0();
    for (const c of celulasUsadas()) {
      if (h > c.top) continue;
      const d = Math.hypot((lat - c.lat) * 60, (lon - c.lon) * 60 * cosl);
      if (d > c.r) continue;
      let z = c.dbz - 25 * (d / c.r) ** 2;
      if (h > frz) z -= 12 + 12 * (h - frz) / Math.max(1000, c.top - frz); // gelo reflete muito menos que água
      if (z > best) best = z;
    }
    return best;
  }

  // Turbulência (0 a 1) dentro de células fortes (núcleos acima de 40 dBZ), em qualquer altitude abaixo do topo.
  function turbulencia(lat, lon, h) {
    let t = 0;
    const cosl = Math.cos(lat * D2R);
    for (const c of celulasUsadas()) {
      if (c.dbz < 40 || h > c.top) continue;
      const d = Math.hypot((lat - c.lat) * 60, (lon - c.lon) * 60 * cosl);
      if (d < c.r * 1.2) t = Math.max(t, clamp((c.dbz - 40) / 15, 0.2, 1) * (1 - d / (c.r * 1.2)));
    }
    return t;
  }

  aplicar('bom');
  // O modelo de voo passa a sentir o vento, a temperatura e a turbulência.
  const ambiente = {
    vento: (lat, lon, h, ter) => vento(h, ter),
    isaDev: () => sim.state.tempo.isaDev,
    turbulencia,
  };
  Object.assign(sim.ambiente, ambiente);

  Painel.tempo = { ambiente, PRESETS, aplicar, update, K_CEL, clima, observado, celulasMetar, celulasSatelite, metars, REAL, GOES, vento, temperatura, isoterma0, dbz, turbulencia, agua, relevo, latLitoral };
})();
