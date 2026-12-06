// Executor de testes mínimo, sem dependências. Funciona no navegador (testes.html) e no Node (testes/rodar-node.js).
(function () {
  const lista = [];
  function teste(nome, fn) { lista.push({ nome, fn }); }

  function falha(msg) { throw new Error(msg); }
  const verifica = {
    ok: (cond, msg) => { if (!cond) falha(msg || 'condição falsa'); },
    igual: (a, b, msg) => { if (a !== b) falha(`${msg || 'valores diferentes'}: obtido ${a}, esperado ${b}`); },
    perto: (a, b, tol, msg) => { if (!(Math.abs(a - b) <= tol)) falha(`${msg || 'fora da tolerância'}: obtido ${+a.toFixed(3)}, esperado ${b} ± ${tol}`); },
    menor: (a, b, msg) => { if (!(a < b)) falha(`${msg || 'deveria ser menor'}: ${+a.toFixed(3)} não é < ${+b.toFixed(3)}`); },
    maior: (a, b, msg) => { if (!(a > b)) falha(`${msg || 'deveria ser maior'}: ${+a.toFixed(3)} não é > ${+b.toFixed(3)}`); },
  };

  function rodar() {
    const res = lista.map(({ nome, fn }) => {
      try { fn(verifica); return { nome, ok: true }; } catch (e) { return { nome, ok: false, erro: e.message }; }
    });
    return { res, aprovados: res.filter(r => r.ok).length, total: res.length };
  }

  (typeof window !== 'undefined' ? window : globalThis).MiniTeste = { teste, rodar };
})();
