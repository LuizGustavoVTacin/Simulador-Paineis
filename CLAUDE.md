# Simulador de Painel Analógico

Simulação de um painel de instrumentos **analógicos** de aeronave genérica. Mudanças de
altitude, velocidade, atitude, motor etc. devem refletir de forma coerente nos instrumentos.

## Regras indiscutíveis do projeto

1. **Nada que remeta à Embraer.** Proibido usar nomes, marcas, logotipos, modelos de aeronave
   (ex.: famílias E-Jet, Phenom, Praetor, Legacy, Lineage, KC-390, Super Tucano etc.), layouts de
   painel, cores corporativas, limites/números de performance ou documentação de aeronaves Embraer.
   A aeronave é genérica e fictícia. Na dúvida, não usar.
   A regra vale para os **produtos** da Embraer (aeronaves, instrumentos, layout e posição dos itens na cabine,
   documentação). Infraestrutura pública fica liberada: aeroportos (inclusive SBSJ, SBGP, SDBK), pistas, VOR/DME,
   NDB e demais auxílios entram na base pelo nome da localidade, sem marca.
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
- `js/energia.js` – sistema elétrico: geradores, barras CA/CC/essencial, bateria, chaves e disjuntores; `alimentado(s, id)` diz se cada componente (LRU) tem energia (`Painel.energia`, em `state.energia` e `state.elet`).
- `js/dados.js` – barramentos de dados conceituais (quem manda dados para quem); falha `bus<ID>` interrompe uma ligação (`Painel.dados`).
- `js/manutencao.js` – aba Manutenção: disjuntores, teste/troca de componentes, teste/reparo de ligações e registro de falhas (`Painel.manut`, em `state.manut`).
- `js/casos.js` – casos de diagnóstico com avaliação: pane escondida, relato da tripulação, entrega com a causa raiz e nota (`Painel.casos`, em `state.caso`).
- `js/navdb.js` – base de navegação do Brasil (aeroportos, pistas, ILS, VOR, DME, NDB, marcadores), relevo, mar e variação magnética (`Painel.navdb`). Terminais SP/RJ montadas à mão (AISWEB) têm prioridade; ILS das capitais (AISWEB) sobre as pistas da base gerada; o resto vem de `js/navdb-brasil.js`; fixos e aerovias de `js/navdb-rotas.js` (`trechoAerovia`). Fontes no cabeçalho; não usar para navegação real.
- `js/navdb-brasil.js` – GERADO por `ferramentas/gerar-navdb.py` (OurAirports, relevo ETOPO1 em grade de 0,1°, declinação WMM2025 em grade de 1°; `ferramentas/wmm.py`). Não editar à mão: regerar.
- `js/navdb-rotas.js` – GERADO por `ferramentas/baixar-rotas.py` (fixos e aerovias superiores/inferiores do WFS público do DECEA, GeoAISWEB). Não editar à mão: regerar.
- `js/procedimentos.js` – SID, STAR e aproximações (com perdida e esperas publicadas) transcritas à mão das cartas do AISWEB, com carta e emenda em cada uma (`Painel.PROCEDIMENTOS`), e as rotas da companhia fictícia (`Painel.ROTAS_CIA`). Restrições conferidas na carta ampliada (recorte do PDF). Didático.
- `js/nav.js` – receptores VOR/ILS/DME/ADF/marcadores pela geometria; preenche `state.nav1/nav2/adf1/adf2/hsi/rmi/markers` (`Painel.nav`).
- `js/fms.js` – lógica do FMS: plano, MOD/EXEC, direto-para, sequenciamento, DTK/desvio; aerovias, procedimentos (DEP/ARR), descontinuidades (`'DISC'` em `plano.wps`), restrições, espera (entradas direta/gota/paralela), aproximação perdida e pernas em arco (RF, `arcoRF`); rota da companhia e rota secundária (`state.fms.rota2`) (`Painel.fms`, em `state.fms`).
- `js/fms-perf.js` – inicialização e desempenho do FMS: ciclos AIRAC, PERF INIT, velocidades de decolagem (V1 limitada pela pista, `pistaDecolagem`/`acelParada`) e VREF, altitudes ótima/máxima, previsão de combustível (vento medido + digitado, `ventoPrevisto`) e fila de mensagens (`Painel.fmsPerf`, em `state.fms.init` e `state.fms.msgs`). Números fictícios, tirados do modelo de voo.
- `js/tempo.js` – tempo "verdade" do instrutor: modos manual, clima da região e real (METAR); vento em camadas, ISA, células de chuva (também estimadas do METAR), litoral e relevo em cache (`Painel.tempo`, em `state.tempo`).
- `js/tempo-real.js` – GERADO por `ferramentas/baixar-tempo.py` (METAR do Aviation Weather Center e, opcionalmente, células do satélite GOES-19 por `ferramentas/goes.py`; ambos NOAA, domínio público). Rodar o script para atualizar. Só `goes.py` precisa de h5py e numpy (gratuitas, BSD); o simulador segue sem dependências.
- `js/sensores.js` – GPS, IRS, AHRS, DME/DME, VOR/DME, TACAN, fusão/ANP×RNP, falhas e valores indicados; ADC 1/2 e AHRS 1/2 com seletores de fonte (`state.sel.adc`, `state.sel.ahrs`) e comparadores (`state.ind.cmp`) (`Painel.sensores`; `state.sens`, `state.ind`, `state.posFms`, `state.falhas`).
- `js/ap.js` – diretor de voo, piloto automático e autoacelerador (A/T): modos laterais/verticais, armados/capturados, arremetida (TOGA) (`Painel.ap`, em `state.ap`; barras em `state.fd`).
- `js/guiado.js` – voo guiado: o usuário escolhe rumo, altitude e velocidade; AP + autoacelerador, decolagem, flaps/trem e perfil de velocidade automáticos; pouso guiado num aeroporto escolhido (ILS ou rampa de 3°, arredondamento, frenagem, arremetida) (`Painel.guiado`, em `state.guiado`).
- `js/rastro.js` – rastro da trajetória voada desde a origem, em pontos mais densos nas curvas (`Painel.rastro`, em `state.rastro`); desenhado pelo mapa.
- `js/trafego.js` – tráfego simulado e TCAS (TA/RA) em `state.tcas` (`Painel.trafego`).
- `js/alertas.js` – mensagens do CAS a partir do estado; alimentam o EICAS e os alertas gerais (`Painel.alertas`).
- `js/ecl.js` – lista de verificação eletrônica: procedimento por mensagem do CAS, itens conferidos pelo estado ou marcados pelo piloto; tela na aba Motores e sistemas (`Painel.ecl`, em `state.ecl`).
- `js/salvos.js` – cenários salvos: capturar/restaurar o estado, armazenamento local e arquivo .json (`Painel.salvos`).
- `js/vnav.js` – navegação vertical do FMS: perfil (T/C, T/D, descida de trás para a frente com ventos), restrições, velocidade-alvo, comando do modo VNAV do AP (`guiar`), RTA (cruzeiro, subida e descida), relógio UTC da simulação e mensagens (`Painel.vnav`; entradas em `state.fms.init`).
- `js/fms-nav.js` – navegação e combustível do FMS: inibir sensores/estações, RNP do piloto, atualização de posição, sintonia automática, FIX INFO, combustível calculado × totalizador, alternado e mais próximos, motor inoperante (`Painel.fmsNav`; `state.fms.nav`, `state.fms.comb`, `state.fms.altn`). O offset lateral fica em `fms.js` (`state.fms.offset`).
- `js/fms-sis.js` – integração do FMS: FMS duplo (pane, fonte do AP; modo independente com o outro FMS em `state.fmsSis.outro`, `comLado`/`copiar`), datalink conceitual da companhia (rota e ventos) e correção de temperatura fria (`Painel.fmsSis`; `state.fmsSis`, `state.fms.dl`).
- `js/cpdlc.js` – comunicações por dados com o controle: enlace (VHF perto de terra, satélite longe), logon, mensagens CPDLC (resposta, carga no FMS, malha fechada), pedidos do piloto, troca de centro, ADS-C e chamada SELCAL sem enlace (`Painel.cpdlc`, em `state.cpdlc`). Textos padronizados em inglês com tradução; centros e frequências simplificados/fictícios.
- `js/taws.js` – TAWS: alerta de terreno à frente (projeção sobre o relevo da base) e modos do GPWS pelo rádio-altímetro; voz pelo sintetizador do navegador (`Painel.taws`, em `state.taws`).
- `js/cenarios.js` – cenários em posições reais (substitui `Painel.sim.PRESETS`), em grupos; os de operação trazem FMS preparado (`depois`) e piloto automático engatado (`final`, chamado por último); montador de cenário por aeroporto, pista e situação (`Painel.cenarios`).
- `js/gauges.js` – instrumentos; cada um expõe `update(state, dt)` e lê apenas `state`.
- `js/paineis.js` – painéis que não são mostradores: janelas do piloto automático, lâmpadas e alertas, trem, quadro do instrutor (`Painel.paineis`).
- `js/audio.js` – Morse e marcadores via Web Audio (`Painel.audio`).
- `js/radios.js` – rádios do pedestal e escuta do painel de áudio; painéis HF (SELCAL), SATCOM e DATALINK lendo `state.cpdlc` (`Painel.radios`).
- `js/cdu.js` – tela e teclas do CDU; dois CDUs (1 e 2) alternados na mesma tela (`Painel.cdu` = o mostrado); páginas ATC (CPDLC) e CIA (datalink da companhia).
- `js/mapa.js` – mapa SVG do instrutor (`Painel.mapa`).
- `js/radar.js` – radar meteorológico sobre o tempo da simulação (`Painel.radar`).
- `js/glass.js` – cabine glass: PFD, ND (mapa, radar, TCAS, sensores), EICAS, sinóticos e reserva integrada (`Painel.glass`).
- `js/aba-sensores.js` – aba Radar e sensores: unidades, figuras e fusão ao vivo (`Painel.abaSensores`).
- `js/conteudo-educativo.js` – fichas do modo educativo (`Painel.conteudo`); fontes públicas em cada ficha.
- `js/educativo.js` – modo educativo: barra lateral, ligação elemento → ficha e valores ao vivo (`Painel.educativo.VIVO`).
- `js/atividades.js` – atividades do tutorial; cada passo verifica o ESTADO, não a tela (`Painel.atividades`).
- `js/tutorial.js` – janela e motor do tutorial (`Painel.tutorial`).
- `js/controls.js` – botões de ajuste (`data-knob`), teclado, barra de comandos e instrutor (`Painel.ui`).
- `js/acessibilidade.js` – foco pelo teclado e nomes para leitores de tela nos controles do painel; abas com ARIA (`Painel.acessibilidade`).
- `js/main.js` – abas, mapa ao lado dos painéis (o cartão do mapa vai para uma coluna fixa; `--mapa-w` entra na conta de largura dos painéis), medidas e encaixe na tela (maior zoom que cabe, por busca binária) e laço de animação (física em passos fixos de 1/60 s; `Painel.loop`).
- `testes.html` + `testes/` – testes sem dependências (também `node testes/rodar-node.js`). Rodar após mudar o modelo.
- `prototipo/` – protótipo estático: referência visual e de conteúdo, congelado. Não é carregado pelo app.
- `PLANO.md` – fases de execução e estado de cada uma.

## Convenções

- Interface e textos em português.
- Unidades: velocidade em nós (kt), altitude em pés, razão vertical em pés/min, QNH em hPa,
  combustível em kg, temperaturas em °C.
- Ângulos SVG: 0° = 12 horas, sentido horário positivo (`Painel.svg.polar`).
- `state.heading` é magnético; trajetória verdadeira = rumo + `state.varMag` (oeste negativo).
- Instrumentos principais leem `state.ind` (indicado, com falhas); reserva e bússola leem a verdade.
- Desvios: `dev` positivo = curso à direita (agulha para a direita); `gsDev` positivo = rampa acima; `xtk` do FMS positivo = aeronave à direita da perna.
