// Cenários salvos pelo instrutor: uma "fotografia" do estado da simulação (posição, voo, rádios, FMS, piloto
// automático, sensores, tempo, falhas, tráfego) e dos comandos. Fica no armazenamento local do navegador e pode
// ser exportada/importada como arquivo JSON. capturar/restaurar são puras (testáveis sem página).
(function () {
  const FORMATO = 'painel-cenario', VERSAO = 1, KEY = 'cenarios-salvos', MAX = 20;
  const sim = Painel.sim;
  const clonar = o => JSON.parse(JSON.stringify(o));
  const tipo = v => Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v;

  function capturar(s, c, nome) {
    return { formato: FORMATO, versao: VERSAO, nome: String(nome || 'Cenário').slice(0, 60), data: new Date().toISOString(),
      state: clonar(s), controls: clonar(c) };
  }

  // Copia o estado salvo para dentro do atual sem trocar os objetos de primeiro nível (s.radios, s.fms, s.sens…),
  // que outros módulos podem guardar; o que está dentro deles é substituído por cópias (nunca escreve dentro de
  // objetos compartilhados, como as estações da base de navegação). Só aceita chaves que já existem, com o mesmo
  // tipo; chaves ausentes no arquivo são removidas dos objetos (ex.: falhas que não estavam ativas).
  const aceita = (a, b, nulo) => (b === null ? nulo && a !== undefined : a == null || tipo(a) === tipo(b)) &&
    !(typeof b === 'number' && !isFinite(b));
  const copia = v => v && typeof v === 'object' ? clonar(v) : v;
  function preencher(dest, orig) { // um nível: dest é objeto ou array do estado atual
    if (Array.isArray(dest)) { dest.length = 0; orig.forEach(v => dest.push(copia(v))); return; }
    for (const k of Object.keys(dest)) if (!(k in orig)) delete dest[k];
    for (const [k, b] of Object.entries(orig)) if (!(k in dest) || aceita(dest[k], b, true)) dest[k] = copia(b);
  }
  function copiarEm(dest, orig) {
    for (const [k, b] of Object.entries(orig)) {
      if (!(k in dest) || !aceita(dest[k], b, false)) continue;
      const a = dest[k];
      if (a && typeof a === 'object') preencher(a, b); else dest[k] = b;
    }
  }

  // Confere se o objeto é um cenário salvo válido; devolve a mensagem de erro ou null.
  function validar(o) {
    if (!o || typeof o !== 'object') return 'arquivo vazio ou inválido';
    if (o.formato !== FORMATO) return 'não é um cenário deste simulador';
    if (o.versao > VERSAO) return 'cenário de uma versão mais nova do simulador';
    const st = o.state;
    if (!st || typeof st !== 'object') return 'cenário sem estado';
    for (const k of ['lat', 'lon', 'altitude', 'ias', 'heading'])
      if (typeof st[k] !== 'number' || !isFinite(st[k])) return `valor inválido: ${k}`;
    if (Math.abs(st.lat) > 90 || Math.abs(st.lon) > 180) return 'posição fora do mundo';
    return null;
  }

  function restaurar(s, c, o) {
    const erro = validar(o); if (erro) throw new Error(erro);
    copiarEm(s, o.state);
    if (o.controls && typeof o.controls === 'object') copiarEm(c, o.controls);
    sim.derived();
    return o.nome;
  }

  // ---------- Armazenamento local (pode não existir em file:// ou no modo privado) ----------
  function listar() {
    try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l.filter(x => !validar(x)) : []; }
    catch (e) { return []; }
  }
  function gravar(l) {
    try { localStorage.setItem(KEY, JSON.stringify(l)); return true; } catch (e) { return false; }
  }
  // Guarda (ou substitui, se o nome já existe) e devolve true se conseguiu gravar.
  function guardar(snap) {
    const l = listar().filter(x => x.nome !== snap.nome);
    l.unshift(snap);
    return gravar(l.slice(0, MAX));
  }
  function apagar(nome) { return gravar(listar().filter(x => x.nome !== nome)); }

  Painel.salvos = { FORMATO, VERSAO, MAX, capturar, restaurar, validar, copiarEm, listar, guardar, apagar };
})();
