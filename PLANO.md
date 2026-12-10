# Plano de execução

Do protótipo estático (`prototipo/`) ao simulador vivo (`index.html`).

**Princípio:** um único estado (`Painel.sim.state`) alimenta todas as telas: analógica, glass, radar, sensores e
instrutor. Trocar de cabine muda só a forma de mostrar, nunca o voo. O protótipo é a referência visual e de
conteúdo e é promovido aos poucos para o app, sem reescrever do zero.

**Decisões (2026-12-06):**
- **Navegação:** região brasileira real, com dados simplificados de fontes públicas (AISWEB).
- **Modelo de voo:** simplificado e coerente.
- **Tempo real:** opcional, desligado por padrão.
- **Ordem:** a das fases abaixo.

**Em toda fase:**
- Testes em `testes.html` (ou `node testes/rodar-node.js`).
- Verificação no navegador a 2560 e 1280 px, com e sem o modo educativo: sem rolagem e sem erros no console.
- Um commit por entrega.
- Resumo ao usuário ao fim de cada fase.

## Fases

| # | Fase | Entrega | Depende de | Estado |
|---|------|---------|------------|--------|
| 0 | Fundação | git, casca do app (`index.html`, `css/painel.css`, `js/main.js`), testes | — | ✅ concluída |
| 1 | Núcleo vivo | Painel principal e motores analógicos movidos pelo modelo de voo | 0 | ✅ concluída |
| 2 | Navegação | Posição, base de navegação, rádios VOR/ILS/DME/ADF, Morse, seletor HSI/RMI, FMS que voa a rota, mapa | 1 | ✅ concluída |
| 3 | Piloto automático | HDG, NAV/LNAV, LOC, ALT, VS, IAS, GS; diretor de voo; modos armados/capturados | 2 | ✅ concluída |
| 4 | Sensores, falhas e tempo | Erros de GPS/IRS/AHRS/DME-DME, fusão/ANP, card de falhas, tempo "verdade", radar na posição real | 2 | ✅ concluída |
| 5 | Glass vivo | PFD, ND (mapa, radar, TCAS), EICAS com alertas reais, sinóticos | 3 e 4 | ✅ concluída |
| 6 | Tutorial e educativo | Verificações lendo o estado; 7 atividades "em breve"; fichas com valores ao vivo | 2 a 5 | ✅ concluída |
| 7 | Revisão e polimento | Revisão técnica das fichas, desempenho, acessibilidade, cenários salvos, auditoria das regras do CLAUDE.md | todas | ✅ concluída |

## Fase 1: núcleo vivo (concluída)

1. `main.js`: laço de animação (passo fixo de 1/60 s, pausa e aceleração de tempo).
2. `controls.js`: modo manual, com teclado para manche, pedais, potência, flaps, trem e freios.
3. `sim.js`:
   - dois motores (N1, N2, EGT, fluxo de combustível, óleo, vibração);
   - tanques esquerdo, central e direito com consumo;
   - comandos selecionados (rumo, curso, velocidade, altitude, QNH).
4. Aba Painel principal analógica ligada ao estado, com o visual do protótipo.
5. Aba Motores analógica ligada ao estado.
6. Instrutor: cenários prontos (solo, cruzeiro, aproximação).
7. **Pronto quando:** reduzir a potência faz a velocidade cair, o avião descer e o EGT baixar, de forma coerente em
   todos os mostradores.

Entregue também:
- alertas gerais com reconhecimento;
- lâmpadas de alerta ligadas a condições reais;
- botões de QNH, DH, rumo, curso, IAS, ALT e VS;
- quadro "Estado da aeronave" e card "Ambiente" (QNH real e elevação do terreno) no instrutor.

Interfaces já previstas para as próximas fases (campos opcionais lidos pelos instrumentos):
- `state.nav1`: `{ valid, ils, dev, gsValid, gsDev, dme, from, fonte }`.
- `state.rmi[i]`: `{ valid, brg, fonte }`.
- `state.fd`: `{ on, pitch, roll }`.
- `state.markers`: `{ o, m, i }`.

## Fase 2: navegação (concluída)

1. `navdb.js`: região real de São Paulo e Rio de Janeiro.
   - Aeroportos, pistas, ILS e marcadores: AISWEB/DECEA.
   - VOR/DME e NDB: OurAirports (domínio público); os itens não conferidos no AISWEB levam `fonte: 'OA'`.
   - Regra 1: SBSJ, SBGP e as estações ligadas a eles ficaram de fora (revisto em 2026-12-06: a regra vale para
     produtos, não para infraestrutura; eles voltaram na base do Brasil).
   - Simplificações: relevo interpolado entre pontos conhecidos; variação magnética aproximada por uma reta;
     todas as rampas com 3°.
2. `sim.js`: latitude/longitude, trajetória verdadeira (rumo magnético + variação), solo na elevação do terreno,
   frequências dos rádios.
3. `nav.js`: receptores calculados pela geometria.
   - VOR: radial, TO/FROM e cone de confusão.
   - ILS: localizador e rampa, com setores de cobertura.
   - DME: distância inclinada.
   - ADF e marcadores.
   - Linha de visada: a estação some em baixa altitude e longe.
   - Saídas `state.hsi` e `state.rmi` conforme a fonte escolhida.
4. `fms.js` + `cdu.js`:
   - Rota com MOD/EXEC, direto-para e sequenciamento.
   - DTK e desvio lateral para o HSI (fonte FMS).
   - Páginas RTE, LEGS, DIR, PROG e NAV RAD.
   - Teclado físico quando o CDU tem foco.
   - "Voar a rota" sozinho depende do piloto automático (fase 3); hoje o piloto segue a agulha.
5. `radios.js` + `audio.js`:
   - Botões duplos de sintonia e tecla de troca.
   - Escuta no painel de áudio.
   - Identificação Morse e tons dos marcadores gerados por Web Audio.
6. `mapa.js`: mapa do instrutor com estações, eixos de ILS, rota, alcance das estações sintonizadas, zoom,
   arraste e reposicionamento por clique. Card "Posicionar por estação" (radial, distância, altitude, rumo).
7. `cenarios.js`: cenários em posições reais.
   - Solo em SBGR.
   - Subida.
   - Cruzeiro para PAI.
   - ILS 10L SBGR.
   - ILS 17R SBSP.
8. Janelas FONTE (HSI: NAV1 → NAV2 → FMS) e PONT. 1/2 (RMI: ADF ↔ VOR) clicáveis.
9. Testes: 20 de navegação (39 no total).

Pendências registradas para fases futuras:
- HF, transponder, SATCOM e DATALINK continuam estáticos. (Transponder: feito na fase 6.)
- O tutorial do protótipo usa o VOR fictício "VRD" e deve ser refeito com a base real (fase 6). (Feito na fase 6.)


## Fase 3: piloto automático (concluída)

1. `ap.js`: diretor de voo e piloto automático em `s.ap`; barras do FD em `s.fd` (comando − atitude).
   - Laterais: ROL (mantém a inclinação), HDG, NAV (VOR), LOC, BC e LNAV; NAV segue a fonte do HSI.
   - Verticais: PIT (mantém a arfagem), ALT, captura da altitude selecionada (ALT armado/capturando), VS, IAS
     (velocidade pela arfagem, sempre em direção à altitude selecionada) e GS.
   - APP arma LOC + GS; a rampa só captura depois do localizador.
   - Captura lateral pelo raio de curva (começa a curva na hora certa); seguimento pelo desvio em NM.
   - Inclinação máxima 25°; arfagem entre −10° e +20°.
   - AP não engata no solo; desliga com o manche (setas), no toque ou com um segundo toque (AP âmbar piscando).
   - Sem autoacelerador: a potência é sempre do piloto.
