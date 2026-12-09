// Procedimentos de saída (SID), chegada (STAR) e aproximação (IAC) para o FMS, transcritos à mão das cartas
// publicadas no AISWEB (DECEA). As coordenadas dos fixos vêm do cadastro público do DECEA (js/navdb-rotas.js); aqui
// só a sequência, as restrições e as esperas. Uso DIDÁTICO: não usar para navegação real; confira sempre a carta.
//
// Simplificações (o FMS daqui só tem pernas ponto a ponto):
//  - pernas em arco (RF) são voadas em linha reta entre os fixos;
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
          nota: 'GR009 → GR008 é um arco (RF) na carta.',
          pernas: [['GR283', 'A', 7000], ['GR009', 'A', 5500, null, 180], ['GR008', 'A', 4800], ['GR007', 'W', 4100, 4000],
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
  };
})();
