// Testes da etapa Operação O4: lista de verificação eletrônica (ECL) ligada às mensagens do CAS.
(function () {
  const sim = Painel.sim, s = sim.state, c = sim.controls, E = Painel.ecl;
  const teste = (nome, fn) => MiniTeste.teste(nome, v => {
    sim.applyPreset('cruzeiro'); Painel.sensores.reset(s); Painel.ap.reset(s);
    s.falhas = {}; s.ecl = null; Painel.sensores.indicados(s);
    fn(v);
    s.falhas = {}; s.ecl = null;
  });
  const voar = seg => { for (let t = 0; t < seg; t += 1 / 60) { sim.step(1 / 60); sim.warnings(); } Painel.sensores.indicados(s); };

  teste('ECL: todo procedimento pertence a uma mensagem do CAS e tem itens', v => {
    const ids = Painel.alertas.REGRAS.map(r => r[0]);
    for (const [id, P] of Object.entries(E.PROCS)) {
      v.ok(ids.includes(id), `${id}: mensagem do CAS`);
      v.ok(P.length >= 1 && P.every(x => x[0] && x[1]), `${id}: itens com nome e ação`);
    }
  });

  teste('ECL: fogo no motor 1 — itens se conferem pelo estado, manuais pelo piloto, e a lista fecha', v => {
    s.falhas.fogo1 = true; E.update(s);
    v.igual(E.ecl(s).sel, 'fogo1', 'o procedimento abre sozinho');
    let p = E.procedimento(s, 'fogo1');
    v.igual(p.atual, 0, 'primeiro item pendente: manete');
    v.ok(!p.itens[1].feito, 'combustível ainda não cortado');
    v.ok(!E.marcar(s, 'fogo1', 1), 'item automático não se marca à mão');
    E.marcar(s, 'fogo1', 0);
    s.motorCtl[0].corte = true; s.motorCtl[0].punho = true;
    p = E.procedimento(s, 'fogo1');
    v.ok(p.itens[0].feito && p.itens[1].feito && p.itens[2].feito, 'manete, corte e punho conferidos');
    v.igual(p.atual, 3, 'próximo: extintor');
    v.ok(sim.descarregar(0), 'descarga'); voar(4);
    p = E.procedimento(s, 'fogo1');
    v.ok(p.itens[3].feito && p.itens[4].feito, 'extintor descarregado e fogo apagado');
    v.ok(!p.ativo, 'mensagem FOGO MOTOR 1 apagou');
    v.ok(!p.completo, 'falta a decisão de pouso');
    E.marcar(s, 'fogo1', 5);
    v.ok(E.procedimento(s, 'fogo1').completo, 'LISTA COMPLETA');
    // Outras mensagens que o fogo deixou (motor parado, gerador...) também abrem as suas listas.
    E.update(s);
    v.ok(E.ecl(s).abertos.includes('motor1'), 'MOTOR 1 PARADO na fila');
    E.fechar(s, 'fogo1'); E.update(s);
    v.ok(!E.ecl(s).abertos.includes('fogo1'), 'fechada e completa: sai da fila');
  });

  teste('ECL: estol fecha a lista sozinho; lista fechada com a mensagem ativa não volta até a mensagem sumir', v => {
    s.warn.stall = true; E.update(s);
    v.ok(E.ecl(s).abertos.includes('estol'), 'ESTOL abre');
    s.warn.stall = false; c.throttle = 1; s.roll = 0;
    v.ok(E.procedimento(s, 'estol').completo, 'arfagem, asas e potência conferidos pelo estado');
    s.falhas.taws = true; E.update(s);
    E.fechar(s, 'taws'); E.update(s);
    v.ok(!E.ecl(s).abertos.includes('taws'), 'fechada com a mensagem ativa');
    delete s.falhas.taws; E.update(s); s.falhas.taws = true; E.update(s);
    v.ok(E.ecl(s).abertos.includes('taws'), 'mensagem voltou: lista reabre');
    c.throttle = 0.6;
  });
})();