2. YD: no modelo, o aileron sem amortecedor desloca a bola (guinada adversa).
3. Painel: botões com luz branca (armado) e verde (ativo), chave FD, anunciador com ROL/HDG/NAV/LOC/BC/LNAV e
   PIT/ALT/VS/IAS/GS, janela VS em branco na rampa, tecla A para o AP, linha de modos no quadro do instrutor.
4. Navegação e FMS passam a ser calculados a cada passo da física (o AP segue os receptores com tempo acelerado).
5. Testes: 12 do piloto automático (51 no total), incluindo ILS acoplado, LNAV com sequenciamento e radial do VOR.

Pendências registradas:
- Autoacelerador, VNAV e arremetida (TOGA) não estão no escopo.

## Fase 4: sensores, falhas e tempo (concluída)

1. `tempo.js`: tempo "verdade" definido pelo instrutor (`s.tempo`).
   - Vento em duas camadas (superfície até 2.000 ft AGL; altitude a partir do FL200), interpolado entre elas.
   - Desvio da ISA: muda TAS, Mach, temperatura externa e a isoterma de 0 °C.
   - Células de chuva em posições reais (conjuntos: calmo, bom tempo, trovoadas em Guarulhos, frente fria SP–RJ),
     com turbulência dentro das fortes.
   - Litoral aproximado (mar × terra) e relevo em cache, para o radar.
2. `sim.js`: trajetória e GS com vento (deriva), TAS/Mach com temperatura, motor apagado (N1 em moinho,
   guinada e bola pela assimetria), fogo (EGT sobe e lâmpada FOGO), compensar com um motor só.
3. `sensores.js`:
   - GPS (céu com satélites, HDOP, RAIM), IRS (OFF/ALIGN/NAV/ATT, alinhamento de 10 min parado, deriva com
     Schuler), AHRS (escravizado/livre, SLEW, magnetômetro), DME/DME (varredura e geometria), VOR/DME,
     TACAN (canal pareado com o NAV 2).
   - Fusão: melhor fonte por ANP, IRS segura a posição sem atualização, estima sem nada; RNP por fase
     (rota 2, terminal 1, aproximação 0,3) e UNABLE RNP (também no CDU).
   - O FMS e o LNAV voam a posição ESTIMADA (`s.posFms`); o mapa mostra a diferença para a verdadeira.
   - Valores indicados (`s.ind`): pitot e estática obstruídos afetam velocímetro, altímetro e variômetro
     principais; a reserva continua certa. AHRS em pane: bandeiras ATT/HDG, AP e FD saem.
4. AP: modos de navegação seguem a TRAJETÓRIA (corrigem a deriva sozinhos); HDG usa o rumo do AHRS; IAS usa a
   velocidade indicada.
5. `radar.js` + aba "Radar e sensores": radar do protótipo enxergando o tempo na posição real (eco de solo/mar,
   atenuação, isoterma, vista lateral), figuras e valores ao vivo dos sensores, botões do IRS e do AHRS.
6. Instrutor: cards Tempo e Falhas (15 falhas), linhas de vento/temperatura e fusão no quadro de estado,
   células e posição do FMS no mapa.
7. Testes: 23 novos (74 no total).

Pendências registradas:
- Tempo real (METAR ao vivo, opcional) não foi feito: exigiria um serviço externo; continua desligado.
- Procedimento de fogo (punho, corte de combustível) e alertas de motor ficam para o EICAS (fase 5).
- Erro de temperatura do altímetro (dia frio) não simulado.

## Fase 5: glass vivo (concluída)

1. Botão "Cabine: analógica / glass" no cabeçalho; as duas cabines mostram a mesma simulação.
2. `glass.js`:
   - PFD: FMA com os modos reais do AP/FD, horizonte com FD e barra de derrapagem, fitas de velocidade
     (estol, margem âmbar, Vmo/Mmo, tendência de 10 s, Vref, selecionada, Mach) e de altitude (selecionada,
     solo pelo rádio-altímetro), variômetro, rosa com curso e desvio, rádio-altímetro e mínimos, marcadores,
     desvios do ILS, bandeiras ATT/HDG e ordem do TCAS RA.
   - ND: mapa centrado na posição do FMS (rota, estações, aeroportos, eixo do ILS, trajetória com vento),
     radar meteorológico da simulação, tráfego do TCAS, vento, próximo ponto e hora estimada, alcance de 5 a
     160 NM; página SENSORES ao vivo (estados, ANP × RNP, céu do GPS).
   - EICAS com a lista de mensagens (CAS); sinóticos de combustível (bombas, válvulas de corte, fluxo),
     elétrico (geradores, interligação, bateria), hidráulico e status; reserva integrada lendo a verdade.
3. `alertas.js`: lista única de mensagens (vermelho/âmbar/branco) a partir do estado; acende MASTER WARNING e
   MASTER CAUTION nas duas cabines.
4. Painel de fogo nas duas cabines: corte de combustível, punho de fogo e descarga do extintor (uma garrafa por
   motor; apaga o fogo em 3 s com o combustível cortado).
5. `trafego.js`: tráfego simulado e TCAS (outro, próximo, TA, RA com sentido; RA inibido abaixo de 1.000 ft),
   escolhido no card Tempo do instrutor e mostrado no mapa.
6. Testes: 10 novos (84 no total).

Pendências registradas:
- TCAS simplificado: sem tabelas de sensibilidade por altitude, sem coordenação entre aeronaves, RA só de
  subir/descer (sem "manter razão" ou reversão).
- Sinóticos elétrico e hidráulico seguem os motores; não há falhas próprias desses sistemas nem APU.
- A cabine glass só tem o ND do lado do comandante (sem segundo PFD/ND).

## Fase 6: tutorial e educativo (concluída)

1. Modo educativo avançado (`conteudo-educativo.js` + `educativo.js`): as 57 fichas do protótipo, revisadas para a
   base real (sem o VOR fictício), ligadas a 44 elementos do app (instrumentos, rádios, CDU, telas glass, unidades
   de sensores, radar, cards do instrutor). Fichas ligadas a algo simulado têm o quadro "Agora no simulador", com
   valores ao vivo (42 fichas).
2. Tutorial (`atividades.js` + `tutorial.js`): 9 atividades, cada passo verificado lendo o estado:
   VHF, plano de voo (SBGR → PAI → SBRJ), QNH, transponder, ILS com Morse, alinhamento do IRS, tilt do radar,
   aproximação acoplada (HDG/ALT → APP → LOC → GS) e leitura do PFD.
3. Transponder interativo (código octal, STBY/ALT/TA/TA-RA, IDENT, RPLY); o TCAS depende dele.
4. Aba Motores: piso menor dos mostradores para caber sem rolagem com o modo educativo ligado.
5. Testes: 15 novos (99 no total), incluindo o percurso completo de 8 das 9 atividades.

Pendências registradas:
- A atividade do PFD depende da página (troca de cabine): os testes só conferem a preparação dela.
- Atividades concluídas ficam no armazenamento local do navegador; abrindo por `file://` alguns navegadores não
  guardam (o tutorial funciona, só não lembra o ✓).

## Fase 7: revisão e polimento (concluída)

