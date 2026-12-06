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
| 1 | Núcleo vivo | Painel principal e motores analógicos movidos pelo modelo de voo | 0 | ⏳ próxima |
| 2 | Navegação | Posição, base de navegação, rádios VOR/ILS/DME/ADF, Morse, seletor HSI/RMI, FMS que voa a rota, mapa | 1 | |
| 3 | Piloto automático | HDG, NAV/LNAV, LOC, ALT, VS, IAS, GS; diretor de voo; modos armados/capturados | 2 | |
| 4 | Sensores, falhas e tempo | Erros de GPS/IRS/AHRS/DME-DME, fusão/ANP, card de falhas, tempo "verdade", radar na posição real | 2 | |
| 5 | Glass vivo | PFD, ND (mapa, radar, TCAS), EICAS com alertas reais, sinóticos | 3 e 4 | |
| 6 | Tutorial e educativo | Verificações lendo o estado; 7 atividades "em breve"; fichas com valores ao vivo | 2 a 5 | |
| 7 | Revisão e polimento | Revisão técnica das fichas, desempenho, acessibilidade, cenários salvos, auditoria das regras do CLAUDE.md | todas | |

## Fase 1: núcleo vivo (detalhe)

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
