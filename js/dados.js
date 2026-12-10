// Barramentos de dados (etapa Diagnóstico D2), conceituais: quem manda dados para quem. Uma ligação interrompida
// (falha "bus<ID>", ex.: busADC2-TELAS) faz o consumidor perder o dado mesmo com o componente de origem bom e
// alimentado. Na cabine o sintoma pode ser igual ao de uma pane do componente (ex.: bandeiras IAS/ALT); a diferença
// aparece na manutenção: o teste do componente passa, mas o dado não chega. Sem bits nem protocolos (fora do escopo).
(function () {
  const LIGACOES = {
    'ADC1-TELAS': ['ADC1', 'TELAS', 'ADC 1 → telas (velocidade e altitude)'],
    'ADC2-TELAS': ['ADC2', 'TELAS', 'ADC 2 → telas (velocidade e altitude)'],
    'AHRS1-TELAS': ['AHRS1', 'TELAS', 'AHRS 1 → telas (atitude e rumo)'],
    'AHRS2-TELAS': ['AHRS2', 'TELAS', 'AHRS 2 → telas (atitude e rumo)'],
    'NAV1-TELAS': ['NAV1', 'TELAS', 'NAV 1 → telas (VOR/ILS no HSI)'],
    'NAV2-TELAS': ['NAV2', 'TELAS', 'NAV 2 → telas (VOR/ILS no HSI)'],
    'GPS-FMS': ['GPS', 'FMS', 'GPS → FMS 1 e 2 (posição)'],
    'IRS-FMS': ['IRS', 'FMS', 'IRS → FMS 1 e 2 (posição inercial)'],
    'FMS1-FGC': ['FMS1', 'FGC', 'FMS 1 → piloto automático (LNAV/VNAV)'],
    'FMS2-FGC': ['FMS2', 'FGC', 'FMS 2 → piloto automático (LNAV/VNAV)'],
  };
  // A ligação física está boa? (independe da origem)
  const intacta = (s, id) => !(s.falhas && s.falhas['bus' + id]);
  // O dado chega? (ligação boa + origem alimentada)
  function chega(s, id) {
    const L = LIGACOES[id]; if (!L) return true;
    return intacta(s, id) && (!Painel.energia || Painel.energia.alimentado(s, L[0]));
  }
  Painel.dados = { LIGACOES, intacta, chega };
})();