1. Auditoria das regras do CLAUDE.md: busca por marcas e modelos em todo o repositório (inclusive o protótipo):
   nada encontrado. Nenhuma dependência, fonte, imagem ou serviço externo é carregado. O Mmo do modelo passou de
   0,82 para 0,81, para não coincidir com o de nenhuma família de aeronaves real.
2. Revisão técnica das fichas: radar (não usa mais "dados de exemplo"), modos do piloto automático iguais aos do
   simulador (ROL/PIT, LNAV, GS), cores do CAS, declinação magnética no Sudeste, transponder em STBY e TCAS, DME
   no HSI com fonte FMS. Dicas da interface sem referências a fases antigas.
3. Cenários salvos (`salvos.js`, card Cenários do instrutor): salva a situação inteira (voo, rádios, FMS, piloto
   automático, sensores, tempo, falhas, tráfego) no navegador, carrega, apaga, exporta e importa arquivo `.json`.
   Arquivos inválidos são recusados sem mexer no estado. A semente aleatória dos sensores passou para o estado,
   para que um cenário restaurado continue exatamente igual.
4. Acessibilidade (`acessibilidade.js`): 139 controles que não eram botões recebem foco pelo Tab e nome para
   leitores de tela; Enter/Espaço clicam, setas giram (Shift = passo maior), Esc solta o foco. Abas com
   `tablist`/`tab`/`tabpanel`, contorno de foco visível, dica da barra inferior acompanha o foco e, com
   "reduzir movimento" no sistema, nada pisca nem pulsa.
5. Encaixe na tela (`main.js`): a aba que não couber na altura da janela é reduzida proporcionalmente (CSS zoom),
   sem rolagem — antes, Pedestal e Motores com o modo educativo passavam da tela em janelas de ~800 px de altura.
6. Desempenho medido (2560 × 1440, todas as abas, as duas cabines, com e sem modo educativo): o trabalho de script
   por quadro fica em 0,4–2,1 ms (p95 ≤ 3,7 ms, o maior na aba principal da cabine glass). Nenhuma otimização
   necessária.
7. Testes: 4 novos (103 no total).

Pendências registradas:
- Cenários salvos ficam no armazenamento local; abrindo por `file://` alguns navegadores não guardam — use
  Exportar/Importar arquivo.
- O encaixe usa CSS `zoom` (navegadores atuais); em telas muito baixas o texto do Pedestal fica pequeno.

## Depois da fase 7: pedidos do uso (2026-12-06)

- **Voo guiado** (`js/guiado.js`, botão GUIADO / tecla M): o usuário só escolhe rumo, altitude e velocidade (campos na
  barra inferior ou janelas do painel do AP). Autoacelerador (A/T) no `ap.js`: SPD, THR CLB, THR DES, THR TO.
  Subida em IAS com potência de subida; descida em VS −2.000 ft/min com o A/T na velocidade; decolagem automática;
  flaps pela velocidade e trem pela altura; perfil 250 kt abaixo de 10.000 ft, acima 280 kt até Mach 0,70.
- **DME/DME**: varredura até 160 NM (com linha de visada); erro de cada distância cresce com ela (modelo de PBN) e o
  FMS escolhe o par de menor erro; a aba Radar e sensores lista as estações mais próximas (em uso, ouvidas e as não
  ouvidas com o motivo), e o motivo da indisponibilidade (ex.: "só 1 estação").
- **Base do Brasil inteiro** (decisão do usuário: país todo): `ferramentas/gerar-navdb.py` gera `js/navdb-brasil.js`
  com ~320 aeroportos (grandes, médios e os pequenos com voo regular ou pista pavimentada ≥ 1.500 m, com indicador
  ICAO), 80 VOR e 240 NDB do OurAirports; relevo ETOPO1 (0,1°, com o mar) e declinação WMM2025 (1°, época 2027,0).
  As terminais SP/RJ conferidas no AISWEB têm prioridade. ILS e marcadores continuam só em SP/RJ (o OurAirports não
  os tem). Regra 1 esclarecida pelo usuário: vale para os produtos da fabricante, não para aeroportos e auxílios; SBSJ, SBGP e
  o VOR SCP entram pelo nome da localidade (SDBK fica fora só pelo critério geral de pista). Mapa com fundo de relevo e escala até o país inteiro;
  cenário novo "Cruzeiro de Brasília para Manaus".
- **Tempo por região e tempo real** (2026-12-06): modos manual, clima da região e real (METAR via
  `ferramentas/baixar-tempo.py`); situações Amazônia, Sul, Nordeste e "à frente da aeronave"; células de chuva
  estimadas do METAR. **Rastro** da trajetória no mapa (`js/rastro.js`).
- Conferido no navegador (Edge sem janela): tempo real em Brasília, células do METAR, rastro na curva, sem erros.
- **Satélite GOES-19** (aprovado pelo usuário): `ferramentas/goes.py` lê a banda 13 (infravermelho) e a altura do
  topo das nuvens e gera células convectivas (núcleo < 221 K; 40–58 dBZ; uma por caixa de 0,5°). O produto de
  estimativa de chuva parou de ser publicado em 02/11/2026, por isso o infravermelho. h5py e numpy só no script.
  No modo real: células do satélite + METAR onde o satélite não cobre; radar consulta só as células a < 300 NM.
- **Pouso guiado** (campo POUSO + botão POUSAR no rodapé): pista pelo vento (proa, ILS, comprimento); vai para a
  final (direto a um ponto a 14 NM ou interceptação de até 30°), perfil de 3° abaixo da rampa até 2.500 ft sobre a
  cabeceira, 210/180/160 kt e a velocidade de aproximação; ILS sintonizado e APP armado; sem ILS, rampa de 3°
  calculada pela geometria; arredondamento a 50 ft (A/T RETARD, leme tira o caranguejo), freios e leme no eixo;
  final instável abaixo de 1.000 ft → arremetida (no máximo duas).
- **ILS das capitais** (AISWEB, dez/2026): 25 localizadores em 19 capitais e Foz do Iguaçu, na pista da base do
  Brasil (IBK, de Brasília 29R, com a posição ajustada à pista). Goiânia, João Pessoa, Teresina, Aracaju, Macapá e
  Palmas não publicam ILS.
- **Células que se movem**: andam com o vento de 18.000 ft; vida de 40–120 min (satélite 60–180), dissipam em 15 min;
  sintéticas renascem perto da origem, as do tempo real não.

## Fase 8 em diante: aviônica para operar (decidido em 2026-12-09)

Objetivo do usuário: o simulador é de **aviônica** — aprender a **operar** os sistemas (não pilotagem, não baixo
nível). O FMS é o sistema prioritário, com funções comuns aos FMS modernos de transporte (sem copiar as telas de
um fabricante) e exercícios. Diagnóstico (troubleshooting por componentes, barramentos e alimentação) fica para
depois do FMS e da operação.

