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
    VMO: 340,             // kt
    MMO: 0.82,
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
    eng: [motor(), motor()],
    tanks: { l: 1800, c: 800, r: 1800 }, fuelQty: 4400, fuelFlow: 0,
    flaps: 0, gearPos: 0, aoa: 0, stall: false,
    // Valores selecionados pelo piloto (janelas do painel do piloto automático, bugs e ajustes).
    sel: { hdg: 0, crs1: 0, crs2: 0, ias: 160, alt: 3000, vs: 0, qnh: 1013, qnhStby: 1013, dh: 200, vref: 140,
      hsiSrc: 'NAV1', rmi: ['ADF', 'VOR'] },
    // Rádios: frequência ativa (a) e de espera (s). COM e NAV em MHz, ADF em kHz.
    radios: {
      com1: { a: 121.5, s: 118.7 }, com2: { a: 127.8, s: 132.45 },
      nav1: { a: 110.7, s: 116.0 }, nav2: { a: 116.0, s: 116.9 },
      adf1: { a: 240, s: 250 }, adf2: { a: 260, s: 330 },
      xpdr: { code: '2000', mode: 'ALT' },
    },
    // Ambiente: QNH real (pressão ao nível do mar) e elevação do terreno sob a aeronave.
    env: { qnh: 1013, terrain: 0 },
    warn: { stall: false, overspeed: false, lowFuel: false, gear: false },
  };

  // Ambiente externo, fornecido pela base de navegação quando carregada (navdb.js):
  // variação magnética e elevação do terreno em função da posição. Sem ela: variação 0 e terreno de env.terrain.
  const ambiente = { varMag: null, terreno: null };

  // Comandos do piloto. elevator > 0 = cabrar; aileron > 0 = rolar à direita; rudder > 0 = direita.
  const controls = {
    throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false,
    yd: false, // amortecedor de guinada (ligado pelo painel do piloto automático)
  };

  const lapse = alt => clamp(1 - alt / 80000, 0.3, 1);
  const tasFactor = alt => 1 + 0.02 * Math.max(0, alt) / 1000;

  function speedOfSound(alt) {
    const h = clamp(alt, 0, 36089);
    return 661.5 * Math.sqrt(1 - 6.875e-6 * h);
  }

  // Velocidade máxima operacional indicada (limitada por Vmo e Mmo).
  function vmoAt(alt) {
    return Math.min(K.VMO, K.MMO * speedOfSound(alt) / tasFactor(alt));
  }

  function aoaRequired(ias, roll, flaps) {
    const v = Math.max(ias, 30);
    const flapFactor = 1 - (flaps / 30) * 0.35;
    const cosR = Math.max(0.17, Math.cos(roll * D2R));
    return K.AOA_REF * Math.pow(K.V_REF / v, 2) / cosR * flapFactor;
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

  const approach = (cur, target, dt, tau) => cur + (target - cur) * Math.min(1, dt / tau);
  const approachLinear = (cur, target, maxStep) => cur + clamp(target - cur, -maxStep, maxStep);

  // Sistemas que se movem em qualquer modo (flaps e trem).
  function systems(dt) {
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
    s.eng.forEach((e, i) => {
      const tk = feedTank(i), fuelOk = s.tanks[tk] > 0;
      const n1Cmd = fuelOk ? K.IDLE_N1 + (100 - K.IDLE_N1) * c.throttle + i * 0.2 : 0;
      e.n1 = approach(e.n1, n1Cmd, dt, e.n1 < n1Cmd ? 2.5 : 1.8);
      const et = engineTargets(e.n1, fuelOk, i);
      e.n2 = approach(e.n2, et.n2, dt, 2);
      e.egt = approach(e.egt, et.egt, dt, 3);
      e.oilP = approach(e.oilP, et.oilP, dt, 1.5);
      e.oilT = approach(e.oilT, et.oilT, dt, 40);
      e.vib = approach(e.vib, et.vib, dt, 2);
      e.running = fuelOk && e.n2 > 50;
      e.ff = fuelOk ? fuelFlowAt(e.n1, s.altitude) / 2 : 0;
      s.tanks[tk] = Math.max(0, s.tanks[tk] - e.ff / 3600 * dt);
      thrust += thrustAt(e.n1, s.altitude) / 2;
    });
    s.fuelFlow = s.eng[0].ff + s.eng[1].ff;
    s.fuelQty = tankTotal(s.tanks);

    // Atitude
    const pitchRate = c.elevator * 6; // °/s
    if (onGround) {
      s.roll = approach(s.roll, 0, dt, 0.3);
      if (c.elevator > 0) s.pitch = Math.min(15, s.pitch + pitchRate * dt);
      else s.pitch = Math.max(0, s.pitch - 3 * dt);
    } else {
      s.roll = clamp(s.roll + c.aileron * 40 * dt, -80, 80);
      s.pitch = clamp(s.pitch + pitchRate * dt, -30, 30);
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
    const accel = thrust - drag - K.G_KTS * Math.sin(gamma * D2R);
    s.ias = Math.max(0, s.ias + accel * dt);

    // Vertical
    const tas = s.ias * tasFactor(s.altitude);
    const vsTrue = tas * 101.27 * Math.sin(gamma * D2R); // pés/min
    s.altitude = Math.max(solo, s.altitude + vsTrue / 60 * dt);
    s.vs = s.altitude <= solo && vsTrue < 0 ? 0 : vsTrue;

    // Rumo, curva e derrapagem
    const vms = Math.max(tas, 60) * 0.5144;
    const bankTurn = onGround ? 0 : 9.81 * Math.tan(s.roll * D2R) / vms * R2D;
    const yaw = c.rudder * (onGround ? 15 * Math.min(1, s.ias / 30) : 3);
    s.turnRate = bankTurn + yaw;
    s.heading = mod(s.heading + s.turnRate * dt, 360);

    // Posição: avança pela trajetória verdadeira com a velocidade no solo (1 NM = 1/60 de grau de latitude).
    s.varMag = ambiente.varMag ? ambiente.varMag(s.lat, s.lon) : 0;
    s.trk = mod(s.heading + s.varMag, 360);
    const gsNow = tas * Math.cos(gamma * D2R), nm = gsNow * dt / 3600;
    s.lat += nm * Math.cos(s.trk * D2R) / 60;
    s.lon += nm * Math.sin(s.trk * D2R) / 60 / Math.max(0.2, Math.cos(s.lat * D2R));
    // Guinada adversa: o aileron sozinho desloca a bola para o lado da curva; o amortecedor de guinada (YD) a anula.
    s.slip = onGround ? 0 : clamp(-c.rudder * 0.9 + (c.yd ? 0 : c.aileron * 0.6), -1, 1);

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
    s.tas = s.ias * tasFactor(s.altitude);
    s.mach = s.tas / speedOfSound(s.altitude);
    s.gs = s.tas; // sem vento por enquanto (vento chega com o tempo, na fase 4)
    s.varMag = ambiente.varMag ? ambiente.varMag(s.lat, s.lon) : 0;
    s.trk = mod(s.heading + s.varMag, 360);
    s.ra = Math.max(0, s.altitude - s.env.terrain);
    // Altímetro barométrico: cada hPa de diferença entre o ajuste e o QNH real ≈ 27 ft.
    s.altInd = s.altitude + (s.sel.qnh - s.env.qnh) * 27;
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
    c.elevator = c.aileron = c.rudder = 0;
    let n1;
    if (s.altitude <= s.env.terrain) {
      s.altitude = s.env.terrain;
      s.pitch = 0; c.throttle = 0; n1 = K.IDLE_N1;
    } else {
      const aoa = Math.min(aoaRequired(s.ias, 0, s.flaps), K.AOA_MAX);
      s.pitch = aoa;
      const drag = dragAt(s.ias, aoa, s.flaps, s.gearPos);
      const r = clamp(Math.pow(drag / (K.THRUST_MAX * lapse(s.altitude)), 2 / 3), 0, 1);
      c.throttle = r;
      n1 = K.IDLE_N1 + (100 - K.IDLE_N1) * r;
    }
    s.eng.forEach((e, i) => {
      const fuelOk = s.tanks[feedTank(i)] > 0;
      e.n1 = fuelOk ? n1 + i * 0.2 : 0;
      Object.assign(e, engineTargets(e.n1, fuelOk, i));
      e.running = fuelOk && e.n2 > 50;
      e.ff = fuelOk ? fuelFlowAt(e.n1, s.altitude) / 2 : 0;
    });
    s.fuelFlow = s.eng[0].ff + s.eng[1].ff;
    s.fuelQty = tankTotal(s.tanks);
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
    Object.assign(state.sel, { hdg: p.heading, crs1: p.heading, crs2: p.heading, qnh: state.env.qnh, qnhStby: state.env.qnh }, p.sel);
    if (p.radios) for (const k in p.radios) Object.assign(state.radios[k], p.radios[k]);
    if (p.depois) p.depois(state);
    controls.flapsCmd = p.flapsCmd;
    controls.gearDown = p.gearDown;
    controls.brakes = false;
    trim();
  }

  Painel.sim = { K, state, controls, ambiente, step, systems, warnings, trim, applyPreset, vmoAt, speedOfSound, derived, PRESETS };
})();
