// Rastro da aeronave: a trajetória realmente voada desde a origem (início do cenário ou último reposicionamento),
// guardada como pontos em s.rastro = [[lat, lon, alt], ...]. Os pontos ficam mais densos nas curvas: um a cada
// 0,5 NM em reta, e também sempre que a trajetória mudou 3° ou mais (a partir de 0,05 NM). Um salto de posição
// (cenário novo, reposicionamento, cenário salvo carregado) recomeça o rastro.
(function () {
  const sim = Painel.sim, db = Painel.navdb;
  const { angDiff } = Painel.util;
  const K = { RETA: 0.5, CURVA_GRAUS: 3, CURVA_MIN: 0.05, SALTO: 5, MAX: 20000 };
  sim.state.rastro = [];
  let trkAnt = null;

  function registrar(s) {
    const R = s.rastro || (s.rastro = []), u = R[R.length - 1];
    const ponto = () => { R.push([+s.lat.toFixed(5), +s.lon.toFixed(5), Math.round(s.altitude)]); trkAnt = s.trk; };
    if (!u) { ponto(); return; }
    const d = db.distRumo(u[0], u[1], s.lat, s.lon).d;
    if (d > K.SALTO) { R.length = 0; ponto(); return; } // salto: nova origem
    if (s.gs < 1) return; // parado: nada a desenhar
    const virou = trkAnt != null && Math.abs(angDiff(trkAnt, s.trk)) >= K.CURVA_GRAUS;
    if (d >= K.RETA || (virou && d >= K.CURVA_MIN)) {
      ponto();
      if (R.length > K.MAX) R.splice(0, R.length - K.MAX);
    }
  }
  function limpar(s) { s.rastro = []; trkAnt = null; }

  Painel.rastro = { K, registrar, limpar };
})();