| Etapa | Conteúdo | Estado |
|-------|----------|--------|
| F1 Inicialização e desempenho | Peso no modelo de voo; IDENT (ciclos AIRAC), POS INIT (posição do IRS), PERF INIT (ZFW, reservas, cost index, nível), altitudes ótima/máxima, TAKEOFF REF (V1/VR/V2 no PFD e no velocímetro), APPROACH REF (VREF), previsão de combustível, fila de mensagens; atividade "Inicializando o FMS" | ✅ concluída |
| F2 Rota e procedimentos | Aerovias, SID/STAR/aproximações (SBGR, SBSP, SBGL, SBRJ, SBBR, montadas à mão pelo AISWEB), descontinuidades, espera, rotas da companhia, rota secundária, aproximação perdida | ✅ concluída |
| F3 Vertical | Restrições de altitude/velocidade, T/C e T/D, VNAV no AP e A/T, ventos de descida, RTA | ✅ concluída |
| F4 Navegação e combustível | Seleção/inibição de sensores, sintonia automática, RNP do piloto, atualização de posição, FIX INFO, offset, monitoramento de combustível, alternado, motor inoperante | ✅ concluída |
| F5 Integração | Dois CDUs, FMS duplo, datalink conceitual (rota e ventos), correção de temperatura fria | ✅ concluída |
| Operação | Preparação da aviônica antes do voo; painel de controle das telas (EFIS), seletores de fonte (ADC/IRS/FMS 1-2, versão simples), TAWS; alerta → procedimento eletrônico | ✅ concluída |
| Diagnóstico | Componentes, barramentos, barras/disjuntores, aba Manutenção, casos com avaliação | ✅ concluída (D1–D4) |

Os números da aeronave (pesos, velocidades, teto) são fictícios e derivados do próprio modelo de voo (regra 1).

### F1: inicialização e desempenho (concluída)

1. Peso no modelo de voo (`sim.js`): `s.zfw` (verdadeiro) + combustível = `s.gw`. Fator de peso no ângulo de ataque
   (× fator), no estol (× √fator) e nas acelerações de empuxo/arrasto (÷ fator); o autoacelerador já o considera.
   Pesos fictícios: vazio 20.500, ZFW máx. 31.500, decolagem 39.000, pouso 35.500 kg. Card **Carga e combustível** no
   instrutor (ZFW real, abastecimento e a "folha de carga" para o aluno).
2. `js/fms-perf.js` (cálculos puros) e páginas novas no CDU: **INIT/REF ÍNDICE** (com o que está pendente), **IDENT**
   (ciclo AIRAC ativo e próximo, troca só no solo, BASE DE DADOS VENCIDA), **POS INIT** (copia posição do aeroporto ou
   do GPS; SET POS IRS), **PERF INIT** 1/2 (peso bruto ou ZFW, combustível do sensor, nível, cost index, reservas,
   altitudes ótima e máxima) e 2/2 (velocidades econômicas pelo CI, previsão no destino, peso de pouso),
   **TAKEOFF REF** (flaps 10/20, V1/VR/V2 calculadas em letra pequena, aceitar uma a uma ou todas) e **APPROACH REF**
   (VREF flaps 20/30 pelo peso de pouso previsto). Tecla INIT → índice, PERF → PERF INIT (MENU virou DEP ARR na F2).
3. O FMS usa o ZFW **digitado** + combustível medido: ZFW errado → velocidades e previsões erradas (exercício).
4. IRS: o alinhamento só termina com a posição inicial; latitude com mais de 0,5° de erro é rejeitada; longe (> 60 NM)
   da última posição pede a mesma entrada de novo; o erro de longitude aceito fica no IRS (→ VERIFIQUE POSIÇÃO).
5. Mensagens do FMS no rascunho (CLR apaga; voltam se a condição sumir e voltar): ENTRE POSIÇÃO DO IRS, BASE DE DADOS
   VENCIDA, VERIFIQUE POSIÇÃO, UNABLE RNP, PESO ACIMA DO MÁXIMO, NÍVEL ACIMA DO MÁXIMO, COMBUSTÍVEL INSUFICIENTE,
   VELOCIDADES DE DECOLAGEM APAGADAS (ZFW ou flaps mudaram).
6. V1/VR/V2 aceitas aparecem no PFD (marcas 1/R/2 e, no solo, os valores no pé da fita) e como cursores no
   velocímetro analógico; a VREF vai para o cursor existente. O voo guiado rota na VR do FMS, usa os flaps de
   decolagem do FMS e aproxima a VREF + 5 (mínimo 125 kt).
7. Cenários em voo já vêm com o FMS inicializado; no solo, vazio. Atividade **Inicializando o FMS antes do voo**; a
   atividade do IRS ganhou o passo da posição inicial.
8. Testes: 10 novos (137 no total). Conferido no navegador (Edge sem janela): páginas, mensagens, cursores no
   velocímetro e no PFD, card do instrutor, sem erros.

Limitações conhecidas: previsões sem vento (o vento de cruzeiro entrou na F3); V1 simplificada (VR − 3, sem cálculo de pista);
o modelo de voo não tem teto físico realista, por isso a altitude máxima vem de uma tabela fictícia pelo peso.

### F2: rota e procedimentos (concluída)

1. Dados: `ferramentas/baixar-rotas.py` baixa do WFS público do DECEA (GeoAISWEB) os fixos (≈ 8.200) e as aerovias
   superiores e inferiores (sentido e níveis) → `js/navdb-rotas.js`. A busca da base passa a achar qualquer fixo.
2. `js/procedimentos.js`, transcrito das cartas (carta e emenda AIRAC em cada item): SBGR SID AMVUL 6A (10L, seis
   transições), STAR EDMUS 2A, ILS N 10L e ILS R 10R; SBGL SID TIVRO 1A (duas transições) e ILS T 10. Distâncias e
   rumos conferidos com as coordenadas do DECEA. Arcos RF viram retas; pernas "rumo até altitude" viram um ponto
   condicional "(6000)".
3. FMS: `'DISC'` na lista de pontos (sem orientação ao chegar; o LNAV mantém a trajetória), restrições A/B/@/janela e
   velocidade, montagem SID → rota → STAR → aproximação (emenda pelo fixo comum; STAR cortada na IAF; senão
   descontinuidade), aproximação perdida só depois da arremetida (o voo guiado avisa o FMS), espera com circuito voado
   pelo LNAV (entrada sempre direta, simplificada) e SAIR DA ESPERA.
4. CDU: tecla **DEP ARR** (índice, SAÍDA com pistas/SID/transições, CHEGADA com STAR/aproximações), **RTE** em grupos
   VIA/PARA com aerovias, **LEGS** com curso/distância, restrições (digitar à direita), DELETE, fechar descontinuidade,
   direto-para na linha ativa e **ESPERA** (fixo, lado, curso, tempo; curso publicado pré-preenchido).
5. Mapa e ND sem linha na descontinuidade; perdida tracejada no mapa. Atividade **Saída, chegada e descontinuidade no
   FMS**.
6. Espera com as três entradas padrão (setores de 70°/110°, AIM 5-3-8): direta, gota (30° para o lado da espera) e
   paralela; perna de afastamento cronometrada do través; a página ESPERA mostra a entrada prevista.
7. STAR PABEB 1A de SBGL (pista 10, transições KOLBI/AKNUB/VUREP), no lugar da MEBGA/UTBOM (densa demais). Todas as
   restrições reconferidas na carta ampliada (recorte do PDF por CropBox, lido como imagem): 6 estavam trocadas
   (EDMUS 2A: GR284 ou acima, GR286 e GR283 na altitude; AMVUL 6A: GR217, GR223 e GR224 ou acima).
8. Rotas da companhia fictícia (GRGL1, GLGR1, GLGR2: saída + aerovias do DECEA + chegada + aproximação), digitadas em
   ROTA DA CIA na RTE; emenda sem descontinuidade quando o fim da SID e o início da rota são vizinhos na aerovia.
   Rota secundária (RTE 2): editada sem EXEC, ATIVAR + EXEC troca com a ativa; no mapa, azul tracejado.
9. Testes: 17 novos (154 no total).

