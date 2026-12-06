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
(function () {
  const sim = Painel.sim, ap = Painel.ap;
  const { clamp } = Painel.util;

  const K = {
    ROTACAO: 10,        // arfagem na decolagem (°)
    ALT_ENGATE: 400,    // altura em que o AP engata depois da decolagem (ft)
    DESNIVEL: 300,      // diferença de altitude que já pede troca de nível em vez de ajuste fino (ft)
    V_BAIXA: 250,       // kt abaixo de 10.000 ft
    V_SUBIDA: 280, MACH: 0.70,
    VS_DESCIDA: -2000,  // ft/min
  };

  const novo = () => ({ on: false, fase: '', velAuto: true, hdgAnt: null, altAnt: null, iasAnt: null });
  sim.state.guiado = novo();

  const noSolo = s => s.altitude <= s.env.terrain + 1;
  const vr = () => Math.max(130, sim.vEstol(10) * 1.35);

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
    G.on = false; G.fase = ''; a.atTO = false;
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
      if (s.sel.alt > s.altInd + 500) { G.fase = 'DECOLAGEM'; c.flapsCmd = 10; c.gearDown = true; }
    }
    if (G.fase === 'DECOLAGEM') {
      a.atTO = true; c.brakes = false;
      const solo = noSolo(s), alvo = !solo || s.ias >= vr() ? K.ROTACAO : 0;
      c.elevator = clamp((alvo - s.pitch) * 0.4, -0.5, 0.5);
      c.aileron = clamp(-s.roll * 0.1, -0.25, 0.25);
      if (!solo) trem(s, c);
      if (s.ra > K.ALT_ENGATE) {
        a.atTO = false;
        if (!engatar(s)) { desligar(s, false); return; }
        a.lat = 'HDG'; a.vert = 'IAS';
        G.fase = 'VOO';
      }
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

  function reset(s) { s.guiado = novo(); }

  Painel.guiado = { K, novo, step, ligar, desligar, alternar, perfil, reset };
})();
