// Piloto automático e diretor de voo (genéricos, simplificados).
//
// O diretor de voo (FD) calcula uma arfagem e uma inclinação comandadas a partir dos modos escolhidos;
// as barras do ADI mostram a diferença entre o comando e a atitude atual. Com o piloto automático (AP) ligado,
// os mesmos comandos movem o profundor e os ailerons (Painel.sim.controls). A potência é do piloto, a não ser que o
// autoacelerador (A/T) esteja ligado: ele move a manete para manter a velocidade selecionada (SPD) ou, no modo IAS
// (troca de nível), fixa a potência de subida (THR CLB) ou de descida (THR DES) enquanto a arfagem cuida da velocidade.
//
// s.ap = {
//   ap, fd, yd:   piloto automático, diretor de voo e amortecedor de guinada ligados
//   lat:          modo lateral ativo: 'ROL' | 'HDG' | 'VOR' | 'LOC' | 'BC' | 'LNAV' | ''
//   latArm:       modo lateral armado (aguardando captura): 'VOR' | 'LOC' | 'BC' | 'LNAV' | ''
//   vert:         modo vertical ativo: 'PIT' | 'ALT' | 'ALTS' (capturando a altitude selecionada) | 'VS' | 'IAS' | 'GS' |
//                 'VNAV' (perfil vertical do FMS, vnav.js; submodo vnavSub: 'SPD' | 'PTH' | 'ALT') | ''
//   vnavArm:      VNAV armado (engata a 400 ft do solo, com rota ativa); vnavIas: velocidade pedida pelo FMS
//   altsArm:      captura da altitude selecionada armada; gsArm: rampa armada (modo APP)
//   cmdPitch, cmdRoll: comandos do FD (°); aviso: segundos restantes do aviso de desligamento do AP
//   at, atModo:   autoacelerador ligado e o modo dele: 'SPD' | 'THR CLB' | 'THR DES' | 'THR TO' | 'IDLE'
//   atTO:         potência de decolagem pedida (modo guiado, no solo; arremetida)
//   ga:           arremetida manual (botão TOGA) em andamento, até 400 ft do solo
// }
// Saída para os instrumentos: s.fd = { on, pitch, roll } (diferenças comando − atitude, lidas pelo ADI).
(function () {
  const sim = Painel.sim;
  const { clamp, mod, angDiff } = Painel.util;
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;

  const LIM = {
    BANK: 25,          // inclinação máxima comandada (°)
    PITCH_MAX: 20, PITCH_MIN: -10,
    VS_MAX: 6000,      // ft/min
    K_ALT: 6,          // ft/min de razão por pé de erro de altitude (constante de tempo de 10 s)
    TAU_LAT: { VOR: 60, LNAV: 60, LOC: 40, BC: 40 }, // s: quão "rápido" o desvio lateral é corrigido
  };

  function novo() {
    return { ap: false, fd: false, yd: false, lat: '', latArm: '', vert: '', altsArm: false, gsArm: false,
      rollHold: 0, pitchHold: 0, altHold: 0, hdgHold: 0, cmdPitch: 0, cmdRoll: 0, acel: 0, iasAnt: null, aviso: 0,
      at: false, atModo: '', atTO: false, atInt: 0, gcAnt: null, vnavArm: false, vnavSub: '', vnavAlvo: null, vnavIas: null };
  }
  sim.state.ap = novo();
  sim.state.fd = { on: false, pitch: 0, roll: 0 };

  const noSolo = s => s.altitude <= s.env.terrain + 1;
  const receptor = s => s.sel.hsiSrc === 'NAV2' ? s.nav2 : s.nav1;
  const cursoSel = s => s.sel.hsiSrc === 'NAV2' ? s.sel.crs2 : s.sel.crs1;

  // ---------- Referência lateral de cada modo de navegação ----------
  // Devolve o curso a seguir (magnético) e o desvio lateral y em NM (positivo = curso à DIREITA da aeronave,
  // mesma convenção da agulha do HSI). Sem sinal válido: { valid: false }.
  function guia(s, modo) {
    if (modo === 'LNAV') {
      const f = s.fms && s.fms.out;
      if (!f || !f.valid) return { valid: false };
      return { valid: true, crs: f.dtk, y: -f.xtk };
    }
    const r = receptor(s);
    if (!r || !r.valid) return { valid: false };
    if (modo === 'VOR') {
      if (r.ils) return { valid: false };
      return { valid: true, crs: cursoSel(s), y: r.dist * Math.sin(clamp(r.erroGraus, -90, 90) * D2R) };
    }
    if (!r.ils) return { valid: false };
    const y = r.dist * Math.sin(r.erroGraus * D2R);
    // Rumo reverso (BC): voando no sentido oposto ao curso frontal, o lado do eixo se inverte.
    return modo === 'BC' ? { valid: true, crs: mod(r.cursoMag + 180, 360), y: -y } : { valid: true, crs: r.cursoMag, y };
  }

  // Raio de curva com a inclinação máxima (NM): usado para começar a curva de interceptação na hora certa.
  const raioCurva = s => Math.pow(Math.max(s.tas, 100) * 0.5144, 2) / (9.81 * Math.tan(LIM.BANK * D2R)) / 1852;

  // Captura: a distância ao eixo já é menor que o "avanço" da curva para entrar nele (ou a aeronave já está no eixo).
  function podeCapturar(s, g) {
    if (!g.valid) return false;
    const delta = Math.min(90, Math.abs(angDiff(trajMag(s), g.crs)));
    const avanco = raioCurva(s) * (1 - Math.cos(delta * D2R)) + 0.05;
    const aproximando = g.y * Math.sin(angDiff(g.crs, trajMag(s)) * D2R) > 0;
    return Math.abs(g.y) < 0.05 || (Math.abs(g.y) <= avanco && (aproximando || delta < 10));
  }

  // Inclinação para levar o rumo indicado (AHRS) a "alvo" (2° de inclinação por grau de erro, até o limite).
  // Nos modos de navegação o alvo é uma TRAJETÓRIA: com vento, o rumo fica corrigido da deriva sozinho.
  const rumoInd = s => s.ind ? s.ind.hdg : s.heading;
  const trajMag = s => mod(s.trk - s.varMag, 360);
  const inclinarPara = (s, alvo) => clamp(angDiff(rumoInd(s), alvo) * 2, -LIM.BANK, LIM.BANK);
  const inclinarTrajetoria = (s, alvo) => clamp(angDiff(trajMag(s), alvo) * 2, -LIM.BANK, LIM.BANK);
  const iasInd = s => s.ind ? s.ind.ias : s.ias;
  // O AP e o FD precisam de atitude, de dados do ar e do próprio computador (FGC) alimentado.
  const atitudeOk = s => (!s.ind || (s.ind.attOk && s.ind.adcOk !== false)) && !(Painel.energia && !Painel.energia.alimentado(s, 'FGC'));

  // Arfagem para obter uma razão vertical: ângulo de trajetória necessário + ângulo de ataque atual.
  function arfagemPara(s, vs) {
    const gamma = Math.asin(clamp(vs / (Math.max(s.tas, 60) * 101.27), -0.5, 0.5)) * R2D;
    return gamma + s.aoa;
  }

  // ---------- Botões do painel ----------
  function ligarFD(a, s) {
    if (a.fd) return;
    a.fd = true;
    if (!a.lat) { a.lat = 'ROL'; a.rollHold = Math.abs(s.roll) < 6 ? 0 : s.roll; }
    if (!a.vert) { a.vert = 'PIT'; a.pitchHold = s.pitch; }
  }
  function limpar(a) { Object.assign(a, { lat: '', latArm: '', vert: '', altsArm: false, gsArm: false, vnavArm: false }); }
  function desligarAP(a, aviso = true) {
    if (!a.ap) return;
    a.ap = false;
    if (aviso) a.aviso = 4;
    if (!a.fd) limpar(a);
  }
  const ROL = (a, s) => { a.lat = 'ROL'; a.rollHold = Math.abs(s.roll) < 6 ? 0 : s.roll; };
  const PIT = (a, s) => { a.vert = 'PIT'; a.pitchHold = s.pitch; };

  // Modo de navegação conforme a fonte do HSI: FMS → LNAV; ILS sintonizado → LOC; senão VOR.
  const modoNav = s => s.sel.hsiSrc === 'FMS' ? 'LNAV' : (receptor(s) && receptor(s).ils ? 'LOC' : 'VOR');

  function armarLateral(a, s, modo) {
    if (a.lat === modo || a.latArm === modo) { // segundo toque cancela
      if (a.latArm === modo) a.latArm = ''; else ROL(a, s);
      if (modo === 'LOC') a.gsArm = false;
      return;
    }
    a.latArm = modo;
  }

  function botao(s, nome) {
    const a = s.ap;
    switch (nome) {
      case 'FD':
        if (!a.fd && !atitudeOk(s)) return; // sem atitude (AHRS em pane ou sem energia) o FD não liga
        if (a.fd && !a.ap) { a.fd = false; limpar(a); } else if (a.fd) a.fd = false; else ligarFD(a, s);
        return;
      case 'AP':
        if (a.ap) { desligarAP(a, true); return; }
        if (noSolo(s) || !atitudeOk(s)) return; // não engata no solo nem sem atitude
        a.ap = true; a.yd = true; a.fd = true; a.aviso = 0; // o AP liga junto o FD e o YD
        if (!a.lat) ROL(a, s);
        if (!a.vert) PIT(a, s);
        return;
      case 'YD':
        a.yd = !a.yd;
        if (!a.yd) desligarAP(a, true); // o AP precisa do amortecedor de guinada
        return;
      case 'AT':
        a.at = !a.at; a.atInt = 0; if (!a.at) { a.atModo = ''; a.atTO = false; }
        return;
      case 'TOGA': { // arremetida: potência máxima, 10° de arfagem, mantém o rumo e libera a perdida do FMS (LNAV armado)
        if (noSolo(s) || !atitudeOk(s)) return;
        if (s.fms && Painel.fms) Painel.fms.arremeter(s.fms);
        Object.assign(a, { fd: true, at: true, atTO: true, atRetard: false, atInt: 0, gsArm: false, latArm: '', vnavArm: false, ga: true });
        a.lat = 'HDG'; s.sel.hdg = Math.round(mod(rumoInd(s), 360)) || 360;
        a.vert = 'PIT'; a.pitchHold = 10;
        if (s.sel.alt < s.altInd + 500) s.sel.alt = Math.ceil((s.env.terrain + 3000) / 100) * 100;
        if (s.fms && (s.fms.pontos || []).some(p => p.proc === 'MA')) a.latArm = 'LNAV';
        return;
      }
    }
    // Os demais botões ligam o FD se estiver desligado.
    const tinhaFD = a.fd || a.ap;
    if (!tinhaFD) { a.fd = true; ROL(a, s); PIT(a, s); }
    switch (nome) {
      case 'HDG':
        if (a.lat === 'HDG' && tinhaFD) ROL(a, s); else a.lat = 'HDG';
        break;
      case 'NAV': armarLateral(a, s, modoNav(s)); break;
      case 'LNAV': armarLateral(a, s, 'LNAV'); break;
      case 'BC': armarLateral(a, s, 'BC'); a.gsArm = false; break;
      case 'APP':
        if (a.gsArm || a.vert === 'GS') { a.gsArm = false; if (a.vert === 'GS') PIT(a, s); if (a.latArm === 'LOC') a.latArm = ''; else if (a.lat === 'LOC') ROL(a, s); break; }
        if (a.lat !== 'LOC') a.latArm = 'LOC';
        a.gsArm = true;
        break;
      case 'ALT':
        if (a.vert === 'ALT' && tinhaFD) PIT(a, s); else { a.vert = 'ALT'; a.altHold = s.altInd; }
        break;
      case 'VS':
        if (a.vert === 'VS' && tinhaFD) PIT(a, s);
        else { a.vert = 'VS'; s.sel.vs = clamp(Math.round(s.vs / 100) * 100, -LIM.VS_MAX, LIM.VS_MAX); }
        break;
      case 'IAS':
        if (a.vert === 'IAS' && tinhaFD) PIT(a, s);
        else { a.vert = 'IAS'; s.sel.ias = clamp(Math.round(iasInd(s)), 100, 340); }
        break;
      case 'FMSSRC': if (Painel.fmsSis) Painel.fmsSis.trocarFonte(s); break;
      case 'VNAV':
        if (a.vert === 'VNAV') { a.vert = 'VS'; s.sel.vs = clamp(Math.round(s.vs / 100) * 100, -LIM.VS_MAX, LIM.VS_MAX); a.vnavArm = false; }
        else if (a.vnavArm) a.vnavArm = false;
        else if (Painel.vnav && Painel.vnav.disponivel(s)) entrarVnav(a);
        else a.vnavArm = true;
        break;
    }
  }

  function entrarVnav(a) { Object.assign(a, { vert: 'VNAV', vnavArm: false, vnavSub: '', vnavAlvo: null, gcAnt: null }); }
  // Velocidade pela arfagem (modos IAS e VNAV SPD): escolhe o ângulo de trajetória que deixa sobrar a aceleração
  // desejada. excesso = empuxo − arrasto (kt/s), estimado pela aceleração atual + componente do peso na trajetória.
  function arfagemVelocidade(s, a, ias, erroAlt, dt) {
    const g = sim.K.G_KTS, gamma = s.pitch - s.aoa;
    const excesso = a.acel + g * Math.sin(gamma * D2R);
    const desejada = clamp((ias - iasInd(s)) / 8, -1.5, 1.5);
    let gc = Math.asin(clamp((excesso - desejada) / g, -0.3, 0.3)) * R2D;
    // Sobe ou desce sempre em direção à altitude-alvo (nunca o contrário).
    gc = erroAlt >= 0 ? Math.max(0, gc) : Math.min(0, gc);
    // Trajetória comandada muda no máximo 0,5°/s: entradas e trocas de velocidade suaves, sem "mergulho".
    // Acima da velocidade-alvo (ex.: retomando a subida com potência de subida) cabe a puxar até 1°/s.
    const ant = a.gcAnt != null ? a.gcAnt : s.pitch - s.aoa, sobe = iasInd(s) > ias + 2 && gc > ant ? 1 : 0.5;
    gc = ant + clamp(gc - ant, -0.5 * dt, sobe * dt);
    a.gcAnt = gc;
    return gc + s.aoa;
  }

  // ---------- Lógica dos modos, a cada passo ----------
  function modos(s, dt) {
    const a = s.ap;
    // Lateral: captura do modo armado.
    if (a.latArm && podeCapturar(s, guia(s, a.latArm))) { a.lat = a.latArm; a.latArm = ''; }

    // Vertical: rampa (só depois do localizador capturado), captura de altitude.
    const r = receptor(s);
    if (a.gsArm && a.lat === 'LOC' && r && r.gsValid && Math.abs(r.gsDev) < 0.4) {
      a.vert = 'GS'; a.gsArm = false;
    }
    // VNAV armado: engata no ar, com rota ativa (o GS da aproximação tem prioridade).
    if (a.vnavArm && a.vert !== 'GS' && Painel.vnav && Painel.vnav.disponivel(s)) entrarVnav(a);
    // Arremetida (TOGA): a 400 ft do solo passa para IAS com potência de subida; qualquer outro modo vertical encerra.
    if (a.ga) {
      if (a.vert !== 'PIT') { a.ga = false; a.atTO = false; }
      else if (s.ra > 400) { a.ga = false; a.atTO = false; a.vert = 'IAS'; s.sel.ias = clamp(Math.round(iasInd(s)), 100, 340); }
    }
    a.altsArm = ['PIT', 'VS', 'IAS'].includes(a.vert);
    const erroAlt = s.sel.alt - s.altInd;
    if (a.altsArm && erroAlt * s.vs > 0 && Math.abs(erroAlt) <= Math.abs(s.vs) / LIM.K_ALT + 30) {
      a.vert = 'ALTS'; a.altsAlvo = s.sel.alt; a.altsArm = false;
    }
    if (a.vert === 'ALTS') {
      if (s.sel.alt !== a.altsAlvo) { a.vert = 'VS'; s.sel.vs = Math.round(s.vs / 100) * 100; } // alvo mudou: volta para VS
      else if (Math.abs(erroAlt) < 20 && Math.abs(s.vs) < 300) { a.vert = 'ALT'; a.altHold = a.altsAlvo; }
    }

    // Aceleração filtrada (kt/s), usada pelo modo IAS.
    // (Usa a velocidade INDICADA: com o pitot obstruído, o modo IAS persegue um valor falso.)
    if (a.iasAnt != null && dt > 0) a.acel += ((iasInd(s) - a.iasAnt) / dt - a.acel) * Math.min(1, dt / 0.5);
    a.iasAnt = iasInd(s);

    // FMS da fonte em pane: o LNAV cai para ROL (asas niveladas) e o LNAV armado é desarmado.
    if (Painel.fmsSis && Painel.fmsSis.inop(s)) {
      if (a.lat === 'LNAV') { ROL(a, s); a.rollHold = 0; }
      if (a.latArm === 'LNAV') a.latArm = '';
    }
    // ----- Comando de inclinação -----
    let roll = a.rollHold;
    if (a.lat === 'HDG') roll = inclinarPara(s, s.sel.hdg);
    else if (['VOR', 'LOC', 'BC', 'LNAV'].includes(a.lat)) {
      const g = guia(s, a.lat);
      if (g.valid) {
        // Trajetória desejada: o curso, corrigido em direção ao eixo (até 45°) conforme o desvio.
        const L = Math.max(s.gs, 80) / 3600 * LIM.TAU_LAT[a.lat];
        const alvo = g.crs + clamp(Math.atan2(g.y, L) * R2D, -45, 45);
        a.hdgHold = alvo;
        roll = inclinarTrajetoria(s, alvo);
        // Perna em arco (RF): soma a inclinação que mantém o raio.
        if (a.lat === 'LNAV' && s.fms.out.rf) roll = clamp(roll + s.fms.out.rf.bank, -LIM.BANK, LIM.BANK);
      } else {
        // Sem sinal (ex.: cone sobre o VOR): mantém a última trajetória comandada.
        roll = inclinarTrajetoria(s, a.hdgHold);
      }
    } else if (a.lat !== 'ROL') roll = 0;
    if (!a.lat || !['VOR', 'LOC', 'BC', 'LNAV'].includes(a.lat)) a.hdgHold = trajMag(s);
    a.cmdRoll = clamp(roll, -LIM.BANK, LIM.BANK);

    // ----- Comando de arfagem -----
    if (a.vert === 'GS' && !(r && r.valid && r.ils)) PIT(a, s); // perdeu o ILS: mantém a arfagem
    let pitch = a.pitchHold;
    switch (a.vert) {
      case 'ALT': pitch = arfagemPara(s, clamp((a.altHold - s.altInd) * LIM.K_ALT, -1500, 1500)); break;
      case 'ALTS': pitch = arfagemPara(s, clamp(erroAlt * LIM.K_ALT, -Math.max(300, Math.abs(s.vs)), Math.max(300, Math.abs(s.vs)))); break;
      case 'VS': pitch = arfagemPara(s, s.sel.vs); break;
      case 'GS': {
        // Razão nominal da rampa para a velocidade no solo + correção do desvio (em pés, relativo ao feixe).
        const nominal = -Math.max(s.gs, 60) * 101.27 * Math.sin(r.rampa * D2R);
        const erroPes = r.gsValid ? (r.rampa - r.gsAng) * D2R * r.gsDist * 6076.1 : 0; // + = aeronave abaixo
        pitch = arfagemPara(s, clamp(nominal + erroPes * LIM.K_ALT, -2500, 1000));
        break;
      }
      case 'IAS': pitch = arfagemVelocidade(s, a, s.sel.ias, erroAlt, dt); break;
      case 'VNAV': {
        const v = Painel.vnav && Painel.vnav.guiar(s, a, LIM.K_ALT);
        if (!v) { a.vert = 'VS'; s.sel.vs = clamp(Math.round(s.vs / 100) * 100, -LIM.VS_MAX, LIM.VS_MAX); a.vnavIas = null; pitch = arfagemPara(s, s.sel.vs); break; }
        a.vnavIas = v.ias;
        if (v.sub === 'SPD') pitch = arfagemVelocidade(s, a, v.ias, v.alvo - s.altInd, dt);
        else { a.gcAnt = null; pitch = arfagemPara(s, v.vs); }
        break;
      }
    }
    if (a.vert !== 'IAS' && !(a.vert === 'VNAV' && a.vnavSub === 'SPD')) a.gcAnt = null;
    if (a.vert !== 'VNAV') { a.vnavIas = null; a.vnavSub = ''; }
    a.cmdPitch = clamp(pitch, LIM.PITCH_MIN, LIM.PITCH_MAX);
    if (a.vert !== 'PIT') a.pitchHold = s.pitch;
  }

  // ---------- Autoacelerador ----------
  // Empuxo necessário = arrasto + componente do peso na trajetória + a aceleração desejada; a manete vai até lá
  // devagar (20 %/s), como um servo de verdade. Um termo integral pequeno corrige o que o modelo não prevê.
  const DES_VS = -2000; // razão de descida pretendida no THR DES (ft/min); a arfagem cuida da velocidade
  function velocidadeAlvo(s) {
    const a = s.ap, v = a && a.vert === 'VNAV' && (a.fd || a.ap) && a.vnavIas ? a.vnavIas : s.sel.ias;
    return clamp(v, sim.vEstol(s.flaps, s.roll) * 1.25, sim.vmoAt(s.altitude) - 5);
  }
  function autoacelerador(s, c, dt) {
    const a = s.ap, g = sim.K.G_KTS;
    const erroAlt = s.sel.alt - s.altInd;
    let alvo;
    if (a.atTO) { a.atModo = 'THR TO'; alvo = 1; }
    else if (a.atRetard) { a.atModo = 'RETARD'; alvo = 0; } // pouso: manete toda atrás no arredondamento
    else if (noSolo(s)) { a.atModo = 'IDLE'; alvo = 0; }
    else if ((a.fd || a.ap) && a.vert === 'VNAV' && a.vnavSub === 'SPD') { a.atModo = 'THR CLB'; alvo = 1; a.atInt = 0; }
    else if ((a.fd || a.ap) && a.vert === 'IAS') {
      if (erroAlt >= 0) { a.atModo = 'THR CLB'; alvo = 1; }
      else {
        a.atModo = 'THR DES';
        const vs = Math.max(DES_VS, -Math.abs(erroAlt) * 2); // perto da altitude, desce mais devagar
        const gamma = Math.asin(clamp(vs / (Math.max(s.tas, 60) * 101.27), -0.5, 0)); // rad
        alvo = sim.manetePara(sim.arrastoAtual() + g * Math.sin(gamma), s.altitude);
      }
      a.atInt = 0;
    } else {
      a.atModo = 'SPD';
      const erro = velocidadeAlvo(s) - iasInd(s);
      a.atInt = clamp(a.atInt + erro * 0.02 * dt, -1, 1);
      const desejada = clamp(erro / 6, -1.5, 1.5);
      const T = sim.arrastoAtual() + g * Math.sin((s.pitch - s.aoa) * D2R) + desejada + a.atInt;
      alvo = sim.manetePara(T, s.altitude);
    }
    c.throttle = clamp(c.throttle + clamp(alvo - c.throttle, -0.2 * dt, 0.2 * dt), 0, 1);
  }

  // Chamado a cada passo da física, antes de sim.step. "manual": o piloto está mexendo no manche/pedais.
  function step(s, c, dt, manual) {
    const a = s.ap;
    if (a.aviso > 0) a.aviso = Math.max(0, a.aviso - dt);
    // Manche, toque no solo ou perda da atitude (AHRS) desligam o AP; sem atitude, o FD também sai.
    if (a.ap && (manual || noSolo(s) || !atitudeOk(s))) desligarAP(a, true);
    if (!atitudeOk(s) && a.fd) { a.fd = false; if (!a.ap) limpar(a); }
    if (a.fd || a.ap) modos(s, dt);
    if (a.ap) {
      c.elevator = clamp((a.cmdPitch - s.pitch) * 0.6, -0.5, 0.5);
      c.aileron = clamp((a.cmdRoll - s.roll) * 0.1, -0.25, 0.25);
    }
    if (a.at) autoacelerador(s, c, dt); else a.atModo = '';
    c.yd = a.yd;
    const fd = s.fd;
    fd.on = a.fd && !!a.lat;
    fd.pitch = a.cmdPitch - s.pitch;
    fd.roll = (a.cmdRoll - s.roll) / 2;
  }

  function reset(s) { s.ap = novo(); s.fd.on = false; }

  Painel.ap = { LIM, novo, botao, step, reset, guia, podeCapturar, velocidadeAlvo };
})();