10. SBSP: SID UGTIX 2A (para o norte/Brasília; quatro transições) e BAIAN 3A (para o leste/Rio), STAR ORESU 1A
    (transições ENTIT e UTLOT) e ILS X 17R (de LUVDI; perdida para KOMGU). SBRJ: SID EVKOX 2C (20L; transições
    ESORU, NAXOP e BITAK), STAR GELUT 1A (KEVUN e TOKIM, esta sobre o VOR SCR) e RNP E 20L (aproximação para circular:
    MAPT em RJ941, a trajetória visual definida vira reta até a cabeceira). SBBR: SID PAPID 2A (11L), STAR IRULA 1A
    (quatro transições do sul) e ILS Y 11L (de SIPIG). Restrições conferidas na carta ampliada.
11. Fixos que não estão no cadastro do DECEA (terminais "SPxxx" de algumas cartas): SP031 vira ponto calculado pela
    carta (10 NM de ORESU no curso 234). Por isso a STAR OGTAL 2A (seis fixos assim) ficou de fora.
12. Rotas da companhia novas: SPRJ1 (BAIAN 3A → UZ171 → GELUT 1A → RNP E 20L), RJGR1 (EVKOX 2C → Z10 → EDMUS 2A →
    ILS N 10L), SPBR1 (UGTIX 2A → UM423/UZ5 → IRULA 1A → ILS Y 11L) e BRSP1 (PAPID 2A → UM532/UZ31 → ORESU 1A → ILS X
    17R). Rio → Congonhas não entrou: pelas aerovias publicadas, ESORU/NAXOP só chegam à ORESU 1A com mais de 340 NM.
13. FMS: rota de um ponto só que vira o início da STAR (ex.: "UZ171 até KEVUN") não gera mais descontinuidade; a
    aerovia digitada fica guardada em `viaRota`.
14. Testes: 3 novos (157 no total). Conferido no navegador: LEGS, DEP/ARR e mapa com as rotas novas, sem erros.

### F3: vertical (concluída)

1. `js/vnav.js` (`Painel.vnav`): perfil vertical da rota ativa a partir da posição estimada. Subida pela razão do
   próprio modelo de voo (velocidade econômica, 250 kt abaixo de 10.000 ft); descida calculada de trás para a frente,
   da cabeceira (restrição da pista ou 1.500 ft sobre o destino) até o nível, com 3 NM por 1.000 ft corrigidos pelo
   vento das camadas de descida. T/C e T/D com posição; altitude prevista em cada ponto; desvio vertical (VDEV).
2. Restrições: SID = subida, STAR/aproximação = descida; pontos em rota contam como subida antes do T/D e como
   descida depois (duas passadas). Restrições de velocidade: na subida, a próxima; na descida, a redução começa
   alguns NM antes do fixo e vale até o fim da chegada.
3. Modo **VNAV** no piloto automático (botão na seção FMS e lâmpada no anunciador; armado no solo, engata a 400 ft):
   **VNAV SPD** (subida: velocidade pela arfagem, A/T em THR CLB), **VNAV PTH** (nível ou trajetória de descida,
   A/T na velocidade do FMS) e **VNAV ALT** (parado na altitude do painel, que o VNAV nunca atravessa: para descer,
   baixa-se o painel perto do T/D). Nível novo abaixo em cruzeiro: desce a 1.000 ft/min. GS captura por cima do VNAV.
4. CDU: tecla **VNAV** (abre na fase do voo) com SUBIDA, CRUZEIRO e DESCIDA: nível, velocidade econômica ou
   selecionada, próxima restrição, T/C e T/D (distância e hora), ótima/máxima, vento de cruzeiro, hora UTC da
   simulação, **RTA** (fixo e hora; ETA, erro e velocidade necessária), fim da descida, VDEV, razão da trajetória e três
   camadas de vento de descida ("FL250 270/40"). Na LEGS, a altitude prevista aparece em letra pequena.
5. Mensagens: AJUSTE ALT DO PAINEL (passou do T/D sem baixar o painel), AUMENTE O ARRASTO (alto e rápido em marcha
   lenta), RTA IMPOSSÍVEL. A previsão de tempo e combustível (PERF) usa o vento de cruzeiro e a velocidade selecionada.
6. Telas: FMA "VNAV SPD/PTH/ALT"; alvo de velocidade do FMS em magenta no PFD; VDEV no PFD na descida; T/C e T/D
   (círculo verde) no ND e no mapa do instrutor.
7. Relógio da simulação (UTC): começa na hora real e anda com o tempo simulado (pausa e aceleração).
8. Atividade **Descida com VNAV: T/D, vento e altitude do painel** e ficha educativa **VNAV**.
9. Testes: 6 novos (164 no total): perfil e restrições, ventos (T/D antes com cauda, depois com proa), descida VNAV
   completa (altitude do painel, trajetória, restrições, 250 kt), subida com restrição e nivelamento, armar/segundo
   toque, RTA. Conferido no navegador: CDU, painel, PFD/ND e mapa, sem erros.

Limitações conhecidas: perfil de descida simplificado (sem trechos de desaceleração desenhados, sem freio
aerodinâmico automático); o vento usado é o digitado, não o medido; RTA só no cruzeiro.

### F4: navegação e combustível (concluída)

1. `js/fms-nav.js` (`Painel.fmsNav`), estado em `s.fms.nav`, `s.fms.comb` e `s.fms.altn`; atualizado a cada passo
   da física (combustível calculado e sintonia automática).
2. **POS REF** (índice 2/2): posição do FMS e fonte, RNP/ANP, cada fonte (GPS, DME/DME com o par, VOR/DME com a
   estação) com ANP, **INIBIR/HABILITAR** e **ATUALIZAR** (a posição do FMS salta para a da fonte); RNP digitada
   pelo piloto (vale sobre a da fase, aparece como "DO PILOTO"); página 2: até duas **estações inibidas** (fora do
   DME/DME, do VOR/DME e da sintonia automática) e **atualização no sobrevoo** de um fixo.
3. **Sintonia automática** (NAV RAD, AUTO/MAN em cada NAV): VOR com DME perto e à frente na rota (NAV 1 e NAV 2
   diferentes); a 40 NM do destino o NAV 1 vai para o ILS da aproximação escolhida, com o curso. Frequência mudada à
   mão (CDU ou pedestal) passa para MAN.
4. Tecla **FIX** (FIX INFO): fixo de referência, radial e distância; o FMS mostra onde a rota cruza a radial e o
   círculo e o través do fixo (distância pela rota, hora e altitude prevista pelo VNAV); desenho no ND e no mapa.
5. **Offset lateral** (PROG 3/3, "E5"/"D10", 1–20 NM): o LNAV voa paralelo; termina sozinho antes da aproximação, da
   perdida, de uma descontinuidade ou de uma pista (mensagem OFFSET TERMINADO); trajetória tracejada no ND e no mapa.
6. **Combustível** (PROG 2/3): totalizador × calculado (inicial − queimado pelos motores), diferença, previsto no
   destino e no alternado, autonomia. Falha nova **vazamento** (tanque esquerdo, 900 kg/h): mensagem DISCREPÂNCIA DE
   COMBUSTÍVEL. Abastecimento ou ajuste do instrutor (salto num passo) reajusta o calculado.
7. **ALTERNADO** (índice 2/2): alternado com distância do destino e combustível na chegada (mensagem COMB
   INSUFICIENTE ALTN abaixo da reserva); três **mais próximos** (pista ≥ 1.600 m entre cabeceiras) com rumo,
   distância e combustível; **DESVIAR** monta a rota direto para o aeroporto (EXEC confirma).
