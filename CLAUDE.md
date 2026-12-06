# Simulador de Painel Analógico

Simulação de um painel de instrumentos **analógicos** de aeronave genérica. Mudanças de
altitude, velocidade, atitude, motor etc. devem refletir de forma coerente nos instrumentos.

## Regras indiscutíveis do projeto

1. **Nada que remeta à Embraer.** Proibido usar nomes, marcas, logotipos, modelos de aeronave
   (ex.: famílias E-Jet, Phenom, Praetor, Legacy, Lineage, KC-390, Super Tucano etc.), layouts de
   painel, cores corporativas, limites/números de performance ou documentação de aeronaves Embraer.
   A aeronave é genérica e fictícia. Na dúvida, não usar.
2. **Ferramentas 100% livres de custo.** Nenhuma biblioteca, serviço, fonte, imagem ou ferramenta
   paga, com trial ou com licença restritiva. Preferir zero dependências.

## Diretrizes de conteúdo

- **Evitar aplicações/produtos específicos de fabricantes** (ex.: serviços comerciais de meteorologia
  por satélite ou plataformas de conectividade de uma marca). Explicar o conceito de forma genérica.
  Quando for inevitável citar algo real (ex.: redes de satélite Inmarsat/Iridium, padrões como FANS 1/A),
  apresentar como sistema/rede, não como produto. (A regra 1, sobre a Embraer, segue absoluta.)
- Conteúdo educativo deve citar fontes públicas e gratuitas (FAA AIM/handbooks, DECEA/AISWEB etc.).

## Stack

- HTML + CSS + JavaScript puro (sem build, sem dependências). Instrumentos desenhados em SVG.
- Abrir `index.html` direto no navegador (scripts clássicos, sem ES modules, para funcionar via `file://`).

## Estrutura

- `index.html` – o simulador (casca com as abas; cada fase do `PLANO.md` preenche uma parte).
- `css/painel.css` – estilos do painel (extraídos do protótipo).
- `js/svg.js` – utilitários SVG e matemáticos (`Painel.svg`, `Painel.util`).
- `js/sim.js` – estado da aeronave, comandos e modelo de voo simplificado (`Painel.sim`).
- `js/gauges.js` – instrumentos; cada um expõe `update(state, dt)` e lê apenas `state`.
- `js/paineis.js` – painéis que não são mostradores: janelas do piloto automático, lâmpadas e alertas, trem, quadro do instrutor (`Painel.paineis`).
- `js/controls.js` – botões de ajuste (`data-knob`), teclado, barra de comandos e instrutor (`Painel.ui`).
- `js/main.js` – abas, medidas da tela e laço de animação (física em passos fixos de 1/60 s; `Painel.loop`).
- `testes.html` + `testes/` – testes sem dependências (também `node testes/rodar-node.js`). Rodar após mudar o modelo.
- `prototipo/` – protótipo estático: referência visual e de conteúdo, congelado. Não é carregado pelo app.
- `PLANO.md` – fases de execução e estado de cada uma.

## Convenções

- Interface e textos em português.
- Unidades: velocidade em nós (kt), altitude em pés, razão vertical em pés/min, QNH em hPa,
  combustível em kg, temperaturas em °C.
- Ângulos SVG: 0° = 12 horas, sentido horário positivo (`Painel.svg.polar`).
