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

  const state = {
    ias: 0, altitude: 0, vs: 0, pitch: 0, roll: 0, heading: 0, turnRate: 0, slip: 0, gLoad: 1,
    n1: 0, egt: 0, fuelFlow: 0, oilPress: 0, oilTemp: 0, fuelQty: 4000,
    flaps: 0, gearPos: 0, qnh: 1013, aoa: 0, stall: false,
    warn: { stall: false, overspeed: false, lowFuel: false, gear: false },
  };

  // Comandos do piloto. elevator > 0 = cabrar; aileron > 0 = rolar à direita; rudder > 0 = direita.
  const controls = {
    throttle: 0, elevator: 0, aileron: 0, rudder: 0, flapsCmd: 0, gearDown: false, brakes: false,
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

  function engineTargets(n1, fuelOk) {
    const running = fuelOk && n1 > 5;
    return {
      egt: running ? 380 + 4.6 * n1 : 30,
      oilPress: n1 > 5 ? 18 + 0.62 * n1 : n1 * 3.6,
      oilTemp: n1 > 5 ? 45 + 0.7 * n1 : 30,
    };
  }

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
    const onGround = s.altitude <= 0.01;

    // Motor
    const fuelOk = s.fuelQty > 0;
    const n1Cmd = fuelOk ? K.IDLE_N1 + (100 - K.IDLE_N1) * c.throttle : 0;
    s.n1 = approach(s.n1, n1Cmd, dt, s.n1 < n1Cmd ? 2.5 : 1.8);
    const et = engineTargets(s.n1, fuelOk);
    s.egt = approach(s.egt, et.egt, dt, 3);
    s.oilPress = approach(s.oilPress, et.oilPress, dt, 1.5);
    s.oilTemp = approach(s.oilTemp, et.oilTemp, dt, 40);
    s.fuelFlow = fuelOk ? fuelFlowAt(s.n1, s.altitude) : 0;
    s.fuelQty = Math.max(0, s.fuelQty - s.fuelFlow / 3600 * dt);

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
    const accel = thrustAt(s.n1, s.altitude) - drag - K.G_KTS * Math.sin(gamma * D2R);
    s.ias = Math.max(0, s.ias + accel * dt);

    // Vertical
    const tas = s.ias * tasFactor(s.altitude);
    const vsTrue = tas * 101.27 * Math.sin(gamma * D2R); // pés/min
    s.altitude = Math.max(0, s.altitude + vsTrue / 60 * dt);
    s.vs = s.altitude <= 0 && vsTrue < 0 ? 0 : vsTrue;

    // Rumo, curva e derrapagem
    const vms = Math.max(tas, 60) * 0.5144;
    const bankTurn = onGround ? 0 : 9.81 * Math.tan(s.roll * D2R) / vms * R2D;
    const yaw = c.rudder * (onGround ? 15 * Math.min(1, s.ias / 30) : 3);
    s.turnRate = bankTurn + yaw;
    s.heading = mod(s.heading + s.turnRate * dt, 360);
    s.slip = onGround ? 0 : clamp(-c.rudder * 0.9, -1, 1);

    // Fator de carga
    if (onGround) s.gLoad = 1;
    else {
      const n = aoa / aoaRequired(s.ias, 0, s.flaps) + pitchRate * D2R * vms / 9.81;
      s.gLoad = clamp(n, -2, 5);
    }
  }

  // Avisos (calculados em qualquer modo, a partir do estado).
  function warnings() {
    const s = state;
    const airborne = s.altitude > 0.5;
    s.warn.stall = airborne && (s.stall || aoaRequired(s.ias, s.roll, s.flaps) > K.AOA_MAX - 1.5);
    s.warn.overspeed = s.ias > vmoAt(s.altitude) + 1 ||
      (s.flaps > 1 && s.ias > 200) || (s.gearPos > 0.01 && s.ias > 270);
    s.warn.lowFuel = s.fuelQty < 500;
    s.warn.gear = airborne && s.altitude < 1500 && s.gearPos < 1 && s.n1 < 40;
  }

  // Ajusta atitude e potência para voo nivelado na velocidade/altitude atuais.
  function trim() {
    const s = state, c = controls;
    s.roll = 0; s.flaps = c.flapsCmd; s.gearPos = c.gearDown ? 1 : 0;
    c.elevator = c.aileron = c.rudder = 0;
    if (s.altitude <= 0) {
      s.pitch = 0; c.throttle = 0; s.n1 = K.IDLE_N1;
    } else {
      const aoa = Math.min(aoaRequired(s.ias, 0, s.flaps), K.AOA_MAX);
      s.pitch = aoa;
      const drag = dragAt(s.ias, aoa, s.flaps, s.gearPos);
      const r = clamp(Math.pow(drag / (K.THRUST_MAX * lapse(s.altitude)), 2 / 3), 0, 1);
      c.throttle = r;
      s.n1 = K.IDLE_N1 + (100 - K.IDLE_N1) * r;
    }
    Object.assign(s, engineTargets(s.n1, true));
    s.fuelFlow = fuelFlowAt(s.n1, s.altitude);
    s.vs = 0; s.turnRate = 0; s.slip = 0; s.gLoad = 1; s.stall = false;
  }

  const PRESETS = {
    cruzeiro:    { altitude: 25000, ias: 250, heading: 90,  flapsCmd: 0,  gearDown: false },
    aproximacao: { altitude: 3000,  ias: 150, heading: 270, flapsCmd: 20, gearDown: true },
    solo:        { altitude: 0,     ias: 0,   heading: 150, flapsCmd: 10, gearDown: true },
  };

  function applyPreset(name) {
    const p = PRESETS[name];
    if (!p) return;
    state.altitude = p.altitude;
    state.ias = p.ias;
    state.heading = p.heading;
    state.fuelQty = 4000;
    controls.flapsCmd = p.flapsCmd;
    controls.gearDown = p.gearDown;
    controls.brakes = false;
    trim();
  }

  Painel.sim = { K, state, controls, step, systems, warnings, trim, applyPreset, vmoAt, PRESETS };
})();
