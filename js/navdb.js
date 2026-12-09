// Base de navegação do Brasil, SIMPLIFICADA e para fins didáticos. As terminais de São Paulo e Rio de Janeiro foram
// montadas à mão (abaixo, com ILS e marcadores conferidos no AISWEB); o resto do país vem de js/navdb-brasil.js,
// gerado por ferramentas/gerar-navdb.py a partir do OurAirports, com relevo ETOPO1 e declinação WMM2025.
// NÃO USAR PARA NAVEGAÇÃO REAL: confira sempre as publicações vigentes do DECEA (https://aisweb.decea.mil.br).
//
// Fontes (todas públicas e gratuitas):
//  - AISWEB/DECEA, páginas dos aeródromos SBGR, SBSP, SBKP, SBGL e SBRJ (consultadas em 2026-12-06):
//    ILS/DME (identificação, frequência e posição do localizador), marcadores e os VOR/DME CGO, VCP, PCX e CXI.
//  - OurAirports (domínio público, https://ourairports.com/data/, baixado em 2026-12-06):
//    aeroportos, cabeceiras das pistas e os demais VOR/DME e NDB. Esses itens NÃO foram conferidos no AISWEB
//    (fonte: 'OA') e podem estar desatualizados ou desativados.
// Simplificações: rampa de 3° em todos os ILS; antena da rampa a 1.000 ft da cabeceira; DME do ILS junto ao
// localizador; cabeceiras deslocadas ignoradas; relevo interpolado entre pontos conhecidos.
(function () {
  // "2326.38S" → graus decimais (formato das tabelas do AISWEB: GGMM.mm).
  const dm = s => { const m = /^(\d+)(\d\d\.\d+)([NSEW])$/.exec(s); const v = +m[1] + +m[2] / 60; return /[SW]/.test(m[3]) ? -v : v; };
  const pos = s => s.split('/').map(dm);

  // Aeroportos: posição de referência e elevação (OurAirports), pistas com cabeceiras [lat, lon, elev ft].
  const AEROPORTOS = [
    { id: 'SBGR', nome: 'Guarulhos', lat: -23.431274, lon: -46.469954, elev: 2461, pistas: {
      '10L': [-23.434059, -46.482548, 2445], '28R': [-23.425043, -46.449203, 2440],
      '10R': [-23.438801, -46.487, 2450], '28L': [-23.4312, -46.4589, 2445] } },
    { id: 'SBSP', nome: 'Congonhas', lat: -23.627657, lon: -46.654601, elev: 2631, pistas: {
      '17L': [-23.6208, -46.658001, 2589], '35R': [-23.631701, -46.650501, 2629],
      '17R': [-23.621000, -46.660400, 2615], '35L': [-23.634300, -46.651199, 2633] } },
    { id: 'SBKP', nome: 'Viracopos (Campinas)', lat: -23.007404, lon: -47.134502, elev: 2170, pistas: {
      '15': [-22.998500, -47.146999, 2139], '33': [-23.016399, -47.122001, 2170] } },
    { id: 'SBMT', nome: 'Campo de Marte', lat: -23.5091, lon: -46.637798, elev: 2371, pistas: {
      '12': [-23.508300, -46.642501, 2379], '30': [-23.510200, -46.631401, 2376] } },
    { id: 'SBJD', nome: 'Jundiaí', lat: -23.180861, lon: -46.943921, elev: 2470, pistas: {
      '18': [-23.174953, -46.946647, 2425], '36': [-23.186576, -46.941268, 2465] } },
    { id: 'SBRJ', nome: 'Santos Dumont', lat: -22.910397, lon: -43.16282, elev: 11, pistas: {
      '02L': [-22.915833, -43.163333, 9], '20R': [-22.904722, -43.163889, 9],
      '02R': [-22.916389, -43.1625, 9], '20L': [-22.904722, -43.163333, 10] } },
    { id: 'SBGL', nome: 'Galeão', lat: -22.809999, lon: -43.250557, elev: 28, pistas: {
      '10': [-22.8018, -43.255199, 16], '28': [-22.7922, -43.217701, 28],
      '15': [-22.812401, -43.263699, 16], '33': [-22.8291, -43.238499, 11] } },
    { id: 'SBST', nome: 'Santos (Guarujá)', lat: -23.928192, lon: -46.300195, elev: 13, pistas: {} },
  ];

  // ILS/DME (AISWEB): posição publicada = antena do localizador, no fim oposto da pista.
  const ILS = [
    ['IUC', 110.70, 'SBGR', '10L', '2325.41S/04626.60W'],
    ['IGH', 111.70, 'SBGR', '10R', '2325.82S/04627.33W'],
    ['IBC', 111.10, 'SBGR', '28L', '2326.38S/04629.41W'],
    ['IGS', 111.90, 'SBGR', '28R', '2326.13S/04629.29W'],
    ['ISP', 109.30, 'SBSP', '17R', '2338.26S/04638.93W'],
    ['ISO', 109.70, 'SBSP', '35L', '2337.16S/04639.69W'],
    ['IKP', 110.30, 'SBKP', '15', '2301.10S/04707.10W'],
    ['ITB', 109.30, 'SBGL', '10', '2247.48S/04312.86W'],
    ['ILM', 111.50, 'SBGL', '28', '2248.16S/04315.51W'],
    ['IJB', 110.50, 'SBGL', '15', '2249.81S/04314.22W'],
  ];

  // ILS das capitais e de Foz do Iguaçu (AISWEB, dez/2026): localizador e frequência publicados; a pista vem da
  // base do Brasil (OurAirports). Onde a posição publicada não está no prolongamento da pista (fora de 4° ou a
  // mais de 0,8 NM além da cabeceira oposta), o localizador é posto 1.000 ft além da cabeceira oposta.
  const ILS_BR = [
    ['IBE', 109.30, 'SBBE', '07', '0122.13S/04827.94W'],
    ['IBR', 110.30, 'SBBR', '11L', '1551.68S/04753.70W'], ['IDF', 109.90, 'SBBR', '11R', '1552.71S/04754.41W'],
    ['IJK', 110.90, 'SBBR', '29L', '1552.85S/04756.61W'], ['IBK', 109.10, 'SBBR', '29R', '1551.65S/04754.11W'],
    ['IBV', 109.30, 'SBBV', '08', '0251.19N/06040.61W'],
    ['ITN', 110.30, 'SBCF', '34', '1937.30S/04358.80W'],
    ['ICG', 110.30, 'SBCG', '06', '2027.56S/05439.83W'],
    ['ITA', 110.30, 'SBCT', '33', '2531.20S/04911.11W'], ['ICT', 109.30, 'SBCT', '15', '2532.22S/04909.97W'],
    ['ICB', 109.30, 'SBCY', '35', '1538.52S/05607.35W'],
    ['IEG', 110.30, 'SBEG', '11', '0302.32S/06002.05W'],
    ['IFI', 109.10, 'SBFI', '15', '2536.17S/05428.71W'],
    ['IFL', 110.30, 'SBFL', '14', '2740.64S/04831.77W'],
    ['IFO', 110.30, 'SBFZ', '13', '0346.83S/03831.02W'],
    ['IMC', 109.70, 'SBMO', '12', '0930.79S/03546.75W'],
    ['IPA', 110.30, 'SBPA', '11', '2959.71S/05108.80W'],
    ['IPV', 109.30, 'SBPV', '19', '0843.35S/06354.09W'],
    ['IRB', 109.30, 'SBRB', '07', '0951.67S/06752.90W'],
    ['IRF', 110.30, 'SBRF', '18', '0808.49S/03455.09W'],
    ['ISG', 109.70, 'SBSG', '12', '0546.35S/03521.02W'],
    ['ISL', 109.30, 'SBSL', '06', '0234.70S/04413.70W'],
    ['ILD', 110.90, 'SBSV', '28', '1254.70S/03820.27W'], ['ISA', 111.90, 'SBSV', '10', '1254.32S/03818.36W'],
    ['IVI', 109.30, 'SBVT', '24', '2016.02S/04017.57W'],
  ];

  // Marcadores do ILS (AISWEB): o = externo, m = médio, i = interno; todos transmitem em 75 MHz.
  const MARCADORES = [
    ['o', 'IGH', '2327.71S/04634.41W'], ['i', 'IGH', '2326.38S/04629.41W'],
    ['m', 'IUC', '2326.18S/04629.47W'], ['i', 'IUC', '2326.10S/04629.17W'],
    ['m', 'IGS', '2325.37S/04626.45W'], ['i', 'IGS', '2325.43S/04626.72W'],
    ['i', 'IBC', '2325.82S/04627.33W'], ['i', 'ITB', '2248.14S/04315.44W'],
  ];

  // VOR/DME e DME: [ident, nome, MHz, lat, lon, elev ft, alcance ('H' 130 NM / 'T' 25 NM), declinação da estação, fonte].
  // A declinação da estação ("slaved variation") é fixada na instalação; radiais são medidas a partir dela.
  const VOR = [
    ['CGO', 'Congonhas', 116.90, -23.6275, -46.654702, 2631, 'H', -19.515, 'AISWEB'],
    ['VCP', 'Viracopos', 113.30, ...pos('2300.52S/04707.78W'), 2170, 'H', -19.442, 'AISWEB'],
    ['PCX', 'Porto', 114.60, ...pos('2242.92S/04251.45W'), 201, 'H', -21.461, 'AISWEB'],
    ['CXI', 'Caxias', 112.30, ...pos('2249.02S/04315.60W'), 56, 'H', -21.339, 'AISWEB'],
    ['BCO', 'Bonsucesso', 116.00, -23.406300, -46.385502, 2726, 'H', -20.025, 'OA'],
    ['BGC', 'Bragança', 116.20, -22.953100, -46.568100, 2737, 'H', -20.022, 'OA'],
    ['STN', 'Santana', 114.30, -23.487499, -46.923302, 2428, 'H', -19.448, 'OA'],
    ['RDE', 'Rede', 116.70, -23.891001, -46.528198, 2215, 'H', -19.533, 'OA'],
    ['SCB', 'Sorocaba', 115.20, -23.507000, -47.378201, 2018, 'H', -19.301, 'OA'],
    ['PAI', 'Piraí', 115.00, -22.454000, -43.840500, 318, 'H', -21.241, 'OA'],
    ['SCR', 'Santa Cruz', 113.60, -22.949600, -43.727699, 5, 'H', -21.236, 'OA'],
    ['MRC', 'Maricá', 114.00, -22.967699, -42.891301, 4, 'H', -21.45, 'OA'],
  ];
  const DME_SO = [['DRJ', 'Santos Dumont', 116.20, -22.909417, -43.166742, 10, 'T', 'AISWEB']];

  // NDB (OurAirports, não conferidos): [ident, nome, kHz, lat, lon, alcance ('M' 50 NM / 'L' 25 NM)].
  const NDB = [
    ['AFS', 'Afonsos', 270, -22.867001, -43.366901, 'M'], ['BGC', 'Bragança', 385, -22.970800, -46.547798, 'M'],
    ['CAX', 'Caxias', 400, -22.763300, -43.337502, 'M'], ['DAD', 'Diadema', 200, -23.705700, -46.601299, 'M'],
    ['EMB', 'Embuguaçu', 525, -23.850701, -46.816299, 'M'], ['GGT', 'Guaratinguetá', 275, -22.788000, -45.215302, 'M'],
    ['IB', 'Bonsucesso', 240, -23.407700, -46.387199, 'M'], ['IG', 'Tuca', 410, -23.462200, -46.573299, 'M'],
    ['IH', 'Rasa', 315, -23.063900, -43.146099, 'M'], ['IK', 'Bento', 370, -22.957500, -47.204201, 'M'],
    ['IP', 'Jardim', 300, -22.992800, -47.155201, 'M'], ['IS', 'Mada', 290, -23.544800, -46.711700, 'M'],
    ['IT', 'Meriti', 290, -22.829500, -43.362301, 'M'], ['JPG', 'Jacarepaguá', 205, -22.987900, -43.368900, 'M'],
    ['KP', 'Grama', 395, -23.053900, -47.069599, 'M'], ['MAE', 'Marte', 260, -23.506800, -46.636501, 'M'],
    ['NOA', 'Nova', 215, -22.718500, -43.480499, 'M'], ['NR', 'Moela', 305, -24.050501, -46.264198, 'M'],
    ['PAI', 'Piraí', 355, -22.455099, -43.841000, 'L'], ['PER', 'Perus', 220, -23.420601, -46.755901, 'M'],
    ['PP', 'Metro', 330, -23.643801, -46.644299, 'M'], ['PP', 'Paiol', 415, -22.870199, -43.165199, 'L'],
    ['QQ', 'Cruz', 245, -22.825100, -43.667400, 'M'], ['RCL', 'Rio Claro', 280, -22.430869, -47.565543, 'M'],
    ['RR', 'Vicente', 360, -23.947500, -46.287000, 'M'], ['SAT', 'Santos', 375, -23.983299, -46.263302, 'M'],
    ['SCB', 'Sorocaba', 350, -23.483200, -47.484699, 'L'], ['SCR', 'Santa Cruz', 255, -22.943800, -43.717201, 'L'],
    ['SPO', 'São Paulo', 250, -23.610201, -46.667500, 'L'], ['TBE', 'Taubaté', 430, -23.045700, -45.516800, 'L'],
    ['TPV', 'Itapevi', 270, -23.565500, -46.922699, 'L'], ['UBT', 'Ubatuba', 295, -23.449200, -45.073799, 'L'],
    ['YLA', 'Ilha', 330, -22.787001, -43.167702, 'M'],
  ];

  // ---------- Geometria ----------
  const R_NM = 3440.065, D2R = Math.PI / 180;
  // Distância (NM) e rumo verdadeiro inicial (°) pelo círculo máximo.
  function distRumo(la1, lo1, la2, lo2) {
    const f1 = la1 * D2R, f2 = la2 * D2R, dl = (lo2 - lo1) * D2R, df = f2 - f1;
    const a = Math.sin(df / 2) ** 2 + Math.cos(f1) * Math.cos(f2) * Math.sin(dl / 2) ** 2;
    const d = 2 * R_NM * Math.asin(Math.min(1, Math.sqrt(a)));
    const b = Math.atan2(Math.sin(dl) * Math.cos(f2), Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)) / D2R;
    return { d, b: (b + 360) % 360 };
  }
  // Ponto a uma distância (NM) e rumo verdadeiro (°) de outro.
  function destino(lat, lon, rumo, dNM) {
    const f1 = lat * D2R, l1 = lon * D2R, t = rumo * D2R, dr = dNM / R_NM;
    const f2 = Math.asin(Math.sin(f1) * Math.cos(dr) + Math.cos(f1) * Math.sin(dr) * Math.cos(t));
    const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(dr) * Math.cos(f1), Math.cos(dr) - Math.sin(f1) * Math.sin(f2));
    return [f2 / D2R, l2 / D2R];
  }

  // ---------- Grades do Brasil (relevo e declinação), quando js/navdb-brasil.js foi carregado ----------
  const BR = typeof Painel.navdbBrasil === 'object' ? Painel.navdbBrasil : null;
  // Interpolação bilinear numa grade regular (fora dela, vale a borda).
  function bilinear(G, val, lat, lon) {
    const fi = Math.min(G.nla - 1.0001, Math.max(0, (lat - G.la0) / G.passo));
    const fj = Math.min(G.nlo - 1.0001, Math.max(0, (lon - G.lo0) / G.passo));
    const i = Math.floor(fi), j = Math.floor(fj), a = fi - i, b = fj - j, k = i * G.nlo + j;
    return (val(k) * (1 - b) + val(k + 1) * b) * (1 - a) + (val(k + G.nlo) * (1 - b) + val(k + G.nlo + 1) * b) * a;
  }
  let relevoBytes = null;
  if (BR) {
    const bin = atob(BR.relevo.b64);
    relevoBytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) relevoBytes[i] = bin.charCodeAt(i);
  }
  const PES_M = 3.28084;
  const relevoGrade = (lat, lon) => bilinear(BR.relevo, k => relevoBytes[k] ? (relevoBytes[k] - 1) * 25 * PES_M : 0, lat, lon);
  // Mar: o ponto da grade mais próximo é mar (resolução de 0,1°, ≈ 6 NM; suficiente para o eco do radar).
  function mar(lat, lon) {
    if (!BR) return null;
    const G = BR.relevo, i = Math.round((lat - G.la0) / G.passo), j = Math.round((lon - G.lo0) / G.passo);
    if (i < 0 || j < 0 || i >= G.nla || j >= G.nlo) return true;
    return relevoBytes[i * G.nlo + j] === 0;
  }

  // Variação magnética (oeste = negativa): grade de 1° calculada com o modelo magnético mundial (WMM2025) para
  // a época indicada na base. Sem a base: aproximação linear da região de São Paulo e Rio (−21,7° em SP).
  const varMag = BR ? (lat, lon) => bilinear(BR.decl, k => BR.decl.v[k], lat, lon)
    : (lat, lon) => -21.7 - 0.38 * (lon + 46.6);

  // ---------- Montagem dos registros ----------
  const aeroportos = AEROPORTOS.map(a => Object.assign({ tipo: 'APT', fonte: 'OA' }, a));
  const apt = id => aeroportos.find(a => a.id === id);
  const ils = ILS.map(([id, freq, aId, rwy, p]) => {
    const a = apt(aId), [tl, to, te] = a.pistas[rwy], [ll, lo] = pos(p);
    const curso = distRumo(tl, to, ll, lo).b; // rumo verdadeiro da aproximação (cabeceira → localizador)
    const [gl, go] = destino(tl, to, curso, 1000 / 6076.1);
    return { tipo: 'ILS', id, nome: `ILS ${aId} ${rwy}`, freq, apt: aId, rwy, lat: ll, lon: lo, elev: te,
      cursoV: curso, rampa: 3.0, thr: { lat: tl, lon: to, elev: te }, gs: { lat: gl, lon: go, elev: te }, fonte: 'AISWEB' };
  });
  const vor = VOR.map(([id, nome, freq, lat, lon, elev, cls, decl, fonte]) =>
    ({ tipo: 'VOR', id, nome, freq, lat, lon, elev, alcance: cls === 'H' ? 130 : 25, decl, dme: true, fonte }));
  const dmeSo = DME_SO.map(([id, nome, freq, lat, lon, elev, cls, fonte]) =>
    ({ tipo: 'DME', id, nome, freq, lat, lon, elev, alcance: cls === 'H' ? 130 : 25, dme: true, fonte }));
  const ndb = NDB.map(([id, nome, khz, lat, lon, cls]) => ({ tipo: 'NDB', id, nome, khz, lat, lon, elev: 0, alcance: cls === 'M' ? 50 : 25, fonte: 'OA' }));

  // Resto do Brasil (OurAirports): entra o que ainda não existe nas terminais montadas à mão (mesmo tipo e
  // identificador a menos de 10 NM = a mesma estação).
  if (BR) {
    const existe = (lista, id, lat, lon) => lista.some(x => x.id === id && distRumo(lat, lon, x.lat, x.lon).d < 10);
    for (const [id, nome, lat, lon, elev, pistas] of BR.aeroportos)
      if (!aeroportos.some(a => a.id === id)) aeroportos.push({ tipo: 'APT', fonte: 'OA', id, nome, lat, lon, elev, pistas });
    for (const [id, nome, freq, lat, lon, elev, cls, decl, temDme] of BR.vor)
      if (!existe(vor, id, lat, lon) && !existe(dmeSo, id, lat, lon))
        vor.push({ tipo: 'VOR', id, nome, freq, lat, lon, elev, alcance: cls === 'H' ? 130 : 40, decl, dme: temDme, fonte: 'OA' });
    for (const [id, nome, khz, lat, lon, cls] of BR.ndb)
      if (!existe(ndb, id, lat, lon)) ndb.push({ tipo: 'NDB', id, nome, khz, lat, lon, elev: 0, alcance: { H: 75, M: 50, L: 25 }[cls] || 50, fonte: 'OA' });
  }
  // ILS fora de SP/RJ: precisa das pistas da base do Brasil.
  if (BR) for (const [id, freq, aId, rwy, p] of ILS_BR) {
    const a = apt(aId); if (!a || !a.pistas) continue;
    const pis = a.pistas, rw = pis[rwy] ? rwy : pis[rwy.replace(/^0/, '')] ? rwy.replace(/^0/, '') : null;
    if (!rw) continue;
    const opostoNum = ((+rw.replace(/\D/g, '') + 17) % 36 + 1), lado = { L: 'R', R: 'L', C: 'C' }[rw.slice(-1)] || '';
    const op = Object.keys(pis).find(k => +k.replace(/\D/g, '') === opostoNum && (k.replace(/\d/g, '') === lado));
    if (!op) continue;
    const [tl, to, te] = pis[rw], [ol, oo] = pis[op], eixo = distRumo(tl, to, ol, oo);
    let [ll, lo] = pos(p), fonte = 'AISWEB';
    const l = distRumo(tl, to, ll, lo), alem = distRumo(ol, oo, ll, lo).d;
    if (Math.abs(Painel.util.angDiff(l.b, eixo.b)) > 4 || alem > 0.8 || l.d < eixo.d - 0.1) {
      [ll, lo] = destino(ol, oo, eixo.b, 1000 / 6076.1); fonte = 'AISWEB (posição ajustada à pista)';
    }
    const curso = distRumo(tl, to, ll, lo).b, [gl, go] = destino(tl, to, curso, 1000 / 6076.1);
    ils.push({ tipo: 'ILS', id, nome: `ILS ${aId} ${rw}`, freq, apt: aId, rwy: rw, lat: ll, lon: lo, elev: te,
      cursoV: curso, rampa: 3.0, thr: { lat: tl, lon: to, elev: te }, gs: { lat: gl, lon: go, elev: te }, fonte });
  }
  const marcadores = MARCADORES.map(([m, ils, p]) => { const [lat, lon] = pos(p); return { tipo: 'MKR', m, ils, lat, lon }; });

  // Busca por identificador (rota do FMS): aeroportos primeiro, depois VOR, DME e NDB.
  function buscar(id) {
    id = String(id).toUpperCase();
    return aeroportos.find(a => a.id === id) || vor.find(v => v.id === id) || dmeSo.find(v => v.id === id) || ndb.find(n => n.id === id) || fixo(id);
  }

  // ---------- Fixos e aerovias (js/navdb-rotas.js, gerado do WFS público do DECEA) ----------
  const ROTAS = () => Painel.NAVDB_ROTAS || { fixos: {}, aerovias: {} };
  const cacheFixo = new Map();
  function fixo(id) {
    if (cacheFixo.has(id)) return cacheFixo.get(id);
    const c = ROTAS().fixos[id], x = c ? { tipo: 'FIX', id, nome: 'Fixo ' + id, lat: c[0], lon: c[1], fonte: 'DECEA' } : null;
    if (c) cacheFixo.set(id, x);
    return x;
  }
  // Trecho de uma aerovia entre dois fixos, na ordem de voo: [{ id, lat, lon }, …] sem o primeiro (de), com o último
  // (para). null se a aerovia não existir, não ligar os dois fixos ou só puder ser voada no outro sentido.
  function trechoAerovia(nome, de, para) {
    const A = ROTAS().aerovias[String(nome).toUpperCase()]; if (!A) return null;
    const viz = new Map(), pos = new Map();
    const liga = (a, la, lo, b, lb, lob) => { if (!viz.has(a)) viz.set(a, []); viz.get(a).push(b); pos.set(a, [la, lo]); pos.set(b, [lb, lob]); };
    for (const [a, la, lo, b, lb, lob, ambos] of A.segs) { liga(a, la, lo, b, lb, lob); if (ambos) liga(b, lb, lob, a, la, lo); }
    if (!pos.has(de) || !pos.has(para)) return null;
    const ant = new Map([[de, null]]), fila = [de];
    while (fila.length) { const u = fila.shift(); if (u === para) break; for (const v of viz.get(u) || []) if (!ant.has(v)) { ant.set(v, u); fila.push(v); } }
    if (!ant.has(para) || de === para) return null;
    const lista = []; for (let u = para; u !== de; u = ant.get(u)) lista.unshift({ id: u, lat: pos.get(u)[0], lon: pos.get(u)[1] });
    return lista;
  }
  const aerovias = () => ROTAS().aerovias;

  // ---------- Relevo ----------
  // Com a base do Brasil: grade ETOPO1 de 0,1° e, perto dos aeródromos, a elevação publicada deles (até 1,5 NM
  // vale a do aeródromo; até 5 NM, mistura), para o solo da pista bater com a carta.
  const indiceApt = new Map(); // células de 1° → aeroportos
  aeroportos.forEach(a => { const k = Math.floor(a.lat) * 1000 + Math.floor(a.lon); if (!indiceApt.has(k)) indiceApt.set(k, []); indiceApt.get(k).push(a); });
  function terrenoBrasil(lat, lon) {
    let e = Math.max(0, relevoGrade(lat, lon)), melhor = null, dm = 5;
    const fi = Math.floor(lat), fj = Math.floor(lon);
    for (let i = fi - 1; i <= fi + 1; i++) for (let j = fj - 1; j <= fj + 1; j++) {
      for (const a of indiceApt.get(i * 1000 + j) || []) {
        if (Math.abs(a.lat - lat) > 0.1) continue;
        const d = distRumo(lat, lon, a.lat, a.lon).d;
        if (d < dm) { dm = d; melhor = a; }
      }
    }
    if (melhor) { const w = Math.min(1, Math.max(0, (5 - dm) / 3.5)); e = e * (1 - w) + melhor.elev * w; }
    return e;
  }
  // Sem a base do Brasil: interpolação simples entre pontos conhecidos (planalto paulista, Serra do Mar, litoral).
  // Interpolação pelo inverso da distância entre pontos de elevação conhecida (aeroportos e estações com elevação).
  // Representa o planalto paulista (~2.400 ft), a Serra do Mar e o litoral de forma grosseira.
  const PONTOS_RELEVO = [
    ...aeroportos.map(a => [a.lat, a.lon, a.elev]),
    ...vor.map(v => [v.lat, v.lon, v.elev]),
    [-23.75, -46.0, 2600], [-23.40, -45.40, 2000], [-22.70, -44.60, 1500], [-22.60, -45.80, 2500],
    [-23.85, -46.40, 1800], [-23.70, -45.60, 2500], [-22.95, -43.25, 800],
  ];
  function terreno(lat, lon) {
    if (BR) return terrenoBrasil(lat, lon);
    let num = 0, den = 0;
    for (const [la, lo, e] of PONTOS_RELEVO) {
      const d = distRumo(lat, lon, la, lo).d;
      if (d < 0.5) return e;
      const w = 1 / (d * d * d);
      num += w * e; den += w;
    }
    return Math.max(0, num / den);
  }

  Painel.navdb = { aeroportos, ils, vor, dmeSo, ndb, marcadores, buscar, fixo, trechoAerovia, aerovias, apt, distRumo, destino, varMag, terreno, mar, R_NM,
    brasil: !!BR };
  // O modelo de voo passa a conhecer o relevo e a variação magnética da região.
  if (Painel.sim) Object.assign(Painel.sim.ambiente, { varMag, terreno });
})();