8. **MOTOR INOP** (índice 2/2): teto com um motor e velocidade de drift down (tabela fictícia: o modelo de voo é
   generoso com um motor), mensagem MOTOR INOP: DRIFT DOWN e ACEITAR (o VNAV desce para o teto nessa velocidade).
   A subida do VNAV usa o empuxo dos motores que funcionam (`sim.razaoSubida(..., motores)`).
9. CDU: tecla **FIX** nova; índice INIT/REF em duas páginas; PROGRESSO em três.
10. Atividade **Vazamento de combustível e desvio pelo FMS**.
11. Testes: 8 novos (173 no total). Conferido no navegador: páginas novas, ND e mapa, sem erros.

Limitações conhecidas: a atualização no sobrevoo confia no piloto (só recusa fixo a mais de 10 NM); o teto com um
motor é de tabela; os mais próximos não consideram tempo nem pista disponível na hora.

### F5: integração (concluída)

1. `js/fms-sis.js` (`Painel.fmsSis`, estado em `s.fmsSis`, `s.fms.dl` e `s.fms.init.app.temp`).
2. **Dois CDUs**: seletor CDU 1 · ESQ / CDU 2 · DIR no topo do CDU (a mesma tela física alterna); cada um com a sua
   página e o seu rascunho, os dois editando os mesmos dados. `Painel.cdu` é sempre o CDU mostrado.
3. **FMS duplo**: FMS 1 e FMS 2 sincronizados (DUAL). Falhas novas **FMS 1** e **FMS 2**: o CDU do lado apaga
   ("FMS n INOPERANTE"); se for o FMS da **fonte** (botão FMS 1/2 no painel do piloto automático), não há orientação,
   o LNAV cai para ROL, o VNAV para VS e aparece FMS FONTE EM PANE: TROQUE. Trocar a fonte e reengatar devolve a
   rota (mesmos dados). Índice 2/2 mostra DUAL / SINGLE (FMS n) / SEM FMS e a fonte.
4. **Datalink da companhia** (conceitual, índice 2/2): PEDIR ROTA (a rota da companhia para o par origem/destino) e
   PEDIR VENTOS (vento de cruzeiro e três camadas de descida, do modelo de tempo); a resposta chega em 20 s
   simulados; rota → CARREGAR (vira MOD, EXEC confirma), ventos → ACEITAR (páginas VNAV). Falha nova **datalink**.
5. **Correção de temperatura fria** (ICAO Doc 8168, fórmula aproximada): temperatura do destino na APPROACH REF
   (M20 = −20 °C), com o exemplo da correção a 1.000 ft; as restrições da aproximação (não a cabeceira nem a perdida)
   aparecem corrigidas na LEGS, marcadas com "*", e o VNAV voa as corrigidas. Ficha educativa nova.
6. Atividade **Pane de um FMS: CDU 2 e troca da fonte**.
7. Testes: 3 novos (177 no total). Conferido no navegador: seletor de CDU, tela de pane, DATALINK, índice, APPROACH
   REF, LEGS corrigida e botão de fonte, sem erros.

Limitações conhecidas: os dois FMS compartilham os mesmos dados (não há modo independente nem dessincronização);
o altímetro do simulador não tem erro de temperatura (só o FMS corrige); o datalink não tem custo, fila nem perda de
mensagens.

Com a F5, as etapas do FMS (F1–F5) estão concluídas. Próximas da lista: **Operação** e, depois, **Diagnóstico**.

### Operação: divisão em partes

- **O1 TAWS** (concluída) — alerta de terreno à frente e modos do GPWS.
- **O2 Seletores de fonte** (concluída) — ADC 1/2 e AHRS 1/2 (versão simples; o FMS 1/2 já existe desde a F5).
- **O3 Painel EFIS** (concluída) — modos do ND (arco/rosa), mínimos BARO/RA, STD, filtros do mapa.
- **O4 Procedimento eletrônico** (concluída) — da mensagem do CAS à lista de verificação na tela, com itens conferidos pelo estado.
- **O5 Preparação da aviônica** (concluída) — sequência antes do voo (energia, IRS, FMS, rádios, testes) como atividade.

### O1: TAWS (concluída)

1. `js/taws.js` (`Painel.taws`, estado em `s.taws`): alerta à frente (projeção de 60 s da trajetória sobre o relevo
   da base, folga de 700 ft, 300 ft perto de aeroporto; só relevo que sobe): CAUTION TERRAIN (30–60 s) e TERRAIN
   PULL UP (< 30 s). Modos do GPWS pelo rádio-altímetro: SINK RATE / PULL UP, TOO LOW GEAR, TOO LOW FLAPS,
   GLIDESLOPE. Inibido na final configurada. Limiares fictícios.
2. Lâmpadas PULL UP e GPWS e botões TERR INHIB e TESTE (só no solo) no painel principal analógico, nos controles
   físicos da glass e no painel de alertas. Mensagem no PFD; camada **TERR** no ND (no lugar do WX); voz pelo
   sintetizador de fala do navegador (gratuito, só depois de liberar o áudio).
3. Falha nova **TAWS**; CAS: TAWS FALHA (âmbar) e TERR INIBIDO (branco).
4. Atividade **Alerta de terreno (TAWS): manobra de escape** (serra da Mantiqueira) e ficha educativa.
5. Testes: 3 novos + o percurso da atividade (181 no total). Os voos dos outros testes (pousos guiados, ILS) não
   geram nenhum alerta falso. Conferido no navegador (PFD, ND TERR, lâmpadas).

Limitações: a base de relevo é uma grade de ≈ 6 NM (picos aparecem mais baixos); sem obstáculos nem base de pistas
para o alerta de "pouso fora da pista"; sem modo 2 (aproximação do terreno pela variação do rádio-altímetro).

### O2: seletores de fonte (concluída)

1. Dois ADC (`sensores.adc(s, n)`), cada um com pitot e estática próprios (falhas novas **pitot 2** e **estática 2**;
   pitot/estática viraram os do lado 1); AHRS 2 de reversão (falha nova **AHRS 2**). `s.sel.adc` e `s.sel.ahrs`
   escolhem o que os instrumentos principais e o piloto automático usam (`sensores.fonte(s, 'adc'|'ahrs')`).
2. Comparadores no CAS: **IAS DIFERENTE** (> 10 kt), **ALT DIFERENTE** (> 200 ft), **HDG DIFERENTE** (> 6°);
   avisos ADC 2 EM USO / AHRS 2 EM USO; PFD mostra ADC 2 / AHRS 2 em âmbar.
3. Botões ADC e AHRS (âmbar no lado 2) no painel principal analógico, nos controles físicos da glass e no painel de
   alertas. Atividade **Pitot congelado: comparador e troca do ADC**; ficha educativa.

### O3: painel EFIS (concluída)

1. Painel EFIS na cabine glass, abaixo da reserva: ND em **ARCO** ou **ROSA**; filtros **ARPT**, **STA** e **WPT**
   (fixos das aerovias, até 80 NM de alcance); mínimos **RA** (DH) ou **BARO** (DA/MDA) com − e +; **STD**
   (1013 hPa; o ALT do piloto automático acompanha a troca). PFD mostra RA/BARO e STD; o altímetro analógico mostra
   1013 em STD. Ficha educativa.
2. Testes: 3 novos (ADC, AHRS e STD) + o percurso da atividade (185 no total). Conferido no navegador.

### O4: lista de verificação eletrônica (concluída)

