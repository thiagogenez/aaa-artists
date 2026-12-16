---
target: Booking Concierge prototype
total_score: 27
max_score: 40
na_heuristics: 
p0_count: 0
p1_count: 1
target_identity: "file:/Users/thiagogenez/Documents/webpage/.impeccable/prototypes/booking-concierge/prototype.js"
target_fingerprint: "sha256:5dddedc69b2250be5a8b039cdad63f202d8251e8a40b7aaf486ce5a2af71146e"
target_path: /Users/thiagogenez/Documents/webpage/.impeccable/prototypes/booking-concierge/prototype.js
timestamp: 2026-12-14T18-25-35Z
slug: prototypes-booking-concierge-prototype-js-33b7c245
---
Method: dual-agent (A: ac42601a1eca5571b · B: a8f061e6185eb7e94)

# Crítica de design: protótipo Booking Concierge

Alvo: `.impeccable/prototypes/booking-concierge/` (index.html, prototype.js, prototype.css), modo Operate. Data: 2026-12-14.

Esta crítica substitui a de 2026-11-08, que avaliou uma versão com timeline T/T+D e alternância AAA/custom, ambas já removidas. Nenhum achado anterior foi reaproveitado: tudo abaixo foi verificado contra o código atual e contra capturas novas (5 passos × 390/820/1440 × claro/escuro, mais estados de erro, foco por teclado, Undo, dois palcos com Move to, Review voltando ao plano de palcos).

Decisões do mantenedor respeitadas e não sinalizadas: objetivo é abrir uma conversa qualificada (detalhes avançados opcionais); ordem Artists → Event → Budget → Contact → Review; autocomplete de país/cidade/telefone/email virá dos componentes React de produção; sem backend; campo WhatsApp fica.

## Design Health Score

| # | Heurística | Nota | Problema principal |
|---|-----------|------|-----------|
| 1 | Visibilidade do status | 3 | Progresso, "3 selected", live region e resumos das disclosures funcionam. Erros do Contact continuam visíveis depois de corrigidos. |
| 2 | Correspondência com o mundo real | 3 | Linguagem de promoter ("People expected", set times, lineup role), mas "quote" e "enquiry" se alternam (js:330, 361, 395 vs js:872, 993). |
| 3 | Controle e liberdade | 3 | Undo para artista e palco, Review leva direto ao plano de palcos. O Undo de artista some em qualquer troca de passo (js:1111-1113) e o × de remove-set não tem Undo (js:1179-1188). |
| 4 | Consistência e padrões | 2 | Marcação de obrigatório/opcional muda a cada passo e o Review a contradiz; Event limpa erro ao digitar, Contact não. |
| 5 | Prevenção de erros | 3 | BPM invertido é trocado, Add stage só libera com artista em todo palco, artista nunca perde o último palco, avisos de sobreposição não bloqueiam. |
| 6 | Reconhecimento em vez de memória | 3 | Resumos e retratos nas linhas de palco ajudam; palcos sem nome recebem nome posicional que muda após remoção. |
| 7 | Flexibilidade e eficiência | 2 | Noite de clube com um artista passa pelo plano de palcos inteiro; data confirmada exige dois controles (select e depois input). |
| 8 | Estética e minimalismo | 3 | Contido e fiel à marca. Event é uma parede de 4 painéis com caixas aninhadas; Review tem "Not added" e um "Stage 1" fantasma. |
| 9 | Reconhecer e recuperar erros | 3 | Mensagens específicas e acionáveis ("Add one, or remove the stage"), foco no primeiro campo inválido; mas esse campo não mostra foco visível. |
| 10 | Ajuda e documentação | 2 | Nada explica o "*", para que servem "Estimated time" e palcos, que todo o Event é opcional, ou o que acontece depois do envio. |
| **Total** | | **27/40** | **Aceitável** (no limite de Bom) |

## Veredito de especificidade

**Avaliação do designer:** o modelo de interação é autoral; a pele dos passos 3 a 5 é genérica. Roster real com retratos e gêneros, "Ask AAA for a recommendation" como linha par das outras, nota "What sound do you have in mind?", faixas de BPM de trance, papéis de lineup (Opening, Support, Headline, Closing) e um plano de palcos com sets que viram a noite e detecção de sobreposição/intervalo curto do mesmo artista: nada disso serve a outra categoria. Paleta monocromática, cantos retos e labels em caixa alta seguem o "Curated Signal". Budget, Contact e Review, por outro lado, são formulário em painel padrão (cabeçalho cinza, dock Back/Next): corretos e on-brand, mas intercambiáveis com qualquer produto.

**Scan determinístico:** CLI `impeccable detect` saiu com código 0 nos três arquivos, só com avisos consultivos. index.html: 3 `design-system-color` (borda do header `#373737`, `.header-title` `#b6b5b5`, `.prototype-note` `#8c8b8b`). prototype.js: 0. prototype.css: 16 `design-system-font-size` (0.875rem em 10 linhas, mais 3rem:338, 1.125rem:515, 1.0625rem:769, 0.9375rem:779/982, 0.66rem:1372). São desvios do DESIGN.md, não defeitos; o único que importa é o 0.66rem.

