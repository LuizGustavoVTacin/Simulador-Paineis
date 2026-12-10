// Sensores de navegação e atitude, com seus erros, falhas e a fusão feita pelo FMS (simplificados, didáticos).
//
// A "verdade" é a posição e a atitude do modelo de voo. Cada sensor mede essa verdade com um erro próprio,
// guardado como um vetor em NM (e = leste, n = norte). A fusão escolhe a melhor fonte disponível, calcula a
// incerteza (ANP) e a compara com a precisão exigida na fase do voo (RNP). O FMS voa a posição ESTIMADA
// (s.posFms): com sensores ruins, a aeronave sai da rota mesmo com o desvio "zerado" no HSI.
//
// s.sens = { t, gps, irs, ahrs, dmedme, vordme, tacan, fusao }  ·  s.ind = valores que os instrumentos principais
// mostram (velocidade, razão vertical, rumo e atitude), afetados por falhas de pitot, estática e AHRS.
// Falhas: s.falhas[chave] = true (lista em FALHAS).
(function () {
  const sim = Painel.sim, db = Painel.navdb;
  const { clamp, mod, angDiff } = Painel.util;
  const D2R = Math.PI / 180;

  const FALHAS = [
    { k: 'gps', grupo: 'Navegação', nome: 'GPS: perda de sinal (interferência)' },
    { k: 'raim', grupo: 'Navegação', nome: 'GPS: integridade (RAIM) indisponível' },
    { k: 'irs', grupo: 'Navegação', nome: 'IRS: falha (FAULT)' },
    { k: 'irsDeriva', grupo: 'Navegação', nome: 'IRS: deriva alta (8 NM/h)' },
    { k: 'fms1', grupo: 'Navegação', nome: 'FMS 1 (computador)' },
    { k: 'fms2', grupo: 'Navegação', nome: 'FMS 2 (computador)' },
    { k: 'datalink', grupo: 'Navegação', nome: 'Datalink (CPDLC, ADS-C e companhia)' },
    { k: 'satcom', grupo: 'Navegação', nome: 'SATCOM (sem enlace por satélite)' },
    { k: 'taws', grupo: 'Navegação', nome: 'TAWS (alerta de terreno)' },
    { k: 'nav1', grupo: 'Navegação', nome: 'Receptor NAV 1' },
    { k: 'nav2', grupo: 'Navegação', nome: 'Receptor NAV 2' },
    { k: 'adf', grupo: 'Navegação', nome: 'Receptores ADF' },
    { k: 'ahrs', grupo: 'Atitude e dados do ar', nome: 'AHRS 1: atitude e rumo (ADI, HSI e RMI)' },
    { k: 'ahrs2', grupo: 'Atitude e dados do ar', nome: 'AHRS 2 (reversão)' },
    { k: 'mag', grupo: 'Atitude e dados do ar', nome: 'Magnetômetro (rumo deixa de ser corrigido)' },
    { k: 'pitot', grupo: 'Atitude e dados do ar', nome: 'Pitot 1 obstruído (gelo) — ADC 1' },
    { k: 'estatica', grupo: 'Atitude e dados do ar', nome: 'Tomada estática 1 obstruída — ADC 1' },
    { k: 'adc1', grupo: 'Atitude e dados do ar', nome: 'ADC 1 (computador)' },
    { k: 'adc2', grupo: 'Atitude e dados do ar', nome: 'ADC 2 (computador)' },
    { k: 'pitot2', grupo: 'Atitude e dados do ar', nome: 'Pitot 2 obstruído (gelo) — ADC 2' },
    { k: 'estatica2', grupo: 'Atitude e dados do ar', nome: 'Tomada estática 2 obstruída — ADC 2' },
    { k: 'ger1', grupo: 'Elétrica', nome: 'Gerador 1' },
    { k: 'ger2', grupo: 'Elétrica', nome: 'Gerador 2' },
    { k: 'tru1', grupo: 'Elétrica', nome: 'Retificador 1 (TRU)' },
    { k: 'tru2', grupo: 'Elétrica', nome: 'Retificador 2 (TRU)' },
    { k: 'barraCa1', grupo: 'Elétrica', nome: 'Barra CA 1 (curto)' },
    { k: 'barraCa2', grupo: 'Elétrica', nome: 'Barra CA 2 (curto)' },
    { k: 'barraCc1', grupo: 'Elétrica', nome: 'Barra CC 1 (curto)' },
    { k: 'barraCc2', grupo: 'Elétrica', nome: 'Barra CC 2 (curto)' },
    { k: 'barraEss', grupo: 'Elétrica', nome: 'Barra essencial (curto)' },
    { k: 'busADC1-TELAS', grupo: 'Barramentos de dados', nome: 'ADC 1 → telas' },
    { k: 'busADC2-TELAS', grupo: 'Barramentos de dados', nome: 'ADC 2 → telas' },
    { k: 'busAHRS1-TELAS', grupo: 'Barramentos de dados', nome: 'AHRS 1 → telas' },
    { k: 'busAHRS2-TELAS', grupo: 'Barramentos de dados', nome: 'AHRS 2 → telas' },
    { k: 'busNAV1-TELAS', grupo: 'Barramentos de dados', nome: 'NAV 1 → telas' },
    { k: 'busNAV2-TELAS', grupo: 'Barramentos de dados', nome: 'NAV 2 → telas' },
    { k: 'busGPS-FMS', grupo: 'Barramentos de dados', nome: 'GPS → FMS' },
    { k: 'busIRS-FMS', grupo: 'Barramentos de dados', nome: 'IRS → FMS' },
    { k: 'busFMS1-FGC', grupo: 'Barramentos de dados', nome: 'FMS 1 → piloto automático' },
    { k: 'busFMS2-FGC', grupo: 'Barramentos de dados', nome: 'FMS 2 → piloto automático' },
    { k: 'vazamento', grupo: 'Motores', nome: 'Vazamento de combustível (tanque esquerdo)' },
    { k: 'motor1', grupo: 'Motores', nome: 'Motor 1 apagado' },
    { k: 'motor2', grupo: 'Motores', nome: 'Motor 2 apagado' },
    { k: 'fogo1', grupo: 'Motores', nome: 'Fogo no motor 1' },
    { k: 'fogo2', grupo: 'Motores', nome: 'Fogo no motor 2' },
  ];

  const K = {
    ALINH_S: 600,          // alinhamento do IRS: 10 min parado no solo
    IRS_TAXA: 0.8,         // deriva normal do IRS (NM/h); com a falha "deriva alta", 8 NM/h
    IRS_ANP_H: 2,          // crescimento da incerteza só com IRS (NM/h): valor conservador da especificação
    DR_TAXA: 4, DR_ANP_H: 8, // estima (sem IRS nem atualização): erro e incerteza crescem rápido
    AHRS_DERIVA: 0.5,      // giroscópio livre: deriva do rumo (°/min)
    AHRS_ESCRAV: 6,        // correção pelo magnetômetro (°/min)
    DME_SIGMA: 0.1,        // erro típico de um DME (NM), usado pelo VOR/DME
    DMEDME_ALC: 160,       // alcance usado pela varredura DME/DME do FMS (NM)
    VOR_ERRO: 1.0,         // erro típico de radial (°)
  };

  // Gerador pseudoaleatório com semente (testes repetíveis).
  // A semente fica no próprio estado (S.semente), para que um cenário salvo continue exatamente igual.
  function sorteio(S) { let seed = S.semente | 0; seed = seed + 0x6D2B79F5 | 0; S.semente = seed; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  const hash = str => { let h = 7; for (const ch of String(str)) h = (h * 31 + ch.charCodeAt(0)) | 0; return h; };
  const vet = (e = 0, n = 0) => ({ e, n });
  const norma = v => Math.hypot(v.e, v.n);

  // Constelação didática: 16 satélites em órbitas "de mentira", mas que sobem e descem no céu com o tempo.
  const SATS = Array.from({ length: 16 }, (_, i) => ({ prn: [2, 3, 5, 7, 9, 11, 13, 14, 17, 19, 22, 24, 28, 30, 31, 32][i], az0: i * 137.5 % 360, fase: i * 0.71 }));
  const PERIODO = 6 * 3600; // s

  function novo(opt = {}) {
    const S0 = { semente: opt.semente || 12345 }, r = () => sorteio(S0);
    const S = {
      t: 0,
      gps: { valid: true, sats: [], nUsados: 0, hdop: 1, raim: true, err: vet(), anp: 0.05 },
      // posOk: posição inicial aceita (POS INIT do FMS); err0: erro dessa posição (digitada − verdadeira), que o IRS
      // carrega o voo todo; pendente: posição longe da última conhecida, aguardando a confirmação (mesma entrada de novo).
      irs: { knob: 'NAV', estado: 'NAV', alinh: 1, tNav: opt.tNav != null ? opt.tNav : 2700, dir: r() * 360, err: vet(), valid: true,
        posOk: true, err0: vet(), pendente: null },
      ahrs: { modo: 'ESCRAV', erro: 0, ok: true, magOk: true },
      dmedme: { valid: false, est: [], perto: [], motivo: '', ang: null, anp: null, err: vet(), tScan: 99 },
      vordme: { valid: false },
      tacan: { canal: null },
      fusao: { fonte: 'GPS', err: vet(), anp: 0.05, rnp: 2, fase: 'ROTA', unable: false, drDir: r() * 360, irsAnt: null, gpsIrs: null },
      snap: {}, // valores congelados no momento de uma falha de pitot/estática
    };
    S.semente = S0.semente;
    return S;
  }
  sim.state.sens = novo();
  sim.state.ind = { ias: 0, vs: 0, hdg: 0, pitch: 0, roll: 0, attOk: true, hdgOk: true };

  const noSolo = s => s.altitude <= s.env.terrain + 1;

  // ---------- GPS ----------
  function gps(s, G, dt, t) {
    const falha = !!s.falhas.gps || !pw(s, 'GPS');
    G.sats = SATS.map(x => {
      const el = 90 * Math.sin(x.fase + 2 * Math.PI * t / PERIODO);
      return { prn: x.prn, az: mod(x.az0 + 360 * t / PERIODO / 2, 360), el, usado: !falha && el > 5 };
    }).filter(x => x.el > 0);
    G.nUsados = G.sats.filter(x => x.usado).length;
    G.hdop = G.nUsados >= 4 ? 2.4 / Math.sqrt(G.nUsados - 3) : null;
    G.valid = G.nUsados >= 4;
    G.raim = G.valid && G.nUsados >= 5 && !s.falhas.raim;
    // Erro: passeio aleatório lento (≈ 0,004 NM ≈ 7 m), proporcional ao HDOP.
    const r = () => sorteio(s.sens), sig = 0.004 * (G.hdop || 1), a = Math.min(1, dt / 120);
    G.err.e += (sig * (r() * 2 - 1) * 1.7 - G.err.e) * a;
    G.err.n += (sig * (r() * 2 - 1) * 1.7 - G.err.n) * a;
    // Sem integridade garantida, o FMS não pode afirmar precisão melhor que ~0,6 NM com o GPS.
    G.anp = G.valid ? (G.raim ? 0.05 : 0.6) : null;
  }

  // ---------- IRS ----------
  const lk = (s, id) => !Painel.dados || Painel.dados.intacta(s, id); // barramento de dados (dados.js)
  const pw = (s, id) => !Painel.energia || Painel.energia.alimentado(s, id); // componente alimentado (energia.js)
  function irs(s, I, dt) {
    const parado = noSolo(s) && s.gs < 1;
    if (s.falhas.irs) { I.estado = 'FAULT'; I.valid = false; return; }
    if (I.knob === 'OFF' || !pw(s, 'IRS')) { Object.assign(I, { estado: 'OFF', alinh: 0, tNav: 0, valid: false, posOk: false, err0: vet(), pendente: null }); return; }
    if (I.knob === 'ATT') { I.estado = 'ATT'; I.valid = false; return; } // reversão: só atitude, sem posição
    if (I.alinh < 1 || !I.posOk) {
      // Alinhamento: precisa ficar parado no solo; mexeu, recomeça. No ar não há como alinhar.
      // Só termina com a posição inicial (POS INIT do FMS): sem ela, fica em ALIGN esperando.
      I.valid = false;
      if (!noSolo(s)) { I.estado = 'SEM ALINH.'; return; }
      I.estado = 'ALIGN';
      if (parado) I.alinh = Math.min(1, I.alinh + dt / (K.ALINH_S * (I.rapido ? 0.05 : 1))); // rapido: atividades (30 s)
      else { I.alinh = 0; I.posOk = false; I.err0 = vet(); } // mexeu: recomeça e a posição digitada não vale mais
      if (I.alinh >= 1 && I.posOk) { I.tNav = 0; I.dir = sorteio(s.sens) * 360; I.err = { ...I.err0 }; }
      return;
    }
    if (I.knob === 'ALIGN') { I.estado = 'ALIGN'; I.valid = false; return; } // alinhado, aguardando NAV
    I.estado = 'NAV'; I.valid = true;
    I.tNav += dt;
    // Erro de posição: cresce com o tempo em NAV numa direção, com a oscilação de Schuler (período de 84 min).
    const taxa = s.falhas.irsDeriva ? 8 : K.IRS_TAXA, h = I.tNav / 3600;
    I.taxa = taxa;
    const m = taxa * h + 0.15 * Math.sin(2 * Math.PI * I.tNav / 5040), e0 = I.err0 || vet();
    I.err = vet(e0.e + m * Math.sin(I.dir * D2R), e0.n + m * Math.cos(I.dir * D2R));
  }

  // Posição inicial do IRS (POS INIT do FMS). O IRS confere a LATITUDE com a que ele mesmo mede no alinhamento
  // (pela rotação da Terra): diferença maior que 0,5° é rejeitada. A longitude ele não consegue conferir; só compara
  // com a última posição conhecida (aqui, a verdadeira): mais de 60 NM pede a mesma entrada de novo para confirmar.
  // Aceita, o erro da posição digitada fica no IRS durante o voo inteiro.
  const LAT_TOL = 0.5, ULTIMA_NM = 60;
  function irsPosicao(s, lat, lon) {
    const I = s.sens.irs;
    if (I.knob === 'OFF' || I.estado === 'FAULT') return 'IRS DESLIGADO';
    if (I.estado !== 'ALIGN') return 'IRS NÃO ESTÁ ALINHANDO';
    if (Math.abs(lat - s.lat) > LAT_TOL) { I.pendente = null; return 'LATITUDE REJEITADA PELO IRS'; }
    const err = vet((lon - s.lon) * 60 * Math.cos(s.lat * D2R), (lat - s.lat) * 60);
    if (norma(err) > ULTIMA_NM) {
      const igual = I.pendente && Math.abs(I.pendente.lat - lat) < 1e-6 && Math.abs(I.pendente.lon - lon) < 1e-6;
      if (!igual) { I.pendente = { lat, lon }; return 'LONGE DA ÚLTIMA POSIÇÃO: CONFIRME'; }
    }
    Object.assign(I, { posOk: true, err0: err, pendente: null });
    return null;
  }

  // ---------- AHRS ----------
  function ahrs(s, A, dt) {
    A.ok = !s.falhas.ahrs && pw(s, 'AHRS1');
    A.magOk = !s.falhas.mag;
    if (!A.ok) return;
    if (A.modo === 'ESCRAV' && A.magOk) {
      // Escravizado: o magnetômetro puxa o giroscópio de volta ao rumo magnético, devagar.
      const passo = K.AHRS_ESCRAV / 60 * dt;
      A.erro = Math.abs(A.erro) <= passo ? 0 : A.erro - Math.sign(A.erro) * passo;
    } else {
      A.erro += K.AHRS_DERIVA / 60 * dt; // livre (ou sem magnetômetro): o giroscópio deriva
    }
  }
  function slew(s, dir) { s.sens.ahrs.erro += dir; }

  // ---------- DME/DME (varredura automática do FMS, 1 vez por segundo) ----------
  // O FMS escuta os DME até 160 NM (limitados pela linha de visada) e escolhe o PAR com a menor incerteza.
  // Erro de cada distância (modelo usado em PBN): σ = √(0,05² + máx(0,085; 0,125 % da distância)²) NM; o erro da
  // posição é √(σ1² + σ2²) / sen(ângulo entre as estações). Estações perto e cruzando a 90° dão a melhor posição.
  // D.est: estações ouvidas (as mais próximas primeiro); D.perto: as mais próximas da base, ouvidas ou não, com o
  // motivo (fora de 160 NM ou abaixo do horizonte), para mostrar por que o DME/DME está indisponível.
  const sigmaDme = d => Math.hypot(0.05, Math.max(0.085, 0.00125 * d));
  // Estações inibidas pelo piloto (FMS, POS REF) ficam de fora.
  const navFms = s => (s.fms && s.fms.nav) || { inib: {}, inibEst: [] };
  function dmedme(s, D) {
    const inib = navFms(s).inibEst;
    const todas = [...db.vor, ...db.dmeSo].filter(x => x.dme !== false && !inib.includes(x.id)).map(x => {
      const r = db.distRumo(s.lat, s.lon, x.lat, x.lon), los = Painel.nav.linhaDeVisada(s.altitude - (x.elev || 0));
      const ouvida = r.d <= Math.min(K.DMEDME_ALC, los) && r.d > 0.5;
      const motivo = ouvida ? '' : r.d <= 0.5 ? 'sobre a estação' : r.d > K.DMEDME_ALC ? `além de ${K.DMEDME_ALC} NM` : 'abaixo do horizonte';
      return { x, d: r.d, b: r.b, ouvida, motivo };
    }).sort((a, b) => a.d - b.d);
    const cands = todas.filter(c => c.ouvida).slice(0, 8);
    let melhor = null;
    for (let i = 0; i < cands.length; i++) for (let j = i + 1; j < cands.length; j++) {
      const ang = Math.abs(angDiff(cands[i].b, cands[j].b)), sq = Math.sin(ang * D2R);
      if (ang < 30 || ang > 150) continue;
      const anp = 2 * Math.hypot(sigmaDme(cands[i].d), sigmaDme(cands[j].d)) / sq;
      if (!melhor || anp < melhor.anp) melhor = { a: cands[i], b: cands[j], ang, anp };
    }
    const item = c => ({ id: c.x.id, nome: c.x.nome, dist: Math.hypot(c.d, (s.altitude - (c.x.elev || 0)) / 6076.1), brg: c.b,
      ouvida: c.ouvida, motivo: c.motivo });
    D.est = cands.map(item);
    D.perto = todas.slice(0, 8).map(item);
    D.motivo = melhor ? '' : !cands.length ? 'nenhuma estação ao alcance' : cands.length === 1 ? `só 1 estação (${cands[0].x.id}): precisa de 2`
      : 'estações alinhadas (ângulo fora de 30–150°)';
    if (!melhor) { Object.assign(D, { valid: false, ang: null, anp: null, par: null }); return; }
    D.valid = true; D.ang = melhor.ang; D.par = [melhor.a.x.id, melhor.b.x.id];
    D.anp = clamp(melhor.anp, 0.05, 2);
    // Erro: cada par de estações tem um pequeno erro próprio (direção e tamanho fixos).
    const h = hash(D.par.join('')), dir = mod(h, 360), m = D.anp * (0.2 + (Math.abs(h >> 9) % 100) / 400);
    D.err = vet(m * Math.sin(dir * D2R), m * Math.cos(dir * D2R));
  }

  // ---------- VOR/DME (rho-theta) a partir do NAV 2 (ou do NAV 1) ----------
  function vordme(s, V) {
    const inib = navFms(s).inibEst;
    const r = [s.nav2, s.nav1].find(x => x && x.valid && x.tipo === 'VOR' && x.dmeValid && !inib.includes(x.id));
    if (!r) { Object.assign(V, { valid: false, id: null }); return; }
    const st = r.st, bias = ((Math.abs(hash(st.id)) % 200) / 100 - 1) * K.VOR_ERRO; // erro de radial da estação (°)
    const bV = mod(r.radial + st.decl, 360); // direção verdadeira estação → aeronave
    const lat = r.dist * Math.sin(bias * D2R), lon = 0.05;
    const p = (bV + 90) * D2R, q = bV * D2R;
    Object.assign(V, { valid: true, id: st.id, freq: st.freq, radial: r.radial, dme: r.dme, nav: r === s.nav2 ? 'NAV 2' : 'NAV 1',
      err: vet(lat * Math.sin(p) + lon * Math.sin(q), lat * Math.cos(p) + lon * Math.cos(q)),
      anp: 2 * Math.hypot(r.dist * Math.sin(K.VOR_ERRO * D2R), K.DME_SIGMA) });
  }

  // ---------- TACAN: canal pareado com a frequência VHF do NAV 2 ----------
  // Pareamento padrão VOR/ILS ↔ DME/TACAN: 108,00–112,25 MHz → canais 17–59; 112,30–117,95 MHz → 70–126; ",x5" → Y.
  function canalTacan(freq) {
    if (!(freq >= 107.995 && freq <= 117.955)) return null;
    const c = Math.round(freq * 100), y = c % 10 === 5;    // centésimos de MHz; ",x5" = canal Y
    const k = Math.round((c - 10800 - (y ? 5 : 0)) / 10);  // passos de 0,1 MHz a partir de 108,00
    return `${k <= 42 ? k + 17 : k + 27}${y ? 'Y' : 'X'}`;
  }
  function tacan(s, T) {
    const r = s.nav2;
    T.canal = canalTacan(s.radios.nav2.a);
    T.id = r && (r.valid || r.dmeValid) ? r.id : null;
    T.dme = r && r.dmeValid ? r.dme : null;
  }

  // ---------- Precisão exigida (RNP) pela fase do voo ----------
  function rnpAtual(s) {
    const o = s.fms && s.fms.out, rp = navFms(s).rnp;
    if (rp != null) return ['PILOTO', rp]; // RNP digitada (POS REF)
    if (o && o.valid) {
      const dest = s.fms.pontos[s.fms.pontos.length - 1];
      if (dest && dest.tipo === 'APT' && o.distDest < 15 && s.altitude - s.env.terrain < 5000) return ['APCH', 0.3];
      if (o.terminal) return ['TERM', 1];
    }
    return ['ROTA', 2];
  }

  // ---------- Fusão ----------
  function fusao(s, F, dt) {
    const S = s.sens, I = S.irs;
    const inib = navFms(s).inib;
    // Prioridade fixa, como nos FMS: GPS, depois DME/DME, e VOR/DME só quando não houver DME/DME (a ANP do
    // VOR/DME perto da estação pode ser pequena, mas o erro angular cresce depressa com a distância).
    const fontes = [
      { nome: 'GPS', ok: S.gps.valid && !inib.GPS && lk(s, 'GPS-FMS'), anp: S.gps.anp, err: S.gps.err },
      { nome: 'DME/DME', ok: S.dmedme.valid && !inib.DMEDME, anp: S.dmedme.anp, err: S.dmedme.err },
      { nome: 'VOR/DME', ok: S.vordme.valid && !inib.VORDME, anp: S.vordme.anp, err: S.vordme.err },
    ].filter(f => f.ok);
    const irsOk = I.valid && lk(s, 'IRS-FMS'); // o FMS só usa o IRS se o dado chegar
    const irsErr = irsOk ? { ...I.err } : null;
    if (fontes.length) {
      // Atualização: a posição converge para a da melhor fonte (filtro de poucos segundos, sem saltos).
      const f = fontes[0], a = Math.min(1, dt / 5);
      F.err.e += (f.err.e - F.err.e) * a; F.err.n += (f.err.n - F.err.n) * a;
      F.anp = f.anp; F.fonte = f.nome + (irsOk ? ' + IRS' : '');
    } else if (irsOk && F.irsAnt) {
      // Só IRS: a posição segue o inercial desde a última atualização (herda a deriva dele).
      F.err.e += irsErr.e - F.irsAnt.e; F.err.n += irsErr.n - F.irsAnt.n;
      F.anp += K.IRS_ANP_H / 3600 * dt; F.fonte = 'IRS';
    } else {
      // Estima (dead reckoning): rumo + velocidade + último vento conhecido; o erro cresce depressa.
      const m = K.DR_TAXA / 3600 * dt;
      F.err.e += m * Math.sin(F.drDir * D2R); F.err.n += m * Math.cos(F.drDir * D2R);
      F.anp += K.DR_ANP_H / 3600 * dt; F.fonte = 'ESTIMA';
    }
    F.irsAnt = irsErr;
    [F.fase, F.rnp] = rnpAtual(s);
    F.unable = F.anp > F.rnp;
    F.erro = norma(F.err); // erro real (só o instrutor sabe)
    F.lat = s.lat + F.err.n / 60;
    F.lon = s.lon + F.err.e / 60 / Math.max(0.2, Math.cos(s.lat * D2R));
    F.gpsIrs = S.gps.valid && I.valid ? Math.hypot(S.gps.err.e - I.err.e, S.gps.err.n - I.err.n) : null;
    s.posFms = { lat: F.lat, lon: F.lon };
  }

  // Chamado a cada passo da física (depois de sim.step).
  function update(s, dt) {
    const S = s.sens;
    S.t += dt;
    gps(s, S.gps, dt, S.t);
    irs(s, S.irs, dt);
    ahrs(s, S.ahrs, dt);
    S.dmedme.tScan += dt;
    if (S.dmedme.tScan >= 1) { S.dmedme.tScan = 0; dmedme(s, S.dmedme); }
    vordme(s, S.vordme);
    tacan(s, S.tacan);
    fusao(s, S.fusao, dt);
    indicados(s);
  }

  // ---------- Valores indicados pelos instrumentos principais ----------
  // Pitot obstruído (com o dreno também): o ar fica preso; a velocidade indicada passa a variar com a altitude,
  // como um altímetro (sobe ao subir). Estática obstruída: altímetro congela, variômetro em zero e a velocidade
  // erra ao mudar de altitude (indica menos ao subir). Os instrumentos de reserva têm tomadas próprias.
  // Dois computadores de dados do ar (ADC 1 e 2), cada um com o seu pitot e a sua estática; os instrumentos principais
  // mostram o ADC escolhido no seletor de fonte (s.sel.adc). Um comparador avisa quando os dois discordam: é assim que
  // a tripulação descobre um pitot congelado sem precisar olhar a reserva.
  function adc(s, n) {
    const f = s.falhas, sn = s.sens.snap, kp = n === 1 ? 'pitot' : 'pitot2', ke = n === 1 ? 'estatica' : 'estatica2';
    if (f[kp] && !sn[kp]) sn[kp] = { ias: s.ias, alt: s.altitude };
    if (!f[kp]) sn[kp] = null;
    if (f[ke] && !sn[ke]) sn[ke] = { alt: s.altitude };
    if (!f[ke]) sn[ke] = null;
    const p = sn[kp], e = sn[ke];
    let ias = s.ias;
    if (p) ias = p.ias + (s.altitude - p.alt) * 0.015;
    if (e) ias += (e.alt - s.altitude) * 0.01;
    // Computador em pane ou sem energia: sem dados (bandeiras IAS/ALT nos instrumentos que o usam).
    // bite: o computador em si (teste da manutenção); ok: o dado chega às telas.
    const bite = !f['adc' + n] && pw(s, 'ADC' + n), ok = bite && lk(s, 'ADC' + n + '-TELAS');
    return { ok, bite, ias: Math.max(0, ias), alt: (e ? e.alt : s.altitude) + ((s.sel.std ? 1013 : s.sel.qnh) - s.env.qnh) * 27, vs: e ? 0 : s.vs };
  }
  function indicados(s) {
    const f = s.falhas, I = s.ind;
    const a = [adc(s, 1), adc(s, 2)], d = a[s.sel.adc === 2 ? 1 : 0];
    I.adc = a; I.adcOk = d.ok;
    if (d.ok) { I.ias = d.ias; s.altInd = d.alt; I.vs = d.vs; } // sem dados: os valores ficam congelados (e com bandeira)
    // AHRS 1 (com magnetômetro, modos e erro) ou AHRS 2 (reversão simples: escravizado, sem erro acumulado).
    const A = s.sens.ahrs, ok2 = !f.ahrs2 && pw(s, 'AHRS2'), usa2 = s.sel.ahrs === 2;
    I.attOk = I.hdgOk = usa2 ? ok2 && lk(s, 'AHRS2-TELAS') : A.ok && lk(s, 'AHRS1-TELAS');
    I.pitch = s.pitch; I.roll = s.roll;
    I.hdg = mod(s.heading + (usa2 ? 0 : A.erro), 360);
    // Comparadores (só com os dois lados funcionando).
    I.cmp = {
      ias: a[0].ok && a[1].ok && Math.abs(a[0].ias - a[1].ias) > 10 && s.ias > 60,
      alt: a[0].ok && a[1].ok && Math.abs(a[0].alt - a[1].alt) > 200,
      hdg: A.ok && ok2 && Math.abs(mod(A.erro + 180, 360) - 180) > 6,
    };
  }
  function fonte(s, k) { s.sel[k] = s.sel[k] === 2 ? 1 : 2; indicados(s); return s.sel[k]; }

  // Botões das unidades (aba Radar e sensores).
  function irsKnob(s, k) { s.sens.irs.knob = k; if (k === 'OFF') s.sens.irs.alinh = 0; }
  function ahrsModo(s, m) { s.sens.ahrs.modo = m; }

  // Novo cenário: sensores alinhados e sem erro acumulado (o IRS já em NAV há "tNav" segundos).
  function reset(s, opt = {}) { s.sens = novo(opt); s.posFms = null; update(s, 0); }

  Painel.sensores = { FALHAS, K, novo, update, indicados, fonte, adc, reset, slew, irsKnob, irsPosicao, ahrsModo, canalTacan, rnpAtual };
})();
