// Procedimentos de saída (SID), chegada (STAR) e aproximação (IAC) para o FMS, transcritos à mão das cartas
// publicadas no AISWEB (DECEA). As coordenadas dos fixos vêm do cadastro público do DECEA (js/navdb-rotas.js); aqui
// só a sequência, as restrições e as esperas. Uso DIDÁTICO: não usar para navegação real; confira sempre a carta.
//
// Simplificações (o FMS daqui só tem pernas ponto a ponto):
//  - pernas em arco (RF, 6º item da perna) são voadas como arco de raio constante que termina TANGENTE à perna seguinte, calculado
//    dos dois fixos (o centro e o raio da carta não são transcritos); as distâncias das previsões usam a corda;
//  - pernas "rumo até altitude" viram um ponto condicional "(6000)" no rumo publicado, a uma distância estimada
//    pela subida (≈ 400 ft por NM a partir da altitude de decisão);
//  - restrições: 'A' = na altitude ou acima, 'B' = na ou abaixo, '@' = na altitude, 'W' = janela (a1 máx., a2 mín.).
//    Na carta: valor sublinhado = ou acima; com barra em cima = ou abaixo; as duas = na altitude. Conferidas com a
//    carta ampliada (recorte do PDF), não só a página inteira.
//  - STAR: as transições vêm ANTES das pernas comuns; SID: depois.
//
// Perna: [fixo, tipo, a1, a2, velMáx]. Pseudo-ponto: { id, de, rumo (magnético), nm, tipo, a1 } a partir do fixo "de".
// esperas: esperas publicadas (curso de aproximação magnético, lado 'D'/'E', minutos) — o piloto pode usá-las no HOLD.
(function () {
  const FL = n => n * 100;
  Painel.PROCEDIMENTOS = {
    SBGR: {
      sid: [
        { nome: 'AMVUL6A', pistas: ['10L'], fonte: 'SBGR_SID_04T, AIRAC AMDT 2610A1 01 OCT 26',
          nota: 'RNAV 1. Gradiente mínimo 5 % até AMVUL.',
          pernas: [['AMVUL'], ['GR222', 'B', FL(100)], ['GR217', 'A', FL(100)], ['GR321']],
          trans: {
            ORONU: [['GR223', 'A', FL(180)], ['GR224', 'A', FL(250)], ['ORONU']],
            GERKA: [['GR223', 'A', FL(180)], ['GR224', 'A', FL(250)], ['ORONU'], ['GERKA']],
            GERTU: [['GR223', 'A', FL(180)], ['GR224', 'A', FL(250)], ['ORONU'], ['GERKA'], ['GERTU']],
            ISMOB: [['GR223', 'A', FL(180)], ['GR224', 'A', FL(250)], ['ORONU'], ['ISMOB']],
            VUMEV: [['VUMEV']],
            NUXEL: [['VUMEV'], ['NUXEL']],
          } },
      ],
      star: [
        { nome: 'EDMUS2A', pistas: ['10L', '10R'], fonte: 'SBGR_STAR_04G, AIRAC AMDT 2609A1 03 SEP 26',
          pernas: [['EDMUS', 'B', FL(260)], ['NIBVO'], ['POLYP', 'B', FL(150)], ['GR284', 'A', FL(110)], ['GR286', '@', FL(110)],
            ['GR283', '@', FL(100)], ['GR287', 'B', FL(90)], ['GR288', 'W', 8000, 7000], ['GR289', 'B', 7000], ['LOMEN', 'A', 6000]],
          esperas: { EDMUS: { crs: 279, lado: 'D' }, POLYP: { crs: 275, lado: 'D' } } },
      ],
      app: [
        { nome: 'ILS10L', rotulo: 'ILS N 10L', pista: '10L', ils: 'IUC', fonte: 'SBGR_IAC_05E, AIRAC AMDT 2209A1 08 SEP 22',
          pernas: [['LOMEN', 'A', 6000], ['VUTBU', 'A', 5100, null, 210], ['ISNAP', '@', 4250], ['RW10L', '@', 2500]],
          perdida: [{ id: '(6000)', de: 'RW10L', rumo: 95, nm: 8.9, tipo: 'A', a1: 6000 }, 'DISC'] },
        { nome: 'ILS10R', rotulo: 'ILS R 10R', pista: '10R', ils: 'IGH', fonte: 'SBGR_IAC_05Z, AIRAC AMDT 2504A1 17 APR 25',
          nota: 'GR009 → GR008 é um arco (RF) na carta; aqui, o arco que termina tangente à perna GR008 → GR007.',
          pernas: [['GR283', 'A', 7000], ['GR009', 'A', 5500, null, 180], ['GR008', 'A', 4800, null, null, 'RF'], ['GR007', 'W', 4100, 4000],
            ['GR006', '@', 3620], ['RW10R', '@', 2500]],
          perdida: [{ id: '(3300)', de: 'RW10R', rumo: 95, nm: 1.6, tipo: 'A', a1: 3300 }, ['ISIMU', 'A', 6000, null, 230]],
          esperaPerdida: { ISIMU: { crs: 130, lado: 'D' } } },
      ],
    },
    SBGL: {
      sid: [
        { nome: 'TIVRO1A', pistas: ['10'], fonte: 'SBGL_SID_04S, AIRAC AMDT 2109A1 09 SEP 21',
          nota: 'RNAV 1, GNSS.',
          pernas: [['UTMIP'], ['ISVUL', 'A', 6000, null, 230], ['EVSOB', 'A', FL(90)], ['TIVRO']],
          trans: { NAXOP: [['ARSOV', 'A', FL(240)], ['NAXOP']], BITAK: [['BITAK']] } },
      ],
      star: [
        { nome: 'PABEB1A', pistas: ['10'], fonte: 'SBGL_STAR_04W, AIRAC AMDT 2507A1 10 JUL 25',
          nota: 'RNAV 1, GNSS. Sem transição, começa em PABEB.',
          pernas: [['PABEB', 'A', FL(120)], ['VUSRA'], ['GL041', 'A', FL(80)], ['BITOX', 'A', 6400]],
          trans: {
            KOLBI: [['KOLBI'], ['ROPAS', 'B', FL(280)], ['ILTIT'], ['KABUK', 'B', FL(220)], ['WJ001', 'A', FL(210)]],
            AKNUB: [['AKNUB'], ['ROPAS', 'B', FL(280)], ['ILTIT'], ['KABUK', 'B', FL(220)], ['WJ001', 'A', FL(210)]],
            VUREP: [['VUREP']],
          },
          esperas: { KABUK: { crs: 26, lado: 'D' }, PABEB: { crs: 87, lado: 'E' } } },
      ],
      app: [
        { nome: 'ILS10', rotulo: 'ILS T 10', pista: '10', ils: 'ITB', fonte: 'SBGL_IAC_01E, AIRAC AMDT 2507A1 10 JUL 25',
          pernas: [['BITOX', 'A', 6400], ['SUNSI', 'A', 3900], ['GAVUG', 'A', 3500], ['GL008', 'A', 2800], ['GL167', '@', 1670], ['RW10', '@', 80]],
          perdida: [{ id: '(2000)', de: 'RW10', rumo: 97, nm: 4.5, tipo: 'A', a1: 2000 }, ['PCX', 'A', 7000]],
          esperaPerdida: { PCX: { crs: 292, lado: 'D' } },
          esperas: { BITOX: { crs: 97, lado: 'D' } } },
      ],
    },
    SBSP: {
      sid: [
        { nome: 'UGTIX2A', pistas: ['17R', '17L'], fonte: 'SBSP_SID_02E, AIRAC AMDT 2610A1 01 OCT 26',
          nota: 'RNAV 1. Proa 169 até 3600 ft, depois SP104 (sobrevoo). Gradiente mínimo 6 % até 3600 ft.',
          pernas: [{ id: '(3600)', de: 'RW17R', rumo: 169, nm: 2.4, tipo: 'A', a1: 3600 }, ['SP104', null, null, null, 250],
            ['SP106', '@', 7500], ['UTKOM'], ['SP084', 'A', FL(100)], ['SP086', 'A', FL(130)], ['UGTIX', 'A', FL(240)]],
          trans: {
            GERTU: [['SP087', 'A', FL(250)], ['SP088'], ['GERTU']],
            ASETA: [['LESSA'], ['ASETA']],
            VURDU: [['LESSA'], ['VURDU']],
            EGEVA: [['LESSA'], ['VURDU'], ['EGEVA']],
          } },
        { nome: 'BAIAN3A', pistas: ['17R', '17L'], fonte: 'SBSP_SID_02K, AIRAC AMDT 2610A1 01 OCT 26',
          nota: 'RNAV 1. Proa 169 até 3400 ft, curva à esquerda para SP102. Gradiente mínimo 5 % até 3400 ft.',
          pernas: [{ id: '(3400)', de: 'RW17R', rumo: 169, nm: 1.9, tipo: 'A', a1: 3400 }, ['SP102'], ['BAIAN']],
          trans: {
            VUMEV: [['SP103', 'A', FL(140)], ['ISOXO', 'A', FL(170)], ['ORIMU', 'A', FL(220)], ['VUMEV']],
            NUXEL: [['SP103', 'A', FL(140)], ['ISOXO', 'A', FL(170)], ['ORIMU', 'A', FL(220)], ['VUMEV'], ['NUXEL']],
            NIBRU: [['NIBRU']],
            UREMI: [['UREMI']],
          } },
      ],
      star: [
        { nome: 'ORESU1A', pistas: ['17R', '17L'], fonte: 'SBSP_STAR_01Y, AIRAC AMDT 2609A1 03 SEP 26',
          nota: 'RNAV 1. SP031 não consta no cadastro de fixos do DECEA: posto a 10 NM de ORESU no curso 234 da carta.',
          pernas: [['ORESU', 'W', FL(170), FL(130)], ['PRUMO', 'A', FL(120)], ['IROPU', 'W', FL(90), 8000], ['LUVDI', 'A', 5500]],
          trans: {
            ENTIT: [['ENTIT', 'B', FL(270)], ['OTAGA'], ['NEKIG', 'B', FL(230)], ['MAVKA'],
              { id: 'SP031', de: 'ORESU', rumo: 54, nm: 10.0, tipo: 'A', a1: FL(200) }],
            UTLOT: [['UTLOT'], ['RUSTE', 'W', FL(240), FL(200)]],
          },
          esperas: { ENTIT: { crs: 245, lado: 'D' }, SP031: { crs: 234, lado: 'D' }, UTLOT: { crs: 151, lado: 'D' },
            RUSTE: { crs: 151, lado: 'D' }, ORESU: { crs: 190, lado: 'D' }, IROPU: { crs: 190, lado: 'D' } } },
      ],
      app: [
        { nome: 'ILSX17R', rotulo: 'ILS X 17R', pista: '17R', ils: 'ISP', fonte: 'SBSP_IAC_00P, AIRAC AMDT 2608A1 06 AUG 26',
          pernas: [['LUVDI', 'A', 5500], ['GERSU', 'A', 4700], ['URUTA', '@', 4020], ['RW17R', '@', 2640]],
          perdida: [{ id: '(3400)', de: 'RW17R', rumo: 169, nm: 1.5, tipo: 'A', a1: 3400 }, ['KOMGU', 'A', 5500]],
          esperaPerdida: { KOMGU: { crs: 349, lado: 'E' } } },
      ],
    },
    SBRJ: {
      sid: [
        { nome: 'EVKOX2C', pistas: ['20L'], fonte: 'SBRJ_SID_02U, AIRAC AMDT 2611A1 29 OCT 26',
          nota: 'RNAV 1. Só categorias A, B e C. Referências visuais até LOKOD. Gradiente mínimo 4,3 % até 5000 ft.',
          pernas: [['LOKOD'], ['EVSOB', null, null, null, 220], ['EVKOX', 'W', FL(80), 5000]],
          trans: {
            ESORU: [['DOVDA', 'A', FL(100)], ['EVLOG', 'A', FL(140)], ['RJ003'], ['RJ004'], ['ESORU']],
            NAXOP: [['TIVRO'], ['ARSOV', 'A', FL(240)], ['NAXOP']],
            BITAK: [['TIVRO'], ['BITAK']],
          } },
      ],
      star: [
        { nome: 'GELUT1A', pistas: ['02R', '20L'], fonte: 'SBRJ_STAR_02T, AIRAC AMDT 2611A1 29 OCT 26',
          nota: 'RNAV 1. Só categorias A, B e C. A transição TOKIM passa sobre o VOR SCR.',
          pernas: [['ASALU', '@', 7000], ['GELUT', '@', 6000]],
          trans: {
            KEVUN: [['KEVUN'], ['RJ313'], ['RJ307', 'W', FL(110), FL(90)], ['RJ021'], ['RJ308', '@', FL(80)]],
            TOKIM: [['TOKIM', 'B', FL(230), null, 250], ['KOSRU'], ['GETVU', 'W', FL(100), FL(80)], ['GIMPI', 'B', FL(80)],
              ['RJ017', '@', 7000], ['SCR']],
          },
          esperas: { TOKIM: { crs: 180, lado: 'E' }, KOSRU: { crs: 180, lado: 'E' }, KEVUN: { crs: 99, lado: 'D' } } },
      ],
      app: [
        { nome: 'RNPE20L', rotulo: 'RNP E 20L', pista: '20L', fonte: 'SBRJ_IAC_00M, AIRAC AMDT 2611A1 29 OCT 26',
          nota: 'RNP APCH para circular (categorias A, B e C): MAPT em RJ941 (MDA 900 ft); dali a trajetória visual ' +
            'definida (pela ponte, curva para a pista) vira uma reta até a cabeceira.',
          pernas: [['GELUT', '@', 6000], ['KOXUN', '@', 4800], ['RJ031', 'A', 3000], ['RJ107', '@', 1980, null, 160],
            ['RJ941', '@', 900], ['RW20L', '@', 60]],
          perdida: [['RJ942', 'A', 1400, null, 200], ['RJ943'], ['RJ249', 'A', 4000]],
          esperaPerdida: { RJ249: { crs: 340, lado: 'D' } },
          esperas: { GELUT: { crs: 88, lado: 'D' } } },
      ],
    },
    SBBR: {
      sid: [
        { nome: 'PAPID2A', pistas: ['11L'], fonte: 'SBBR_SID_00M, AIRAC AMDT 2611A1 29 OCT 26',
          nota: 'RNAV 1, GNSS. Proa 108 até 4100 ft, curva à direita para LIVEV. O VOR GNV (transição GNV) não consta na base.',
          pernas: [{ id: '(4100)', de: 'RW11L', rumo: 108, nm: 1.5, tipo: 'A', a1: 4100 }, ['LIVEV', 'B', 9000], ['PAPID']],
          trans: {
            TIPTU: [['BR051', 'A', FL(110)], ['MOXOB'], ['TIPTU']],
            SIREM: [['BR148', 'A', FL(110)], ['UMSUB'], ['SIREM']],
            KUKOL: [['BR148', 'A', FL(110)], ['UMSUB'], ['KUKOL']],
          } },
      ],
      star: [
        { nome: 'IRULA1A', pistas: ['11L', '11R'], fonte: 'SBBR_STAR_01I, AIRAC AMDT 2611A1 29 OCT 26',
          nota: 'RNAV 1. Em SIPIG o mínimo pode ser 7000 ft, conforme a aproximação em uso.',
          pernas: [['IRULA', 'B', FL(220)], ['BR153', 'B', 10000], ['BR033', null, null, null, 220], ['SIPIG', 'A', 6000, null, 190]],
          trans: { AZOIC: [['AZOIC']], PABIN: [['PABIN']], VUDOT: [['VUDOT']], ILPAV: [['ILPAV']] },
          esperas: { IRULA: { crs: 10, lado: 'E' } } },
      ],
      app: [
        { nome: 'ILSY11L', rotulo: 'ILS Y 11L', pista: '11L', ils: 'IBR', fonte: 'SBBR_IAC_02B, AIRAC AMDT 2611A1 29 OCT 26',
          nota: 'Aproximações paralelas independentes.',
          pernas: [['SIPIG', 'A', 7000], ['MOVDO', 'A', 6500], ['TODIT', 'A', 6500], ['DIBUB', '@', 6200], ['RW11L', '@', 3500]],
          perdida: [{ id: '(4000)', de: 'RW11L', rumo: 108, nm: 1.0, tipo: 'A', a1: 4000 }, ['EDVIV', 'A', 6000]],
          esperaPerdida: { EDVIV: { crs: 61, lado: 'E' } } },
      ],
    },
  };

  // Rotas da companhia (CO ROUTE) fictícia: procedimentos acima + aerovias do DECEA (js/navdb-rotas.js), escolhidas
  // pelo menor número de trechos entre o fim da saída e o início da chegada. rota: fixo (direto) ou [aerovia, até].
  Painel.ROTAS_CIA = {
    GRGL1: { orig: 'SBGR', dest: 'SBGL', pistaDep: '10L', sid: 'AMVUL6A', sidTrans: 'NUXEL',
      rota: [['Z47', 'DAMTA'], ['UZ42', 'VUREP']], star: 'PABEB1A', starTrans: 'VUREP', app: 'ILS10' },
    GLGR1: { orig: 'SBGL', dest: 'SBGR', pistaDep: '10', sid: 'TIVRO1A', sidTrans: 'BITAK',
      rota: [['UN857', 'UDIRA'], ['UZ1', 'PCX'], ['UZ4', 'KIGUV'], ['UZ50', 'SIDUR'], ['UZ10', 'EDMUS']],
      star: 'EDMUS2A', app: 'ILS10L' },
    GLGR2: { orig: 'SBGL', dest: 'SBGR', pistaDep: '10', sid: 'TIVRO1A', sidTrans: 'BITAK',
      rota: [['UN857', 'UDIRA'], ['UZ1', 'PCX'], ['UZ4', 'KIGUV'], ['UZ50', 'SIDUR'], ['UZ10', 'EDMUS']],
      star: 'EDMUS2A', app: 'ILS10R' },
    SPRJ1: { orig: 'SBSP', dest: 'SBRJ', pistaDep: '17R', sid: 'BAIAN3A', sidTrans: 'NIBRU',
      rota: [['UZ171', 'KEVUN']], star: 'GELUT1A', starTrans: 'KEVUN', app: 'RNPE20L' },
    RJGR1: { orig: 'SBRJ', dest: 'SBGR', pistaDep: '20L', sid: 'EVKOX2C', sidTrans: 'ESORU',
      rota: [['Z10', 'EDMUS']], star: 'EDMUS2A', app: 'ILS10L' },
    SPBR1: { orig: 'SBSP', dest: 'SBBR', pistaDep: '17R', sid: 'UGTIX2A', sidTrans: 'GERTU',
      rota: [['UM423', 'MEVIK'], ['UZ5', 'VUDOT']], star: 'IRULA1A', starTrans: 'VUDOT', app: 'ILSY11L' },
    BRSP1: { orig: 'SBBR', dest: 'SBSP', pistaDep: '11L', sid: 'PAPID2A', sidTrans: 'KUKOL',
      rota: [['UM532', 'ILPAV'], ['UZ31', 'UTLOT']], star: 'ORESU1A', starTrans: 'UTLOT', app: 'ILSX17R' },
  };
})();