**Injeção no navegador** (Playwright, 1440 claro/escuro e 390 claro/escuro, servidor do detector já parado):
- Artists: limpo em todas as combinações.
- Event (`?stages=plan`, `?stages=move`): 6 `low-contrast` em placeholders (`--text-faint`: 3.4:1 no escuro, `#696868` sobre `#121213`; 4.3:1 no claro), css:19/54 aplicado em css:1095-1099. Em 390, mais 10 `undersized-ui-text`: rótulos e números do progresso a 10.56px (css:1372).
- Review: limpo em 1440; 10 `undersized-ui-text` em 390 (mesma causa).
- Nenhum overflow horizontal em 390. Sem erros de página.

**Onde concordam e onde não:** o detector não pega o problema mais sério (foco invisível em campo inválido), que só apareceu na varredura de Tab; mas os dois confirmaram `outline: none` em todos os inputs/selects fora do Artists. O detector achou o contraste dos placeholders e o 10.56px do progresso mobile, que a revisão de design tratou como menor. Falsos positivos: checkboxes de 21px (o label inteiro de 358×64 é o alvo) e os avisos `design-system-*` de tokens deliberados.

Não há overlay visível ao usuário: a injeção rodou em navegador headless.

## Impressão geral

O passo Artists é o melhor momento do fluxo: rostos reais, barra fixa "3 selected / Continue", recomendação no mesmo formato de linha. O plano de palcos tem lógica cuidadosa. O fluxo perde força em dois pontos: o Event no celular (painéis empilhados, quase 1.950px, Next não fixo, nada dizendo que é tudo opcional) e o Review, que encerra a jornada com "TBC, TBC, Not added ×3" para campos que nunca foram pedidos como obrigatórios. A maior oportunidade é acertar o final: Review e confirmação definem a memória do promoter.

## O que funciona

1. **Ofício do passo Artists.** Checkbox nativo em linha inteira, acordeão exclusivo (`<details name>`) com resumo dos valores escolhidos, barra de seleção fixa e anel de foco de 2px por linha via `:has(input:focus-visible)` (css:498-500).
2. **Lógica do plano de palcos.** Add stage bloqueado até todo palco ter artista, artista nunca fica sem palco, horário viaja com o Move to, remoção de palco com Undo, avisos de sobreposição não bloqueantes e repetidos no Review, cada mudança anunciada na live region.
3. **Um padrão de erro com bom texto.** Controle vermelho, mensagem ligada por `aria-describedby`, foco no primeiro inválido. Paridade real entre claro e escuro nas 30 capturas de passo.

## Problemas prioritários

**[P1] Foco invisível nos campos inválidos e fraco em todo controle fora do Artists**
- Onde: prototype.css:1081 zera `outline` em `.input/.select/.textarea`, anulando o `:focus-visible` global (css:138). Só `.quote-step :is(select, textarea):focus-visible` (css:633-636) devolve o anel. O `:focus` troca apenas a cor da borda de 1px (css:1101-1106), e a regra de inválido (css:1108-1111), de mesma especificidade e posterior, mantém a borda vermelha: campo inválido focado fica idêntico ao não focado.
- Por que importa: `focusError()` leva o usuário de teclado exatamente para esses controles (o select "Add artist…" no palco vazio, `#contact-name`), e ele não vê onde está. Falha WCAG 2.4.7.
- Correção: depois de css:1111, `.input:focus-visible, .select:focus-visible, .textarea:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }` e remover o escopo `.quote-step` de css:633.
- Comando: /impeccable harden

**[P2] Erros do Contact não somem depois de corrigidos**
- Onde: prototype.js:1241-1249 limpa `aria-invalid` e a mensagem só quando `state.step === 1`. No Contact, o handler de change zera `state.error` (js:1310) mas não re-renderiza inputs de texto (js:1314-1319).
- Por que importa: depois de digitar "Jane", "Add your name." continua na tela e o leitor de tela segue anunciando o campo como inválido. Contradiz o "um padrão" do brief.
- Correção: generalizar o ramo do passo 1: no input, recalcular `contactProblems()[campo]`; se não houver mais problema, remover `aria-invalid`, `aria-describedby` e `#${id}-error`.
- Comando: /impeccable harden

**[P2] Obrigatório e opcional sinalizados de forma inconsistente, e o Review contradiz**
- Onde: Event sem marcação (js:851-861); Budget usa "(optional)" (js:877); Contact usa "*" sem legenda (js:1079), "(optional)" (js:912, 924, 934) e deixa Company sem marca (js:911); Review trata Event, Venue e Location como obrigatórios (js:1005, 1007, 1009-1013) e imprime "Not added".
- Por que importa: o promoter não sabe o que precisa preencher, e a última tela antes de enviar parece uma lista de falhas (efeito pico-fim).
- Correção: uma convenção só (marcar apenas Name e Email com "*" e legenda "* Required", ou "(optional)" em tudo); no Review, juntar os opcionais vazios numa linha ("Ainda não informado: nome do evento, venue, local · Adicionar") ou omiti-los; remover `required: true` dos itens opcionais.
- Comando: /impeccable clarify

