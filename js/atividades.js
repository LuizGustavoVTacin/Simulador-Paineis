// Atividades do tutorial. Cada passo tem um alvo (o que destacar na tela), um texto e, quando o aluno precisa agir,
// uma verificação que LÊ O ESTADO da simulação (não a tela): o passo só avança quando a ação aconteceu de fato.
// O motor (janela, destaque, avanço) fica em tutorial.js; aqui só os dados, para poderem ser testados sem página.
//   setup(ctx, s): prepara a situação (ctx.cenario(nome) aplica um cenário completo).
//   alvo: seletor CSS (ou função que devolve um elemento); check(s): true quando o passo foi cumprido.
(function () {
  const sim = Painel.sim, db = Painel.navdb, { mod, angDiff } = Painel.util;
  const perto = (a, b, tol = 0.001) => Math.abs(a - b) <= tol;
  const cdu = () => Painel.cdu || {};
  const plano = s => s.fms.mod || s.fms.plano;
  const planoAtual = s => s.fms.mod || s.fms.plano;
  const glass = () => typeof document !== 'undefined' && document.body.classList.contains('glass');
  const iuc = () => db.ils.find(x => x.id === 'IUC');
  const cursoIuc = s => mod(iuc().cursoV - s.varMag, 360);

  const LISTA = [
    {
      id: 'vhf', t: 'Sintonizando a primeira frequência VHF', dur: '≈ 3 min', tab: 'pedestal',
      setup(ctx, s) { Object.assign(s.radios.com1, { a: 121.5, s: 118.7 }); },
      steps: [
        { alvo: '[data-radio="com1"]', texto: 'Este é o rádio <b>VHF COM 1</b>, usado para falar com o controle de tráfego aéreo. Nesta atividade você vai sintonizar <b>119,750 MHz</b>.' },
        { alvo: '[data-radio="com1"] .rwin', texto: 'A janela <b style="color:#ffb12b">ATIVA</b> é a frequência em uso agora. A outra (<b>STBY</b>) é a de espera: você prepara a próxima frequência nela <b>sem perder</b> a comunicação atual.' },
        { alvo: '[data-radio="com1"] .knob.dual', texto: 'Use o <b>botão duplo</b>. O <b>anel externo</b> muda os MHz (antes da vírgula): clique na metade <b>direita</b> do anel para aumentar, na <b>esquerda</b> para diminuir — ou use a roda do mouse. Deixe o STBY em <kbd>119,xxx</kbd>.',
          check: s => Math.floor(s.radios.com1.s + 1e-6) === 119 },
        { alvo: '[data-radio="com1"] .knob.dual', texto: 'Agora o <b>centro</b> do botão muda os kHz, em passos de 25 kHz. Clique no centro (direita ou esquerda) até o STBY mostrar <kbd>119.750</kbd>.',
          check: s => perto(s.radios.com1.s, 119.75) },
        { alvo: '[data-radio="com1"] .xfer', texto: 'Aperte a tecla <kbd>⇄</kbd>: 119,750 vira a frequência <b>ATIVA</b> e a anterior fica guardada em STBY — útil se precisar voltar.',
          check: s => perto(s.radios.com1.a, 119.75) },
        { alvo: '[data-radio="com1"]', texto: '<b>Pronto! Você sintonizou sua primeira frequência.</b><br>Resumo: prepare em STBY, confira e só então troque. Assim você nunca fica “sem rádio” enquanto gira o botão.<br><br>No <b>Modo educativo avançado</b>, a ficha do rádio explica a faixa de 118–137 MHz, a modulação AM e o alcance por linha de visada.' },
      ],
    },
    {
      id: 'fpl', t: 'Criando o primeiro plano de voo', dur: '≈ 6 min', tab: 'pedestal',
      setup(ctx, s) { ctx.cenario('solo'); s.fms = Painel.fms.novo(); Object.assign(cdu(), { pagina: 'PROG', rascunho: '', msg: '', sub: 0 }); },
      steps: [
        { alvo: '.cdu', texto: 'Este é o <b>CDU</b>, o teclado e a tela do computador de gerenciamento de voo (FMS). Você vai criar a rota <b>SBGR → PAI → SBRJ</b> (Guarulhos → VOR Piraí → Santos Dumont).<br>Partes: a tela; as <b>teclas laterais</b> (LSK) ao lado de cada linha; as teclas de página (RTE, LEGS…); o teclado; e a tecla <b>EXEC</b>.' },
        { alvo: '.cdu .keys', texto: 'Pressione <kbd>RTE</kbd> para abrir a página de rota.', check: () => cdu().pagina === 'RTE' },
        { alvo: '.cdu .alpha', texto: 'Digite o código do aeroporto de origem: <kbd>S</kbd> <kbd>B</kbd> <kbd>G</kbd> <kbd>R</kbd> (também dá para clicar no CDU e usar o teclado do computador). As letras aparecem na última linha da tela — o <b>bloco de rascunho</b>. Errou? <kbd>CLR</kbd> apaga.',
          check: s => cdu().rascunho === 'SBGR' || planoAtual(s).orig === 'SBGR' },
        { alvo: '.cdu .lsk:first-of-type', texto: 'Agora pressione a <b>1ª tecla lateral da esquerda</b>, ao lado de ORIGEM. O que está no rascunho “desce” para aquela linha.', check: s => planoAtual(s).orig === 'SBGR' },
        { alvo: '.cdu', texto: 'Faça o mesmo para o destino: digite <kbd>SBRJ</kbd> e pressione a <b>1ª tecla lateral da direita</b> (DESTINO).', check: s => planoAtual(s).dest === 'SBRJ' },
        { alvo: '.cdu', texto: 'Adicione um ponto no caminho: digite <kbd>PAI</kbd> (o VOR de Piraí, no Vale do Paraíba) e pressione a <b>2ª tecla lateral da direita</b> (PARA). O trecho até ele será direto (DCT).',
          check: s => planoAtual(s).wps.includes('PAI') },
        { alvo: '.cdu .keys', texto: 'Repare: o título mostra <b>MOD</b> e a tecla EXEC acendeu. Nada foi ativado ainda — o FMS espera sua confirmação, para evitar mudanças acidentais. Pressione <kbd>EXEC</kbd>.',
          check: s => s.fms.ativo && !s.fms.mod && s.fms.plano.wps.includes('PAI') },
        { alvo: '.cdu .keys', texto: 'Rota ativa! Pressione <kbd>LEGS</kbd> para ver a sequência de pontos que o avião vai seguir. O ponto em magenta é o próximo.', check: () => cdu().pagina === 'LEGS' },
        { alvo: '.cdu', texto: '<b>Parabéns, você criou seu primeiro plano de voo!</b><br>Resumo: <b>página</b> → <b>digitar no rascunho</b> → <b>tecla lateral</b> para inserir → <b>EXEC</b> para ativar.<br><br>A rota aparece em magenta no mapa do instrutor e no ND da cabine glass; com o botão <b>LNAV</b>, o piloto automático a segue.' },
      ],
    },
    {
      id: 'preparacao', t: 'Preparação da aviônica na cabine fria', dur: '≈ 5 min', tab: 'motores',
      setup(ctx, s) {
        ctx.cenario('frio');
        Painel.sensores.irsKnob(s, 'OFF');
        s.sens.irs.rapido = true; // alinhamento em 30 s nesta atividade (no avião: cerca de 10 min)
        s.fms = Painel.fms.novo();
        Painel.ap.reset(s); s.sel.alt = 6000;
        Object.assign(cdu(), { pagina: 'PROG', rascunho: '', msg: '', sub: 0 });
      },
      steps: [
        { alvo: '.energia-pnl', texto: '<b>Cabine fria</b>: o avião está no solo em Guarulhos com tudo desligado. Telas, CDU e rádios apagados; só a reserva e a bússola funcionam. A preparação segue sempre a mesma ordem: <b>energia → testes → navegação (IRS e FMS) → rádios e painel do piloto automático</b>.' },
        { alvo: '.energia-pnl', texto: 'Ligue a <b>BATERIA</b>.', check: s => s.energia.bat },
        { alvo: '.energia-pnl', texto: 'Ligue a <b>AVIÔNICA</b>. As telas, o CDU e os rádios acendem; o EICAS mostra as primeiras mensagens (GPS e IRS ainda sem posição).', check: s => s.energia.avion },
        { tab: 'principal', alvo: '.taws-pnl', texto: 'Teste dos alertas: aperte <b>TESTE</b> no painel do TAWS (só funciona no solo). As lâmpadas e o aviso falado mostram que o sistema está bom.', check: s => s.taws.teste > 0 },
        { tab: 'sensores', alvo: '.unit', texto: 'Na aba Radar e sensores, gire o seletor do <b>IRS</b> para <b>NAV</b>. Ele começa a alinhar (precisa ficar parado; nesta atividade o alinhamento foi encurtado para 30 s).', check: s => s.sens.irs.knob === 'NAV' },
        { tab: 'pedestal', alvo: '.cdu', texto: 'No CDU: <kbd>INIT</kbd> → <kbd>&lt;IDENT</kbd> → <kbd>POS INIT&gt;</kbd>; copie a <b>POS GPS</b> (2ª direita) para <b>SET POS IRS</b> (3ª direita).', check: s => s.sens.irs.posOk },
        { tab: 'sensores', alvo: '.unit', texto: 'Aguarde o IRS terminar o alinhamento e passar para <b>NAV</b>.', check: s => s.sens.irs.estado === 'NAV' },
        { tab: 'principal', alvo: '.fgp', texto: 'Painel do piloto automático: ligue o diretor de voo (<b>FD</b>) e selecione a altitude da autorização de saída, <b>5000</b> ft (botão ALT).', check: s => s.ap.fd && s.sel.alt === 5000 },
        { tab: 'pedestal', alvo: '.cdu', texto: '<b>Aviônica pronta!</b> Faltam ainda a rota e o desempenho no FMS (atividade <i>Inicializando o FMS</i>), a frequência e o transponder (atividades de VHF e transponder) e o briefing de saída. Fonte: FAA, <i>Advanced Avionics Handbook</i> (FAA-H-8083-6), cap. sobre a preparação dos sistemas.' },
      ],
    },
    {
      id: 'fmsinit', t: 'Inicializando o FMS antes do voo', dur: '≈ 10 min', tab: 'pedestal',
      setup(ctx, s) {
        ctx.cenario('solo'); s.fms = Painel.fms.novo();
        // IRS quase alinhado (98 %), esperando a posição: o aluno não precisa aguardar os 10 minutos.
        Painel.sensores.irsKnob(s, 'OFF'); Painel.sensores.update(s, 0); Painel.sensores.irsKnob(s, 'NAV');
        Object.assign(s.sens.irs, { alinh: 0.98, estado: 'ALIGN' });
        Object.assign(cdu(), { pagina: 'PROG', rascunho: '', msg: '', sub: 0 });
      },
      steps: [
        { alvo: '.cdu', texto: 'Antes de cada voo a tripulação <b>inicializa o FMS</b>, sempre na mesma ordem: <b>IDENT</b> (confere a base de dados) → <b>POS INIT</b> (posição do IRS) → <b>RTE</b> (rota) → <b>PERF INIT</b> (pesos, combustível, nível) → <b>TAKEOFF REF</b> (velocidades de decolagem).<br>Folha de carga de hoje: <b>ZFW 27000 kg</b>, combustível 4400 kg; reservas <b>1200 kg</b>, cost index <b>40</b>, cruzeiro <b>FL250</b>; rota <b>SBGR → PAI → SBRJ</b>.' },
        { alvo: '.cdu .keys', texto: 'Pressione <kbd>INIT</kbd>: o <b>índice</b> lista as páginas de inicialização e mostra quais ainda estão pendentes.', check: () => cdu().pagina === 'INDEX' },
        { alvo: '.cdu', texto: 'Pressione a 1ª tecla lateral esquerda, <kbd>&lt;IDENT</kbd>. Confira a <b>base de navegação ativa</b>: ciclo AIRAC (troca a cada 28 dias) e a vigência. Base vencida não pode ser usada; a próxima já vem instalada e é trocada no solo.', check: () => cdu().pagina === 'IDENT' },
        { alvo: '.cdu', texto: 'Vá para <kbd>POS INIT&gt;</kbd> (5ª tecla direita). O rascunho mostra <b>ENTRE POSIÇÃO DO IRS</b>. Copie a <b>POS GPS</b> (2ª tecla direita) e insira em <b>SET POS IRS</b> (3ª tecla direita). O IRS termina o alinhamento.', check: s => s.sens.irs.posOk },
        { alvo: '.cdu', texto: 'Agora a rota: <kbd>RTE</kbd>, origem <kbd>SBGR</kbd>, destino <kbd>SBRJ</kbd>, ponto <kbd>PAI</kbd> e <kbd>EXEC</kbd> (como na atividade do plano de voo).', check: s => s.fms.ativo && s.fms.plano.orig === 'SBGR' && s.fms.plano.dest === 'SBRJ' },
        { alvo: '.cdu .keys', texto: 'Pressione <kbd>PERF</kbd>. Digite o ZFW da folha de carga (<kbd>27000</kbd>) e insira na 3ª tecla esquerda. O FMS soma o combustível medido e mostra o <b>peso bruto</b> e as altitudes <b>ótima</b> e <b>máxima</b> para esse peso.', check: s => s.fms.init.zfw === 27000 },
        { alvo: '.cdu', texto: 'Complete: nível de cruzeiro <kbd>FL250</kbd> na 1ª direita, cost index <kbd>40</kbd> na 2ª direita e reservas <kbd>1200</kbd> na 3ª direita. Com <kbd>NEXT</kbd> você vê as velocidades econômicas e a previsão de combustível no destino.',
          check: s => s.fms.init.crz === 25000 && s.fms.init.ci === 40 && s.fms.init.reserva === 1200 },
        { alvo: '.cdu', texto: 'Vá para <kbd>TAKEOFF&gt;</kbd>. Digite os flaps <kbd>10</kbd> na 1ª esquerda: aparecem V1, VR e V2 em letra pequena (calculadas). Aceite com <kbd>ACEITAR TODAS&gt;</kbd> (4ª direita).', check: s => s.fms.init.to.flaps === 10 && s.sel.v1 != null && s.sel.vr != null && s.sel.v2 != null },
        { alvo: '.cdu', texto: '<b>FMS inicializado!</b> As marcas <b>1</b>, <b>R</b> e <b>2</b> apareceram no velocímetro (e na fita do PFD da cabine glass).<br>Atenção: o FMS calcula tudo com o ZFW <b>digitado</b>. Um ZFW 5 t menor dá VR baixa demais e previsões otimistas de combustível; por isso a tripulação confere o peso bruto do FMS com a folha de carga. Mudar flaps ou ZFW depois apaga as velocidades (mensagem no rascunho).' },
      ],
    },
    {
      id: 'deparr', t: 'Saída, chegada e descontinuidade no FMS', dur: '≈ 8 min', tab: 'pedestal',
      setup(ctx, s) {
        ctx.cenario('solo'); s.fms = Painel.fms.novo();
        Painel.fms.editar(s.fms, m => { m.orig = 'SBGR'; m.dest = 'SBGL'; }); Painel.fms.executar(s.fms, s);
        Object.assign(cdu(), { pagina: 'RTE', rascunho: '', msg: '', sub: 0 });
      },
      steps: [
        { alvo: '.cdu', texto: 'A rota <b>SBGR → SBGL</b> já está no FMS, mas só com os dois aeroportos. Agora entram os <b>procedimentos publicados</b>: a <b>SID</b> (saída por instrumentos), a <b>STAR</b> (chegada) e a <b>aproximação</b>, cada um com suas restrições de altitude e velocidade. Os dados vêm das cartas do AISWEB (DECEA), transcritos para uso didático.' },
        { alvo: '.cdu .keys', texto: 'Pressione <kbd>DEP ARR</kbd>.', check: () => cdu().pagina === 'DEPARR' },
        { alvo: '.cdu', texto: 'Vá em <kbd>&lt;DEP SBGR</kbd> (1ª esquerda). À direita estão as pistas: escolha a <b>10L</b>. A lista de SID passa a mostrar só as saídas dessa pista.', check: s => plano(s).procs.pistaDep === '10L' },
        { alvo: '.cdu', texto: 'Escolha a SID <b>AMVUL6A</b> à esquerda. Aparecem as <b>transições</b> (para onde a saída continua): escolha <b>ORONU</b>.', check: s => plano(s).procs.sid === 'AMVUL6A' && plano(s).procs.sidTrans === 'ORONU' },
        { alvo: '.cdu', texto: '<kbd>&lt;ÍNDICE</kbd> e <kbd>SBGL ARR&gt;</kbd>. À direita, as aproximações: escolha <b>ILS T 10</b>. O FMS inclui a <b>aproximação perdida</b> depois da cabeceira (voada só após a arremetida).', check: s => plano(s).procs.app === 'ILS10' },
        { alvo: '.cdu', texto: 'Pressione <kbd>LEGS</kbd> e avance as páginas com <kbd>NEXT</kbd>. Entre ORONU e BITOX há uma <b>DISCONTINUIDADE</b>: o FMS não sabe como ligar o fim da saída ao início da aproximação, e o piloto automático não segue além dela. Feche-a: digite <kbd>BITOX</kbd> e pressione a tecla esquerda da linha da descontinuidade. (Num voo real, o trecho em rota viria pelas aerovias, na página RTE.)', check: s => !plano(s).wps.includes('DISC') },
        { alvo: '.cdu .keys', texto: 'Confira as restrições à direita (ex.: GR222 <b>FL100B</b> = na FL100 ou abaixo; BITOX <b>6400A</b> = 6.400 ft ou acima) e pressione <kbd>EXEC</kbd>.', check: s => s.fms.ativo && !s.fms.mod && s.fms.plano.procs.app === 'ILS10' },
        { alvo: '.cdu', texto: '<b>Rota completa!</b> No mapa e no ND a aproximação perdida aparece tracejada em azul. Experimente também: <kbd>&lt;ESPERA</kbd> na LEGS programa uma espera num fixo (o curso publicado na carta já vem preenchido); <kbd>DELETE</kbd> numa linha apaga o ponto; na RTE, uma aerovia (ex.: <kbd>UZ23</kbd>) à esquerda e o fixo final à direita inserem todos os fixos dela. Em <b>ROTA DA CIA</b> (RTE, 2ª esquerda), o código <kbd>GRGL1</kbd> carrega a rota inteira da companhia, já com aerovias e chegada (há também <kbd>SPRJ1</kbd>, <kbd>SPBR1</kbd>, <kbd>BRSP1</kbd> e <kbd>RJGR1</kbd>); <kbd>&lt;ROTA 2</kbd> prepara uma rota alternativa, ativada com ATIVAR e EXEC.' },
      ],
    },
    {
      id: 'vnav', t: 'Descida com VNAV: T/D, vento e altitude do painel', dur: '≈ 6 min', tab: 'pedestal',
      setup(ctx, s) {
        ctx.cenario('cruzeiro');
        const F = Painel.fms, V = Painel.vnav, ap = Painel.ap;
        Painel.fmsPerf.preencher(s.fms, s, { crz: 25000 });
        F.escolher(s.fms, 'star', 'PABEB1A'); F.escolher(s.fms, 'starTrans', 'VUREP'); F.escolher(s.fms, 'app', 'ILS10');
        F.editar(s.fms, m => { m.wps = m.wps.filter(x => x !== 'DISC'); }); F.executar(s.fms, s); V.invalidar();
        // Leva a aeronave para 25 NM antes do T/D, na perna dele, voando direto para o fim da perna.
        const E = V.estado(s), p = E && E.L.find(x => x.d >= E.dTD);
        if (p) {
          const b = db.distRumo(p.de.lat, p.de.lon, p.lat, p.lon).b, [la, lo] = db.destino(E.td.lat, E.td.lon, b + 180, 25);
          Object.assign(s, { lat: la, lon: lo, heading: mod(b - db.varMag(la, lo), 360) });
          s.env.terrain = db.terreno(la, lo);
          if (Painel.sensores) Painel.sensores.reset(s); // a posição estimada vai junto
          F.diretoPara(s.fms, s, p.id); F.executar(s.fms, s);
        }
        Object.assign(s.sel, { hdg: Math.round(s.heading), alt: 25000, hsiSrc: 'FMS' });
        sim.trim(); F.update(s.fms, s); Painel.nav.update(s); V.invalidar(); s.fms.vfase = null;
        ap.reset(s); for (const k of ['AP', 'LNAV', 'ALT', 'AT']) ap.botao(s, k);
        Object.assign(cdu(), { pagina: 'LEGS', rascunho: '', msg: '', sub: 0 });
      },
      steps: [
        { alvo: '.cdu', texto: 'Cruzeiro a <b>FL250</b> para o Galeão, com a chegada <b>PABEB 1A</b> e o ILS 10 no FMS; o piloto automático está em <b>LNAV</b> e <b>ALT</b>. A navegação vertical (<b>VNAV</b>) calcula o perfil: a <b>subida</b> até o nível, o <b>cruzeiro</b> e a <b>descida</b>, que o FMS planeja <b>de trás para a frente</b>, da cabeceira até o nível de cruzeiro, passando pelas restrições da chegada. Onde a descida encontra o cruzeiro fica o <b>T/D</b> (topo de descida). Na LEGS, as altitudes em <b>letra pequena</b> são as previstas pelo VNAV; as grandes, restrições da carta.' },
        { alvo: '.cdu .keys', texto: 'Pressione <kbd>VNAV</kbd>. O CDU abre na página da fase do voo: <b>CRUZEIRO</b> (2/3), com a velocidade econômica, a distância e a hora do T/D, o vento de cruzeiro e o <b>RTA</b> (hora pedida num fixo).', check: () => cdu().pagina === 'VNAV' },
        { alvo: '.cdu', texto: 'Pressione <kbd>NEXT</kbd> para a página <b>DESCIDA</b>. O controle informa vento forte de cauda na descida: digite <kbd>FL250 250/50</kbd> e insira em <b>VENTO DES 1</b> (4ª esquerda). Veja o T/D <b>chegar mais perto</b>: com vento de cauda, cada 1.000 ft de descida consome mais milhas, e a descida precisa começar antes.',
          check: s => !!(s.fms.init.ventosDes && s.fms.init.ventosDes[0]) },
        { tab: 'principal', alvo: '.fgp', texto: 'No painel do piloto automático, aperte <b>VNAV</b> (seção FMS). O anunciador mostra <b>VNAV</b> e o PFD (cabine glass) mostra <b>VNAV PTH</b>: o VNAV mantém o nível e o autoacelerador, a velocidade pedida pelo FMS.', check: s => s.ap.vert === 'VNAV' },
        { tab: 'principal', alvo: '.annun', texto: 'Aguarde o T/D (no ND e no mapa do instrutor ele é um círculo verde). Ao passar por ele, o avião <b>não desce sozinho</b>: o VNAV nunca atravessa a altitude do painel (<b>VNAV ALT</b>), e o CDU mostra <b>AJUSTE ALT DO PAINEL</b>. Use o tempo ×4 se quiser.',
          check: s => { const E = Painel.vnav.estado(s); return !!E && E.fase === 'DES'; } },
        { tab: 'principal', alvo: '.fgp', texto: 'Baixe a altitude selecionada para <b>3.000 ft</b>. O VNAV entra em <b>VNAV PTH</b>, a manete vai quase à marcha lenta e o avião desce no perfil. No PFD, o losango magenta à direita (<b>VDEV</b>) mostra o desvio da trajetória (±400 ft na escala).',
          check: s => s.sel.alt <= 5000 && s.ap.vert === 'VNAV' && s.ap.vnavSub === 'PTH' && s.vs < -500 },
        { tab: 'principal', alvo: '.annun', texto: '<b>Descida VNAV!</b> Abaixo de <b>10.000 ft</b> o FMS limita a velocidade a <b>250 kt</b> e respeita as restrições de velocidade e altitude da chegada (confira na LEGS). Se o avião ficar alto e rápido demais para a marcha lenta, o CDU pede <b>AUMENTE O ARRASTO</b> (freio aerodinâmico/flaps). Para a aproximação final, o <b>APP</b> arma o ILS: quando a rampa é capturada, o modo GS substitui o VNAV. Fonte: FAA, <i>Instrument Procedures Handbook</i> (FAA-H-8083-16), cap. 3 (chegadas: planejamento da descida e VNAV).' },
      ],
    },
    {
      id: 'desvio', t: 'Vazamento de combustível e desvio pelo FMS', dur: '≈ 5 min', tab: 'pedestal',
      setup(ctx, s) {
        ctx.cenario('cruzeiro');
        const F = Painel.fms, ap = Painel.ap;
        Painel.fmsPerf.preencher(s.fms, s, { crz: 25000 });
        F.update(s.fms, s);
        ap.reset(s); for (const k of ['AP', 'LNAV', 'ALT', 'AT']) ap.botao(s, k);
        // O vazamento começou há uns 20 minutos: o totalizador já está 300 kg abaixo do calculado.
        s.falhas.vazamento = true;
        s.fms.comb = { inicial: s.fuelQty + 300, usado: 0, tot: s.fuelQty };
        Painel.fmsPerf.update(s);
        Object.assign(cdu(), { pagina: 'PROG', rascunho: '', msg: '', sub: 0 });
      },
      steps: [
        { alvo: '.cdu', texto: 'Cruzeiro a FL250 de Guarulhos para o Galeão. O rascunho do CDU mostra <b>DISCREPÂNCIA DE COMBUSTÍVEL</b>. O FMS compara dois números: o <b>totalizador</b> (o que os medidores dos tanques dizem) e o <b>calculado</b> (combustível inicial menos o que os motores queimaram, pelo fluxo). Combustível que some sem passar pelos motores é sinal de <b>vazamento</b>.' },
        { alvo: '.cdu .keys', texto: 'Pressione <kbd>PROG</kbd> e depois <kbd>NEXT</kbd>: a página <b>COMBUSTÍVEL</b> (2/3) mostra o totalizador, o calculado e a <b>diferença</b> (em magenta), além do previsto no destino e da autonomia.', check: () => cdu().pagina === 'PROG' && cdu().sub === 1 },
        { alvo: '.cdu', texto: 'Acompanhe a diferença por alguns segundos: ela <b>continua crescendo</b> (cerca de 15 kg por minuto). Confira também os medidores na aba Motores e sistemas: o tanque esquerdo cai mais rápido. Decisão da tripulação: <b>pousar no aeroporto adequado mais próximo</b>.', check: s => Painel.fmsNav.comb(s, s.fms).dif < -320 },
        { alvo: '.cdu .keys', texto: 'Pressione <kbd>INIT</kbd>, depois <kbd>NEXT</kbd> (índice 2/2) e <kbd>&lt;ALTERNADO</kbd> (2ª tecla esquerda). A página lista os <b>mais próximos</b> com pista de pelo menos 1.600 m, com rumo, distância e combustível na chegada.', check: () => cdu().pagina === 'ALTN' },
        { alvo: '.cdu', texto: 'Na linha do primeiro aeroporto da lista, pressione <kbd>DESVIAR&gt;</kbd> (tecla direita). O FMS monta uma rota <b>provisória</b> direto para ele e abre a LEGS. Pressione <kbd>EXEC</kbd> para confirmar.',
          check: s => !s.fms.mod && s.fms.ativo && s.fms.plano.dest !== 'SBGL' && s.fms.plano.dest === (cdu().proximos || [])[0] },
        { alvo: '.cdu', texto: '<b>Desvio feito!</b> O LNAV já curva para o aeroporto novo. Depois: avise o controle, escolha a aproximação em <kbd>DEP ARR</kbd> e baixe a altitude. Num vazamento real a lista de verificação também pede para isolar o lado que vaza e <b>não</b> usar alimentação cruzada sem conferir. Fonte: FAA, <i>Advanced Avionics Handbook</i> (FAA-H-8083-6), cap. sobre o FMS e o gerenciamento de combustível.' },
      ],
    },
    {
      id: 'taws', t: 'Alerta de terreno (TAWS): manobra de escape', dur: '≈ 3 min', tab: 'principal',
      setup(ctx, s) {
        ctx.cenario('cruzeiro');
        const ap = Painel.ap;
        // 12 NM ao sul do ponto mais alto da serra da Mantiqueira na base de relevo (≈ 7.400 ft), a 6.500 ft, rumo norte.
        const [la, lo] = db.destino(-22.40, -44.80, 180, 12);
        Object.assign(s, { lat: la, lon: lo, altitude: 6500, heading: mod(0 - db.varMag(la, lo), 360) });
        s.env.terrain = db.terreno(la, lo);
        Object.assign(s.sel, { hdg: Math.round(s.heading), alt: 6500, ias: 220 });
        if (Painel.sensores) Painel.sensores.reset(s);
        s.taws = Painel.taws.novo();
        sim.trim(); Painel.nav.update(s);
        ap.reset(s); for (const k of ['AP', 'HDG', 'ALT', 'AT']) ap.botao(s, k);
      },
      steps: [
        { alvo: '.taws-pnl', texto: 'Voo a 6.500 ft dentro das nuvens, rumo norte, na direção da serra da Mantiqueira, que passa de 7.000 ft. O <b>TAWS</b> projeta a trajetória 60 s à frente sobre um mapa de relevo. Na cabine glass, ligue <b>TERR</b> no ND para ver o relevo (âmbar = perto da sua altitude, vermelho = acima). Aguarde o primeiro alerta: <b>CAUTION TERRAIN</b> (lâmpada GPWS, âmbar, e aviso falado).',
          check: s => !!s.taws.msg },
        { alvo: '.taws-pnl', texto: 'Atenção: com <b>CAUTION TERRAIN</b> a tripulação já corrige a trajetória. Se virar <b>TERRAIN PULL UP</b> (vermelho), é a <b>manobra de escape</b>, de memória: 1) desligue o piloto automático (<b>AP</b>); 2) potência máxima (tecla <kbd>Page Up</kbd> ou a manete); 3) asas niveladas e <b>cabrar</b> para uns 15° (seta para baixo); 4) não mexa em trem e flaps.',
          check: s => !s.ap.ap && s.pitch > 8 },
        { alvo: '.taws-pnl', texto: 'Mantenha a subida no limite, de olho na velocidade (sem estolar), até o alerta <b>parar</b> e a aeronave passar com folga do relevo.',
          check: s => !s.taws.msg && s.altitude > 8000 },
        { alvo: '.taws-pnl', texto: '<b>Escapou!</b> Agora nivele, reduza a potência e reengate o AP. O TAWS juntou o antigo GPWS (que só olha para baixo, pelo rádio-altímetro: SINK RATE, TOO LOW GEAR, GLIDESLOPE) com um mapa de relevo que olha <b>à frente</b>; desde então os acidentes de voo controlado contra o terreno (CFIT) caíram muito. <b>TERR INHIB</b> desliga só o alerta à frente (para pousar numa pista fora da base de dados). Fontes: FAA AC 25-23 (TAWS) e AIM 5-5 / FAA, <i>Instrument Flying Handbook</i>.' },
      ],
    },
    {
      id: 'pitot', t: 'Pitot congelado: comparador e troca do ADC', dur: '≈ 3 min', tab: 'principal',
      setup(ctx, s) {
        ctx.cenario('cruzeiro');
        const ap = Painel.ap;
        Object.assign(s.sel, { hdg: Math.round(s.heading), alt: 15000, adc: 1, ahrs: 1 });
        ap.reset(s); for (const k of ['AP', 'HDG', 'VS', 'AT']) ap.botao(s, k);
        s.sel.vs = -1500; // o botão VS pega a razão atual (zero); a descida é escolhida depois
        s.falhas.pitot = true; // gelo no pitot 1 (com o dreno também): o ar fica preso a partir daqui
        if (Painel.sensores) Painel.sensores.indicados(s);
      },
      steps: [
        { alvo: '.fontes-pnl', texto: 'Descida de FL250 para 15.000 ft com o piloto automático e o A/T. O <b>pitot 1</b> acabou de congelar com o dreno também obstruído: o ar fica preso, e a velocidade do <b>ADC 1</b> (a que os instrumentos principais mostram) vai <b>cair</b> conforme o avião desce, como um altímetro ao contrário. O avião de verdade não desacelera, mas o A/T acredita no ADC 1.' },
        { alvo: '.fontes-pnl', texto: 'Aguarde o <b>comparador</b>: quando os dois ADC discordarem mais de 10 kt, aparece <b>IAS DIFERENTE</b> (âmbar no EICAS e ATENÇÃO GERAL). O sistema não sabe qual lado está certo.',
          check: s => !!(s.ind.cmp && s.ind.cmp.ias) },
        { alvo: '.fontes-pnl', texto: 'Compare com o velocímetro de <b>reserva</b> (pitot próprio): ele concorda com o ADC 2, então o errado é o 1. Aperte <b>ADC 1</b> no seletor de fonte para passar ao <b>ADC 2</b> (botão âmbar; o PFD mostra ADC 2).',
          check: s => s.sel.adc === 2 },
        { alvo: '.fontes-pnl', texto: '<b>Fonte trocada!</b> Velocímetro, altímetro e A/T usam agora o ADC 2, com a velocidade certa. O IAS DIFERENTE continua (o ADC 1 segue errado): é um lembrete, não um defeito novo. Se os dois lados ficarem suspeitos, o procedimento de <b>velocidade não confiável</b> é voar por <b>atitude e potência</b> de tabela. Fonte: FAA, <i>Instrument Flying Handbook</i> (FAA-H-8083-15), falhas do sistema pitot-estático.' },
      ],
    },
    {
      id: 'ecl', t: 'Fogo no motor com a lista eletrônica', dur: '≈ 3 min', tab: 'motores',
      setup(ctx, s) {
        ctx.cenario('cruzeiro');
        const ap = Painel.ap;
        ap.reset(s); for (const k of ['AP', 'HDG', 'ALT', 'AT']) ap.botao(s, k);
        s.ecl = null; s.falhas.fogo1 = true;
        Painel.ecl.update(s);
      },
      steps: [
        { alvo: '#ecl', texto: '<b>FOGO MOTOR 1</b>: alerta vermelho no EICAS e ALERTA GERAL. Os primeiros itens de um fogo são de <b>memória</b>, mas a <b>lista eletrônica</b> (aqui embaixo) abriu sozinha com o procedimento e acompanha o que você faz. Itens em <b>verde</b> o sistema confere pelo estado da aeronave; os <u>sublinhados</u> você marca.' },
        { alvo: '#ecl', texto: 'Item 1: a manete do motor atingido em marcha lenta (aqui as manetes são uma só; considere feito). Clique no item <u>Manete do motor 1</u> para marcá-lo.',
          check: s => !!(s.ecl && s.ecl.man.fogo1 && s.ecl.man.fogo1[0]) },
        { alvo: '.fogo-pnl', texto: 'Itens 2 e 3: no painel de fogo, corte o combustível (<b>COMB 1</b>) e <b>puxe o punho FOGO 1</b>. Veja os itens ficarem verdes na lista sem você marcar nada.',
          check: s => s.motorCtl[0].punho },
        { alvo: '.fogo-pnl', texto: 'Item 4: <b>DESCARGA</b> do extintor do motor 1. O fogo apaga em alguns segundos, e o item "Fogo APAGADO" fica verde.',
          check: s => !s.motorCtl[0].garrafa },
        { alvo: '#ecl', texto: 'Com o fogo apagado, marque o último item: <u>Pouso — aeroporto adequado mais próximo</u> (no CDU, ÍNDICE 2/2 → ALTERNADO lista os mais próximos). A lista mostra <b>LISTA COMPLETA</b>.',
          check: s => Painel.ecl.procedimento(s, 'fogo1').completo },
        { alvo: '#ecl', texto: '<b>Lista completa!</b> Repare que outras mensagens entraram na fila (MOTOR 1 PARADO, GERADOR 1, HIDR 1...): cada uma tem a sua lista. A tripulação as lê em ordem, vermelhas primeiro. Uma lista eletrônica não pula item e mostra o que ainda falta, o que diminui erros. Fonte: FAA, <i>Airplane Flying Handbook</i> (FAA-H-8083-3), cap. de emergências, e <i>Advanced Avionics Handbook</i>.' },
      ],
    },
    {
      id: 'fmsduplo', t: 'Pane de um FMS: CDU 2 e troca da fonte', dur: '≈ 4 min', tab: 'pedestal',
      setup(ctx, s) {
        ctx.cenario('cruzeiro');
        const F = Painel.fms, ap = Painel.ap;
        Painel.fmsPerf.preencher(s.fms, s, { crz: 25000 });
        F.update(s.fms, s);
        s.sel.hsiSrc = 'FMS';
        ap.reset(s); for (const k of ['AP', 'LNAV', 'ALT', 'AT']) ap.botao(s, k);
        s.fmsSis = { fonte: 1 };
        if (Painel.cdu.trocarCdu) Painel.cdu.trocarCdu(1);
        Object.assign(cdu(), { pagina: 'PROG', rascunho: '', msg: '', sub: 0 });
        s.falhas.fms1 = true; // a pane acontece agora
      },
      steps: [
        { alvo: '.cdu', texto: 'Cruzeiro em LNAV para o Galeão. Aviões de transporte têm <b>dois FMS</b>, um para cada piloto, que trabalham <b>sincronizados</b> (modo DUAL): a rota, os pesos e as previsões estão nos dois. Acabou de acontecer uma pane do <b>FMS 1</b>: o CDU 1 apagou, e como ele era a <b>fonte</b> do piloto automático, o LNAV caiu para <b>ROL</b> (asas niveladas, sem seguir a rota).' },
        { alvo: '.cdu-sel', texto: 'No topo do CDU, clique em <b>CDU 2 · DIR</b>: o CDU do copiloto fala com o FMS 2, que continua funcionando com os mesmos dados (confira em <kbd>LEGS</kbd>).', check: () => cdu().num === 2 },
        { tab: 'principal', alvo: '.fgp', texto: 'Agora diga ao piloto automático para usar o FMS 2: no painel, seção FMS, aperte o botão <b>FMS 1</b> (ele passa a mostrar <b>FMS 2</b>).', check: s => Painel.fmsSis.sis(s).fonte === 2 },
        { tab: 'principal', alvo: '.fgp', texto: 'Reengate o <b>LNAV</b>. O avião volta para a rota guiado pelo FMS 2.', check: s => s.ap.lat === 'LNAV' && s.fms.out.valid },
        { tab: 'principal', alvo: '.annun', texto: '<b>Pane contornada!</b> O sistema está em <b>SINGLE (FMS 2)</b> (índice do CDU, página 2/2). Sem o segundo FMS não há mais redundância: com uma nova pane, restam o rumo (HDG) e a navegação convencional (VOR/ILS). No DATALINK (índice 2/2) também dá para pedir a rota e os ventos ao despacho da companhia. Fonte: FAA, <i>Advanced Avionics Handbook</i> (FAA-H-8083-6), capítulo sobre o FMS.' },
      ],
    },
    {
      id: 'cpdlc', t: 'CPDLC no oceano: logon, autorização e pedido de direto', dur: '≈ 7 min', tab: 'pedestal',
      setup(ctx, s) {
        ctx.cenario('remoto');
        const K = Painel.cpdlc; s.cpdlc = K.novo(); s.cpdlc.auto = 'APROVA';
        if (Painel.cdu.trocarCdu) Painel.cdu.trocarCdu(1);
        Object.assign(cdu(), { pagina: 'PROG', rascunho: '', msg: '', sub: 0, atcId: null, atcCentro: null, atcReq: {} });
        s.ativ = { subir: false };
      },
      steps: [
        { alvo: '#datalink', texto: 'Cruzeiro a <b>FL350</b> sobre o Atlântico, na aerovia UN873, a caminho de Natal. Aqui não há VOR, DME nem VHF: a posição vem do GPS e do IRS, e a conversa com o controle é por <b>CPDLC</b>, mensagens de texto padronizadas que viajam pelo <b>satélite</b> (painel SATCOM, luz LOG ON). O painel DATALINK mostra o enlace em uso e o centro conectado: por enquanto, nenhum.' },
        { alvo: '.cdu .keys', texto: 'Pressione <kbd>ATC</kbd> no CDU. O índice mostra a conexão, as mensagens abertas, os pedidos e o registro.', check: () => /^ATC/.test(cdu().pagina || '') },
        { alvo: '.cdu', texto: 'Vá em <kbd>&lt;LOGON/STATUS</kbd>. O logon diz ao centro quem é a aeronave. Digite o indicador do centro que controla esta região, <kbd>SBAO</kbd> (Atlântico), e insira em <b>LOGON PARA</b> (1ª esquerda). Depois digite o número do voo, <kbd>PNL123</kbd>, e insira em <b>VOO</b> (1ª direita).', check: s => s.cpdlc.voo === 'PNL123' && cdu().atcCentro === 'SBAO' || s.cpdlc.logon.centro === 'SBAO' && !!s.cpdlc.voo },
        { alvo: '.cdu', texto: 'Pressione <kbd>ENVIAR&gt;</kbd> (2ª direita) e aguarde alguns segundos: o estado passa de LOGON ENVIADO para <b>CONECTADO</b>. Um centro de outra região não responderia.', check: s => s.cpdlc.logon.estado === 'ATIVO' },
        { alvo: '#datalink', texto: '<b>Conectado!</b> O centro confirmou (CURRENT ATC UNIT) e firmou o contrato de <b>ADS-C</b> (luz verde): a partir de agora o FMS manda a posição sozinho, a cada 5 minutos e a cada ponto da rota, e o controlador "vê" o avião sem radar. Em instantes o controle manda uma autorização: a luz <b>MSG ATC</b> pisca e o CDU mostra MENSAGEM ATC. Clique em <b>VER</b> (ou ATC → MENSAGENS).',
          check: s => { const K = Painel.cpdlc; if (!s.ativ.subir) { s.ativ.subir = true; K.enviar(s, 'SUBIR', { alt: 36000 }); } return cdu().pagina === 'ATCMSG' && K.abertas(s).some(m => m.tipo === 'SUBIR'); } },
        { alvo: '.cdu', texto: 'O texto é o padronizado, em inglês: <b>CLIMB TO AND MAINTAIN FL360</b>. A tripulação lê e confere se pode cumprir (na página VNAV, a altitude máxima para o peso atual é cerca de FL367: dá) e responde: <kbd>WILCO&gt;</kbd> (cumprirei), <kbd>&lt;UNABLE</kbd> (não posso) ou <kbd>&lt;STANDBY</kbd> (aguarde). Responda <kbd>WILCO&gt;</kbd> (5ª direita).', check: s => s.cpdlc.msgs.some(m => m.tipo === 'SUBIR' && m.estado === 'WILCO') },
        { tab: 'principal', alvo: '.fgp', texto: 'WILCO é uma promessa: agora é preciso <b>cumprir</b>. Ajuste a altitude selecionada para <b>36.000 ft</b> no painel do piloto automático e suba (por exemplo com <b>VNAV</b> ou <b>IAS</b>). O controlador acompanha a subida pelos relatórios do ADS-C.', check: s => s.cpdlc.msgs.some(m => m.tipo === 'SUBIR' && m.cumprida) },
        { tab: 'pedestal', alvo: '.cdu', texto: 'Agora um pedido seu. <kbd>ATC</kbd> → <kbd>&lt;PEDIDOS</kbd>: digite <kbd>INTOL</kbd> e insira em <b>DIRETO PARA</b> (1ª direita); depois <kbd>ENVIAR&gt;</kbd>. O pedido sai como REQUEST DIRECT TO INTOL.', check: s => s.cpdlc.msgs.some(m => m.dir === 'D' && m.tipo === 'DIRETO' && m.dados.fix === 'INTOL') },
        { alvo: '.cdu', texto: 'O controlador leva meio minuto para responder (use o tempo ×4 se quiser). Quando a luz MSG ATC piscar, abra a mensagem: <b>PROCEED DIRECT TO INTOL</b>. Em vez de digitar no FMS, use <kbd>CARREGAR&gt;</kbd> (4ª direita): o direto entra na LEGS como alteração. Confira, pressione <kbd>EXEC</kbd> e responda <kbd>WILCO&gt;</kbd> à mensagem.',
          check: s => s.cpdlc.msgs.some(m => m.dir === 'U' && m.tipo === 'DIRETO' && m.estado === 'WILCO' && m.cumprida) },
        { alvo: '#datalink', texto: '<b>Pronto!</b> Você fez o ciclo completo: logon, autorização recebida e cumprida, pedido e carga direta no FMS. Para explorar: no <b>Instrutor</b>, o cartão <b>Controle (CPDLC)</b> envia outras mensagens (offset, código transponder, chamar por voz) e pode negar pedidos; a falha <b>SATCOM</b> derruba o enlace no oceano, e aí o controle chama por voz: a luz <b>SELCAL</b> do HF pisca. Perto da costa o sistema troca sozinho para o VHF, e ao mudar de região o centro avisa (NEXT DATA AUTHORITY) e a conexão passa sem novo logon.' },
      ],
    },
    {
      id: 'qnh', t: 'Ajustando o altímetro (QNH)', dur: '≈ 3 min', tab: 'principal', cabine: 'analogica',
      setup(ctx, s) { ctx.cenario('aproximacao'); s.env.qnh = 1022; Object.assign(s.sel, { qnh: 1013, qnhStby: 1013 }); sim.derived(); },
      steps: [
        { alvo: '#alt', texto: 'O altímetro mede a <b>pressão</b> do ar e a converte em altitude. Para isso precisa saber a pressão ao nível do mar no local — o <b>QNH</b>, informado pela torre ou pelo ATIS. A janela embaixo mostra o ajuste atual: <b>1013 hPa</b> (atmosfera padrão).' },
        { alvo: '#alt', texto: 'Hoje o QNH em Guarulhos é <b>1022 hPa</b>. Com o altímetro em 1013, ele indica cerca de <b>9 × 27 ≈ 240 ft a menos</b> que a altitude real (cada hPa vale ~27 ft). O caso perigoso é o inverso: QNH real <b>menor</b> que o ajustado deixa o avião <b>mais baixo</b> do que o altímetro indica.<br>Use o botão do altímetro (clique à direita para aumentar; Shift = 10 hPa) até <kbd>1022</kbd>.',
          check: s => Math.round(s.sel.qnh) === s.env.qnh },
        { alvo: '#sb-alt', texto: 'Agora o <b>altímetro de reserva</b>: ele tem ajuste próprio. Coloque também <kbd>1022</kbd> — os dois devem concordar; uma diferença grande entre eles é sinal de problema.',
          check: s => Math.round(s.sel.qnhStby) === s.env.qnh },
        { alvo: '#alt', texto: '<b>Altímetros ajustados!</b> Compare: as duas indicações agora mostram a altitude verdadeira (veja no quadro de estado do instrutor). Acima da altitude de transição (no Brasil, em geral entre 5.000 e 7.000 ft nas TMA), usa-se 1013 para todos voarem com a mesma referência (níveis de voo, FL).' },
      ],
    },
    {
      id: 'xpdr', t: 'Ligando o transponder e inserindo o código', dur: '≈ 3 min', tab: 'pedestal',
      setup(ctx, s) { ctx.cenario('solo'); Object.assign(s.radios.xpdr, { code: '2000', mode: 'STBY', ident: 0 }); },
      steps: [
        { alvo: '#xpdr', texto: 'O <b>transponder</b> responde ao radar secundário do controle com um código de 4 dígitos e com a altitude. Antes da decolagem, o controle passa um código: vamos usar <b>4521</b>.' },
        { alvo: '#xpdr .xp-cod', texto: 'Cada dígito vai de <b>0 a 7</b> (sistema octal: 4.096 códigos). Clique num dígito para aumentá-lo (Shift ou roda do mouse para baixo diminui) até formar <kbd>4521</kbd>.',
          check: s => s.radios.xpdr.code === '4521' },
        { alvo: '#xpdr .xp-modo', texto: 'Ao entrar na pista, o modo passa de <b>STBY</b> para <b>TA/RA</b>: o transponder responde com código e altitude e liga o <b>TCAS</b> completo (avisos e ordens de subir/descer). Clique no seletor de modo até <kbd>TA/RA</kbd>.',
          check: s => s.radios.xpdr.mode === 'TA/RA' },
        { alvo: '#xpdr .xp-ident', texto: 'O controlador pede: “acione o IDENT”. Aperte <kbd>IDENT</kbd>: sua aeronave pisca na tela do radar dele por cerca de 18 s e a luz RPLY fica acesa.',
          check: s => s.radios.xpdr.ident > 0 },
        { alvo: '#xpdr', texto: '<b>Transponder pronto!</b> Lembre os códigos especiais: <b>7500</b> (interferência ilícita), <b>7600</b> (falha de comunicação) e <b>7700</b> (emergência). Com o transponder em STBY ou ALT, o TCAS fica desligado (o ND da cabine glass mostra TCAS OFF).' },
      ],
    },
    {
      id: 'ils', t: 'Sintonizando e identificando um ILS (código Morse)', dur: '≈ 4 min', tab: 'pedestal',
      setup(ctx, s) {
        ctx.cenario('aproximacao'); Object.assign(s.radios.nav1, { a: 116.0, s: 113.3 }); s.sel.crs1 = 0;
        if (Painel.audio) Painel.audio.ouvir.delete('nav1');
        Painel.nav.update(s);
      },
      steps: [
        { alvo: '[data-radio="nav1"]', texto: 'Você está a 12 NM da pista 10L de Guarulhos. A carta de aproximação informa o ILS <b>IUC, 110,70 MHz</b>. O NAV 1 está no VOR BCO (116,00). Prepare <kbd>110.70</kbd> no STBY do NAV 1 (anel = MHz, centro = 50 kHz).',
          check: s => perto(s.radios.nav1.s, 110.7) },
        { alvo: '[data-radio="nav1"] .xfer', texto: 'Aperte <kbd>⇄</kbd> para torná-la ativa. Repare no HSI (aba Painel principal): aparecem a barra do localizador e a rampa.',
          check: s => perto(s.radios.nav1.a, 110.7) },
        { alvo: '.acp', texto: 'Antes de usar um auxílio, <b>identifique-o</b>: ligue a escuta <b>NAV 1</b> no painel de áudio (clique no botão). O código Morse deve ser <b>I-U-C</b>: <code>.. ..- -.-.</code> (o “I” inicial indica um ILS).',
          check: () => !!(Painel.audio && Painel.audio.ouvir.has('nav1')) },
        { alvo: '.fgp-sec:first-child', texto: 'Por fim, ajuste o <b>CRS 1</b> (painel principal) no curso do localizador, que é o rumo magnético da pista: cerca de <kbd>095</kbd>. No ILS o curso não muda o desvio, mas orienta a seta do HSI e o piloto automático.',
          check: s => Math.abs(angDiff(s.sel.crs1, cursoIuc(s))) <= 3, tab: 'principal' },
        { alvo: '#hsi', texto: '<b>ILS sintonizado, identificado e com o curso certo.</b> Ouviu outra coisa (ou nada)? Não use o auxílio. A ficha do ILS no modo educativo mostra os desvios ao vivo.', tab: 'principal' },
      ],
    },
    {
      id: 'irs', t: 'Alinhando o sistema inercial', dur: '≈ 4 min (com o tempo ×4)', tab: 'sensores',
      setup(ctx, s) { ctx.cenario('solo'); Painel.sensores.irsKnob(s, 'OFF'); Painel.sensores.update(s, 0); },
      steps: [
        { alvo: '.unit:nth-child(2)', texto: 'O <b>IRS</b> (inercial) mede acelerações e rotações. Para saber onde fica o norte e a vertical, ele precisa <b>alinhar</b>: ficar parado enquanto sente a rotação da Terra (15°/h) e a gravidade. Ele está desligado.' },
        { alvo: '#irs-knob', texto: 'Gire o seletor para <kbd>NAV</kbd> (passa por ALIGN). O alinhamento começa: <b>10 minutos</b> parado. Mexer o avião recomeça a contagem!',
          check: s => s.sens.irs.knob === 'NAV' && s.sens.irs.estado === 'ALIGN' },
        { alvo: '.cdu', tab: 'pedestal', texto: 'O IRS descobre sozinho o norte e a <b>latitude</b>, mas não a <b>longitude</b>: sem a posição inicial ele não termina o alinhamento (o FMS mostra <b>ENTRE POSIÇÃO DO IRS</b>). No CDU: <kbd>INIT</kbd> → <kbd>&lt;POS INIT</kbd>. A tecla lateral ao lado de <b>POS GPS</b> copia a posição para o rascunho; insira-a em <b>SET POS IRS</b>. Latitude errada o IRS rejeita; longitude errada ele aceita, e o erro fica no IRS o voo inteiro.',
          check: s => s.sens.irs.posOk },
        { alvo: '#sessao', texto: 'Para não esperar 10 minutos, acelere o tempo no card <b>Sessão</b> do instrutor (×4). Aguarde o estado mudar para <b>NAV</b> (acompanhe a porcentagem nesta aba).',
          check: s => s.sens.irs.estado === 'NAV', tab: 'sensores' },
        { alvo: '.unit:nth-child(2)', texto: '<b>IRS alinhado!</b> A partir de agora a posição dele começa a <b>derivar</b> devagar (cerca de 1 NM por hora): por isso o FMS a corrige com o GPS ou o DME/DME. Volte o tempo para ×1. Na ficha “Fusão de sensores”, veja a diferença GPS × IRS crescer.' },
      ],
    },
    {
      id: 'wx', t: 'Usando o tilt do radar meteorológico', dur: '≈ 4 min', tab: 'sensores',
      setup(ctx, s) { ctx.cenario('cruzeiro'); Painel.tempo.aplicar('frente'); sim.derived(); Object.assign(Painel.radar.st, { mode: 'WX', range: 80, tilt: 8, gain: 0 }); },
      steps: [
        { alvo: '.wx', texto: 'Cruzeiro a 25.000 ft rumo ao Rio, com uma <b>frente fria</b> no caminho. O radar mostra… quase nada: o feixe está apontado <b>alto demais</b> (tilt +8°) e passa por cima das nuvens. A vista lateral, embaixo, mostra o feixe.' },
        { alvo: '#wx-tilt', texto: 'Baixe o <b>tilt</b> até cerca de <kbd>0°</kbd> (barra deslizante TILT). As células aparecem quando o feixe atravessa a parte com chuva (abaixo da isoterma de 0 °C, onde a água líquida reflete bem).',
          check: () => Painel.radar.st.tilt <= 0.5 },
        { alvo: '#wx-tilt', texto: 'Agora baixe até <kbd>−5°</kbd> ou menos: o feixe toca o chão e aparecem <b>ecos de solo</b> (terra forte, mar fraco), que podem esconder a chuva. Isso serve para conferir o tilt.',
          check: () => Painel.radar.st.tilt <= -5 },
        { alvo: '#wx-tilt', texto: 'Encontre o meio-termo: suba o tilt para algo entre <kbd>−2°</kbd> e <kbd>0°</kbd>, onde o solo some na borda do alcance e as células continuam fortes. Regra prática: o eco de solo deve começar perto do limite da tela.',
          check: () => Painel.radar.st.tilt >= -2.5 && Painel.radar.st.tilt <= 0.5 },
        { alvo: '.wx', texto: '<b>Radar ajustado!</b> Desvie das células vermelhas e magenta com folga (cerca de 20 NM em altitude) e lembre: atrás de uma célula forte o radar pode não ver outra (atenuação). Na cabine glass, a mesma imagem aparece no ND.' },
      ],
    },
    {
      id: 'app', t: 'Armando uma aproximação no piloto automático', dur: '≈ 5 min', tab: 'principal',
      setup(ctx, s) {
        ctx.cenario('aproximacao');
        // Afastado 2 NM ao sul do eixo, rumo de interceptação 30° à direita do curso.
        const il = iuc(), [la, lo] = db.destino(s.lat, s.lon, il.cursoV + 90, 2);
        Object.assign(s, { lat: la, lon: lo, heading: mod(cursoIuc(s) - 30, 360) });
        s.env.terrain = db.terreno(la, lo);
        Object.assign(s.sel, { hdg: Math.round(s.heading), alt: 5000 });
        sim.trim(); Painel.nav.update(s);
      },
      steps: [
        { alvo: '#hsi', texto: 'Você está ao <b>sul do eixo</b> do ILS 10L de Guarulhos, a 5.000 ft, voando um rumo de interceptação. O ILS já está sintonizado (o HSI mostra o localizador à esquerda). Não há autoacelerador: a potência continua com você.' },
        { alvo: '.fgp-sec:nth-child(9)', texto: 'Ligue o <b>AP</b> (tecla A também funciona). Ele engata em ROL/PIT, mantendo a atitude.', check: s => s.ap.ap },
        { alvo: '.fgp-sec:nth-child(4)', texto: 'Aperte <b>HDG</b> para seguir o rumo selecionado (bug), e depois <b>ALT</b> (seção ALT) para manter 5.000 ft.',
          check: s => s.ap.lat === 'HDG' && s.ap.vert === 'ALT' },
        { alvo: '.fgp-sec:nth-child(4)', texto: 'Agora <b>APP</b>: arma o localizador (LOC) e a rampa (GS). No anunciador, LOC e GS aparecem em <b>branco</b> (armados) enquanto HDG e ALT seguem verdes.',
          check: s => (s.ap.latArm === 'LOC' || s.ap.lat === 'LOC') && (s.ap.gsArm || s.ap.vert === 'GS') },
        { alvo: '.annun', texto: 'Aguarde: quando a barra do localizador se mover para o centro, o AP <b>captura o LOC</b> e curva sozinho para o eixo (LOC fica verde).',
          check: s => s.ap.lat === 'LOC' },
        { alvo: '.annun', texto: 'Mantendo 5.000 ft, você está abaixo da rampa. Quando ela descer até o centro, o AP <b>captura a GS</b> e começa a descer cerca de 800 ft/min. Reduza a potência um pouco para manter a velocidade (~150 kt).',
          check: s => s.ap.vert === 'GS' },
        { alvo: '.annun', texto: '<b>Aproximação acoplada!</b> O AP segue o localizador e a rampa. Na altura de decisão (DH 200 ft), desligue o AP (tecla A ou o botão) e pouse manualmente, ou arremeta se não vir a pista.' },
      ],
    },
    {
      id: 'pfd', t: 'Lendo o PFD da cabine glass', dur: '≈ 4 min', tab: 'principal',
      setup(ctx, s) { ctx.cenario('aproximacao'); if (Painel.glass) Object.assign(Painel.glass.st, { ndPage: 'map', ndRange: 40 }); },
      steps: [
        { alvo: '#glass-toggle', texto: 'Os mesmos dados da cabine analógica podem ser mostrados em telas. Clique em <b>Cabine: analógica</b> no cabeçalho para trocar para a <b>glass</b>.', check: glass },
        { alvo: '#g-pfd', texto: 'Este é o <b>PFD</b>: ADI no centro, <b>fita de velocidade</b> à esquerda, <b>fita de altitude</b> à direita, variômetro na borda e o HSI embaixo. No alto, o <b>FMA</b> mostra os modos do piloto automático. Na fita de velocidade, mude a velocidade selecionada (janela IAS do painel) para <kbd>140</kbd> e veja o marcador ciano se mover.',
          check: s => s.sel.ias === 140 },
        { alvo: '#g-pfd', texto: 'Repare na <b>seta verde</b> da fita de velocidade: é a <b>tendência</b>, onde a velocidade estará em 10 s. Mexa na potência (teclas Page Up/Down ou a barra POT) e acompanhe. As faixas vermelha e âmbar embaixo mostram o estol, que sobe com a inclinação.' },
        { alvo: '#nd-bezel', texto: 'O <b>ND</b>, ao lado, é o mapa. Diminua o alcance para <kbd>10 NM</kbd> (RNG −) e veja a pista e o eixo do ILS.',
          check: () => Painel.glass && Painel.glass.st.ndRange === 10 },
        { alvo: '#nd-bezel', texto: 'Aperte <kbd>SENSORES</kbd>: a página mostra a fonte de posição do FMS, a precisão (ANP) contra a exigida (RNP) e o céu do GPS.',
          check: () => Painel.glass && Painel.glass.st.ndPage === 'sens' },
        { alvo: '#g-eicas', texto: '<b>Fim do passeio.</b> À direita, o <b>EICAS</b>: motores e a lista de mensagens (vermelho = alerta, âmbar = atenção, branco = aviso). Provoque uma falha no instrutor (por exemplo, motor 1 apagado) e veja as mensagens. Volte o ND para MAPA quando quiser.' },
      ],
    },
  ];

  Painel.atividades = { LISTA };
})();
