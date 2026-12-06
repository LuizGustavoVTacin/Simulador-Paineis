// Utilitários SVG e matemáticos compartilhados.
window.Painel = window.Painel || {};

(function () {
  const NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }

  // Ângulo em graus: 0 = 12 horas, positivo no sentido horário.
  function polar(cx, cy, r, deg) {
    const a = (deg - 90) * Math.PI / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  }

  function arcPath(cx, cy, r, a0, a1) {
    if (a1 < a0) [a0, a1] = [a1, a0];
    const [x0, y0] = polar(cx, cy, r, a0);
    const [x1, y1] = polar(cx, cy, r, a1);
    const large = a1 - a0 > 180 ? 1 : 0;
    return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  }

  // Interpolação linear por partes: pts = [[valor, ângulo], ...] em ordem crescente de valor.
  function interp(pts, v) {
    if (v <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      if (v <= pts[i][0]) {
        const [v0, a0] = pts[i - 1];
        const [v1, a1] = pts[i];
        return a0 + (a1 - a0) * (v - v0) / (v1 - v0);
      }
    }
    return pts[pts.length - 1][1];
  }

  function range(a, b, step) {
    const out = [];
    for (let v = a; v <= b + 1e-9; v += step) out.push(+v.toFixed(6));
    return out;
  }

  function text(parent, x, y, str, size, cls) {
    const t = el('text', {
      x: +x.toFixed(2), y: +y.toFixed(2), 'font-size': size, class: cls || 'lbl',
      'text-anchor': 'middle', 'dominant-baseline': 'central',
    }, parent);
    t.textContent = str;
    return t;
  }

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mod = (v, m) => ((v % m) + m) % m;
  // Diferença angular mais curta (-180..180).
  const angDiff = (from, to) => mod(to - from + 180, 360) - 180;
  // Filtro de 1ª ordem com constante "k" (1/s).
  const smooth = (cur, target, dt, k) =>
    cur === undefined ? target : cur + (target - cur) * Math.min(1, dt * k);

  Painel.svg = { el, polar, arcPath, interp, range, text };
  Painel.util = { clamp, mod, angDiff, smooth };
})();