**[P2] Nomes posicionais de palco vazam para o Review e mudam após remoção**
- Onde: `stageName()` cai em `Stage ${index+1}` (js:470-472); ids são renumerados ao remover (js:759-771); `reviewArtist()` sempre imprime `nameForSet(set)` (js:951).
- Por que importa: num pedido de palco único que o usuário nunca tocou, "Stage 1" aparece sob cada artista. Ao remover "Stage 1", o "Stage 2" sem nome vira o novo "Stage 1" enquanto o aviso diz "Stage 1 removed".
- Correção: em `reviewArtist`, omitir o rótulo quando há um palco e ele não tem nome; dar a palcos sem nome um rótulo estável de criação em vez de índice.
- Comando: /impeccable clarify

**[P2, a confirmar] Select que executa ação no change ("Move to…", "Add artist…")**
- Onde: prototype.js:1276-1295 aplica a mudança no evento `change`.
- Por que importa: em Chromium no Windows/Linux e no Firefox, seta para baixo num select fechado altera o valor e dispara `change`, movendo o artista na primeira tecla. Só foi verificado no Chromium do macOS (que abre o popup e não move nada), então o impacto nas outras plataformas não está confirmado.
- Correção: manter o select e confirmar com um botão "Move" ao lado, ou trocar por um menu de botões.
- Comando: /impeccable harden

## Sinais vermelhos por persona

**Jordan (primeira vez):** o "*" nunca é explicado; "Estimated time" sublinhado parece link sem propósito declarado (js:616); o Event não diz que tudo é opcional (js:831, ao contrário de Budget e Contact); o Review recebe com TBC e "Not added" ×3.

**Sam (teclado e leitor de tela):** sem foco visível em controle inválido (P1); três botões do Review chamados só "Edit" (js:1001, 1018, 1022); o input de telefone não tem label próprio, porque o label envolvente se liga ao select do código primeiro (js:912-923) e o nome vem só do placeholder; o Undo de artista fica depois do roster inteiro na ordem de Tab; risco do select-ação. Positivo: títulos recebem foco a cada passo, live region em todo o fluxo, erros com `aria-describedby`.

**Casey (390px, uma mão):** Event muito longo com Next não fixo fora do Artists (css:1228-1236); "Edit" do Review com 40px de altura na borda direita (css:1174); botão de tema 40×40 (css:213-214); logo 46×40; chips de horário 43×44; Undo de artista é texto 0.875rem com 2px de padding lateral (css:571-580). A barra fixa de Continue no Artists funciona bem.

**Promoter de festival com vários palcos:** uma data só (`type="date"`, js:839) e avisos que assumem "a mesma noite" (js:600), então sexta + sábado não cabe; não dá para esboçar palcos antes dos artistas (Add stage bloqueado, js:703-705, dica em js:724); controles desiguais por linha (artista em todos os palcos tem × mas não Move to, artista num palco só tem Move to mas não ×); teto de 12 pedidos (js:15) aperta um lineup de 6 palcos.

## Observações menores

- [P3] Botão final quebra em duas linhas no desktop ("Send enquiry · / prototype"): `.dock-actions` limita cada coluna a 220px (css:1240) e o rótulo é longo (js:1038). Usar "Send enquiry"; o aviso de protótipo já está acima.
- [P3] Rótulos do progresso a 10.56px no mobile (`font-size: 0.66rem`, css:1372), abaixo do piso de 11px. Subir para 0.6875rem ou esconder os números "01–05" no mobile.
- [P3] Placeholders com contraste insuficiente (3.4:1 escuro, 4.3:1 claro; `--text-faint`, css:19/54). Todo campo tem label visível, então o impacto é menor; clarear o token ou cortar placeholders redundantes ("City" repete o label, js:860).
- [P3] Borda de campo em repouso abaixo de 3:1 (1.6:1 escuro, 1.35:1 claro, css:1076); o preenchimento do campo atenua.
- [P3] O aviso de horário usa âmbar (`#e6bf78`/`#795016`, css:23, 58, 1035, 1047), quebrando a regra monocromática do DESIGN.md, que só permite cor para erro. Tratar com ícone ou peso.
- [P3] "People expected" sem `inputmode="numeric"` (js:686-687).
- [P3] Possessivo renderiza "C-Systems’s" (js:566).
- [P3] Tela de sucesso não diz o que acontece depois nem quando esperar resposta (js:982-989).
- [P3] Em 1440, o botão de horário flutua no meio da linha (css:890-892), deixando um vazio em linhas de palco único.

## Questões para pensar

1. A data é o sinal mais forte de disponibilidade, mas o padrão é "Not confirmed yet". O padrão deveria puxar para algo parcial, como "Por volta de… (mês)", em vez de fazer do TBC o caminho mais fácil?
2. O plano de palcos precisa existir numa noite de clube com um artista? Poderia aparecer só com 2+ artistas ou quando o tipo for Festival.
3. O Review está justificando seu lugar como releitura, ou deveria transformar lacunas em convites de um toque ("Adicione o venue para um orçamento mais rápido"), para que a última tela deixe o promoter pronto e não incompleto?
