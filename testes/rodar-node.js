// Roda os testes no terminal: node testes/rodar-node.js (opcional; testes.html faz o mesmo no navegador).
// Carrega os mesmos scripts clássicos do navegador, na mesma ordem.
const fs = require('fs'), path = require('path'), vm = require('vm');
globalThis.window = globalThis;
const raiz = path.join(__dirname, '..');
for (const f of ['js/svg.js', 'js/sim.js', 'js/energia.js', 'js/dados.js', 'testes/mini-teste.js', 'testes/testes-sim.js',
  'js/navdb-brasil.js', 'js/navdb-rotas.js', 'js/navdb.js', 'js/nav.js', 'js/procedimentos.js', 'js/fms.js', 'js/fms-perf.js', 'js/vnav.js', 'js/fms-nav.js', 'js/fms-sis.js', 'js/taws.js', 'testes/testes-nav.js', 'testes/testes-brasil.js', 'js/cenarios.js', 'js/tempo-real.js', 'js/tempo.js', 'js/sensores.js', 'js/ap.js', 'js/guiado.js', 'js/rastro.js', 'testes/testes-ap.js', 'testes/testes-guiado.js', 'testes/testes-fms-perf.js', 'testes/testes-fms-rota.js', 'testes/testes-vnav.js', 'testes/testes-fms-nav.js', 'testes/testes-fms-sis.js', 'testes/testes-taws.js', 'js/cpdlc.js', 'testes/testes-cenarios.js', 'testes/testes-cpdlc.js',
  'js/radar.js', 'testes/testes-sensores.js', 'js/trafego.js', 'js/alertas.js', 'js/ecl.js', 'js/manutencao.js', 'js/casos.js', 'testes/testes-glass.js', 'js/salvos.js', 'testes/testes-salvos.js', 'testes/testes-fontes.js', 'testes/testes-ecl.js', 'testes/testes-eletrica.js', 'testes/testes-dados.js', 'testes/testes-manut.js', 'testes/testes-casos.js',
  'js/conteudo-educativo.js', 'js/educativo.js', 'js/atividades.js', 'testes/testes-educativo.js']) {
  vm.runInThisContext(fs.readFileSync(path.join(raiz, f), 'utf8'), { filename: f });
}
const { res, aprovados, total } = MiniTeste.rodar();
for (const r of res) console.log(`${r.ok ? '✓' : '✗'} ${r.nome}${r.ok ? '' : '\n    ' + r.erro}`);
console.log(`\n${aprovados}/${total} aprovados`);
process.exitCode = aprovados === total ? 0 : 1;
