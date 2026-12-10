// Mapa do instrutor (SVG): aeroportos e pistas, VOR, NDB, eixos de ILS, rota do FMS, alcance das estações
// sintonizadas e a aeronave. Roda do mouse = zoom; arrastar = mover; modo "reposicionar" = clique coloca a aeronave.
(function () {
  const svg = document.getElementById('mapa');
  if (!svg) return;
  const { el } = Painel.svg;
  const db = Painel.navdb, s = Painel.sim.state, nav = Painel.nav;
  const D2R = Math.PI / 180;

  const V = { lat: s.lat, lon: s.lon, k: 7, seguir: true, reposicionar: false }; // k = pixels por NM
  let W = 800, H = 600;

  // Projeção local (equirretangular centrada na vista): suficiente para a escala de uma região.
  const xy = (lat, lon) => [W / 2 + (lon - V.lon) * 60 * Math.cos(V.lat * D2R) * V.k, H / 2 - (lat - V.lat) * 60 * V.k];
  const latlon = (x, y) => [V.lat - (y - H / 2) / (60 * V.k), V.lon + (x - W / 2) / (60 * Math.cos(V.lat * D2R) * V.k)];

  const fundo = el('g', {}, svg), vivo = el('g', {}, svg);
  const oposta = nome => { const n = +nome.slice(0, 2), l = nome.slice(2); return String((n + 17) % 36 + 1).padStart(2, '0') + ({ L: 'R', R: 'L', C: 'C' }[l] || ''); };
  const t = (p, x, y, s, cls) => { const e = el('text', { x, y, class: cls }, p); e.textContent = s; return e; };

  // Fundo de relevo e mar (grade ETOPO1 da base do Brasil), pintado uma vez numa imagem. A projeção do mapa é
  // equirretangular, então a imagem da grade (lat/lon regulares) encaixa esticada entre os cantos.
  let fundoRelevo = null;
  function imagemRelevo() {
    const B = Painel.navdbBrasil; if (!B || fundoRelevo !== null) return fundoRelevo;
    const G = B.relevo, bin = atob(G.b64), cv = document.createElement('canvas');
    cv.width = G.nlo; cv.height = G.nla;
    const g = cv.getContext('2d'), im = g.createImageData(G.nlo, G.nla);
    for (let i = 0; i < G.nla; i++) for (let j = 0; j < G.nlo; j++) {
      const v = bin.charCodeAt(i * G.nlo + j), p = ((G.nla - 1 - i) * G.nlo + j) * 4; // linha 0 da imagem = norte
      const h = v ? (v - 1) * 25 : -1, f = Math.min(1, Math.max(0, h) / 2500);
      const cor = v ? [38 + 70 * f, 46 + 40 * f, 34 + 14 * f] : [14, 26, 42];
      im.data[p] = cor[0]; im.data[p + 1] = cor[1]; im.data[p + 2] = cor[2]; im.data[p + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    fundoRelevo = { url: cv.toDataURL(), la0: G.la0 - G.passo / 2, lo0: G.lo0 - G.passo / 2, la1: G.la0 + (G.nla - 0.5) * G.passo, lo1: G.lo0 + (G.nlo - 0.5) * G.passo };
    return fundoRelevo;
  }

  function desenharFundo() {
    while (fundo.firstChild) fundo.removeChild(fundo.firstChild);
    const r = svg.getBoundingClientRect(); W = Math.max(100, r.width); H = Math.max(100, r.height);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const rel = imagemRelevo();
    if (rel) {
      const [x0, y0] = xy(rel.la1, rel.lo0), [x1, y1] = xy(rel.la0, rel.lo1);
      el('image', { href: rel.url, x: x0, y: y0, width: x1 - x0, height: y1 - y0, preserveAspectRatio: 'none', opacity: 0.55, style: 'image-rendering:pixelated' }, fundo);
    }
    // Grade de latitude/longitude (30', 2° ou 5°, conforme a escala).
    const g = el('g', { class: 'm-grade' }, fundo);
    const [la0, lo0] = latlon(0, H), [la1, lo1] = latlon(W, 0);
    const passo = V.k >= 3 ? 0.5 : V.k >= 0.8 ? 2 : 5, cas = passo < 1 ? 1 : 0;
    for (let la = Math.ceil(la0 / passo) * passo; la <= la1; la += passo) { const y = xy(la, 0)[1]; el('line', { x1: 0, y1: y, x2: W, y2: y }, g); t(g, 4, y - 3, `${Math.abs(la).toFixed(cas)}°${la < 0 ? 'S' : 'N'}`, 'm-grade-t'); }
    for (let lo = Math.ceil(lo0 / passo) * passo; lo <= lo1; lo += passo) { const x = xy(0, lo)[0]; el('line', { x1: x, y1: 0, x2: x, y2: H }, g); t(g, x + 3, H - 4, `${Math.abs(lo).toFixed(cas)}°W`, 'm-grade-t'); }
    const detalhe = V.k >= 3, rotulos = V.k >= 0.9;
    // Só o que cabe na tela (com margem): a base tem o país inteiro.
    const naTela = (lat, lon) => { const [x, y] = xy(lat, lon); return x > -60 && x < W + 60 && y > -60 && y < H + 60; };
    // Eixos dos ILS (10 NM a partir da cabeceira).
    if (V.k >= 1) db.ils.forEach(x => {
      if (!naTela(x.thr.lat, x.thr.lon)) return;
      const [a, b] = xy(x.thr.lat, x.thr.lon), [c, d] = xy(...db.destino(x.thr.lat, x.thr.lon, x.cursoV + 180, 10));
      el('line', { x1: a, y1: b, x2: c, y2: d, class: 'm-ils' }, fundo);
      if (detalhe) t(fundo, c + 3, d, `${x.id} ${x.freq.toFixed(2)}`, 'm-ils-t');
    });
    // Aeroportos e pistas.
    db.aeroportos.forEach(a => {
      if (!naTela(a.lat, a.lon)) return;
      if (!rotulos) { const [x, y] = xy(a.lat, a.lon); el('circle', { cx: x, cy: y, r: 2.5, class: 'm-apt' }, fundo); return; }
      const feitas = new Set();
      for (const nome in a.pistas) {
        const op = oposta(nome); if (feitas.has(op) || !a.pistas[op]) continue; feitas.add(nome);
        const [x1, y1] = xy(a.pistas[nome][0], a.pistas[nome][1]), [x2, y2] = xy(a.pistas[op][0], a.pistas[op][1]);
        el('line', { x1, y1, x2, y2, class: 'm-pista' }, fundo);
      }
      const [x, y] = xy(a.lat, a.lon);
      el('circle', { cx: x, cy: y, r: 9, class: 'm-apt' }, fundo);
      t(fundo, x + 11, y - 8, a.id, 'm-apt-t');
    });
    // VOR/DME (hexágono) e DME isolado (quadrado).
    [...db.vor, ...db.dmeSo].forEach(v => {
      if (!naTela(v.lat, v.lon)) return;
      const [x, y] = xy(v.lat, v.lon);
      if (!rotulos) { el('rect', { x: x - 2, y: y - 2, width: 4, height: 4, class: 'm-vor' }, fundo); return; }
      if (v.tipo === 'VOR') el('path', { d: `M${x - 7} ${y} L${x - 3.5} ${y - 6} L${x + 3.5} ${y - 6} L${x + 7} ${y} L${x + 3.5} ${y + 6} L${x - 3.5} ${y + 6} Z`, class: 'm-vor' }, fundo);
      else el('rect', { x: x - 4, y: y - 4, width: 8, height: 8, class: 'm-vor' }, fundo);
      t(fundo, x + 9, y + 12, detalhe ? `${v.id} ${v.freq.toFixed(2)}` : v.id, 'm-vor-t');
    });
    // NDB (só com mais zoom, para não poluir).
    if (detalhe) db.ndb.forEach(n => {
      if (!naTela(n.lat, n.lon)) return;
      const [x, y] = xy(n.lat, n.lon);
      el('circle', { cx: x, cy: y, r: 3, class: 'm-ndb' }, fundo);
      if (V.k >= 6) t(fundo, x + 5, y - 4, `${n.id} ${n.khz}`, 'm-ndb-t');
    });
    // Escala.
    const nm = [5, 10, 20, 50, 100, 200, 500].find(n => n * V.k > 80) || 500;
    el('line', { x1: W - 20 - nm * V.k, y1: H - 18, x2: W - 20, y2: H - 18, class: 'm-escala' }, fundo);
    t(fundo, W - 20 - nm * V.k / 2, H - 24, `${nm} NM`, 'm-escala-t');
  }

  function update() {
    if (!svg.getBoundingClientRect().width) return;
    if (V.seguir) {
      const [x, y] = xy(s.lat, s.lon);
      if (x < W * 0.2 || x > W * 0.8 || y < H * 0.2 || y > H * 0.8 || fundo.childNodes.length === 0) { V.lat = s.lat; V.lon = s.lon; desenharFundo(); }
    } else if (!fundo.childNodes.length) desenharFundo();
    while (vivo.firstChild) vivo.removeChild(vivo.firstChild);
    // Células de chuva do tempo (cor pela intensidade do núcleo, como no radar).
    // Só as que aparecem na tela: com o satélite, são centenas no país.
    (s.tempo ? s.tempo.celulas : []).forEach(c => {
      const [x, y] = xy(c.lat, c.lon), rp = c.r * V.k;
      if (x < -rp || x > W + rp || y < -rp || y > H + rp) return;
      const cor = Painel.radar.WX_COL(c.dbz) || '#1fbf3a';
      el('circle', { cx: x, cy: y, r: c.r * V.k, class: 'm-cel', fill: cor, 'fill-opacity': 0.22 }, vivo);
      el('circle', { cx: x, cy: y, r: c.r * V.k * 0.45, class: 'm-cel', fill: cor, 'fill-opacity': 0.35 }, vivo);
      if (V.k >= (s.tempo.celulas.length > 60 ? 5 : 2)) t(vivo, x + c.r * V.k * 0.7, y - c.r * V.k * 0.7, `${c.dbz} dBZ · topo FL${Math.round(c.top / 1000) * 10}`, 'm-cel-t');
    });
    // Tráfego do TCAS: cor da classificação e altitude relativa em centenas de pés.
    (s.tcas ? s.tcas.alvos : []).forEach(a => {
      const [x, y] = xy(a.lat, a.lon), cor = a.cls === 'RA' ? '#ff3030' : a.cls === 'TA' ? '#ffb020' : '#e8e8e8';
      el('path', { d: `M${x} ${y - 6} L${x + 6} ${y} L${x} ${y + 6} L${x - 6} ${y} Z`, fill: cor, stroke: '#000' }, vivo);
      const d = Math.round((a.dAlt || 0) / 100);
      t(vivo, x + 8, y - 6, `${d >= 0 ? '+' : '−'}${String(Math.abs(d)).padStart(2, '0')}`, 'm-cel-t').setAttribute('fill', cor);
    });
    // Alcance (linha de visada) das estações sintonizadas nos NAV 1 e 2.
    [['nav1', 'm-alc1'], ['nav2', 'm-alc2']].forEach(([k, cls]) => {
      const r = s[k]; if (!r || !r.st) return;
      const [x, y] = xy(r.st.lat, r.st.lon), raio = Math.min(r.tipo === 'ILS' ? 25 : r.st.alcance, nav.linhaDeVisada(s.altitude - (r.st.elev || 0))) * V.k;
      el('circle', { cx: x, cy: y, r: raio, class: cls }, vivo);
      el('line', { x1: x, y1: y, ...(([a, b]) => ({ x2: a, y2: b }))(xy(s.lat, s.lon)), class: cls + 'l' }, vivo);
    });
    // Rastro: a trajetória voada desde a origem, em pontos (mais densos nas curvas). Pontos a menos de 3 px do
    // último desenhado são pulados, para não pesar com o mapa afastado.
    const R = s.rastro || [];
    if (R.length) {
      const gr = el('g', { class: 'm-rastro' }, vivo);
      let px = null, py = null;
      R.forEach((p, i) => {
        const [x, y] = xy(p[0], p[1]);
        if (x < -10 || x > W + 10 || y < -10 || y > H + 10) return;
        if (i && px != null && Math.abs(x - px) < 3 && Math.abs(y - py) < 3) return;
        el('circle', { cx: x.toFixed(1), cy: y.toFixed(1), r: i ? 1.7 : 4 }, gr).classList.toggle('m-rastro-o', !i);
        px = x; py = y;
      });
      const [ox, oy] = xy(R[0][0], R[0][1]);
      t(vivo, ox + 7, oy + 13, 'origem', 'm-rastro-t');
    }
    // Rota do FMS. A secundária (rota 2), quando houver, em azul tracejado por baixo.
    const F = s.fms;
    if (F && F.rota2 && (F.rota2.orig || F.rota2.wps.length) && Painel.fms) {
      const r2 = Painel.fms.resolve(F.rota2);
      if (r2.length > 1) el('polyline', { points: r2.map(p => xy(p.lat, p.lon).join(',')).join(' '), class: 'm-rota m-rota2' }, vivo);
    }
    if (F && F.ativo && F.pontos.length > 1) {
      const pts = F.pontos.map(p => xy(p.lat, p.lon));
      // Uma linha por trecho contínuo: descontinuidades (p.disc) e a aproximação perdida (tracejada) ficam separadas.
      let trecho = [];
      const fecha = cls => { if (trecho.length > 1) el('polyline', { points: trecho.map(p => p.join(',')).join(' '), class: cls }, vivo); trecho = []; };
      F.pontos.forEach((p, i) => {
        if (p.disc) fecha('m-rota');
        if (p.proc === 'MA' && F.pontos[i - 1] && F.pontos[i - 1].proc !== 'MA') { fecha('m-rota'); trecho.push(pts[i - 1]); }
        if (Painel.fms.pontosDoArco) Painel.fms.pontosDoArco(F, i).forEach(q => trecho.push(xy(q[0], q[1])));
        trecho.push(pts[i]);
        if (i === F.pontos.length - 1) fecha(p.proc === 'MA' ? 'm-rota m-perdida' : 'm-rota');
      });
      if (F.out && F.out.valid) {
        const de = F.de || F.pontos[F.idx - 1], [a, b] = xy(de.lat, de.lon), [c, d] = pts[F.idx];
        const arco = de === F.pontos[F.idx - 1] && Painel.fms.pontosDoArco ? Painel.fms.pontosDoArco(F, F.idx).map(q => xy(q[0], q[1])) : [];
        el('polyline', { points: [[a, b], ...arco, [c, d]].map(p => p.join(',')).join(' '), class: 'm-rota-ativa', fill: 'none' }, vivo);
      }
      F.pontos.forEach((p, i) => { const [x, y] = pts[i]; if (p.tipo === 'APT') return; t(vivo, x + 8, y - 8, p.id, 'm-rota-t'); });
      // Offset lateral: trajetória paralela tracejada.
      for (const [a, b] of Painel.fmsNav ? Painel.fmsNav.offsetSegmentos(s, F) : []) {
        const [x1, y1] = xy(a[0], a[1]), [x2, y2] = xy(b[0], b[1]);
        el('line', { x1, y1, x2, y2, class: 'm-offset' }, vivo);
      }
      // Topo de subida e topo de descida previstos pelo VNAV.
      const V = Painel.vnav && Painel.vnav.estado(s);
      for (const [q, nome] of V ? [[V.tc, 'T/C'], [V.td, 'T/D']] : []) {
        if (!q || q.lat == null) continue;
        const [qx, qy] = xy(q.lat, q.lon);
        el('circle', { cx: qx, cy: qy, r: 5, class: 'm-vnav' }, vivo);
        t(vivo, qx + 8, qy + 14, nome, 'm-vnav-t');
      }
    }
    // FIX INFO: círculo de distância e radial do fixo de referência.
    const fx = F && F.nav && F.nav.fix;
    if (fx) {
      const [cx, cy] = xy(fx.lat, fx.lon);
      if (fx.dist != null) { const [ex, ey] = xy(...db.destino(fx.lat, fx.lon, 0, fx.dist)); el('circle', { cx, cy, r: Math.hypot(ex - cx, ey - cy), class: 'm-fix' }, vivo); }
      if (fx.radial != null) { const [ex, ey] = xy(...db.destino(fx.lat, fx.lon, fx.radial + fx.decl, 400)); el('line', { x1: cx, y1: cy, x2: ex, y2: ey, class: 'm-fix' }, vivo); }
      t(vivo, cx + 8, cy - 8, fx.id, 'm-vnav-t');
    }
    // Aeronave (gira com a trajetória verdadeira).
    const [x, y] = xy(s.lat, s.lon);
    const g = el('g', { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${s.trk.toFixed(1)})` }, vivo);
    el('path', { d: 'M0 -11 L2 -4 L10 1 L10 3 L2 1 L1.5 7 L5 10 L5 11.5 L0 10.5 L-5 11.5 L-5 10 L-1.5 7 L-2 1 L-10 3 L-10 1 L-2 -4 Z', class: 'm-avi' }, g);
    t(vivo, x + 14, y + 4, `${Math.round(s.altitude / 100) * 100} ft · ${Math.round(s.gs)} kt` +
      (s.windSpd >= 1 ? ` · vento ${String(Math.round(s.windDir) || 360).padStart(3, '0')}/${Math.round(s.windSpd)}` : ''), 'm-avi-t');
    // Onde o FMS "acha" que a aeronave está (fusão de sensores), quando difere da posição verdadeira.
    const fu = s.sens && s.sens.fusao;
    if (fu && fu.erro > 0.05) {
      const [fx, fy] = xy(fu.lat, fu.lon);
      el('line', { x1: x, y1: y, x2: fx, y2: fy, class: 'm-fms-l' }, vivo);
      el('path', { d: `M${fx} ${fy - 7} L${fx + 7} ${fy} L${fx} ${fy + 7} L${fx - 7} ${fy} Z`, class: 'm-fms' }, vivo);
      t(vivo, fx + 10, fy + 14, `FMS (${fu.fonte}) · erro ${fu.erro.toFixed(2).replace('.', ',')} NM`, 'm-rota-t');
    }
  }

  // ---------- Interação ----------
  let arrasto = null;
  svg.addEventListener('wheel', ev => {
    ev.preventDefault();
    const r = svg.getBoundingClientRect(), [la, lo] = latlon(ev.clientX - r.left, ev.clientY - r.top);
    const k2 = Math.min(40, Math.max(0.15, V.k * (ev.deltaY < 0 ? 1.25 : 0.8)));
    // Zoom em torno do ponto sob o mouse.
    V.lat = la - (la - V.lat) * V.k / k2; V.lon = lo - (lo - V.lon) * V.k / k2; V.k = k2;
    desenharFundo(); update();
  }, { passive: false });
  svg.addEventListener('pointerdown', ev => { arrasto = { x: ev.clientX, y: ev.clientY, lat: V.lat, lon: V.lon, moveu: false }; svg.setPointerCapture(ev.pointerId); });
  svg.addEventListener('pointermove', ev => {
    if (!arrasto) return;
    const dx = ev.clientX - arrasto.x, dy = ev.clientY - arrasto.y;
    if (Math.hypot(dx, dy) > 4) arrasto.moveu = true;
    if (!arrasto.moveu) return;
    setSeguir(false);
    V.lat = arrasto.lat + dy / (60 * V.k); V.lon = arrasto.lon - dx / (60 * Math.cos(V.lat * D2R) * V.k);
    desenharFundo(); update();
  });
  svg.addEventListener('pointerup', ev => {
    if (arrasto && !arrasto.moveu && V.reposicionar) {
      const r = svg.getBoundingClientRect(), [la, lo] = latlon(ev.clientX - r.left, ev.clientY - r.top);
      Painel.ui.posicionar(la, lo);
      setReposicionar(false);
    }
    arrasto = null;
  });

  const bSeguir = document.getElementById('m-seguir'), bRepos = document.getElementById('m-repos');
  function setSeguir(on) { V.seguir = on; bSeguir && bSeguir.classList.toggle('on', on); if (on) { V.lat = s.lat; V.lon = s.lon; desenharFundo(); } }
  function setReposicionar(on) { V.reposicionar = on; bRepos && bRepos.classList.toggle('on', on); svg.classList.toggle('repos', on); }
  bSeguir && bSeguir.addEventListener('click', () => setSeguir(!V.seguir));
  bRepos && bRepos.addEventListener('click', () => setReposicionar(!V.reposicionar));
  document.getElementById('m-zoom-mais')?.addEventListener('click', () => { V.k = Math.min(40, V.k * 1.5); desenharFundo(); update(); });
  document.getElementById('m-zoom-menos')?.addEventListener('click', () => { V.k = Math.max(0.15, V.k / 1.5); desenharFundo(); update(); });
  new ResizeObserver(() => { desenharFundo(); update(); }).observe(svg);
  setSeguir(true);

  Painel.mapa = { update, desenharFundo, V };
})();
