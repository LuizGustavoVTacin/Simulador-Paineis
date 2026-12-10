// TAWS — sistema de alerta e aviso de proximidade do terreno (etapa Operação do PLANO.md), simplificado e didático.
//
// Alerta de terreno à frente (FLTA): projeta a trajetória atual (rumo e razão vertical) até 60 s adiante sobre o relevo
// da base (db.terreno) e compara com uma folga mínima:
//   CAUTION TERRAIN (âmbar): conflito entre 30 e 60 s;   TERRAIN, PULL UP (vermelho): conflito em até 30 s.
// Modos básicos do GPWS, pelo rádio-altímetro:
//   1 razão de descida excessiva: SINK RATE (âmbar) / PULL UP (vermelho);
//   4 perto do solo fora da configuração de pouso: TOO LOW GEAR / TOO LOW FLAPS;
//   5 abaixo da rampa do ILS: GLIDESLOPE.
// Perto da cabeceira com trem e flaps de pouso o FLTA fica inibido (aproximação normal). O piloto pode inibir o FLTA
// (TERR INHIB) e testar o sistema (TESTE). Estado em s.taws = { msg, nivel, flta, inib, teste }.
// Limiares fictícios, na ordem de grandeza dos publicados (regra 1). Fonte do conceito: FAA AC 25-23 e AIM 5-5.
(function () {
  const sim = Painel.sim, db = Painel.navdb;
  const { clamp, mod } = Painel.util;

  const P = {
    OLHAR_S: 60, AVISO_S: 30, PASSO_S: 5,
    FOLGA: 700, FOLGA_TERMINAL: 300, // ft acima do relevo na trajetória projetada
    TERMINAL_NM: 5,                   // perto de aeroporto: folga menor
    SOBE: 300,                        // ft: o relevo do conflito precisa estar acima do que está embaixo
    RA_MAX: 2500,
    TESTE_S: 4,
  };
  const novo = () => ({ msg: '', nivel: '', flta: null, inib: false, teste: 0, t: 0 });
  const taws = s => s.taws || (s.taws = novo());
  sim.state.taws = novo();

  const noAr = s => s.altitude > s.env.terrain + 50;
  const aeroportoPerto = (s, nm) => db.aeroportos.some(a => Math.abs(a.lat - s.lat) < 0.2 && Math.abs(a.lon - s.lon) < 0.2 && db.distRumo(s.lat, s.lon, a.lat, a.lon).d < nm);
  const configPouso = s => s.gearPos >= 1 && s.flaps >= 20;

  // Alerta de terreno à frente: primeiro instante (s) em que a trajetória projetada fica abaixo do relevo + folga.
  function flta(s) {
    const terminal = aeroportoPerto(s, P.TERMINAL_NM);
    if (terminal && configPouso(s)) return null;
    const folga = terminal ? P.FOLGA_TERMINAL : P.FOLGA, vs = Math.min(s.vs, 0) + Math.max(0, s.vs) * 0.5; // subida conta pela metade
    for (let t = P.PASSO_S; t <= P.OLHAR_S; t += P.PASSO_S) {
      const [la, lo] = db.destino(s.lat, s.lon, s.trk, s.gs * t / 3600);
      const h = s.altitude + vs * t / 60, ter = db.terreno(la, lo);
      // Só relevo que SOBE à frente: descer sobre terreno plano fica com os modos do GPWS (sem alarmes falsos).
      if (h < ter + folga && ter > s.env.terrain + P.SOBE) return { t, lat: la, lon: lo, ter };
    }
    return null;
  }
  // Modos do GPWS (pelo rádio-altímetro). Devolve [mensagem, nível] ou null.
  function gpws(s) {
    const ra = s.ra, vs = s.vs;
    if (!noAr(s) || ra > P.RA_MAX) return null;
    const desc = -vs;
    if (desc > 1700 + ra * 1.5) return ['PULL UP', 'w'];
    if (desc > 1000 + ra * 1.2) return ['SINK RATE', 'c'];
    if (vs < 0 && ra < 500 && s.gearPos < 1 && s.ias < 190) return ['TOO LOW GEAR', 'w'];
    if (vs < 0 && ra < 245 && s.gearPos >= 1 && s.flaps < 20) return ['TOO LOW FLAPS', 'w'];
    const r = s.nav1;
    if (r && r.ils && r.gsValid && ra < 1000 && ra > 50 && r.gsDev > 1.3 && vs < 0) return ['GLIDESLOPE', 'c'];
    return null;
  }

  function update(s, dt) {
    const T = taws(s);
    T.t += dt;
    if (T.teste > 0) { T.teste = Math.max(0, T.teste - dt); T.msg = T.teste > P.TESTE_S / 2 ? 'TERRAIN PULL UP' : 'CAUTION TERRAIN'; T.nivel = T.teste > P.TESTE_S / 2 ? 'w' : 'c'; return; }
    if (T.t < 0.25) return; // 4 vezes por segundo
    T.t = 0;
    if (Painel.energia && !Painel.energia.alimentado(s, 'TAWS')) { [T.msg, T.nivel, T.flta] = ['', '', null]; return; }
    T.flta = noAr(s) && !T.inib && !(s.falhas && s.falhas.taws) ? flta(s) : null;
    const g = s.falhas && s.falhas.taws ? null : gpws(s);
    if (T.flta && T.flta.t <= P.AVISO_S) [T.msg, T.nivel] = ['TERRAIN PULL UP', 'w'];
    else if (g && g[1] === 'w') [T.msg, T.nivel] = g;
    else if (T.flta) [T.msg, T.nivel] = ['CAUTION TERRAIN', 'c'];
    else if (g) [T.msg, T.nivel] = g;
    else [T.msg, T.nivel] = ['', ''];
  }
  function inibir(s) { const T = taws(s); T.inib = !T.inib; return T.inib; }
  function testar(s) { if (!noAr(s)) taws(s).teste = P.TESTE_S; else return 'TESTE SÓ NO SOLO'; return null; }

  // Cor do relevo no ND (camada TERR) pela altura em relação à aeronave.
  function corRelevo(ter, alt, trem) {
    const d = ter - alt;
    if (d > 2000) return 'rgba(230,40,40,.75)';
    if (d > 1000) return 'rgba(240,200,40,.70)';
    if (d > (trem ? -250 : -500)) return 'rgba(240,200,40,.35)';
    if (d > -2000) return 'rgba(60,200,80,.30)';
    return null;
  }

  // Voz (sintetizador de fala do próprio navegador, gratuito): repete a mensagem a cada 2 s enquanto ela durar.
  let falado = '', tFala = 0;
  function voz(s, dt) {
    const T = taws(s), sy = typeof speechSynthesis !== 'undefined' ? speechSynthesis : null;
    if (!sy || !(Painel.audio && Painel.audio.ctx)) return; // só depois que o usuário liberar o áudio
    tFala -= dt;
    if (!T.msg) { falado = ''; return; }
    if (T.msg === falado && tFala > 0) return;
    falado = T.msg; tFala = 2.2;
    const u = new SpeechSynthesisUtterance(T.msg.toLowerCase().replace('pull up', ', pull up'));
    u.lang = 'en-US'; u.rate = 1.1; sy.cancel(); sy.speak(u);
  }

  Painel.taws = { P, taws, update, flta, gpws, inibir, testar, corRelevo, voz, novo };
})();
