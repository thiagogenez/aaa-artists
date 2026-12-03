---
target: Booking Concierge prototype
total_score: 26
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 3
target_identity: "file:/Users/thiagogenez/Documents/webpage/.impeccable/prototypes/booking-concierge/prototype.js"
target_fingerprint: "sha256:c397bb1a3713fd77bfda80fed4211621527e2030e33fa848cb7c4376c21ab98c"
target_path: /Users/thiagogenez/Documents/webpage/.impeccable/prototypes/booking-concierge/prototype.js
timestamp: 2026-11-08T13-12-50Z
slug: prototypes-booking-concierge-prototype-js-33b7c245
---
Method: dual-agent (A: /root/design_review · B: /root/detector_review)

# Booking Concierge — avaliação

O protótipo tem identidade própria de booking musical. Lineup misto, palcos, papéis e
orçamento compartilhado sustentam a composição AAA. Preservar a direção aprovada.
O principal problema é a integridade entre edição e revisão, seguido de recuperação
de ações e esforço no celular. Ausência de backend é limite explícito do protótipo.

## Saúde do design

Notas provisórias: código e sete capturas existentes; sem nova interação no navegador.

| Heurística | Nota /4 | Principal evidência |
| --- | ---: | --- |
| Estado do sistema | 3 | Passos e avisos claros; horários podem divergir |
| Mundo real | 3 | Vocabulário de booking; T/T+D exige interpretação |
| Controle e liberdade | 2 | Troca de modo descarta agenda sem recuperação |
| Consistência | 2 | Planner e revisão representam horários de formas distintas |
| Prevenção de erros | 2 | Limites presentes; navegação livre pula validação |
| Reconhecimento | 3 | Editor associado ao slot; revisão incompleta |
| Eficiência | 3 | Delegação à AAA e personalização disponíveis |
| Estética e minimalismo | 3 | Boa hierarquia; detalhes opcionais alongam o celular |
| Recuperação | 2 | Undo não cobre perdas relevantes |
| Ajuda | 3 | Limites e campos opcionais explicados |
| Total | 26/40 | Corrigir integridade antes de polir |

## O que funciona

- Lineup e editor mantêm contexto no desktop e celular.
- Delegação à AAA reduz trabalho sem retirar controle de quem quer personalizar.
- Orçamento compartilhado e limites do protótipo estão explícitos.

## Prioridades

1. **P1 — Revisão incompleta.** `prototype.js:1735–1752` omite BPM, duração preferida,
   dados de evento e contato. `durationLabel:217` omite deslocamentos relativos e
   `timingSlots:234` ordena por papel. Mostrar os valores preenchidos, modo AAA/custom
   e sequência cronológica real, incluindo T+. Comando: `impeccable clarify`.
2. **P1 — Troca de modo destrutiva.** `prototype.js:1958` chama sugestões (`:557`),
   sobrescreve posições/durações e apaga Undo (`:594`). Preservar rascunho por modo
   ou permitir desfazer a troca. Comando: `impeccable harden`.
3. **P1 — Horários divergentes.** Alterar início (`prototype.js:2099`) atualiza o
   planner, mas a revisão usa `slot.start/finish`, recalculados em outra operação
   (`:366`). Derivar ambos de uma fonte temporal preservando offsets e durações.
   Confirmar cenário em teste interativo antes da correção. Comando: `impeccable harden`.
4. **P2 — Entrada longa no celular.** Editor mostra todos os opcionais antes de Next
   (`prototype.js:647,684`; `prototype.css:3342`). Agrupar preferências avançadas em
   expansão opcional com resumo dos valores escolhidos. Comando: `impeccable distill`.

## Detector

Dois achados: um warning `dark-glow` e um advisory `repeating-stripes-gradient`, ambos
atribuídos a `index.html:0` pelo scanner de CSS vinculado. O primeiro vem de
`node_modules/vis-timeline/styles/vis-timeline-graph2d.min.css:1`; ativação em runtime
não verificada. Não demonstra problema na composição padrão. O segundo corresponde
às réguas funcionais em `prototype.css:1431,1438,2044,2051`, falso positivo semântico.

## Personas e observações menores

- Primeira visita: trocar AAA/custom parece reversível, mas perde trabalho.
- Celular: muitos opcionais e rolagem antes de avançar.
- Acessibilidade: labels e controles alternativos existem; email inválido preenchido
  não recebe o mesmo `aria-invalid` que o vazio (`prototype.js:1697`). Teclado e leitor
  de tela precisam de verificação interativa.
- T/T+D pode receber rótulos mais diretos sem alterar a agenda aprovada.

## Alinhamento — rodada 1

1. O objetivo principal deve ser iniciar uma conversa qualificada (recomendado),
   mantendo detalhes avançados opcionais, ou coletar um briefing completo de início?
2. Nesta rodada, corrigir os três problemas de integridade e simplificar opcionais
   no celular (recomendado), ou limitar a rodada aos três problemas de integridade?

Não alterar a implementação antes de fechar as decisões com o usuário.