1. `js/ecl.js` (`Painel.ecl`, estado em `s.ecl`): um procedimento genérico e didático por mensagem do CAS (fogo,
   estol, sobrevelocidade, trem, TCAS RA, AP desligado, motor parado, óleo, gerador, hidráulico, combustível, AHRS,
   comparadores, GPS/RAIM/RNP, NAV, TAWS). Itens automáticos conferidos pelo estado (malha fechada) e manuais
   marcados com um clique; item atual = primeiro pendente; fila por gravidade; FECHAR (não reabre enquanto a mesma
   mensagem continuar ativa).
2. Tela na aba Motores e sistemas, nas duas cabines. Atividade **Fogo no motor com a lista eletrônica**; ficha.
3. Testes: 3 novos + o percurso da atividade (189 no total). Conferido no navegador.

### O5: preparação da aviônica (concluída)

1. `js/energia.js` (`Painel.energia`, `s.energia = { bat, avion }`): chaves BATERIA e AVIÔNICA na aba Motores e
   sistemas. Sem as duas: telas, CDU, rádios e lista eletrônica apagados; IRS desliga (perde o alinhamento), GPS,
   AHRS e receptores sem sinal, EICAS e TAWS mudos, FD e AP não ligam. Reserva integrada, instrumentos de reserva e
   bússola continuam.
2. Cenário novo **Cabine fria em Guarulhos** (`energia: { bat: false, avion: false }`); os outros começam com energia.
3. Atividade **Preparação da aviônica na cabine fria**: bateria → aviônica → teste do TAWS → IRS em NAV → POS INIT →
   alinhamento (encurtado para 30 s com `irs.rapido`) → FD e altitude da autorização. Ficha educativa.
4. Testes: 1 novo + o percurso da atividade (191 no total). Conferido no navegador.

Limitações: sem barramentos, fonte externa, geradores nem disjuntores (etapa Diagnóstico); os motores continuam
funcionando na cabine fria (não há partida simulada).

Com a O5, a etapa **Operação** está concluída. Próxima: **Diagnóstico**.

### Diagnóstico: divisão em partes

- **D1 Arquitetura elétrica** (concluída) — fontes, barras, disjuntores e a alimentação de cada componente.
- **D2 Barramentos de dados** (concluída) — quem manda dados para quem (ADC → PFD, AP, FMS…); ligação interrompida = consumidor
  sem dado, com o componente em si bom.
- **D3 Aba Manutenção** (concluída) — painel de disjuntores, estado de cada componente (teste/BITE), registro de falhas com hora
  e código, sinóticos.
- **D4 Casos com avaliação** (concluída) — pane escondida; o aluno investiga pelos sintomas e pela manutenção e aponta a causa
  (componente, disjuntor, barra ou ligação); nota por acerto, passos e trocas desnecessárias.

### D1: arquitetura elétrica (concluída)

1. `js/energia.js` virou o sistema elétrico: GER 1/2 → barras CA 1/2 (ligação automática) → retificadores 1/2 →
   barras CC 1/2 (ligação automática) → barra essencial ← bateria. Chave BATERIA (mestra), AVIÔNICA (relé das cargas)
   e GER 1/2. Cada componente (`LRU`: telas, AHRS 1/2, ADC 1/2, NAV 1/2, ADF, FMS 1/2, IRS, GPS, TAWS, FGC,
   transponder/TCAS, datalink) numa barra, atrás de um disjuntor (`disjuntor(s, id, fechado)`; falha `cb<ID>` =
   disparado, não rearma). `alimentado(s, id)` é usado por sensores, receptores, FMS, TAWS, TCAS, datalink e AP.
2. Componente sem energia = componente em pane: mensagens novas no CAS (ADC 1/2 FALHA, FMS 1/2 FALHA, AP FALHA,
   TRANSPONDER FALHA, DATALINK FALHA, BARRA CA/CC SEM ENERGIA, RETIF. FALHA, SÓ BATERIA; AHRS, NAV, ADF, IRS e TAWS
   também por falta de energia). ADC escolhido sem dados: bandeiras IAS/ALT no PFD e nos instrumentos analógicos
   principais; AP e FD desligam. Procedimentos na lista eletrônica para as mensagens novas.
3. Falhas novas do instrutor (grupo Elétrica): geradores, retificadores, barras CA/CC/essencial; ADC 1/2 (computador).
4. Sinótico ELÉTR refeito: fontes, barras, ligações e as cargas de cada barra (verde/âmbar, "CB" = disjuntor aberto).
5. Testes: 4 novos (195 no total). Conferido no navegador.

### D2: barramentos de dados (concluída)

1. `js/dados.js` (`Painel.dados`): ligações ADC 1/2 → telas, AHRS 1/2 → telas, NAV 1/2 → telas, GPS → FMS, IRS → FMS,
   FMS 1/2 → piloto automático. Falha `bus<ID>` (grupo novo do instrutor "Barramentos de dados") interrompe a ligação:
   o consumidor perde o dado com a origem boa (`adc[n].bite` = computador bom, `ok` = dado nas telas).
2. Mensagens novas: FMS SEM GPS, FMS SEM IRS, AP SEM DADOS DO FMS (+ procedimentos na lista eletrônica). As ligações
   para as telas dão o mesmo sintoma da pane do componente (ADC/AHRS/NAV FALHA), de propósito.
3. Testes: 3 novos.

### D3: aba Manutenção (concluída)

