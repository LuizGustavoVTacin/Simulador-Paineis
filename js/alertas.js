// Alertas da tripulação (CAS), calculados a partir do estado. Uma lista só, usada pelo EICAS (cabine glass) e
// pelos alertas gerais (MASTER WARNING / MASTER CAUTION) das duas cabines.
// Níveis: 'w' = alerta (vermelho, ação imediata), 'c' = atenção (âmbar), 'a' = aviso (branco, informação).
// Observação didática: pitot ou estática obstruídos não geram mensagem de FALHA — o sistema não "sabe" qual dado está
// errado. O comparador só avisa que os dois ADC discordam (IAS/ALT DIFERENTE); a reserva ajuda a decidir qual usar.
(function () {
  const noAr = s => s.altitude > s.env.terrain + 50;
  const lk = (s, id) => !Painel.dados || Painel.dados.intacta(s, id);
  const pw = (s, id) => !Painel.energia || Painel.energia.alimentado(s, id);
  // Fontes e barras do sistema elétrico (energia.js); sem ele, tudo normal.
  const NORMAL = { ger: [true, true], ca: [true, true], tru: [true, true], cc: [true, true], soBateria: false };
  const el = s => Painel.energia ? Painel.energia.calcular(s) : NORMAL;

  const REGRAS = [
    // ----- Alertas (vermelho) -----
    ['fogo1', 'w', 'FOGO MOTOR 1', s => !!s.falhas.fogo1],
    ['fogo2', 'w', 'FOGO MOTOR 2', s => !!s.falhas.fogo2],
    ['estol', 'w', 'ESTOL', s => s.warn.stall],
    ['sobrevel', 'w', 'SOBREVELOCIDADE', s => s.warn.overspeed],
    ['trem', 'w', 'TREM NÃO BAIXADO', s => s.warn.gear],
    ['tcasRa', 'w', 'TCAS RA', s => !!(s.tcas && s.tcas.ra)],
    // ----- Atenção (âmbar) -----
    ['apDesl', 'c', 'AP DESLIGADO', s => !!(s.ap && s.ap.aviso > 0)],
    ['motor1', 'c', 'MOTOR 1 PARADO', s => noAr(s) && !s.eng[0].running],
    ['motor2', 'c', 'MOTOR 2 PARADO', s => noAr(s) && !s.eng[1].running],
    ['poleo1', 'c', 'PRESSÃO ÓLEO 1', s => s.eng[0].oilP < 15],
    ['poleo2', 'c', 'PRESSÃO ÓLEO 2', s => s.eng[1].oilP < 15],
    ['ger1', 'c', 'GERADOR 1', s => !el(s).ger[0]],
    ['ger2', 'c', 'GERADOR 2', s => !el(s).ger[1]],
    ['ca1', 'c', 'BARRA CA 1 SEM ENERGIA', s => !el(s).ca[0]],
    ['ca2', 'c', 'BARRA CA 2 SEM ENERGIA', s => !el(s).ca[1]],
    ['tru1', 'c', 'RETIF. 1 FALHA', s => el(s).ca[0] && !el(s).tru[0]],
    ['tru2', 'c', 'RETIF. 2 FALHA', s => el(s).ca[1] && !el(s).tru[1]],
    ['cc1', 'c', 'BARRA CC 1 SEM ENERGIA', s => !el(s).cc[0]],
    ['cc2', 'c', 'BARRA CC 2 SEM ENERGIA', s => !el(s).cc[1]],
    ['soBat', 'c', 'SÓ BATERIA', s => el(s).soBateria],
    ['hid1', 'c', 'HIDR 1 PRESSÃO BAIXA', s => s.eng[0].n2 < 45],
    ['hid2', 'c', 'HIDR 2 PRESSÃO BAIXA', s => s.eng[1].n2 < 45],
    ['comb', 'c', 'COMBUSTÍVEL BAIXO', s => s.warn.lowFuel],
    ['ahrs', 'c', 'AHRS 1 FALHA', s => !!s.falhas.ahrs || !pw(s, 'AHRS1') || !lk(s, 'AHRS1-TELAS')],
    ['ahrs2', 'c', 'AHRS 2 FALHA', s => !!s.falhas.ahrs2 || !pw(s, 'AHRS2') || !lk(s, 'AHRS2-TELAS')],
    ['fmsGps', 'c', 'FMS SEM GPS', s => !!(s.sens && s.sens.gps.valid) && !lk(s, 'GPS-FMS')],
    ['fmsIrs', 'c', 'FMS SEM IRS', s => !!(s.sens && s.sens.irs.valid) && !lk(s, 'IRS-FMS')],
    ['fmsFgc', 'c', 'AP SEM DADOS DO FMS', s => !!(Painel.fmsSis && Painel.fmsSis.inop(s) && !Painel.fmsSis.falhou(s, Painel.fmsSis.sis(s).fonte))],
    ['adc1f', 'c', 'ADC 1 FALHA', s => !!(s.ind && s.ind.adc && !s.ind.adc[0].ok)],
    ['adc2f', 'c', 'ADC 2 FALHA', s => !!(s.ind && s.ind.adc && !s.ind.adc[1].ok)],
    ['fmsInd', 'a', 'FMS INDEPENDENTES', s => !!(Painel.fmsSis && Painel.fmsSis.indep(s))],
    ['fms1f', 'c', 'FMS 1 FALHA', s => !!(Painel.fmsSis && Painel.fmsSis.falhou(s, 1))],
    ['fms2f', 'c', 'FMS 2 FALHA', s => !!(Painel.fmsSis && Painel.fmsSis.falhou(s, 2))],
    ['fgc', 'c', 'AP FALHA', s => !pw(s, 'FGC')],
    ['xpdr', 'c', 'TRANSPONDER FALHA', s => !pw(s, 'XPDR')],
    ['dl', 'a', 'DATALINK FALHA', s => !!s.falhas.datalink || !pw(s, 'DATALINK')],
    ['sat', 'a', 'SATCOM FALHA', s => !!s.falhas.satcom],
    ['atcAtraso', 'c', 'MSG ATC SEM RESPOSTA', s => !!(Painel.cpdlc && Painel.cpdlc.atrasada(s))],
    ['atcMsg', 'a', 'MSG ATC', s => !!(Painel.cpdlc && Painel.cpdlc.abertas(s).length && !Painel.cpdlc.atrasada(s))],
    ['selcal', 'a', 'SELCAL', s => !!(Painel.cpdlc && Painel.cpdlc.estado(s).selcal)],
    ['semEnlace', 'a', 'CPDLC SEM ENLACE', s => !!(Painel.cpdlc && Painel.cpdlc.conectado(s) && !Painel.cpdlc.enlace(s))],
    ['cmpIas', 'c', 'IAS DIFERENTE', s => !!(s.ind && s.ind.cmp && s.ind.cmp.ias)],
    ['cmpAlt', 'c', 'ALT DIFERENTE', s => !!(s.ind && s.ind.cmp && s.ind.cmp.alt)],
    ['cmpHdg', 'c', 'HDG DIFERENTE', s => !!(s.ind && s.ind.cmp && s.ind.cmp.hdg)],
    ['mag', 'c', 'AHRS 1 SEM MAGNETÔMETRO', s => !!s.falhas.mag && !s.falhas.ahrs],
    ['irs', 'c', 'IRS FALHA', s => s.sens && (!pw(s, 'IRS') || s.sens.irs.estado === 'FAULT' || (noAr(s) && s.sens.irs.estado === 'SEM ALINH.'))],
    ['gps', 'c', 'GPS SEM POSIÇÃO', s => s.sens && !s.sens.gps.valid],
    ['raim', 'c', 'GPS SEM INTEGRIDADE', s => s.sens && s.sens.gps.valid && !s.sens.gps.raim],
    ['rnp', 'c', 'UNABLE RNP', s => s.sens && s.sens.fusao.unable],
    ['nav1', 'c', 'NAV 1 FALHA', s => !!s.falhas.nav1 || !pw(s, 'NAV1') || !lk(s, 'NAV1-TELAS')],
    ['nav2', 'c', 'NAV 2 FALHA', s => !!s.falhas.nav2 || !pw(s, 'NAV2') || !lk(s, 'NAV2-TELAS')],
    ['adf', 'c', 'ADF FALHA', s => !!s.falhas.adf || !pw(s, 'ADF')],
    ['taws', 'c', 'TAWS FALHA', s => !!s.falhas.taws || !pw(s, 'TAWS')],
    ['tcasTa', 'c', 'TRÁFEGO', s => !!(s.tcas && s.tcas.ta && !s.tcas.ra)],
    // ----- Avisos (branco) -----
    ['corte1', 'a', 'CORTE COMBUSTÍVEL 1', s => s.motorCtl[0].corte || s.motorCtl[0].punho],
    ['corte2', 'a', 'CORTE COMBUSTÍVEL 2', s => s.motorCtl[1].corte || s.motorCtl[1].punho],
    ['ext1', 'a', 'EXTINTOR 1 DESCARREGADO', s => !s.motorCtl[0].garrafa],
    ['ext2', 'a', 'EXTINTOR 2 DESCARREGADO', s => !s.motorCtl[1].garrafa],
    ['irsAl', 'a', 'IRS ALINHANDO', s => s.sens && s.sens.irs.estado === 'ALIGN' && s.sens.irs.alinh < 1],
    ['ahrsLivre', 'a', 'AHRS EM GIRO LIVRE', s => s.sens && s.sens.ahrs.modo === 'LIVRE' && !s.falhas.ahrs],
    ['terrInib', 'a', 'TERR INIBIDO', s => !!(s.taws && s.taws.inib)],
    ['adc2', 'a', 'ADC 2 EM USO', s => s.sel.adc === 2],
    ['ahrsSel2', 'a', 'AHRS 2 EM USO', s => s.sel.ahrs === 2],
    ['yd', 'a', 'YD DESLIGADO', s => noAr(s) && !!s.ap && !s.ap.yd],
  ];

  // Lista de mensagens ativas, em ordem de prioridade (vermelho, âmbar, branco).
  function lista(s) {
    const out = [];
    if (Painel.energia && !Painel.energia.ok(s)) return out; // sem energia: sem EICAS
    for (const [id, nivel, txt, cond] of REGRAS) if (cond(s)) out.push({ id, nivel, txt });
    const ord = { w: 0, c: 1, a: 2 };
    return out.sort((a, b) => ord[a.nivel] - ord[b.nivel]);
  }

  Painel.alertas = { REGRAS, lista };
})();
