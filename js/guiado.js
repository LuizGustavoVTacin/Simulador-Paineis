// Modo guiado: o usuário só diz PARA ONDE ir (rumo, altitude e velocidade) e a aeronave faz o resto, com a
// dinâmica do modelo de voo. Por baixo, é o piloto automático (ap.js) com o autoacelerador, mais o que um piloto
// faria sozinho: decolagem, flaps pela velocidade, trem pela altura e o perfil de velocidade da subida/descida.
//
// s.guiado = {
//   on:      modo ligado
//   fase:    'SOLO' (parado, freado) | 'DECOLAGEM' (corrida e subida inicial) | 'VOO' (piloto automático engatado)
//   velAuto: perfil de velocidade automático (250 kt abaixo de 10.000 ft; acima, 280 kt até Mach 0,70)
//   hdgAnt, altAnt, iasAnt: últimos valores vistos nas janelas (para saber quando o usuário mexeu nelas)
// }
// Rumo: mexer no rumo selecionado passa para HDG (os modos de navegação continuam disponíveis no painel do AP).
// Altitude: mudar a selecionada inicia a troca de nível (subida em IAS com potência de subida; descida em VS).
// Mexer no manche, na manete ou desligar o AP devolve o comando ao piloto (o modo guiado se desliga).
//
// Pouso (s.guiado.pouso): o usuário escolhe o aeroporto; a pista sai pelo vento de superfície (mais vento de
// proa; com ILS, ganha preferência). Etapas:
//   NAVEGAR    vai para o eixo da final (direto a um ponto a 14 NM, ou interceptação de até 30° quando já está
//              à frente da pista) e desce num perfil de 3° que fica 300 ft abaixo da rampa, até 2.500 ft sobre a
//              cabeceira; reduz para 210 kt a 30 NM e 180 kt a 15 NM. Com ILS, sintoniza o NAV1 e arma o APP.
//   FINAL      alinhado: segue o LOC/GS do ILS ou, sem ILS, uma rampa de 3° calculada pela geometria (até o ponto
//              de visada, 1.000 ft depois da cabeceira); 160 kt, e a velocidade de aproximação a 6 NM; trem a 9 NM.
//              Instável abaixo de 1.000 ft (fora do eixo, da rampa ou da velocidade): arremete.
//   ARREDONDAR a 50 ft: o AP sai, a manete vai toda atrás, a razão de descida diminui com a altura e o leme
//              alinha o nariz com a pista (tira o caranguejo do vento cruzado).
//   CORRIDA    no solo: freios e leme no eixo até parar; flaps recolhidos. Daí volta à fase SOLO (pode decolar).
//   ARREMETIDA potência de decolagem, 10° de arfagem, sobe na proa da pista até 3.000 ft sobre a cabeceira e
//              tenta de novo (no máximo duas vezes).
(function () {
  const sim = Painel.sim, ap = Painel.ap, db = Painel.navdb;
  const { clamp, mod, angDiff } = Painel.util;
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;

  const K = {
    ROTACAO: 10,        // arfagem na decolagem (°)
    ALT_ENGATE: 400,    // altura em que o AP engata depois da decolagem (ft)
    DESNIVEL: 300,      // diferença de altitude que já pede troca de nível em vez de ajuste fino (ft)
    V_BAIXA: 250,       // kt abaixo de 10.000 ft
    V_SUBIDA: 280, MACH: 0.70,
    VS_DESCIDA: -2000,  // ft/min
  };

  const novo = () => ({ on: false, fase: '', velAuto: true, hdgAnt: null, altAnt: null, iasAnt: null, pouso: null, msg: '' });
  sim.state.guiado = novo();

  const noSolo = s => s.altitude <= s.env.terrain + 1;
  // Rotação: a VR aceita no FMS (TAKEOFF REF) ou, sem ela, uma estimada pelo estol com flaps 10.
  const vr = s => (s && s.sel.vr) || Math.max(130, sim.vEstol(10) * 1.35);
  const flapsDecolagem = s => (s.fms && s.fms.init && s.fms.init.to.flaps) || 10;

  // Perfil de velocidade: 250 kt abaixo de 10.000 ft (na descida, a partir de 11.000 ft, para chegar já
  // desacelerado); acima, 280 kt até a altitude em que isso vira Mach 0,70, e daí em diante Mach 0,70.
  function perfil(s) {
    const descendo = s.sel.alt < s.altInd - 200;
    if (s.altInd < (descendo ? 11000 : 10000)) return K.V_BAIXA;
    return Math.round(Math.min(K.V_SUBIDA, sim.iasParaMach(K.MACH, s.altitude)));
  }

  // Flaps pela velocidade: acelerando só recolhe, desacelerando só estende.
  const FLAPS = v => v >= 190 ? 0 : v >= 170 ? 10 : v >= 150 ? 20 : 30;
  function flaps(s, c) {
    const alvo = ap.velocidadeAlvo(s), ideal = FLAPS(s.ias);
    if (alvo > s.ias + 5) c.flapsCmd = Math.min(c.flapsCmd, ideal);
    else if (alvo < s.ias - 5) c.flapsCmd = Math.max(c.flapsCmd, ideal);
    else c.flapsCmd = ideal;
  }
  // Trem: recolhe subindo depois da decolagem; baixa descendo perto do chão.
  function trem(s, c) {
    if (s.ra > 50 && s.vs > 300) c.gearDown = false;
    else if (s.ra < 1500 && s.vs < -300) c.gearDown = true;
  }

  function ligar(s, c) {
    const G = s.guiado, a = s.ap;
    Object.assign(G, { on: true, hdgAnt: null, altAnt: null, iasAnt: null });
    a.at = true; a.atInt = 0;
    // No solo, espera: a altitude selecionada passa a ser a atual, e escolher uma acima inicia a decolagem.
    if (noSolo(s)) { G.fase = 'SOLO'; s.sel.hdg = Math.round(s.heading); s.sel.alt = Math.round(s.altInd / 100) * 100; return; }
    G.fase = 'VOO';
    // Sem modo de navegação nem troca de nível em curso, começa mantendo o rumo e a altitude atuais.
    if (!['VOR', 'LOC', 'BC', 'LNAV'].includes(a.lat)) s.sel.hdg = Math.round(s.heading);
    if (!['IAS', 'VS', 'ALTS', 'GS'].includes(a.vert)) s.sel.alt = Math.round(s.altInd / 100) * 100;
    engatar(s);
  }
  // Desliga. Pelo botão, devolve tudo ao piloto (AP e A/T saem); quando é o piloto que assumiu (manche, manete,
  // AP desligado), só o modo guiado sai e o resto fica como está.
  function desligar(s, peloBotao) {
    const G = s.guiado, a = s.ap;
    G.on = false; G.fase = ''; G.pouso = null; a.atTO = false; a.atRetard = false;
    if (peloBotao) {
      if (a.ap) ap.botao(s, 'AP');
      a.at = false; a.atModo = '';
    }
  }
  function alternar(s, c) { if (s.guiado.on) desligar(s, true); else ligar(s, c); }

  function engatar(s) {
    const a = s.ap;
    if (!a.ap) ap.botao(s, 'AP');
    if (!a.ap) return false; // sem atitude o AP não engata
    if (!a.lat || a.lat === 'ROL') a.lat = 'HDG';
    if (!a.vert || a.vert === 'PIT') { a.vert = 'ALT'; a.altHold = s.altInd; }
    return true;
  }

  // Chamado a cada passo da física, depois dos comandos do teclado e antes do piloto automático.
  function step(s, c, dt, manual) {
    const G = s.guiado, a = s.ap;
    if (!G.on) return;
    if (manual) { desligar(s, false); return; }
    if (!a.at) { desligar(s, false); return; } // o piloto mexeu na manete

    if (G.velAuto) s.sel.ias = perfil(s);
    else if (G.iasAnt != null && s.sel.ias !== G.iasAnt) G.velAuto = false;

    if (G.fase === 'SOLO') {
      c.brakes = true; a.atTO = false;
      c.elevator = 0;
      if (s.sel.alt > s.altInd + 500) { G.fase = 'DECOLAGEM'; c.flapsCmd = flapsDecolagem(s); c.gearDown = true; G.msg = ''; }
    }
    if (G.fase === 'POUSO' && !G.pouso) G.fase = noSolo(s) ? 'SOLO' : 'VOO';
    if (G.fase === 'DECOLAGEM') {
      a.atTO = true; c.brakes = false;
      const solo = noSolo(s), alvo = !solo || s.ias >= vr(s) ? K.ROTACAO : 0;
      c.elevator = clamp((alvo - s.pitch) * 0.4, -0.5, 0.5);
      c.aileron = clamp(-s.roll * 0.1, -0.25, 0.25);
      if (!solo) trem(s, c);
      if (s.ra > K.ALT_ENGATE) {
        a.atTO = false;
        if (!engatar(s)) { desligar(s, false); return; }
        a.lat = 'HDG'; a.vert = 'IAS';
        G.fase = 'VOO';
      }
    } else if (G.fase === 'POUSO' || (G.fase === 'VOO' && G.pouso)) {
      // Mexer no rumo ou na altitude durante a aproximação cancela o pouso (o usuário volta a dirigir).
      const P = G.pouso, mexeu = P && ['NAVEGAR', 'FINAL'].includes(P.etapa) &&
        ((G.hdgAnt != null && s.sel.hdg !== G.hdgAnt) || (G.altAnt != null && s.sel.alt !== G.altAnt));
      if (mexeu) cancelarPouso(s, 'pouso cancelado: rumo ou altitude mudados');
      else if (P) aproximar(s, c, dt);
    } else if (G.fase === 'VOO') {
      if (!a.ap) { desligar(s, false); return; } // AP desligado (pelo botão, pane de atitude ou toque no solo)
      flaps(s, c); trem(s, c);
      // Lateral: mexer no rumo selecionado passa para HDG (um LOC armado continua armado, como numa vetoração).
      const hdgMudou = G.hdgAnt != null && s.sel.hdg !== G.hdgAnt;
      if (hdgMudou || !a.lat || a.lat === 'ROL') a.lat = 'HDG';
      // Vertical: subida = IAS com potência de subida (a arfagem segura a velocidade, a razão é o que sobra);
      // descida = VS de 2.000 ft/min com o A/T segurando a velocidade; diferença pequena = VS de 500 ft/min.
      const erroAlt = s.sel.alt - s.altInd, altMudou = G.altAnt != null && s.sel.alt !== G.altAnt;
      if (a.vert !== 'GS') {
        if (Math.abs(erroAlt) > K.DESNIVEL && (altMudou || ['ALT', 'PIT', ''].includes(a.vert))) {
          if (erroAlt > 0) a.vert = 'IAS'; else { a.vert = 'VS'; s.sel.vs = K.VS_DESCIDA; }
        } else if (altMudou && Math.abs(erroAlt) > 30 && a.vert !== 'IAS') { a.vert = 'VS'; s.sel.vs = erroAlt > 0 ? 500 : -500; }
        else if (!a.vert || a.vert === 'PIT') { a.vert = 'ALT'; a.altHold = s.altInd; }
      }
    }
    G.hdgAnt = s.sel.hdg; G.altAnt = s.sel.alt; G.iasAnt = s.sel.ias;
  }

  // ---------- Pouso ----------
  const KP = {
    PONTO: 14,          // NM: ponto no eixo para onde vai quem ainda não está à frente da pista
    SETOR_X: 8,         // NM: a interceptação de até 30° termina pelo menos a esta distância da cabeceira
    INTERC: 30,         // ° máximos de interceptação
    ALT_INTERC: 2500,   // ft sobre a cabeceira: altitude mínima antes da final
    ABAIXO: 300,        // ft: o perfil da descida fica abaixo da rampa (o ILS é interceptado por baixo)
    RAMPA: 3,           // °
    VISADA: 1000 / 6076.1, // NM: ponto de visada depois da cabeceira
    VAPP_MIN: 125,      // kt
    ARREDONDAR: 50,     // ft de altura
    ALT_ARREM: 3000,    // ft sobre a cabeceira
    MAX_ARREM: 2,
  };
  const pesPorNM = () => 6076.1 * Math.tan(KP.RAMPA * D2R);
  // Velocidade de aproximação: VREF aceita no FMS + 5 kt ou, sem ela, uma estimada pelo estol com flaps 30.
  const vapp = s => {
    const fms = s && s.fms && s.fms.init && s.fms.init.app.vref;
    return Math.max(KP.VAPP_MIN, fms ? fms + 5 : Math.round(sim.vEstol(30) * 1.3 + 10));
  };
  const numPista = k => +String(k).replace(/\D/g, '');
  function oposta(pis, rw) {
    const n = (numPista(rw) + 17) % 36 + 1, lado = { L: 'R', R: 'L', C: 'C' }[String(rw).slice(-1)] || '';
    return Object.keys(pis).find(k => numPista(k) === n && k.replace(/[\d~]/g, '') === lado);
  }

  // Pista pelo vento: componente de proa + 10 kt se tem ILS + até 4 pelo comprimento; vento de cauda acima de
  // 10 kt só se não houver outra.
  function escolherPista(apt, s) {
    const v = s.tempo ? s.tempo.vento.sup : { dir: 0, vel: 0 }, out = [];
    for (const rw of Object.keys(apt.pistas || {})) {
      const op = oposta(apt.pistas, rw); if (!op) continue;
      const [la, lo, el] = apt.pistas[rw], [ol, oo] = apt.pistas[op], e = db.distRumo(la, lo, ol, oo);
      if (e.d < 0.6) continue; // menos de ~3.600 ft
      const ils = db.ils.find(x => x.apt === apt.id && x.rwy === rw) || null;
      const proa = v.vel * Math.cos((v.dir - e.b) * D2R);
      out.push({ apt: apt.id, rw, thr: { lat: la, lon: lo, elev: el != null ? el : apt.elev }, crsV: e.b, comp: e.d, ils, proa,
        nota: proa + (ils ? 10 : 0) + Math.min(4, e.d * 6076.1 / 2000) - (proa < -10 ? 100 : 0) });
    }
    return out.sort((a, b) => b.nota - a.nota)[0] || null;
  }

  // Posição em relação à pista, em NM: x = distância antes da cabeceira (no prolongamento da final);
  // y = afastamento lateral (positivo = à direita do eixo, olhando para a pista).
  function geo(s, P) {
    const c = P.crsV * D2R, dN = (s.lat - P.thr.lat) * 60, dE = (s.lon - P.thr.lon) * 60 * Math.cos(P.thr.lat * D2R);
    return { x: -(dN * Math.cos(c) + dE * Math.sin(c)), y: -dN * Math.sin(c) + dE * Math.cos(c) };
  }

  // Começa um pouso. Devolve null ou o motivo de não poder.
  function pousar(s, c, id) {
    const apt = db.apt(String(id || '').trim().toUpperCase());
    if (!apt) return 'aeroporto não encontrado';
    const P = escolherPista(apt, s);
    if (!P) return `${apt.id}: sem pista conhecida`;
    if (!s.guiado.on) ligar(s, c);
    if (s.guiado.fase === 'SOLO' && noSolo(s)) return 'decole primeiro (escolha uma altitude acima)';
    Object.assign(P, { etapa: 'NAVEGAR', arrem: 0, armado: false, cruz: Math.round(s.altInd / 100) * 100 });
    s.guiado.pouso = P; s.guiado.msg = '';
    return null;
  }
  function cancelarPouso(s, msg = '') {
    const G = s.guiado, a = s.ap;
    G.pouso = null; G.msg = msg; a.atRetard = false;
    if (a.gsArm || a.latArm === 'LOC') { a.gsArm = false; a.latArm = ''; }
  }

  function arremeter(s, c) {
    const P = s.guiado.pouso, a = s.ap;
    P.etapa = 'ARREMETIDA'; P.arrem++; P.armado = false;
    if (s.fms && Painel.fms) Painel.fms.arremeter(s.fms); // o FMS libera a aproximação perdida
    a.atRetard = false; a.atTO = true; a.gsArm = false; a.latArm = '';
    a.lat = 'HDG'; s.sel.hdg = Math.round(mod(P.crsV - s.varMag, 360)) || 360;
    a.vert = 'PIT'; a.pitchHold = 10;
    s.sel.alt = Math.ceil((P.thr.elev + KP.ALT_ARREM) / 100) * 100;
    c.flapsCmd = Math.min(c.flapsCmd, 20);
  }

  // Um passo do pouso (em vez da lógica de rumo/altitude do modo VOO).
  function aproximar(s, c, dt) {
    const G = s.guiado, P = G.pouso, a = s.ap, g = geo(s, P);
    const crsM = mod(P.crsV - s.varMag, 360), trajM = mod(s.trk - s.varMag, 360), deriva = angDiff(s.heading, trajM);
    const rumoPara = traj => Math.round(mod(traj - deriva, 360)) || 360; // rumo que dá a trajetória (com vento)
    P.x = g.x; P.y = g.y;

    if (P.etapa === 'ARREMETIDA') {
      if (s.vs > 300 && s.ra > 50) c.gearDown = false;
      if (s.ra > 400 && a.vert === 'PIT') { a.atTO = false; a.vert = 'IAS'; }
      if (a.vert !== 'PIT') { s.sel.ias = 180; flaps(s, c); }
      if (a.vert === 'ALT') {
        if (P.arrem >= KP.MAX_ARREM) { cancelarPouso(s, `pouso em ${P.apt} cancelado depois de ${P.arrem} arremetidas`); return; }
        P.etapa = 'NAVEGAR'; P.cruz = s.sel.alt; P.intercepta = false;
      }
      return;
    }

    if (P.etapa === 'ARREDONDAR' || P.etapa === 'CORRIDA') {
      const alvo = crsM - clamp(g.y * 600, -10, 10); // volta ao eixo (0,01 NM ≈ 60 ft → 6°)
      if (P.etapa === 'ARREDONDAR') {
        const vsAlvo = -(100 + Math.max(0, s.ra) * 12);
        const cmd = Math.asin(clamp(vsAlvo / (Math.max(s.tas, 60) * 101.27), -0.5, 0.5)) * R2D + s.aoa;
        c.elevator = clamp((cmd - s.pitch) * 0.6, -0.5, 0.5);
        c.aileron = clamp((clamp(angDiff(trajM, alvo) * 2, -8, 8) - s.roll) * 0.1, -0.25, 0.25);
        if (s.ra < 35) c.rudder = clamp(angDiff(s.heading, alvo) * 0.3, -1, 1);
        if (noSolo(s)) P.etapa = 'CORRIDA';
      } else {
        c.elevator = 0; c.aileron = 0; c.brakes = s.pitch < 3;
        c.rudder = clamp(angDiff(s.heading, alvo) * 0.3, -1, 1);
        if (s.gs < 2) {
          c.flapsCmd = 0; a.atRetard = false;
          G.pouso = null; G.fase = 'SOLO'; G.msg = `pousou em ${P.apt}, pista ${P.rw}`;
          s.sel.alt = Math.round(s.altInd / 100) * 100; s.sel.hdg = Math.round(s.heading) || 360;
        }
      }
      return;
    }

    // ----- NAVEGAR e FINAL -----
    if (!a.ap) { desligar(s, false); return; }
    const L = Math.max(s.gs, 80) / 3600 * 40;
    // Interceptação: começa à frente da pista, dentro de um setor de onde 30° bastam para chegar ao eixo antes de
    // 8 NM, e voando para o lado da pista; continua até alinhar (ou até passar de 3 NM sem alinhar).
    const ang = Math.abs(angDiff(trajM, crsM));
    const noSetor = g.x > KP.SETOR_X && Math.abs(g.y) < (g.x - KP.SETOR_X) * Math.tan(KP.INTERC * D2R) + 0.5 && ang < 100;
    if (noSetor) P.intercepta = true;
    if (P.intercepta && (g.x < 3 || ang > 150)) P.intercepta = false;
    if (P.etapa === 'NAVEGAR' && g.x > 0.5 && g.x < 16 && ((Math.abs(g.y) < 0.3 && ang < 15) || a.lat === 'LOC')) P.etapa = 'FINAL';
    const final = P.etapa === 'FINAL';
    if (!final && a.vert === 'GS') a.vert = 'VS'; // a rampa só vale alinhado
    if (final) {
      // Altitude da arremetida: só depois de passar abaixo dela (senão o AP nivelaria nela, acima da rampa).
      const ga = Math.ceil((P.thr.elev + KP.ALT_ARREM) / 100) * 100;
      s.sel.alt = s.altInd < ga - 50 ? ga : Math.floor(P.thr.elev / 100) * 100 - 1000;
    }

    // Lateral
    let dRota;
    if (final || P.intercepta) {
      dRota = g.x + Math.abs(g.y);
      if (a.lat !== 'LOC') { a.lat = 'HDG'; s.sel.hdg = rumoPara(crsM - clamp(Math.atan2(g.y, L) * R2D, -KP.INTERC, KP.INTERC)); }
    } else {
      const [ql, qo] = db.destino(P.thr.lat, P.thr.lon, P.crsV + 180, KP.PONTO), q = db.distRumo(s.lat, s.lon, ql, qo);
      dRota = q.d + KP.PONTO;
      a.lat = 'HDG'; s.sel.hdg = rumoPara(mod(q.b - s.varMag, 360));
    }
    // Alinhada (a menos de 0,3 NM do eixo) com o ILS armado e recebido: captura o LOC já (o AP corrige o resto).
    if (final && P.ils && a.latArm === 'LOC' && s.nav1.valid && s.nav1.ils && s.nav1.id === P.ils.id) { a.lat = 'LOC'; a.latArm = ''; }
    // ILS: sintoniza o NAV1 no localizador, ajusta o curso e arma o APP (LOC + GS) a menos de 20 NM.
    if (P.ils && !P.armado && g.x > 0 && g.x < 20 && (final || P.intercepta) && ang < 90) {
      s.radios.nav1.a = P.ils.freq; s.sel.crs1 = Math.round(mod(P.ils.cursoV - s.varMag, 360)) || 360; s.sel.hsiSrc = 'NAV1';
      a.latArm = a.lat === 'LOC' ? '' : 'LOC'; a.gsArm = true; P.armado = true;
    }

    // Vertical: perfil de 3° (abaixo da rampa antes da final), nunca abaixo de 2.500 ft sobre a cabeceira nem
    // de 1.500 ft sobre o terreno até estar na final.
    const ppn = pesPorNM(), rampa = P.thr.elev + (g.x + KP.VISADA) * ppn;
    let hAlvo, nominal;
    if (final) { hAlvo = rampa; nominal = -Math.max(s.gs, 60) * 101.27 * Math.sin(KP.RAMPA * D2R); }
    else {
      const perfilH = P.thr.elev + (dRota + KP.VISADA) * ppn - KP.ABAIXO;
      const piso = Math.max(P.thr.elev + KP.ALT_INTERC, s.env.terrain + 1500);
      hAlvo = clamp(perfilH, piso, Math.max(piso, P.cruz)); // longe: mantém a altitude de cruzeiro
      nominal = perfilH > piso && perfilH < P.cruz ? -Math.max(s.gs, 60) * 101.27 * Math.sin(KP.RAMPA * D2R) : 0;
      s.sel.alt = Math.ceil(piso / 100) * 100;
    }
    if (a.vert !== 'GS') {
      const erro = hAlvo - s.altInd;
      if (nominal === 0 && Math.abs(erro) < 60) { if (a.vert !== 'ALT') { a.vert = 'ALT'; a.altHold = hAlvo; } }
      else {
        a.vert = 'VS';
        s.sel.vs = Math.round(clamp(nominal + erro * 3, -3000, final ? 0 : 1500) / 10) * 10;
      }
    }

    // Velocidade e trem
    if (final) s.sel.ias = g.x > 6 ? 160 : vapp(s);
    else if (dRota <= 30) s.sel.ias = dRota > 15 ? 210 : 180; // antes disso, o perfil (ou a velocidade escolhida)
    flaps(s, c);
    if (final && g.x < 9) c.gearDown = true;

    // Estabilizada abaixo de 1.000 ft? Senão, arremete.
    if (final && s.ra < 1000 && s.ra > KP.ARREDONDAR) {
      const instavel = Math.abs(g.y) > 0.25 || Math.abs(s.altInd - rampa) > 250 || s.ias > vapp(s) + 30 || s.gearPos < 1 ||
        Math.abs(angDiff(trajM, crsM)) > 25 || (g.x < 0 && s.ra > 150);
      if (instavel) { arremeter(s, c); return; }
    }
    if (final && s.ra <= KP.ARREDONDAR && g.x < 2) {
      P.etapa = 'ARREDONDAR'; G.fase = 'POUSO';
      a.ap = false; a.aviso = 0; a.lat = ''; a.vert = ''; a.latArm = ''; a.gsArm = false; a.atRetard = true;
    }
  }

  function reset(s) { s.guiado = novo(); }

  Painel.guiado = { K, KP, novo, step, ligar, desligar, alternar, perfil, reset, pousar, cancelarPouso, escolherPista, geo, vapp };
})();
