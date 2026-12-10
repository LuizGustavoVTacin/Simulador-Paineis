// Modo educativo avançado: barra lateral com fichas detalhadas (conteúdo em conteudo-educativo.js).
// Passar o mouse mostra a ficha; clicar fixa (Esc ou novo clique solta). Cada ficha ligada a algo simulado tem
// um quadro "Agora no simulador" com os valores atuais, atualizado enquanto a ficha está aberta (VIVO).
(function () {
  const { EDU, CATS } = Painel.conteudo;
  const { mod } = Painel.util;
  const nf = (v, d = 0) => (v == null || isNaN(v)) ? '—' : (+v).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pad3 = h => String(Math.round(mod(h, 360)) % 360).padStart(3, '0');
  const sinal = v => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v));
  const fq = (v, d = 2) => nf(v, d);
  const rec = r => !r ? '—' : r.falha ? 'receptor em pane' : r.valid ? `${r.id}${r.dmeValid ? ` · ${nf(r.dme, 1)} NM` : ''}` : r.dmeValid ? `só DME ${nf(r.dme, 1)} NM` : 'sem sinal';
  const M = { ROL: 'ROL', HDG: 'HDG', VOR: 'NAV (VOR)', LOC: 'LOC', BC: 'BC', LNAV: 'LNAV', PIT: 'PIT', ALT: 'ALT', ALTS: 'ALT*', VS: 'VS', IAS: 'IAS', GS: 'GS', VNAV: 'VNAV' };
  const motor = (s, f) => `${f(s.eng[0])} · ${f(s.eng[1])}`;

  // ---------- Valores ao vivo por ficha: lista de [rótulo, valor] lida do estado ----------
  const VIVO = {
    asi: s => [['Indicada (principal) · reserva', `${nf(s.ind.ias)} · ${nf(s.ias)} kt`], ['Verdadeira (TAS)', `${nf(s.tas)} kt (+${nf((s.tas / Math.max(1, s.ias) - 1) * 100)} %)`],
      ['Mach', nf(s.mach, 3)], ['Vmo/Mmo nesta altitude', `${nf(Painel.sim.vmoAt(s.altitude))} kt`], ['Estol (flaps e inclinação atuais)', `${nf(Painel.sim.vEstol(s.flaps, s.roll))} kt`]],
    adi: s => [['Arfagem · inclinação', `${nf(s.pitch, 1)}° · ${nf(s.roll, 1)}°`], ['Derrapagem (bola)', nf(s.slip, 2)], ['Ângulo de ataque', `${nf(s.aoa, 1)}°`],
      ['AHRS', s.ind.attOk ? 'atitude válida' : 'EM PANE (bandeira ATT)'], ['Diretor de voo', s.fd && s.fd.on ? `comanda ${nf(s.fd.pitch, 1)}° arfagem, ${nf(s.fd.roll, 1)}° inclinação a mais` : 'desligado']],
    alt: s => [['Indicada (principal)', `${nf(s.altInd)} ft`], ['Verdadeira', `${nf(s.altitude)} ft`], ['Ajuste (QNH) · QNH real', `${s.sel.qnh} · ${s.env.qnh} hPa`],
      ['Erro pelo ajuste', `${sinal((s.sel.qnh - s.env.qnh) * 27)} ft`], ['Altitude selecionada', `${nf(s.sel.alt)} ft`]],
    ivsi: s => [['Indicada · verdadeira', `${nf(s.ind.vs)} · ${nf(s.vs)} ft/min`], ['Ângulo da trajetória', `${nf(Math.atan2(s.vs / 101.27, Math.max(1, s.gs)) * 57.3, 1)}°`]],
    hsi: s => { const h = s.hsi || {}; return [['Fonte · curso', `${h.fonte} · ${pad3(h.crs || 0)}°`], ['Desvio', h.valid ? `${nf(h.dev, 2)} pontos ${h.dev > 0 ? '(curso à direita)' : h.dev < 0 ? '(curso à esquerda)' : ''}` : 'bandeira (sem sinal)'],
      ['TO/FROM', h.valid && !h.ils && h.fonte !== 'FMS' ? (h.from ? 'FROM (afastando)' : 'TO (aproximando)') : '—'], ['Distância', h.dme != null ? `${nf(h.dme, 1)} NM` : '—'], ['Rumo indicado · GS', `${pad3(s.ind.hdg)}° · ${nf(s.gs)} kt`]]; },
    rmi: s => (s.rmi || []).map((p, i) => [`Ponteiro ${i + 1} (${p.fonte})`, p.valid ? `marcação ${pad3(p.brg)}° · radial/cauda ${pad3(p.brg + 180)}°` : 'sem sinal']),
    reversao: s => { const a = s.ind.adc || [{ ias: 0, alt: 0 }, { ias: 0, alt: 0 }]; return [['Fonte ADC · AHRS', `${s.sel.adc === 2 ? 2 : 1} · ${s.sel.ahrs === 2 ? 2 : 1}`], ['Velocidade ADC 1 / 2', `${nf(a[0].ias)} / ${nf(a[1].ias)} kt`], ['Altitude ADC 1 / 2', `${nf(a[0].alt)} / ${nf(a[1].alt)} ft`], ['Reserva (verdade)', `${nf(s.ias)} kt · ${nf(s.altIndStby)} ft`]]; },
    efis: s => [['Mínimos', s.sel.minModo === 'BARO' ? `BARO ${nf(s.sel.da)} ft (altímetro ${nf(s.altInd)} ft)` : `RA ${nf(s.sel.dh)} ft (rádio-alt. ${nf(s.ra)} ft)`], ['Ajuste do altímetro', s.sel.std ? 'STD (1013 hPa)' : `QNH ${s.sel.qnh} hPa`], ['Modo e alcance do ND', Painel.glass ? `${Painel.glass.st.ndModo} · ${Painel.glass.st.ndRange} NM` : '—']],
    ecl: s => { const E = s.ecl || { abertos: [] }, p = E.sel && Painel.ecl.procedimento(s, E.sel); return [['Listas abertas', String(E.abertos.length)], ['Lista mostrada', p ? p.titulo : '—'], ['Itens feitos', p ? `${p.itens.filter(x => x.feito).length} de ${p.itens.length}` : '—']]; },
    energia: s => [['Bateria · aviônica', `${s.energia.bat ? 'ON' : 'OFF'} · ${s.energia.avion ? 'ON' : 'OFF'}`], ['IRS', s.sens.irs.estado], ['GPS', s.sens.gps.valid ? 'com posição' : 'sem posição']],
    diagnostico: s => { const m = s.manut || { log: [], acoes: [] }; return [['Registros', String(m.log.length)], ['Último', m.log[0] ? m.log[0].txt : '—'], ['Ações de manutenção', String(m.acoes.length)]]; },
    taws: s => [['Alerta', s.taws && s.taws.msg ? s.taws.msg : 'nenhum'], ['Relevo à frente', s.taws && s.taws.flta ? `em ${s.taws.flta.t} s (${nf(s.taws.flta.ter)} ft)` : 'livre'], ['Alerta à frente', s.taws && s.taws.inib ? 'INIBIDO' : 'ativo'], ['Rádio-altímetro', `${nf(s.ra)} ft`]],
    ra: s => [['Altura sobre o terreno', `${nf(s.ra)} ft`], ['Elevação do terreno', `${nf(s.env.terrain)} ft`], ['Altura de decisão (DH)', `${s.sel.dh} ft`]],
    mkr: s => { const m = s.markers || {}; return [['Marcadores acesos', [m.o && 'externo (O)', m.m && 'médio (M)', m.i && 'interno (I)'].filter(Boolean).join(', ') || 'nenhum']]; },
    compass: s => [['Rumo magnético', `${pad3(s.heading)}°`], ['Rumo verdadeiro', `${pad3(s.heading + s.varMag)}°`], ['Variação magnética', `${nf(Math.abs(s.varMag), 1)}° ${s.varMag < 0 ? 'W' : 'E'}`]],
    standby: s => [['Velocidade (pitot próprio)', `${nf(s.ias)} kt`], ['Altitude (ajuste próprio)', `${nf(s.altitude + (s.sel.qnhStby - s.env.qnh) * 27)} ft · ${s.sel.qnhStby} hPa`], ['Principal mostra', `${nf(s.ind.ias)} kt · ${nf(s.altInd)} ft`]],
    relogio: () => { const d = new Date(); return [['Hora UTC', d.toISOString().slice(11, 19)], ['Hora local de Brasília', `${String((d.getUTCHours() + 21) % 24).padStart(2, '0')}${d.toISOString().slice(13, 19)} (UTC−3)`]]; },
    'piloto-automatico': s => { const a = s.ap || {}; return [['AP · YD · FD', `${a.ap ? 'ligado' : 'desligado'} · ${a.yd ? 'ligado' : 'desligado'} · ${a.fd ? 'ligado' : 'desligado'}`],
      ['Modo lateral (armado)', `${M[a.lat] || '—'}${a.latArm ? ` (${M[a.latArm]})` : ''}`], ['Modo vertical (armados)', `${M[a.vert] || '—'}${a.altsArm ? ' (ALT)' : ''}${a.gsArm ? ' (GS)' : ''}`],
      ['Selecionados', `HDG ${pad3(s.sel.hdg)} · ALT ${nf(s.sel.alt)} · VS ${nf(s.sel.vs)} · IAS ${s.sel.ias}`]]; },
    vhfcom: s => [['COM 1 ativa · espera', `${fq(s.radios.com1.a, 3)} · ${fq(s.radios.com1.s, 3)} MHz`], ['COM 2 ativa · espera', `${fq(s.radios.com2.a, 3)} · ${fq(s.radios.com2.s, 3)} MHz`]],
    vhfnav: s => [['NAV 1', `${fq(s.radios.nav1.a)} MHz · ${rec(s.nav1)}`], ['NAV 2', `${fq(s.radios.nav2.a)} MHz · ${rec(s.nav2)}`], ['Altitude (alcance cresce com ela)', `${nf(s.altitude)} ft`]],
    ils: s => { const n = s.nav1; return n && n.ils ? [['ILS no NAV 1', `${n.id} · ${fq(s.radios.nav1.a)} MHz`], ['Localizador', n.valid ? `${nf(n.dev, 2)} pontos` : 'sem sinal'],
      ['Rampa', n.gsValid ? `${nf(n.gsDev, 2)} pontos ${n.gsDev > 0 ? '(rampa acima: suba ou desça menos)' : '(rampa abaixo)'}` : 'sem sinal'], ['Distância', n.dmeValid ? `${nf(n.dme, 1)} NM` : '—']]
      : [['NAV 1', 'sem ILS sintonizado (108,10–111,95 MHz, décimos ímpares)']]; },
    dme: s => [['NAV 1', s.nav1 && s.nav1.dmeValid ? `${nf(s.nav1.dme, 1)} NM (inclinada)` : 'sem DME'], ['NAV 2', s.nav2 && s.nav2.dmeValid ? `${nf(s.nav2.dme, 1)} NM` : 'sem DME'], ['Velocidade no solo', `${nf(s.gs)} kt`]],
    adf: s => [['ADF 1', `${s.radios.adf1.a} kHz · ${s.adf1 && s.adf1.valid ? `${s.adf1.id}, marcação relativa ${pad3(s.adf1.brg - s.heading)}°` : 'sem sinal'}`], ['ADF 2', `${s.radios.adf2.a} kHz · ${s.adf2 && s.adf2.valid ? s.adf2.id : 'sem sinal'}`]],
    fms: s => { const f = s.fms || {}, o = f.out || {}; return [['Rota', f.ativo ? f.pontos.map(p => p.id).join(' → ') : 'nenhuma ativa'], ['Próximo ponto', o.valid ? `${o.toId} · ${nf(o.dist, 1)} NM · DTK ${pad3(o.dtk)}°` : '—'],
      ['Desvio lateral', o.valid ? `${nf(Math.abs(o.xtk), 2)} NM ${o.xtk > 0 ? 'à direita' : 'à esquerda'}` : '—'], ['Posição usada', s.sens ? `${s.sens.fusao.fonte} (ANP ${nf(s.sens.fusao.anp, 2)} NM)` : '—']]; },
    vnav: s => { const V = Painel.vnav && Painel.vnav.estado(s), a = s.ap || {};
      if (!V) return [['Perfil', 'sem rota ativa']];
      return [['Fase · modo', `${{ SUB: 'subida', CRZ: 'cruzeiro', DES: 'descida' }[V.fase]} · ${a.vert === 'VNAV' ? 'VNAV ' + a.vnavSub : a.vnavArm ? 'VNAV armado' : 'VNAV desligado'}`],
        ['Nível de cruzeiro · altitude do painel', `${nf(V.crz)} · ${nf(s.sel.alt)} ft`], ['Velocidade do FMS', `${nf(V.ias)} kt`],
        ['T/C · T/D', `${V.tc ? nf(V.dTC, 1) + ' NM' : '—'} · ${V.td ? nf(V.dTD, 1) + ' NM' : V.fase === 'DES' ? 'passou' : '—'}`],
        ['Desvio vertical (VDEV)', V.fase === 'DES' ? `${sinal(Math.round(V.vdev))} ft ${V.vdev > 0 ? '(acima)' : '(abaixo)'}` : '—']]; },
    gnss: s => { const g = s.sens.gps; return [['Estado', g.valid ? 'posição válida' : 'SEM POSIÇÃO'], ['Satélites usados · HDOP', `${g.nUsados} · ${nf(g.hdop, 1)}`], ['RAIM (integridade)', g.raim ? 'disponível' : 'INDISPONÍVEL'], ['Erro real agora', `${nf(Math.hypot(g.err.e, g.err.n) * 1852)} m`]]; },
    pbn: s => { const F = s.sens.fusao; return [['Fase · RNP exigida', `${F.fase} · ${nf(F.rnp, 2)} NM`], ['ANP (precisão estimada)', `${nf(F.anp, 2)} NM`], ['Situação', F.unable ? 'UNABLE RNP' : 'dentro do exigido']]; },
    cpdlc: s => { const K = Painel.cpdlc, X = K.estado(s), lg = X.logon; return [['Conexão', lg.estado === 'ATIVO' ? `${lg.centro} (${K.CENTROS[lg.centro].nome})` : lg.estado === 'ENVIADO' ? 'logon enviado' : 'sem conexão'],
      ['Enlace em uso', X.enlace === 'SAT' ? 'satélite' : X.enlace || 'nenhum'], ['Mensagens abertas', String(K.abertas(s).length)], ['Última mensagem', X.msgs[0] ? X.msgs[0].txt : '—']]; },
    adsc: s => { const A = Painel.cpdlc.estado(s).adsc; return [['Contrato', A.ativo ? 'ativo' : A.on ? 'armado (falta o logon)' : 'desligado pelo piloto'], ['Relatórios enviados', String(A.n)],
      ['Último relatório', A.ult ? `${A.ult.hora}, ${nf(A.ult.alt)} ft${A.ult.prox ? ', próximo ' + A.ult.prox : ''}` : '—']]; },
    satcom: s => { const K = Painel.cpdlc, X = K.estado(s); return [['Terminal', K.satOk(s) ? 'registrado na rede (LOG ON)' : 'sem serviço'], ['Em uso agora', X.enlace === 'SAT' ? 'sim: enlace de dados do CPDLC/ADS-C' : X.enlace === 'VHF' ? 'não: o VHF alcança' : 'não'],
      ['Aeroporto mais próximo', `${nf(X.dApt)} NM`]]; },
    hf: s => { const K = Painel.cpdlc, X = K.estado(s); return [['Chamada SELCAL', X.selcal ? 'TOCANDO: clique na luz para atender' : 'nenhuma'], ['Região', `${X.centroAqui || '—'}${X.centroAqui ? ' (' + K.CENTROS[X.centroAqui].nome + ')' : ''}`]]; },
    xpdr: s => { const X = s.radios.xpdr; return [['Código · modo', `${X.code} · ${X.mode}`], ['Altitude-pressão informada', X.mode === 'STBY' ? 'nenhuma (STBY)' : `FL${String(Math.round((s.altitude + (1013 - s.env.qnh) * 27) / 100)).padStart(3, '0')}`], ['IDENT', X.ident > 0 ? `ativo, ${nf(X.ident)} s` : '—']]; },
    tcas: s => { const T = s.tcas || {}; return [['Estado', T.ligado === false ? 'desligado (transponder em STBY/ALT)' : s.radios.xpdr.mode], ['Alvos', `${(T.alvos || []).length}`],
      ['Mais próximo', (T.alvos || []).length ? (a => `${nf(a.dist, 1)} NM, ${sinal(Math.round(a.dAlt / 100))}00 ft, ${a.cls}`)(T.alvos.reduce((m, a) => a.dist < m.dist ? a : m)) : '—'], ['Situação', T.ra ? `RA: ${T.sentido > 0 ? 'SUBA' : 'DESÇA'}` : T.ta ? 'TA' : 'sem conflito']]; },
    metar: s => { const T = s.tempo; return [['QNH', `${s.env.qnh} hPa`], ['Vento aqui', s.windSpd < 1 ? 'calmo' : `${pad3(s.windDir)}° (verdadeiro) / ${nf(s.windSpd)} kt`], ['Temperatura externa · ISA', `${nf(s.sat)} °C · ISA ${sinal(T.isaDev)}`],
      ['Isoterma de 0 °C', `${nf(Math.round(Painel.tempo.isoterma0() / 100) * 100)} ft`]]; },
    turbofan: s => [['N1 (%)', motor(s, e => nf(e.n1, 1))], ['N2 (%)', motor(s, e => nf(e.n2, 1))], ['Funcionando', motor(s, e => e.running ? 'sim' : 'não')], ['Potência (manete)', `${Math.round(Painel.sim.controls.throttle * 100)} %`]],
    egt: s => [['EGT (°C)', motor(s, e => nf(e.egt))], ['Limite', '900 °C']],
    combustivel: s => [['Tanques E · C · D', `${nf(s.tanks.l)} · ${nf(s.tanks.c)} · ${nf(s.tanks.r)} kg`], ['Fluxo (kg/h)', motor(s, e => nf(e.ff))], ['Autonomia', s.fuelFlow > 0 ? `${nf(s.fuelQty / s.fuelFlow, 1)} h` : '—'],
      ['Corte de combustível', `${s.motorCtl[0].corte || s.motorCtl[0].punho ? 'CORTADO' : 'aberto'} · ${s.motorCtl[1].corte || s.motorCtl[1].punho ? 'CORTADO' : 'aberto'}`]],
    oleo: s => [['Pressão (psi)', motor(s, e => nf(e.oilP))], ['Temperatura (°C)', motor(s, e => nf(e.oilT))], ['Quantidade (qt)', motor(s, e => nf(e.oilQ, 1))]],
    vibracao: s => [['Vibração', motor(s, e => nf(e.vib, 1))]],
    alertas: s => { const l = Painel.alertas.lista(s); return l.length ? l.slice(0, 8).map(m => [{ w: 'Alerta', c: 'Atenção', a: 'Aviso' }[m.nivel], m.txt]) : [['Mensagens', 'nenhuma']]; },
    trem: s => [['Posição', s.gearPos >= 1 ? 'embaixo e travado' : s.gearPos <= 0 ? 'recolhido' : `em trânsito (${nf(s.gearPos * 100)} %)`], ['Alavanca', Painel.sim.controls.gearDown ? 'embaixo' : 'em cima']],
    flaps: s => [['Posição · comando', `${nf(s.flaps)}° · ${Painel.sim.controls.flapsCmd}°`], ['Estol com esses flaps', `${nf(Painel.sim.vEstol(s.flaps))} kt`]],
    irs: s => { const I = s.sens.irs; return [['Botão · estado', `${I.knob} · ${I.estado}`], ['Alinhamento', `${nf(I.alinh * 100)} %`], ['Tempo em NAV', `${Math.floor(I.tNav / 60)} min`], ['Erro de posição', `${nf(Math.hypot(I.err.e, I.err.n), 2)} NM`]]; },
    ahrs: s => { const A = s.sens.ahrs; return [['Modo', A.modo === 'ESCRAV' ? 'escravizado ao magnetômetro' : 'giro livre'], ['Erro de rumo', `${nf(A.erro, 1)}°`], ['Estado', s.falhas.ahrs ? 'EM PANE' : s.falhas.mag ? 'sem magnetômetro' : 'normal']]; },
    tacan: s => [['Canal pareado com o NAV 2', `${Painel.sensores.canalTacan(s.radios.nav2.a)} (${fq(s.radios.nav2.a)} MHz)`]],
    vordme: s => { const V = s.sens.vordme; return [['Estação', V.valid ? `${V.id} (${V.nav})` : 'nenhuma válida'], ['Radial · distância', V.valid ? `${pad3(V.radial)}° · ${nf(V.dme, 1)} NM` : '—']]; },
    dmedme: s => { const D = s.sens.dmedme; return [['Par em uso', D.valid ? D.par.join(' + ') : `nenhum (${D.motivo || 'sem estações'})`], ['Ângulo · ANP', D.valid ? `${nf(D.ang)}° · ${nf(D.anp, 2)} NM` : '—'], ['Estações ouvidas (até 160 NM)', (D.est || []).map(e => `${e.id} ${nf(e.dist, 1)}`).join(', ') || '—']]; },
    fusao: s => { const F = s.sens.fusao; return [['Fonte', F.fonte], ['ANP · RNP', `${nf(F.anp, 2)} · ${nf(F.rnp, 2)} NM (${F.fase})`], ['Erro real da posição', `${nf(F.erro, 2)} NM`], ['GPS × IRS', F.gpsIrs != null ? `${nf(F.gpsIrs, 2)} NM` : '—']]; },
    'radar-meteo': s => { const r = Painel.radar.st; return [['Modo · alcance', `${r.mode} · ${r.range} NM`], ['Tilt · ganho', `${sinal(r.tilt)}° · ${sinal(r.gain)} dB`], ['Isoterma de 0 °C', `${nf(Math.round(Painel.tempo.isoterma0() / 100) * 100)} ft`], ['Células de chuva', `${s.tempo.celulas.length}`]]; },
    pfd: s => [['Cabine', typeof document !== 'undefined' && document.body.classList.contains('glass') ? 'glass (ligada)' : 'analógica — ligue a glass no cabeçalho'], ['Velocidade · altitude', `${nf(s.ind.ias)} kt · ${nf(s.altInd)} ft`], ['Fonte de navegação', s.sel.hsiSrc]],
    nd: s => [['Alcance · camadas', (g => g ? `${g.ndRange} NM · ${[g.wx && 'WX', g.tfc && 'TFC'].filter(Boolean).join(' ') || 'nenhuma'}` : '—')(Painel.glass && Painel.glass.st)], ['Posição do mapa', `${s.sens.fusao.fonte} (erro real ${nf(s.sens.fusao.erro, 2)} NM)`], ['Vento', s.windSpd < 1 ? 'calmo' : `${pad3(s.windDir - s.varMag)}° mag / ${nf(s.windSpd)} kt`]],
    eicas: s => VIVO.alertas(s),
    sinoticos: s => [['Geradores', motor(s, e => e.running ? 'ligado' : 'DESLIGADO')], ['Hidráulico (psi)', motor(s, e => nf(Math.min(1, e.n2 / 60) * 3000))]],
  };

  // Valores ao vivo de uma ficha (null se não houver), sem deixar uma falha de leitura derrubar a página.
  function vivo(k, s = Painel.sim.state) {
    if (!VIVO[k]) return null;
    try { return VIVO[k](s); } catch (e) { return [['—', 'indisponível agora']]; }
  }

  Painel.educativo = { VIVO, vivo };
  if (typeof document === 'undefined' || !document.getElementById('edu')) return;

  // ---------- Liga cada elemento do painel à sua ficha ----------
  const MAP = [
    ['#asi', 'asi'], ['#adi', 'adi'], ['#alt', 'alt'], ['#ivsi', 'ivsi'], ['#hsi', 'hsi'], ['#rmi', 'rmi'],
    ['#ra', 'ra'], ['#clock', 'relogio'], ['.mkr', 'mkr'], ['#sb-asi, #sb-adi, #sb-alt', 'standby'],
    ['#compass', 'compass'], ['.fgp-sec, .annun', 'piloto-automatico'],
    ['#n1-1, #n1-2, #n2-1, #n2-2', 'turbofan'], ['#egt-1, #egt-2', 'egt'],
    ['#ff-1, #ff-2, #fq-l, #fq-c, #fq-r, .fogo-pnl', 'combustivel'], ['#oilp, #oilt, #oilq', 'oleo'], ['#vib', 'vibracao'],
    ['.master, .warn-grid', 'alertas'], ['.taws-pnl', 'taws'], ['.fontes-pnl', 'reversao'], ['.efis', 'efis'], ['#ecl', 'ecl'], ['.energia-pnl', 'energia'], ['#manut', 'diagnostico'], ['.gear', 'trem'], ['#flaps', 'flaps'], ['.cdu', 'fms'], ['.acp', 'acp'],
    ['#xpdr', 'xpdr'], ['.wx', 'radar-meteo'], ['.unit.fusion', 'fusao'],
    ['#g-pfd', 'pfd'], ['#g-nd', 'nd'], ['#g-eicas, #g-eicas2', 'eicas'], ['#g-syn', 'sinoticos'], ['#g-isi', 'standby'],
  ];
  for (const [sel, key] of MAP) document.querySelectorAll(sel).forEach(e => {
    const alvo = e.tagName === 'svg' ? e.parentNode : e; // telas glass: a moldura inteira
    if (!alvo.dataset.edu) alvo.dataset.edu = key;
  });
  const porTexto = (sel, textSel, tabela) => document.querySelectorAll(sel).forEach(e => {
    const t = (e.querySelector(textSel) || e).textContent.trim().toUpperCase();
    for (const prefixo in tabela) if (t.startsWith(prefixo)) { e.dataset.edu = tabela[prefixo]; break; }
  });
  porTexto('.radio', '.rname span', { 'VHF COM': 'vhfcom', 'VHF NAV': 'vhfnav', 'ADF': 'adf', 'HF': 'hf', 'SATCOM': 'satcom', 'DATALINK': 'cpdlc' });
  porTexto('.annun .alamp', null, { 'LOC': 'ils', 'GS': 'ils', 'LNAV': 'pbn', 'VNAV': 'vnav' });
  document.querySelectorAll('.fgp [data-ap="VNAV"]').forEach(e => { e.dataset.edu = 'vnav'; });
  porTexto('.fgp-sec', '.lab', { 'FMS': 'fms' });
  porTexto('.unit:not(.fusion)', '.uname span', { 'GPS': 'gnss', 'INERCIAL': 'irs', 'IRS': 'irs', 'AHRS': 'ahrs', 'TACAN': 'tacan', 'VOR/DME': 'vordme', 'DME/DME': 'dmedme' });
  porTexto('#tab-instrutor .card', 'h3', { 'TEMPO': 'metar', 'AMBIENTE': 'metar' });

  // ---------- Elementos ----------
  const body = document.body, btn = document.getElementById('edu-toggle'), out = document.getElementById('edu-body');
  const idx = document.getElementById('edu-index'), pinTag = document.getElementById('edu-pin');
  idx.innerHTML = '<option value="">— Todos os conceitos —</option>' + CATS.map(c =>
    `<optgroup label="${c}">` + Object.keys(EDU).filter(k => EDU[k].cat === c)
      .sort((a, b) => EDU[a].t.localeCompare(EDU[b].t, 'pt'))
      .map(k => `<option value="${k}">${EDU[k].t}</option>`).join('') + '</optgroup>').join('');

  // ---------- Renderização ----------
  const list = a => '<ul>' + a.map(x => `<li>${x}</li>`).join('') + '</ul>';
  let atual = null, tVivo = 0, htmlVivo = '';
  const tabelaVivo = k => { const v = vivo(k); return v ? v.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('') : ''; };
  function render(k) {
    const d = EDU[k];
    if (!d) return;
    atual = k;
    let h = `<span class="cat">${d.cat}</span><h2>${d.t}</h2><p class="lead">${d.resumo}</p>`;
    if (VIVO[k]) h += `<div class="edu-vivo"><h3>Agora no simulador</h3><table id="edu-vivo">${htmlVivo = tabelaVivo(k)}</table></div>`;
    if (d.sinais) h += '<h3>Sinais, frequências e números</h3><table>' + d.sinais.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('') + '</table>';
    if (d.envia || d.recebe) h += `<h3>Fluxo de dados</h3><div class="flow"><div class="tx"><b>A AERONAVE ENVIA ↑</b>${list(d.envia || ['—'])}</div><div class="rx"><b>A AERONAVE RECEBE ↓</b>${list(d.recebe || ['—'])}</div></div>`;
    if (d.fisica) h += '<h3>O que acontece fisicamente</h3>' + d.fisica.map(p => `<p>${p}</p>`).join('');
    if (d.historia) h += '<h3>História</h3><ul class="timeline">' + d.historia.map(([y, f]) => `<li><span class="yr">${y}</span>${f}</li>`).join('') + '</ul>';
    if (d.limites) h += '<h3>Limitações e erros comuns</h3>' + list(d.limites);
    if (d.rel) h += '<h3>Conceitos relacionados</h3><div class="chips">' + d.rel.filter(r => EDU[r]).map(r => `<button data-k="${r}">${EDU[r].t}</button>`).join('') + '</div>';
    if (d.fontes) h += '<h3>Para aprofundar (fontes públicas)</h3>' + list(d.fontes);
    out.innerHTML = h;
    out.scrollTop = 0;
    idx.value = k;
  }
  function renderBasico(tipHtml) {
    atual = null;
    out.innerHTML = `<span class="cat">Explicação básica</span><p class="lead">${tipHtml}</p><p style="color:#888">Este item não tem ficha detalhada própria. Use o índice acima para explorar os conceitos.</p>`;
    idx.value = '';
  }
  function renderIntro() {
    atual = null;
    out.innerHTML = `<h2>Modo educativo avançado</h2>
      <p class="lead">Passe o mouse sobre qualquer instrumento, rádio, tela ou controle para ver o que acontece fisicamente: sinais e frequências, o que a aeronave envia e recebe, história e limitações.</p>
      <ul><li>O quadro <b>Agora no simulador</b> mostra os valores atuais ligados à ficha (velocidades, sinais, erros dos sensores…), atualizados enquanto você voa.</li>
      <li><b>Clique</b> num item para fixar a explicação enquanto lê (Esc ou novo clique solta).</li>
      <li>Use os <b>conceitos relacionados</b> para navegar entre assuntos.</li>
      <li>O <b>índice</b> acima lista todos os conceitos, inclusive os que não têm um instrumento próprio, como FANS 1/A, ATN B1/B2, ADS-C, LPV e RNP AR.</li>
      <li>Para aprender fazendo, abra o <b>Tutorial</b> no cabeçalho.</li></ul>`;
    idx.value = '';
  }
  // Atualiza só o quadro ao vivo (chamado pelo laço principal).
  function update(dt) {
    if (!body.classList.contains('edu-on') || !atual || !VIVO[atual]) return;
    tVivo += dt; if (tVivo < 0.25) return; tVivo = 0;
    const h = tabelaVivo(atual), t = document.getElementById('edu-vivo');
    if (t && h !== htmlVivo) t.innerHTML = htmlVivo = h;
  }

  // ---------- Interação ----------
  let pinned = null, hl = null;
  const highlight = e => { if (hl) hl.classList.remove('edu-hl'); hl = e; if (e) e.classList.add('edu-hl'); };
  const setPin = (key, e) => { pinned = key; pinTag.hidden = !key; if (!key) highlight(null); else highlight(e || null); };

  document.addEventListener('mouseover', ev => {
    if (!body.classList.contains('edu-on') || pinned || ev.target.closest('#edu, #tut')) return;
    const e = ev.target.closest('[data-edu]');
    if (e && EDU[e.dataset.edu]) { if (e !== hl) { render(e.dataset.edu); highlight(e); } return; }
    const t = ev.target.closest('[data-tip]');
    if (t) { renderBasico(t.dataset.tip); highlight(null); }
  });
  document.addEventListener('click', ev => {
    if (!body.classList.contains('edu-on')) return;
    const chip = ev.target.closest('#edu .chips button');
    if (chip) { render(chip.dataset.k); setPin(chip.dataset.k); return; }
    if (ev.target.closest('#edu, #tut, header')) return;
    const e = ev.target.closest('[data-edu]');
    if (!e || !EDU[e.dataset.edu]) return;
    if (pinned && hl === e) { setPin(null); return; }
    render(e.dataset.edu); setPin(e.dataset.edu, e);
  });
  idx.addEventListener('change', () => { if (idx.value) { render(idx.value); setPin(idx.value); } else { setPin(null); renderIntro(); } });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && pinned) setPin(null); });

  function ligar(on) {
    body.classList.toggle('edu-on', on);
    btn.setAttribute('aria-pressed', on);
    if (on) renderIntro(); else setPin(null);
    if (Painel.glass) Painel.glass.forcar(); // as telas mudam de tamanho
  }
  btn.addEventListener('click', () => ligar(!body.classList.contains('edu-on')));

  Object.assign(Painel.educativo, { update, render, ligar, abrir: k => { ligar(true); render(k); setPin(k); } });
})();
