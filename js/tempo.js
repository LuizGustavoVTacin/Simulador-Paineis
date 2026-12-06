// Tempo "verdade" da simulação (definido pelo instrutor): vento em camadas, temperatura (desvio da ISA) e células
// de chuva em posições reais da região. É o que existe lá fora; os sensores e o radar medem isso, com seus erros.
// Também guarda o litoral (mar × terra, para o eco de solo do radar) e um cache do relevo.
//
// s.tempo = {
//   preset: nome do conjunto escolhido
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

  // ---------- Conjuntos de tempo ----------
  // Células posicionadas em relação a lugares da base (rumo verdadeiro e distância em NM).
  const perto = (id, rumo, dist) => { const p = db.buscar(id); return db.destino(p.lat, p.lon, rumo, dist); };
  const celula = (id, [lat, lon], r, dbz, top) => ({ id, lat, lon, r, dbz, top });
  const PRESETS = {
    calmo: { nome: 'Calmo (sem vento, ISA, sem nuvens)', vento: { sup: { dir: 0, vel: 0 }, alt: { dir: 0, vel: 0 } }, isaDev: 0, celulas: () => [] },
    bom: { nome: 'Bom tempo, vento fraco', vento: { sup: { dir: 90, vel: 8 }, alt: { dir: 260, vel: 30 } }, isaDev: 5, celulas: () => [] },
    trovoadas: { nome: 'Trovoadas isoladas em Guarulhos', vento: { sup: { dir: 330, vel: 12 }, alt: { dir: 290, vel: 35 } }, isaDev: 10,
      celulas: () => [
        // Longe das finais do 10L de SBGR (que chega pelo oeste-sudoeste) e do 17R de Congonhas (que chega pelo norte).
        celula('C1', perto('SBGR', 300, 12), 4.5, 56, 42000), // forte, sobre a Serra da Cantareira
        celula('C2', perto('SBGR', 302, 22), 5, 48, 36000),   // atrás da primeira (vista do sudeste): aparece atenuada
        celula('C3', perto('SBGR', 120, 18), 6, 44, 34000),
        celula('C4', perto('SBGR', 20, 22), 8, 30, 18000),    // chuva fraca e rasa
      ] },
    frente: { nome: 'Frente fria na rota São Paulo – Rio', vento: { sup: { dir: 200, vel: 15 }, alt: { dir: 280, vel: 55 } }, isaDev: 3,
      celulas: () => [
        celula('F1', perto('PAI', 230, 45), 6, 50, 40000), celula('F2', perto('PAI', 215, 35), 6, 46, 38000),
        celula('F3', perto('PAI', 195, 28), 5, 53, 43000), celula('F4', perto('PAI', 175, 25), 7, 42, 33000),
        celula('F5', perto('PAI', 155, 30), 6, 47, 37000), celula('F6', perto('PAI', 250, 60), 9, 32, 22000),
      ] },
  };

  function aplicar(nome) {
    const p = PRESETS[nome]; if (!p) return;
    sim.state.tempo = { preset: nome, vento: JSON.parse(JSON.stringify(p.vento)), isaDev: p.isaDev, celulas: p.celulas() };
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

  // Refletividade (dBZ) da chuva num ponto (lat, lon, altitude ft). -99 = nada.
  function dbz(lat, lon, h) {
    let best = -99;
    const cosl = Math.cos(lat * D2R), frz = isoterma0();
    for (const c of sim.state.tempo.celulas) {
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
    for (const c of sim.state.tempo.celulas) {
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

  Painel.tempo = { ambiente, PRESETS, aplicar, vento, temperatura, isoterma0, dbz, turbulencia, agua, relevo, latLitoral };
})();