1. `js/manutencao.js` (`Painel.manut`, `s.manut`): aba nova **Manutenção** com painel de disjuntores por barra
   (puxar/rearmar; disjuntor com curto dispara de novo), tabela de componentes (energia, TESTAR = BITE: OK / FALHA
   INTERNA / SEM ENERGIA; TROCAR resolve falha interna), tabela de ligações (TESTAR: OK / INTERROMPIDA / ORIGEM SEM
   ENERGIA; REPARAR) e o **registro de falhas** com hora: sintomas do ponto de vista de quem recebe ("TELAS: SEM DADOS
   DO ADC 2"), eventos elétricos e normalizações, sem dizer a causa.
2. Toda ação fica em `s.manut.acoes` (teste, troca de peça boa/ruim, reparo, disjuntor) para a avaliação da D4.
3. Ficha educativa de diagnóstico. Testes: 4 novos (202 no total). Conferido no navegador.

### D4: casos com avaliação (concluída)

1. `js/casos.js` (`Painel.casos`, `s.caso`): 7 casos (básico a avançado) no topo da aba Manutenção: pane interna do
   ADC 2; ligação ADC 2 → telas (relato que induz à troca do ADC); disjuntor do GPS esquecido aberto; TAWS em curto
   (disjuntor que dispara de novo); gerador 1; barra CC 2 (vários sistemas do lado 2 ao mesmo tempo); ligação
   FMS 1 → piloto automático. O avião vai para o solo em Guarulhos, o quadro de falhas do instrutor fica oculto.
2. Entrega: o aluno escolhe a causa raiz numa lista (componentes, disjuntores, ligações, fontes e barras). Nota 100,
   −15 por troca/reparo desnecessário, −30 pela causa errada, −2 por teste além de 12; avião com sintoma = nota 0.
3. A manutenção passou a testar e trocar/reparar geradores, retificadores e barras ("FONTES E BARRAS"); trocar um
   componente em curto libera o rearme do disjuntor.
4. Testes: 2 novos (cada caso tem sintoma e é resolvido com nota 100; troca no chute e causa errada). 204 no total.

### Depois da D4: ajustes (2026-12-09)

- **Fusão do FMS com prioridade fixa** GPS → DME/DME → VOR/DME (antes, a menor ANP: com o GPS inibido o FMS ia para o
  VOR/DME perto da estação). Na aba Radar e sensores, clicar em GPS, DME/DME ou VOR/DME inibe/habilita a fonte (o
  mesmo que INIBIR no POS REF). O POS REF mostra por que o DME/DME está inválido (0 EST, 1 EST, GEOM). 1 teste novo
  (205 no total).
- **Revisão geral**: aba Manutenção em três colunas que se reorganizam com a largura (passava da tela a 1280×720);
  encaixe na tela (`main.js`) por busca binária do maior zoom que cabe (antes, a estimativa de um passo descia até
  50% quando o conteúdo se reorganizava). Conferido no Edge sem janela: 6 abas × 2 cabines × com/sem modo educativo
  a 2560×1440 e 1280×720, sem rolagem e sem erros; a Manutenção também a 1920×1080 e 1366×768. README e `AGENTS.md`
  atualizados.

## Fase 9: uso do dia a dia, comunicações por dados e FMS (2026-12-09)

Pedido do usuário: focar em comunicações por dados e nos refinamentos do FMS, mais condições iniciais e uma tela que
junte o mapa aos painéis (protótipo aprovado antes de executar).

| Etapa | Conteúdo | Estado |
|-------|----------|--------|
| U1 Mapa ao lado | Botão no cabeçalho: o mapa do instrutor vira uma coluna fixa à esquerda, em qualquer aba | ✅ concluída |
| U2 Cenários | 9 cenários de operação, em grupos, e o montador de cenário | ✅ concluída |
| C1 CPDLC e ADS-C | Enlace, logon, mensagens, pedidos, troca de centro, ADS-C, SELCAL; páginas ATC; cartão do controle | ✅ concluída |
| F6 Refinamentos do FMS | FMS independentes, RTA fora do cruzeiro, arcos RF, vento medido, V1 com pista, arremetida manual | ✅ concluída |

### U1: mapa ao lado dos painéis (concluída)

1. Botão **Mapa ao lado** no cabeçalho: o cartão do mapa (um só SVG) sai da aba Instrutor e vai para uma coluna fixa à
   esquerda; a borda direita arrasta para mudar a largura; a escolha fica no armazenamento local.
2. Os painéis descontam a largura do mapa (`--mapa-w`) nas mesmas contas que já descontavam a barra do modo educativo,
   então se redimensionam de verdade em vez de só encolher por zoom. O encaixe é refeito quando o cabeçalho muda de
   altura ou o conteúdo da aba muda de tamanho.
3. Conferido no navegador: 6 abas, duas cabines, com e sem modo educativo, a 1920×1080, 2560×1440 e 1366×768.

### U2: cenários de operação e montador (concluída)

1. Cenários novos, com o FMS preparado e o piloto automático engatado: pronto para decolar (Guarulhos com a rota
   GRGL1; Brasília com a SID PAPID 2A), pouco antes do T/D para o Galeão, chegando à espera de PABEB com combustível
   contado, combustível curto com alternado, cruzeiro oceânico na UN873, motor 1 apagado em cruzeiro, RNP E 20L no
   Santos Dumont e curta final do ILS 10L com a perdida no FMS. A lista do instrutor ficou em grupos.
2. **Montar cenário**: qualquer aeroporto da base, pista e situação (solo, saída, final a 10 e a 4 NM, cruzeiro a
   40 NM); ILS sintonizado quando a base tem.
3. A pane que vem com um cenário (motor apagado) sai junto com ele.
4. Testes: 9 novos.

### C1: CPDLC, ADS-C e enlace (concluída)

1. `js/cpdlc.js` (`Painel.cpdlc`, `s.cpdlc`): enlace por VHF até 200 NM de um aeroporto da base e por satélite além
   disso; logon no centro da região (indicadores públicos dos ACC; fronteiras muito simplificadas); mensagens do
   controle em texto padronizado (subir/descer, direto, rota, offset, desvio, velocidade, código, chamar por voz, texto
   livre) com WILCO/UNABLE/STANDBY/ROGER; **CARREGAR** leva nível, direto, rota e offset ao FMS; malha fechada (a
   instrução aceita foi cumprida?); pedidos do piloto (nível, direto, desvio do tempo, velocidade, posição, texto) que
   o controle aprova, nega ou deixa para o instrutor; troca de centro anunciada e automática; ADS-C periódico e por
   ponto da rota; sem enlace, a instrução vem por voz (SELCAL).
2. CDU: tecla **ATC** (índice, LOGON/STATUS, MENSAGEM, PEDIDOS, REGISTRO) e tecla **CIA** (datalink da companhia).
3. Pedestal: painéis HF (luz SELCAL), SATCOM (LOG ON, CALL) e DATALINK (centro, enlace, ADS-C, MSG ATC) vivos.
4. Instrutor: cartão **Controle (CPDLC)** e falha **SATCOM**. CAS: MSG ATC, MSG ATC SEM RESPOSTA, SELCAL, CPDLC SEM
   ENLACE, SATCOM FALHA.
5. Atividade **CPDLC no oceano: logon, autorização e pedido de direto**; fichas de CPDLC, ADS-C, SATCOM e HF com
   valores ao vivo.
6. Testes: 7 novos + o percurso da atividade (222 no total). Conferido no navegador.

Limitações: conjunto reduzido de mensagens; sem ATN, temporizadores reais, contratos de ADS-C por evento de desvio nem
modo de emergência; HF sem voz nem sintonia; frequências de HF fictícias.

### F6: refinamentos do FMS (concluída)

1. **Arremetida manual**: botão **TOGA** no painel do piloto automático (tecla O). Potência máxima, 10° de arfagem,
   mantém o rumo, desarma a aproximação e libera a aproximação perdida do FMS (LNAV armado); a 400 ft do solo passa
   para IAS com potência de subida. O cenário de curta final passou a servir para treinar a perdida sem o voo guiado.
2. **V1 pela pista**: com a pista escolhida em DEP/ARR, a TAKEOFF REF mostra o comprimento e a distância de
   aceleração e parada (as contas do modelo de voo no solo); a V1 baixa até caber (piso VR − 25) e, se não couber,
   avisa PISTA CURTA. Não há cálculo de aceleração e decolagem com um motor.
3. **Vento medido nas previsões**: perto do nível de cruzeiro, o vento medido vale para os próximos 200 NM e o
   digitado para o resto; sem vento digitado, o medido vale para tudo. Também entra na conta do RTA.
4. **RTA na subida e na descida**: acima de 10.000 ft, a velocidade pode sair até 20 kt da econômica para cumprir a
   hora; restrições da rota continuam mandando.
5. **Pernas em arco (RF)**: voadas como arco de raio constante, com a inclinação que mantém o raio somada à correção
   do desvio; desenhadas como curva no mapa e no ND. O centro e o raio não são transcritos da carta: o arco é o que
   liga os dois fixos e termina tangente à perna seguinte. Só o ILS R 10R de Guarulhos tem perna RF por enquanto.
6. **FMS independentes**: no índice 2/2 do CDU, INDEPENDENTE separa os dados dos dois FMS (cada CDU altera só o seu);
   o botão da fonte troca qual deles guia o piloto automático; COPIAR leva os dados de um lado para o outro; DUAL
   volta a sincronizar com os dados da fonte. Aviso FMS INDEPENDENTES no CAS e mensagem FMS 1 E 2 DIFERENTES.
7. Testes: 5 novos (227 no total). Conferido no navegador a 2560 e 1280 px, duas cabines, com e sem modo educativo.

Fica para depois: procedimentos em mais aeroportos (depende de escolher quais cartas transcrever).

