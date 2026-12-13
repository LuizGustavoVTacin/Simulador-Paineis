<h1 align="center">✈️ Simulador de Painel Analógico</h1>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licen%C3%A7a-MIT-green" alt="Licença MIT"></a>
  <img src="https://img.shields.io/badge/depend%C3%AAncias-zero-brightgreen" alt="Zero dependências">
  <img src="https://img.shields.io/badge/testes-227%20aprovados-brightgreen" alt="227 testes aprovados">
  <img src="https://img.shields.io/badge/JavaScript-puro-f7df1e?logo=javascript&logoColor=black" alt="JavaScript puro">
  <img src="https://img.shields.io/badge/idioma-portugu%C3%AAs-blue" alt="Interface em português">
</p>

<p align="center">
  <b>Um painel de instrumentos de uma aeronave genérica e fictícia, vivo e didático, que roda direto no navegador.</b><br>
  Altitude, velocidade, atitude, motores, rádios e sensores reagem uns aos outros de forma coerente —<br>
  e cada instrumento explica o que mede, como funciona e o que acontece quando falha.
</p>

<p align="center">
  <img src="docs/img/cabine-analogica.jpg" alt="Cabine analógica em cruzeiro a 25.000 ft com o piloto automático em HDG e ALT" width="900">
</p>

<p align="center">
  <b>HTML + CSS + JavaScript puro</b> · zero dependências · sem build · abre com dois cliques no <code>index.html</code><br>
  Interface em português · 227 testes automatizados · base de navegação real do Brasil
</p>

