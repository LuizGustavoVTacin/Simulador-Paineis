// Estado da aeronave genérica e modelo de voo simplificado (coerente, não certificado).
(function () {
  const { clamp, mod } = Painel.util;
  const D2R = Math.PI / 180;
  const R2D = 180 / Math.PI;

  // Constantes do modelo (aeronave fictícia).
  const K = {
    THRUST_MAX: 6,        // aceleração máx. por empuxo ao nível do mar (kt/s)
    DRAG_DIV: 20000,      // arrasto parasita = ias² / DRAG_DIV (kt/s)
    IND_DRAG: 0.0075,     // arrasto induzido = IND_DRAG * aoa² (kt/s)
    AOA_REF: 2,           // ângulo de ataque (°) para voo nivelado a V_REF, limpo
    V_REF: 250,           // kt
    AOA_MAX: 12,          // ângulo de ataque crítico (°)
    G_KTS: 19.06,         // gravidade em kt/s
    GROUND_FRICTION: 0.4, // kt/s
    BRAKE: 5,             // kt/s
    FLAPS_RATE: 3,        // °/s
    GEAR_TIME: 6,         // s
    IDLE_N1: 20,          // %
    VAZAMENTO: 900,       // kg/h perdidos com a falha de vazamento
    VMO: 340,             // kt
    MMO: 0.81,           // valores de propósito diferentes dos de aeronaves reais (regra 1 do CLAUDE.md)
    // Pesos (kg) da aeronave fictícia. As acelerações acima valem no PESO_REF; com outro peso, empuxo e arrasto
    // aceleram menos (÷ fator de peso), o ângulo de ataque para sustentar cresce (× fator) e o estol sobe (× √fator).
    PESO_REF: 31400, BOW: 20500, ZFW_PADRAO: 27000, MZFW: 31500, MTOW: 39000, MLW: 35500,
    CAP_TANQUE: { l: 3000, c: 2600, r: 3000 },
  };

  const motor = () => ({ n1: 0, n2: 0, egt: 30, ff: 0, oilP: 0, oilT: 30, oilQ: 17, vib: 0, running: false });
  const state = {
    ias: 0, altitude: 0, vs: 0, pitch: 0, roll: 0, heading: 0, turnRate: 0, slip: 0, gLoad: 1,
    // Posição (graus decimais; sul e oeste negativos). "heading" é o rumo MAGNÉTICO (o que a bússola e o HSI mostram);
    // trk é a trajetória VERDADEIRA = rumo magnético + variação (oeste negativa), sem vento por enquanto.
    lat: -23.43, lon: -46.47, trk: 0, varMag: 0,
    // Derivados (calculados a cada passo): velocidade verdadeira, Mach, velocidade no solo,
    // altura sobre o terreno e altitudes indicadas pelos altímetros principal e de reserva.
    tas: 0, mach: 0, gs: 0, ra: 0, altInd: 0, altIndStby: 0,
    // Ar externo no ponto da aeronave: temperatura estática (°C), vento (de onde sopra, verdadeiro, kt) e deriva (°).
    sat: 15, windDir: 0, windSpd: 0, drift: 0,
    // Falhas ativas (card de falhas do instrutor; efeitos em sim.js, nav.js e sensores.js).
    falhas: {},
    // Controles de cada motor no painel de fogo: corte de combustível, punho de fogo (puxado também corta o
    // combustível e arma o extintor) e garrafa do extintor (carregada; descarga leva 3 s para apagar o fogo).
    motorCtl: [0, 1].map(() => ({ corte: false, punho: false, garrafa: true, tDescarga: 0 })),
    eng: [motor(), motor()],
    tanks: { l: 1800, c: 800, r: 1800 }, fuelQty: 4400, fuelFlow: 0,
    // Peso: zfw = peso zero combustível VERDADEIRO (folha de carga do instrutor); gw = zfw + combustível.
    zfw: 27000, gw: 31400,
    flaps: 0, gearPos: 0, aoa: 0, stall: false,
    // Valores selecionados pelo piloto (janelas do painel do piloto automático, bugs e ajustes).
    // v1/vr/v2: velocidades de decolagem aceitas no FMS (TAKEOFF REF); null = não selecionadas.
    sel: { hdg: 0, crs1: 0, crs2: 0, ias: 160, alt: 3000, vs: 0, qnh: 1013, qnhStby: 1013, dh: 200, adc: 1, ahrs: 1, std: false, minModo: 'RA', da: 1000, vref: 140, v1: null, vr: null, v2: null,
      hsiSrc: 'NAV1', rmi: ['ADF', 'VOR'] },
    // Rádios: frequência ativa (a) e de espera (s). COM e NAV em MHz, ADF em kHz.
    radios: {
      com1: { a: 121.5, s: 118.7 }, com2: { a: 127.8, s: 132.45 },
      nav1: { a: 110.7, s: 116.0 }, nav2: { a: 116.0, s: 116.9 },
      adf1: { a: 240, s: 250 }, adf2: { a: 260, s: 330 },
      xpdr: { code: '2000', mode: 'ALT', ident: 0 },
    },
    // Ambiente: QNH real (pressão ao nível do mar) e elevação do terreno sob a aeronave.
    env: { qnh: 1013, terrain: 0 },
    warn: { stall: false, overspeed: false, lowFuel: false, gear: false },
  };

  // Ambiente externo, fornecido pela base de navegação quando carregada (navdb.js):
  // variação magnética e elevação do terreno em função da posição. Sem ela: variação 0 e terreno de env.terrain.
  // Também (tempo.js): vento(lat, lon, alt, terreno) → { dir, vel }, isaDev() → °C e turbulencia(lat, lon, alt) → 0..1.
  const ambiente = { varMag: null, terreno: null, vento: null, isaDev: null, turbulencia: null };

  // Comandos do piloto. elevator > 0 = cabrar; aileron > 0 = rolar à direita; rudder > 0 = direita.
  const controls = {
    throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false,
    yd: false, // amortecedor de guinada (ligado pelo painel do piloto automático)
  };

  const lapse = alt => clamp(1 - alt / 80000, 0.3, 1);
  const isaDev = () => ambiente.isaDev ? ambiente.isaDev() : 0;
  // Temperatura absoluta (K) na ISA e com o desvio do dia. Ar mais quente é menos denso: mais TAS para a mesma IAS.
  const tIsa = alt => Math.max(216.65, 288.15 - 1.9812 * Math.max(0, alt) / 1000);
  const tasFactor = (alt, dev = 0) => (1 + 0.02 * Math.max(0, alt) / 1000) * Math.sqrt((tIsa(alt) + dev) / tIsa(alt));

  function speedOfSound(alt, dev = 0) {
    return 38.967854 * Math.sqrt(tIsa(alt) + dev);
  }

  // Velocidade no solo e trajetória verdadeira: vetor do ar (rumo verdadeiro, TAS horizontal) + vento.
  // No solo o vento não arrasta a aeronave (as rodas mandam).
  function vetorSolo(s, tasH, noSolo) {
    const hdgT = mod(s.heading + s.varMag, 360);
    const w = !noSolo && ambiente.vento ? ambiente.vento(s.lat, s.lon, s.altitude, s.env.terrain) : { dir: 0, vel: 0 };
    s.windDir = w.dir; s.windSpd = w.vel;
    const n = tasH * Math.cos(hdgT * D2R) - w.vel * Math.cos(w.dir * D2R);
    const e = tasH * Math.sin(hdgT * D2R) - w.vel * Math.sin(w.dir * D2R);
    const gs = Math.hypot(n, e), trk = gs > 0.5 ? mod(Math.atan2(e, n) * R2D, 360) : hdgT;
    s.drift = mod(trk - hdgT + 180, 360) - 180;
    return { gs, trk };
  }

  // Velocidade máxima operacional indicada (limitada por Vmo e Mmo).
  function vmoAt(alt) {
    return Math.min(K.VMO, K.MMO * speedOfSound(alt) / tasFactor(alt));
  }

  // Velocidade de estol (kt indicados) para a configuração atual: onde o AoA necessário chega ao crítico.
  // Fator de peso (1 no peso de referência). "gw" opcional: peso em kg (padrão: o atual).
  const fatorPeso = gw => (gw || state.gw || K.PESO_REF) / K.PESO_REF;
  function vEstol(flaps, roll = 0, gw) {
    const cosR = Math.max(0.17, Math.cos(roll * D2R));
    return K.V_REF * Math.sqrt(K.AOA_REF * (1 - (flaps / 30) * 0.35) * fatorPeso(gw) / cosR / K.AOA_MAX);
  }

  function aoaRequired(ias, roll, flaps, gw) {
    const v = Math.max(ias, 30);
    const flapFactor = 1 - (flaps / 30) * 0.35;
    const cosR = Math.max(0.17, Math.cos(roll * D2R));
    return K.AOA_REF * Math.pow(K.V_REF / v, 2) / cosR * flapFactor * fatorPeso(gw);
  }

  function dragAt(ias, aoa, flaps, gearPos) {
    const config = 1 + (flaps / 30) * 0.6 + gearPos * 0.3;
    return (ias * ias / K.DRAG_DIV) * config + K.IND_DRAG * aoa * aoa;
  }

  const thrustRatio = n1 => Math.max(0, (n1 - K.IDLE_N1) / (100 - K.IDLE_N1));
  const thrustAt = (n1, alt) => K.THRUST_MAX * Math.pow(thrustRatio(n1), 1.5) * lapse(alt);
  const fuelFlowAt = (n1, alt) => 180 + 2000 * Math.pow(thrustRatio(n1), 1.3) * lapse(alt);

  // Valores de equilíbrio do motor para um N1. "i" diferencia levemente os dois motores, como na vida real.
  function engineTargets(n1, fuelOk, i = 0) {
    const running = fuelOk && n1 > 5;
    return {
      n2: n1 > 1 ? 55 + 0.45 * n1 + i * 0.4 : n1 * 10,
      egt: running ? 380 + 4.6 * n1 + i * 6 : 30,
      oilP: n1 > 5 ? 18 + 0.62 * n1 + i * 2 : n1 * 3.6,
      oilT: n1 > 5 ? 45 + 0.7 * n1 + i * 2 : 30,
      vib: n1 > 5 ? 0.2 + 0.006 * n1 - i * 0.1 : 0,
    };
  }
  const avgN1 = () => (state.eng[0].n1 + state.eng[1].n1) / 2;
  const tankTotal = t => t.l + t.c + t.r;

  // Alimentação: o tanque central abastece os dois motores primeiro; depois, cada motor usa a asa do seu lado.
  // (Alimentação cruzada e falhas de bomba chegam nas próximas fases.)
  const feedTank = i => state.tanks.c > 0 ? 'c' : (i === 0 ? 'l' : 'r');

  let turbT = 0;
  const approach = (cur, target, dt, tau) => cur + (target - cur) * Math.min(1, dt / tau);
  const approachLinear = (cur, target, maxStep) => cur + clamp(target - cur, -maxStep, maxStep);

  // Sistemas que se movem em qualquer modo (flaps e trem).
  // Sem combustível chegando ao motor: falha (apagado), corte ou punho de fogo puxado.
  const semComb = i => !!state.falhas['motor' + (i + 1)] || state.motorCtl[i].corte || state.motorCtl[i].punho;

  // Extintor: descarregado com o punho puxado, apaga o fogo em 3 s se o combustível estiver cortado.
  function extintores(dt) {
    state.motorCtl.forEach((m, i) => {
      if (m.tDescarga <= 0) return;
      m.tDescarga -= dt;
      if (m.tDescarga <= 0 && semComb(i)) delete state.falhas['fogo' + (i + 1)];
    });
  }
  function descarregar(i) {
    const m = state.motorCtl[i];
    if (!m.punho || !m.garrafa) return false;
    m.garrafa = false; m.tDescarga = 3;
    return true;
  }

  // Vazamento de combustível (falha do instrutor, F4 do FMS): o tanque da asa esquerda perde K.VAZAMENTO kg/h.
  // Os medidores mostram a queda; o FMS percebe pela diferença entre o totalizador e o combustível calculado.
  function vazamento(dt) {
    if (state.falhas.vazamento && state.tanks.l > 0) state.tanks.l = Math.max(0, state.tanks.l - K.VAZAMENTO / 3600 * dt);
  }
  function systems(dt) {
    extintores(dt);
    vazamento(dt);
    if (state.radios.xpdr.ident > 0) state.radios.xpdr.ident = Math.max(0, state.radios.xpdr.ident - dt);
    state.flaps = approachLinear(state.flaps, controls.flapsCmd, K.FLAPS_RATE * dt);
    state.gearPos = approachLinear(state.gearPos, controls.gearDown ? 1 : 0, dt / K.GEAR_TIME);
  }

  function step(dt) {
    const s = state, c = controls;
    systems(dt);
    if (ambiente.terreno) s.env.terrain = ambiente.terreno(s.lat, s.lon);
    const solo = s.env.terrain;
    const onGround = s.altitude <= solo + 0.01;

    // Motores
    let thrust = 0;
    const empuxos = [];
    s.eng.forEach((e, i) => {
      // Motor apagado (falha do instrutor) = sem combustível: N1 cai até a rotação de "moinho" pelo vento relativo.
      const tk = feedTank(i), fuelOk = s.tanks[tk] > 0 && !semComb(i);
      const n1Cmd = fuelOk ? K.IDLE_N1 + (100 - K.IDLE_N1) * c.throttle + i * 0.2 : Math.min(12, s.ias / 25);
      e.n1 = approach(e.n1, n1Cmd, dt, e.n1 < n1Cmd ? 2.5 : 1.8);
      const et = engineTargets(e.n1, fuelOk, i);
      if (s.falhas['fogo' + (i + 1)]) et.egt += 220; // fogo: temperatura dos gases sobe muito
      e.n2 = approach(e.n2, et.n2, dt, 2);
      e.egt = approach(e.egt, et.egt, dt, 3);
      e.oilP = approach(e.oilP, et.oilP, dt, 1.5);
      e.oilT = approach(e.oilT, et.oilT, dt, 40);
      e.vib = approach(e.vib, et.vib, dt, 2);
      e.running = fuelOk && e.n2 > 50;
      e.ff = fuelOk ? fuelFlowAt(e.n1, s.altitude) / 2 : 0;
      s.tanks[tk] = Math.max(0, s.tanks[tk] - e.ff / 3600 * dt);
      const ti = fuelOk ? thrustAt(e.n1, s.altitude) / 2 : 0;
      empuxos.push(ti); thrust += ti;
    });
    const assimetria = empuxos[1] - empuxos[0]; // > 0: motor 2 empurra mais → nariz vai para a esquerda
    s.fuelFlow = s.eng[0].ff + s.eng[1].ff;
    s.fuelQty = tankTotal(s.tanks);
    s.gw = s.zfw + s.fuelQty;
    const fp = fatorPeso(s.gw);

    // Atitude
    const pitchRate = c.elevator * 6; // °/s
    if (onGround) {
      s.roll = approach(s.roll, 0, dt, 0.3);
      if (c.elevator > 0) s.pitch = Math.min(15, s.pitch + pitchRate * dt);
      else s.pitch = Math.max(0, s.pitch - 3 * dt);
    } else {
      s.roll = clamp(s.roll + c.aileron * 40 * dt, -80, 80);
      s.pitch = clamp(s.pitch + pitchRate * dt, -30, 30);
      // Turbulência dentro de células fortes: sacudidas de atitude (somas de senos, sem acaso, para ser repetível).
      const tb = ambiente.turbulencia ? ambiente.turbulencia(s.lat, s.lon, s.altitude) : 0;
      if (tb > 0) {
        turbT += dt;
        s.roll += tb * 6 * (Math.sin(turbT * 2.1) + 0.6 * Math.sin(turbT * 5.3 + 1)) * dt;
        s.pitch += tb * 3 * (Math.sin(turbT * 1.7 + 2) + 0.5 * Math.sin(turbT * 4.1)) * dt;
      }
    }

    // Aerodinâmica
    const aoaReq = aoaRequired(s.ias, s.roll, s.flaps);
    const aoa = Math.min(aoaReq, K.AOA_MAX);
    let gamma = s.pitch - aoa; // ângulo da trajetória (°)
    s.stall = false;
    if (!onGround && aoaReq > K.AOA_MAX) {
      s.stall = true;
      gamma -= Math.min(30, (aoaReq - K.AOA_MAX) * 0.8);
      s.pitch = Math.max(-30, s.pitch - 4 * dt); // nariz cai no estol
    }
    if (onGround && gamma < 0) gamma = 0;
    gamma = clamp(gamma, -60, 60);
    s.aoa = aoa;

    let drag = dragAt(s.ias, onGround ? 0 : aoa, s.flaps, s.gearPos);
    if (onGround) drag += K.GROUND_FRICTION + (c.brakes ? K.BRAKE : 0);
    const accel = (thrust - drag) / fp - K.G_KTS * Math.sin(gamma * D2R);
    s.ias = Math.max(0, s.ias + accel * dt);

    // Vertical
    const tas = s.ias * tasFactor(s.altitude, isaDev());
    const vsTrue = tas * 101.27 * Math.sin(gamma * D2R); // pés/min
    s.altitude = Math.max(solo, s.altitude + vsTrue / 60 * dt);
    s.vs = s.altitude <= solo && vsTrue < 0 ? 0 : vsTrue;

    // Rumo, curva e derrapagem
    const vms = Math.max(tas, 60) * 0.5144;
    const bankTurn = onGround ? 0 : 9.81 * Math.tan(s.roll * D2R) / vms * R2D;
    // Guinada: leme e, em voo, assimetria de empuxo (um motor parado puxa o nariz para o lado dele).
    const yaw = c.rudder * (onGround ? 15 * Math.min(1, s.ias / 30) : 3) - (onGround ? 0 : assimetria * 0.5);
    s.turnRate = bankTurn + yaw;
    s.heading = mod(s.heading + s.turnRate * dt, 360);

    // Posição: avança pela trajetória verdadeira com a velocidade no solo (1 NM = 1/60 de grau de latitude).
    s.varMag = ambiente.varMag ? ambiente.varMag(s.lat, s.lon) : 0;
    const vg = vetorSolo(s, tas * Math.cos(gamma * D2R), onGround);
    s.trk = vg.trk;
    const nm = vg.gs * dt / 3600;
    s.lat += nm * Math.cos(s.trk * D2R) / 60;
    s.lon += nm * Math.sin(s.trk * D2R) / 60 / Math.max(0.2, Math.cos(s.lat * D2R));
    // Bola: leme, guinada adversa do aileron (o amortecedor de guinada, YD, a anula) e assimetria de empuxo
    // (a bola vai para o lado do motor bom: "pise na bola").
    s.slip = onGround ? 0 : clamp(-c.rudder * 0.9 + (c.yd ? 0 : c.aileron * 0.6) + assimetria * 0.15, -1, 1);

    // Fator de carga
    if (onGround) s.gLoad = 1;
    else {
      const n = aoa / aoaRequired(s.ias, 0, s.flaps) + pitchRate * D2R * vms / 9.81;
      s.gLoad = clamp(n, -2, 5);
    }
    derived();
  }

  // Grandezas derivadas do estado (também usadas após trim/preset).
  function derived() {
    const s = state;
    const dev = isaDev();
    s.tas = s.ias * tasFactor(s.altitude, dev);
    s.mach = s.tas / speedOfSound(s.altitude, dev);
    s.sat = tIsa(s.altitude) + dev - 273.15;
    s.varMag = ambiente.varMag ? ambiente.varMag(s.lat, s.lon) : 0;
    const v = vetorSolo(s, s.tas, s.altitude <= s.env.terrain + 0.01);
    s.gs = v.gs; s.trk = v.trk;
    s.ra = Math.max(0, s.altitude - s.env.terrain);
    // Altímetro barométrico: cada hPa de diferença entre o ajuste e o QNH real ≈ 27 ft.
    s.altInd = s.altitude + ((s.sel.std ? 1013 : s.sel.qnh) - s.env.qnh) * 27; // STD: ajuste padrão (1013)
    s.altIndStby = s.altitude + (s.sel.qnhStby - s.env.qnh) * 27;
  }

  // Avisos (calculados em qualquer modo, a partir do estado).
  function warnings() {
    const s = state;
    const airborne = s.altitude > s.env.terrain + 0.5;
    s.warn.stall = airborne && (s.stall || aoaRequired(s.ias, s.roll, s.flaps) > K.AOA_MAX - 1.5);
    s.warn.overspeed = s.ias > vmoAt(s.altitude) + 1 ||
      (s.flaps > 1 && s.ias > 200) || (s.gearPos > 0.01 && s.ias > 270);
    s.warn.lowFuel = s.fuelQty < 500;
    s.warn.gear = airborne && s.ra < 1500 && s.gearPos < 1 && avgN1() < 40;
  }

  // Ajusta atitude e potência para voo nivelado na velocidade/altitude atuais.
  function trim() {
    const s = state, c = controls;
    s.roll = 0; s.flaps = c.flapsCmd; s.gearPos = c.gearDown ? 1 : 0;
    s.fuelQty = tankTotal(s.tanks); s.gw = s.zfw + s.fuelQty;
    c.elevator = c.aileron = c.rudder = 0;
    let n1;
    if (s.altitude <= s.env.terrain) {
      s.altitude = s.env.terrain;
      s.pitch = 0; c.throttle = 0; n1 = K.IDLE_N1;
    } else {
      const aoa = Math.min(aoaRequired(s.ias, 0, s.flaps), K.AOA_MAX);
      s.pitch = aoa;
      const drag = dragAt(s.ias, aoa, s.flaps, s.gearPos);
      const bons = s.eng.filter((e, i) => !semComb(i)).length || 1; // um motor apagado: o outro faz tudo
      const r = clamp(Math.pow(drag / (K.THRUST_MAX * lapse(s.altitude) * bons / 2), 2 / 3), 0, 1);
      c.throttle = r;
      n1 = K.IDLE_N1 + (100 - K.IDLE_N1) * r;
    }
    s.eng.forEach((e, i) => {
      const fuelOk = s.tanks[feedTank(i)] > 0 && !semComb(i);
      e.n1 = fuelOk ? n1 + i * 0.2 : Math.min(12, s.ias / 25);
      Object.assign(e, engineTargets(e.n1, fuelOk, i));
      e.running = fuelOk && e.n2 > 50;
      e.ff = fuelOk ? fuelFlowAt(e.n1, s.altitude) / 2 : 0;
    });
    s.fuelFlow = s.eng[0].ff + s.eng[1].ff;
    s.fuelQty = tankTotal(s.tanks);
    s.gw = s.zfw + s.fuelQty;
    s.vs = 0; s.turnRate = 0; s.slip = 0; s.gLoad = 1; s.stall = false;
    derived();
  }

  // Cenários prontos. "sel" ajusta as janelas do painel para o que um piloto teria selecionado.
  const PRESETS = {
    solo:        { nome: 'No solo, motores em marcha lenta', solo: true, altitude: 0, ias: 0, heading: 95, flapsCmd: 10, gearDown: true,
                   sel: { ias: 140, alt: 5000, vs: 0 } },
    subida:      { nome: 'Subida, 6.000 ft, 220 kt', altitude: 6000, ias: 220, heading: 270, flapsCmd: 0, gearDown: false,
                   sel: { ias: 220, alt: 15000, vs: 1500 } },
    cruzeiro:    { nome: 'Cruzeiro, 25.000 ft, 250 kt', altitude: 25000, ias: 250, heading: 90, flapsCmd: 0, gearDown: false,
                   sel: { ias: 250, alt: 25000, vs: 0 } },
    aproximacao: { nome: 'Aproximação, 3.000 ft, 150 kt, flaps 20', altitude: 3000, ias: 150, heading: 270, flapsCmd: 20, gearDown: true,
                   sel: { ias: 150, alt: 3000, vs: 0 } },
  };

  function applyPreset(name) {
    const p = Painel.sim.PRESETS[name]; // cenarios.js pode substituir a lista
    if (!p) return;
    if (p.pos) { state.lat = p.pos[0]; state.lon = p.pos[1]; }
    if (ambiente.terreno) state.env.terrain = ambiente.terreno(state.lat, state.lon);
    // altitude: em pés (nível do mar); "solo: true" coloca a aeronave no chão, na elevação do terreno.
    state.altitude = p.solo ? state.env.terrain : p.altitude;
    state.ias = p.ias;
    state.heading = p.heading;
    state.pitch = state.roll = 0;
    state.tanks = { l: 1800, c: 800, r: 1800 };
    // Transponder: STBY parado no solo; em voo, TA/RA (TCAS completo).
    Object.assign(state.radios.xpdr, { mode: p.solo ? 'STBY' : 'TA/RA', ident: 0 });
    state.motorCtl = [0, 1].map(() => ({ corte: false, punho: false, garrafa: true, tDescarga: 0 }));
    state.energia = { bat: true, avion: true, ...(p.energia || {}) };
    state.elet = { ger: [true, true], cb: {}, ok: null }; // cabine fria: energia: { bat: false, avion: false }
    Object.assign(state.sel, { hdg: p.heading, crs1: p.heading, crs2: p.heading, qnh: state.env.qnh, qnhStby: state.env.qnh, v1: null, vr: null, v2: null }, p.sel);
    if (p.radios) for (const k in p.radios) Object.assign(state.radios[k], p.radios[k]);
    if (p.depois) p.depois(state);
    controls.flapsCmd = p.flapsCmd;
    controls.gearDown = p.gearDown;
    controls.brakes = false;
    trim();
  }

  // Manete (0..1) que dá um empuxo total "T" (kt/s) na altitude, com os motores que estão funcionando.
  // Usada pelo autoacelerador (ap.js); ignora o atraso do motor (o N1 chega ao valor em alguns segundos).
  // T é a aceleração pretendida (kt/s) no peso atual: o empuxo bruto necessário é T × fator de peso.
  function manetePara(T, alt) {
    const bons = state.eng.filter((e, i) => !semComb(i)).length;
    if (!bons) return 0;
    return clamp(Math.pow(Math.max(0, T) * fatorPeso() / (K.THRUST_MAX * lapse(alt) * bons / 2), 2 / 3), 0, 1);
  }
  // Velocidade indicada que corresponde a um Mach na altitude (perfil de velocidade do modo guiado).
  const iasParaMach = (m, alt) => m * speedOfSound(alt, isaDev()) / tasFactor(alt, isaDev());
  // Arrasto (kt/s) na configuração atual, para o autoacelerador estimar o empuxo necessário.
  const arrastoAtual = () => dragAt(state.ias, state.aoa, state.flaps, state.gearPos) / fatorPeso();

  // Desempenho (para o FMS calcular a partir do mesmo modelo, sem números de aeronaves reais).
  // Razão de subida (ft/min) com empuxo máximo, limpo, numa IAS/altitude/peso; e o fluxo de combustível (kg/h) para
  // manter voo nivelado nessas condições (ou null, se não houver empuxo).
  // motores: quantos funcionando (2 = normal; 1 = motor inoperante, metade do empuxo).
  function razaoSubida(ias, alt, gw, dev = isaDev(), motores = 2) {
    const fp = fatorPeso(gw), aoa = Math.min(aoaRequired(ias, 0, 0, gw), K.AOA_MAX);
    const exc = (K.THRUST_MAX * lapse(alt) * motores / 2 - dragAt(ias, aoa, 0, 0)) / fp;
    const sinG = clamp(exc / K.G_KTS, -1, 1);
    return ias * tasFactor(alt, dev) * 101.27 * sinG;
  }
  // Velocidade (IAS) de menor arrasto, limpo: a de maior razão de planeio e a de "drift down" com um motor.
  function velMenorArrasto(gw) {
    let melhor = null;
    for (let v = 140; v <= 330; v += 1) {
      const d = dragAt(v, Math.min(aoaRequired(v, 0, 0, gw), K.AOA_MAX), 0, 0);
      if (!melhor || d < melhor.d) melhor = { v, d };
    }
    return melhor.v;
  }
  // Motores funcionando (com combustível chegando).
  const motoresBons = () => state.eng.filter((e, i) => !semComb(i)).length;
  function fluxoNivelado(ias, alt, gw) {
    const aoa = Math.min(aoaRequired(ias, 0, 0, gw), K.AOA_MAX), T = dragAt(ias, aoa, 0, 0);
    const r = Math.pow(T / (K.THRUST_MAX * lapse(alt)), 2 / 3);
    if (r > 1) return null;
    return fuelFlowAt(K.IDLE_N1 + (100 - K.IDLE_N1) * r, alt);
  }
  const fluxoMax = alt => fuelFlowAt(100, alt);
  const fluxoMinimo = alt => fuelFlowAt(K.IDLE_N1, alt);
  const tas = (ias, alt) => ias * tasFactor(alt, isaDev());

  Painel.sim = { dragAt, lapse, tasFactor, razaoSubida, velMenorArrasto, motoresBons, fluxoNivelado, fluxoMax, fluxoMinimo, tas, fatorPeso, manetePara, iasParaMach, arrastoAtual, vEstol, descarregar, semComb, K, state, controls, ambiente, step, systems, warnings, trim, applyPreset, vmoAt, speedOfSound, derived, PRESETS };
})();