> [!WARNING]
> Conteúdo **didático e simplificado**. A aeronave, os limites e os números são fictícios. **Não use para navegação
> ou operação reais** — consulte sempre as publicações vigentes do DECEA ([AISWEB](https://aisweb.decea.mil.br)).

---

## Sumário

- [Como usar](#como-usar)
- [Duas cabines, a mesma simulação](#cabines)
- [O que o simulador faz](#capacidades)
- [Tour pelas abas](#abas)
- [Aprender: tutorial e modo educativo](#aprender)
- [Painel do instrutor](#instrutor)
- [Comandos de teclado](#teclado)
- [Acessibilidade](#acessibilidade)
- [Arquitetura](#arquitetura)
- [Testes](#testes)
- [Fontes](#fontes)
- [Contribuindo](#contribuindo)
- [Licença](#licenca)

---

<a id="como-usar"></a>

## 🚀 Como usar

1. Baixe o repositório (**Code → Download ZIP**) ou clone:
   ```bash
   git clone https://github.com/LuizGustavoVTacin/Simulador-Paineis.git
   ```
2. Abra o arquivo **`index.html`** no navegador (Chrome, Edge ou Firefox atuais). Não precisa instalar nada nem
   rodar servidor.
3. Escolha um cenário na aba **Instrutor** (ex.: *Aproximação ILS 10L em Guarulhos*) e voe pelo teclado ou deixe o
   piloto automático trabalhar.

> [!TIP]
> Passe o mouse sobre qualquer instrumento ou controle: a barra inferior explica o que ele faz. Para ir mais fundo,
> ligue o **Modo educativo avançado** no cabeçalho.

---

<a id="cabines"></a>

## 🛩️ Duas cabines, a mesma simulação

O botão **Cabine** no cabeçalho alterna entre o painel clássico de ponteiros e uma cabine de telas. As duas leem o
mesmo estado: dá para mudar o curso, o rumo ou o radar numa e ver o resultado na outra.

<table>
  <tr>
    <td width="50%"><img src="docs/img/cabine-analogica.jpg" alt="Cabine analógica"></td>
    <td width="50%"><img src="docs/img/cabine-glass.jpg" alt="Cabine glass com PFD, ND com radar e tráfego, e EICAS"></td>
  </tr>
  <tr>
    <td align="center"><b>Analógica</b> — o "T" básico, instrumentos de reserva independentes, RMI, HSI, rádio-altímetro e relógio UTC</td>
    <td align="center"><b>Glass</b> — PFD com fitas e FMA, ND com rota, radar e TCAS, EICAS com mensagens de alerta e reserva integrada</td>
  </tr>
</table>

---

<a id="capacidades"></a>

## 🧭 O que o simulador faz

<table>
  <tr>
    <td width="50%" valign="top">

**Modelo de voo**
- Física em passos fixos de 1/60 s (mesmo resultado em qualquer monitor)
- Atmosfera padrão com desvio de temperatura, TAS, Mach e velocidade do som
- Estol, sobrevelocidade (Vmo/Mmo), trem, flaps, combustível por tanque
- Dois motores turbofan: N1, N2, EGT, fluxo, óleo, vibração, partida/corte

**Navegação**
- Base real do Brasil inteiro: cerca de 320 aeroportos com pistas, 80 VOR e 240 NDB (OurAirports); terminais de São Paulo e Rio com ILS e marcadores conferidos no AISWEB; ILS das capitais (AISWEB)
- Receptores VOR, ILS (localizador + rampa), DME, ADF e marcadores calculados pela geometria
- Identificação em **código Morse** com áudio real (Web Audio)
- Declinação magnética pelo modelo magnético mundial (WMM2025) e relevo ETOPO1 (NOAA) de todo o país
- Tempo real opcional: METAR e células de chuva estimadas pelo satélite GOES-19 (`python ferramentas/baixar-tempo.py`) — as células andam com o vento e se dissipam
- Voo guiado (botão GUIADO ou tecla M): você escolhe rumo, altitude e velocidade, ou um aeroporto para pousar; o piloto automático decola, voa, intercepta a final (ILS ou rampa de 3°), arredonda, pousa e freia

**FMS**
- Inicialização: ciclos AIRAC, posição do IRS, PERF INIT (peso, reservas, cost index, nível), V1/VR/V2 e VREF
- Rota com aerovias e fixos do DECEA, SID/STAR/aproximações de Guarulhos, Congonhas, Galeão, Santos Dumont e
  Brasília (transcritas das cartas do AISWEB), descontinuidades, espera com as três entradas, aproximação perdida,
  rotas da companhia e rota secundária
- Navegação vertical (**VNAV**): T/C e T/D, restrições de altitude e velocidade, ventos de descida, RTA
- Sensores (inibir, atualizar posição, RNP do piloto), sintonia automática, FIX INFO, offset lateral,
  combustível calculado × totalizador, alternado e mais próximos, motor inoperante
- Dois CDUs, FMS duplo com troca de fonte e modo independente, datalink conceitual (rota e ventos), correção de temperatura fria
- V1 limitada pelo comprimento da pista, vento medido nas previsões, RTA também na subida e na descida, pernas em arco (RF)
- Arremetida manual (botão TOGA) com a aproximação perdida do FMS

**Comunicações por dados**
- **CPDLC**: logon no centro, autorizações em texto padronizado com WILCO/UNABLE/STANDBY, carga direta no FMS e
  pedidos do piloto (nível, direto, desvio do tempo)
- **ADS-C** (relatórios automáticos de posição), enlace por VHF perto de terra e por satélite no oceano, chamada
  SELCAL quando não há enlace

**Piloto automático**
- Modos laterais ROL, HDG, NAV, LNAV, LOC, BC · verticais PIT, ALT, VS, IAS, GS, VNAV
- Modos **armados** (brancos) e **capturados** (verdes), diretor de voo, amortecedor de guinada, autoacelerador

  </td>
    <td width="50%" valign="top">

**Sensores e falhas**
- GPS com constelação e RAIM, IRS com alinhamento e deriva, AHRS 1/2, ADC 1/2, DME/DME, VOR/DME, TACAN
- Fusão de sensores com **ANP × RNP** (prioridade GPS → DME/DME → VOR/DME) e alerta *UNABLE RNP*
- Seletores de fonte ADC/AHRS/FMS com comparadores (IAS, ALT, HDG DIFERENTE)
- 44 falhas: sensores, **pitot e estática obstruídos**, motores e fogo, sistema elétrico, disjuntores e
  barramentos de dados

**Sistemas e diagnóstico**
- Sistema elétrico: geradores, barras CA/CC/essencial, bateria e um disjuntor por componente
- Barramentos de dados conceituais (quem manda dados para quem)
- **TAWS** (terreno à frente e modos do GPWS) e **lista de verificação eletrônica** ligada a 46 mensagens do CAS
- Aba **Manutenção**: disjuntores, testes e troca de componentes, registro de falhas e **7 casos de diagnóstico
  com nota**

**Tempo e radar**
- Vento em camadas, temperatura, células de chuva, litoral
- Radar meteorológico com **tilt**, ganho, atenuação e vista lateral do feixe

**Vigilância e alertas**
- Transponder interativo (código, STBY/ALT/TA/TA-RA, IDENT)
- Tráfego simulado e **TCAS** com alertas de tráfego (TA) e de resolução (RA)
- CAS com prioridade vermelho → âmbar → branco, luzes mestres, procedimento de fogo com extintores

**Rádios**
- VHF COM/NAV, ADF, HF, SATCOM, enlace de dados e painel de áudio

  </td>
  </tr>
</table>

---

<a id="abas"></a>

## 🗂️ Tour pelas abas

### Painel principal — TCAS em ação

Um tráfego vem de frente, 300 ft acima: primeiro o **alerta de tráfego** (TA), depois a **ordem de resolução**
"DESÇA" no PFD, com a faixa verde/vermelha na fita de razão vertical e a mensagem no EICAS.

<p align="center"><img src="docs/img/tcas-ra.jpg" alt="PFD mostrando a ordem DESÇA do TCAS e o intruso vermelho no ND" width="900"></p>

### Motores e sistemas

Mostradores de N1, EGT, N2 e fluxo dos dois motores, óleo, vibração, combustível por tanque, flaps, painel de
lâmpadas de alerta, trem de pouso e o **painel de fogo** (corte de combustível, punho e descarga do extintor).

<p align="center"><img src="docs/img/motores.jpg" alt="Aba Motores e sistemas" width="900"></p>

### Pedestal

CDU do FMS com teclado (também aceita o teclado físico), rádios com frequência ativa e de espera, transponder,
HF, SATCOM, enlace de dados e o painel de áudio — ligue a escuta do NAV 1 para ouvir a identificação Morse.

<p align="center"><img src="docs/img/pedestal.jpg" alt="Aba Pedestal com CDU, rádios e painel de áudio" width="900"></p>

### Radar e sensores

O radar meteorológico enxerga o tempo definido pelo instrutor a partir da posição real da aeronave, com uma vista
lateral que mostra o feixe e a isoterma de 0 °C. Ao lado, cada sensor de navegação com seus números ao vivo e a
fusão do FMS (clique em GPS, DME/DME ou VOR/DME para inibir a fonte).

<p align="center"><img src="docs/img/radar-sensores.jpg" alt="Aba Radar e sensores" width="900"></p>

### Manutenção

Onde se investiga uma pane: o painel de disjuntores por barra, a tabela de componentes (energia, teste interno e
troca), as fontes e barras, as ligações de dados (teste e reparo) e o registro de falhas com hora. No topo, os
**casos de diagnóstico**: o avião vai para o solo com uma pane escondida e um relato da tripulação; o aluno
investiga, conserta e aponta a causa raiz, e recebe uma nota (troca de peça boa e causa errada descontam).

---

<a id="aprender"></a>

## 🎓 Aprender: tutorial e modo educativo

<table>
  <tr>
    <td width="50%"><img src="docs/img/tutorial.jpg" alt="Janela do tutorial guiando uma aproximação acoplada"></td>
    <td width="50%"><img src="docs/img/modo-educativo.jpg" alt="Modo educativo com a ficha do HSI e valores ao vivo"></td>
  </tr>
  <tr>
    <td valign="top">

**Tutorial** — 19 atividades guiadas. Cada passo destaca o controle certo e **só avança quando você faz a ação**: a
simulação confere o resultado no estado, não um clique na tela.

1. Sintonizando a primeira frequência VHF
2. Criando o primeiro plano de voo
3. Preparação da aviônica na cabine fria
4. Inicializando o FMS antes do voo
5. Saída, chegada e descontinuidade no FMS
6. Descida com VNAV: T/D, vento e altitude do painel
7. Vazamento de combustível e desvio pelo FMS
8. Alerta de terreno (TAWS): manobra de escape
9. Pitot congelado: comparador e troca do ADC
10. Fogo no motor com a lista eletrônica
11. Pane de um FMS: CDU 2 e troca da fonte
12. CPDLC no oceano: logon, autorização e pedido de direto
13. Ajustando o altímetro (QNH)
14. Ligando o transponder e inserindo o código
15. Sintonizando e identificando um ILS (Morse)
16. Alinhando o sistema inercial
17. Usando o tilt do radar meteorológico
18. Armando uma aproximação no piloto automático
19. Lendo o PFD da cabine glass

  </td>
    <td valign="top">

**Modo educativo avançado** — uma barra lateral com **65 fichas** técnicas ligadas aos elementos do painel:

- 📡 **Sinais, frequências e números** de cada sistema
- 🔁 O que ele **envia** e **recebe**
- ⚙️ A **física** por trás do funcionamento
- 📜 **História** e **limitações**
- 🟢 Quadro **"Agora no simulador"** com valores ao vivo (53 fichas)
- 📚 **Fontes públicas e gratuitas** (FAA, DECEA, OACI)

Clique num instrumento para fixar a ficha; navegue pelos conceitos relacionados.

  </td>
  </tr>
</table>

---

<a id="instrutor"></a>

## 🧑‍✈️ Painel do instrutor

<p align="center"><img src="docs/img/instrutor.jpg" alt="Aba Instrutor com mapa, cenários e cenários salvos" width="900"></p>

- **Mapa** com a aeronave, rota, estações, células de chuva e tráfego; clique para reposicionar. O botão **Mapa ao
  lado**, no cabeçalho, leva o mapa para uma coluna ao lado dos painéis, em qualquer aba
- **Montar cenário**: qualquer aeroporto da base, pista e situação (solo, saída, final, cruzeiro)
- **Controle (CPDLC)**: o instrutor faz o papel do controlador e vê se a instrução foi cumprida
- **Cenários prontos** (16, em grupos): no solo, cabine fria, pronto para decolar com o FMS carregado, subida,
  cruzeiros, pouco antes do T/D, espera, combustível curto, cruzeiro oceânico, motor inoperante, ILS, RNP e curta final
- **Cenários salvos**: guarde a situação inteira (voo, rádios, FMS, piloto automático, sensores, tempo, falhas e
  tráfego) no navegador, ou **exporte/importe um arquivo `.json`** para repetir o exercício em outro computador
- **Posicionar por estação** (radial e distância de um VOR/NDB)
- **Sessão**: pausa e tempo acelerado (×0,5 a ×4), compensação automática
- **Ambiente e tempo**: QNH real, situações de tempo (calmo, bom tempo, trovoadas, frente fria), clima por região
  e tempo real pelo METAR
- **Carga e combustível**: ZFW real, abastecimento e a folha de carga para o aluno
- **Tráfego**: nenhum, normal ou em conflito (para treinar o TCAS)
- **Falhas** em grupos: navegação, atitude e dados do ar, motores, elétrica, barramentos de dados (ocultas durante
  um caso de diagnóstico)

---

<a id="teclado"></a>

## ⌨️ Comandos de teclado

| Tecla | Ação | | Tecla | Ação |
|---|---|---|---|---|
| <kbd>↑</kbd> <kbd>↓</kbd> | Arfagem (nariz para baixo/cima) | | <kbd>F</kbd> / <kbd>Shift</kbd>+<kbd>F</kbd> | Flaps (baixa/recolhe) |
| <kbd>←</kbd> <kbd>→</kbd> | Rolagem | | <kbd>G</kbd> | Trem de pouso |
| <kbd>Z</kbd> <kbd>X</kbd> | Leme | | <kbd>B</kbd> (segurar) | Freios |
| <kbd>Page Up</kbd> / <kbd>+</kbd> | Mais potência | | <kbd>T</kbd> | Compensar |
| <kbd>Page Down</kbd> / <kbd>−</kbd> | Menos potência | | <kbd>A</kbd> | Liga/desliga o piloto automático |
| <kbd>Shift</kbd> (segurar) | Comandos mais fortes | | <kbd>P</kbd> | Pausa |

Nos botões giratórios: clique à **direita** para aumentar e à **esquerda** para diminuir, ou use a **roda do
mouse** (<kbd>Shift</kbd> = passo maior).

---

<a id="acessibilidade"></a>

## ♿ Acessibilidade

- Todos os controles do painel recebem foco pelo <kbd>Tab</kbd> e têm nome para leitores de tela
- Com o foco num controle: <kbd>Enter</kbd>/<kbd>Espaço</kbd> clicam, as **setas giram**, <kbd>Esc</kbd> devolve o foco
- Abas com papéis ARIA (`tablist`/`tab`/`tabpanel`) e contorno de foco sempre visível
- Com **"reduzir movimento"** ativado no sistema, nada pisca nem pulsa
- A tela se ajusta sozinha: nenhuma aba gera barra de rolagem, de 1280 a 2560 px de largura

---

<a id="arquitetura"></a>

## 🏗️ Arquitetura

Tudo gira em torno de um único estado (`Painel.sim.state`). A física avança em passos fixos; os instrumentos
**apenas leem** o estado e se redesenham em SVG.

```mermaid
flowchart LR
    T[Teclado e controles] --> UI[controls.js]
    UI --> FMS[fms.js] --> NAV[nav.js] --> AP[ap.js] --> SIM[sim.js]
    SIM --> SENS[sensores.js] --> TRAF[trafego.js]
    TEMPO[tempo.js] -. vento, chuva .-> SIM
    DB[navdb.js] -. estações .-> NAV
    SENS --> ST[(state)]
    TRAF --> ST
    ST --> G[gauges.js · glass.js · paineis.js]
    ST --> R[radar.js · mapa.js · cdu.js]
    ST --> E[educativo.js · tutorial.js]
```

<details>
<summary><b>Módulos</b> (clique para ver)</summary>

| Arquivo | Responsabilidade |
|---|---|
| `js/sim.js` | Estado da aeronave e modelo de voo simplificado |
| `js/navdb.js` | Base de navegação, relevo e declinação magnética |
| `js/nav.js` | Receptores VOR/ILS/DME/ADF e marcadores |
| `js/navdb-brasil.js` · `js/navdb-rotas.js` | Bases geradas pelos scripts de `ferramentas/` (não editar à mão) |
| `js/procedimentos.js` | SID, STAR e aproximações transcritas das cartas; rotas da companhia |
| `js/fms.js` | Plano de voo, MOD/EXEC, direto-para, aerovias, procedimentos, espera, offset |
| `js/fms-perf.js` | Inicialização, desempenho e mensagens do FMS |
| `js/vnav.js` | Navegação vertical: perfil, T/C e T/D, restrições, RTA |
| `js/fms-nav.js` | Sensores do FMS, sintonia automática, FIX INFO, combustível, alternado |
| `js/fms-sis.js` | FMS duplo, datalink conceitual, correção de temperatura fria |
| `js/ap.js` | Diretor de voo, piloto automático e autoacelerador |
| `js/guiado.js` · `js/rastro.js` | Voo guiado (decolagem ao pouso) e rastro da trajetória |
| `js/tempo.js` | Vento em camadas, ISA, células de chuva, litoral |
| `js/sensores.js` | GPS, IRS, AHRS, DME/DME, VOR/DME, TACAN, fusão e falhas |
| `js/trafego.js` | Tráfego simulado e TCAS |
| `js/alertas.js` · `js/ecl.js` | Mensagens do CAS e lista de verificação eletrônica |
| `js/taws.js` | Alerta de terreno e modos do GPWS |
| `js/cpdlc.js` | CPDLC, ADS-C, enlace de dados e SELCAL |
| `js/energia.js` · `js/dados.js` | Sistema elétrico e barramentos de dados |
| `js/manutencao.js` · `js/casos.js` | Aba Manutenção e casos de diagnóstico com nota |
| `js/salvos.js` | Cenários salvos e arquivos `.json` |
| `js/gauges.js` | Instrumentos analógicos em SVG |
| `js/glass.js` | PFD, ND, EICAS, sinóticos e reserva integrada |
| `js/radar.js` · `js/mapa.js` | Radar meteorológico e mapa do instrutor |
| `js/cdu.js` · `js/radios.js` · `js/audio.js` | CDU, rádios do pedestal, Morse |
| `js/educativo.js` · `js/conteudo-educativo.js` | Modo educativo e fichas |
| `js/tutorial.js` · `js/atividades.js` | Motor e atividades do tutorial |
| `js/acessibilidade.js` | Teclado e leitores de tela |
| `js/main.js` | Abas, encaixe na tela e laço de animação |

</details>

**Princípios do projeto**

- **Zero dependências e 100% gratuito**: nenhuma biblioteca, fonte, imagem ou serviço externo
- **Scripts clássicos** (sem ES modules) para funcionar abrindo o arquivo direto (`file://`)
- **Aeronave genérica e fictícia**: nenhum nome, layout, cor ou número de fabricante real

---

<a id="testes"></a>

## 🧪 Testes

São 227 testes sem dependências, cobrindo modelo de voo, navegação, FMS (rota, procedimentos, VNAV, combustível,
FMS duplo), piloto automático, sensores, TCAS, TAWS, alertas e lista eletrônica, sistema elétrico, barramentos,
manutenção, casos de diagnóstico, cenários salvos e o percurso completo das atividades do tutorial.

```bash
node testes/rodar-node.js
```

Ou abra `testes.html` no navegador.

---

<a id="fontes"></a>

## 📚 Fontes

Conteúdo técnico baseado em publicações **públicas e gratuitas**:

- FAA — *Pilot's Handbook of Aeronautical Knowledge*, *Instrument Flying Handbook*, *Advanced Avionics Handbook*,
  *Aeronautical Information Manual (AIM)*, *Introduction to TCAS II*
- DECEA — [AISWEB](https://aisweb.decea.mil.br) e AIP Brasil
- DECEA — fixos e aerovias pelo serviço WFS público do GeoAISWEB
- [OurAirports](https://ourairports.com/data/) (domínio público) — aeroportos, pistas e auxílios
- NOAA — relevo ETOPO1, modelo magnético mundial (WMM2025), METAR do Aviation Weather Center e satélite GOES-19
- OACI — Manuais PBN (Doc 9613) e GOLD (Doc 10037), como referência

A base de navegação é **simplificada** e pode estar desatualizada; as fontes estão no cabeçalho de `js/navdb.js` e de cada
script em `ferramentas/`.

---

<a id="contribuindo"></a>

## 🤝 Contribuindo

Sugestões e correções são bem-vindas pelas *issues* e *pull requests*. Antes de enviar:

- Rode `node testes/rodar-node.js` e confira que todos os testes passam
- Mantenha o projeto **sem dependências** e com scripts clássicos (abrindo por `file://`)
- Use apenas fontes **públicas e gratuitas** e cite-as no código ou na ficha educativa
- A aeronave continua **genérica e fictícia**: nada de nomes, layouts, cores ou números de fabricantes reais
- Arquivos gerados (`js/navdb-brasil.js`, `js/navdb-rotas.js`, `js/tempo-real.js`) são refeitos pelos scripts de
  `ferramentas/`, não à mão

---

<a id="licenca"></a>

## ⚖️ Licença

Distribuído sob a **licença MIT** — veja o arquivo [`LICENSE`](LICENSE). Você pode usar, copiar, modificar e
redistribuir o código livremente, inclusive em projetos comerciais, desde que mantenha o aviso de copyright.

Os dados de terceiros mantêm as suas próprias condições: OurAirports é de domínio público, e as informações do
DECEA/AISWEB e das publicações da FAA e da OACI pertencem aos seus órgãos (aqui usadas apenas como referência).

