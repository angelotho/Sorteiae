# Retomar uma rodada pelo Histórico

> Status: **aprovada e implementada em 10/12/2026** · Data: 10/12/2026 · Versão-alvo: 1.1.0

## Objetivo

Permitir que o usuário **volte de onde parou** numa rodada anterior. No Histórico, os sorteios passam a ser agrupados por rodada. Cada rodada encerrada tem um botão **"Retomar"**, que traz de volta a lista (ou o intervalo), as opções e quem já saiu. A partir daí, os próximos sorteios continuam aquela mesma rodada.

Exemplo: a professora sorteia a ordem de apresentação da turma A (30 alunos, 12 já apresentaram). Ela limpa a lista e cola a turma B para outra aula. Na semana seguinte, abre o Histórico, toca em "Retomar" na rodada da turma A e continua dos 18 alunos que faltam, sem redigitar nada e sem repetir quem já saiu.

## Contexto

- Hoje o estado atual (lista, opções, rodada e quem já saiu) já fica salvo no `localStorage` (`sorteiae:estado:v1`). Por isso, recarregar a página não perde nada.
- A rodada se perde quando ela **termina**: ao usar "Limpar lista", carregar um sorteio de "Meus sorteios", trocar "Não repetir quem já saiu", mudar intervalo ou repetição (números) e tocar em "Nova rodada". O estado anterior é descartado.
- Cada item do Histórico (`DrawResult`) guarda só os sorteados, o `poolLabel` e o número da rodada. Ele **não guarda a lista**, então não dá para reconstruir a rodada a partir dele.
- O número da rodada sozinho não identifica uma rodada. Nos sorteios com reposição, `nextNamesRound` e `nextNumbersRound` não avançam o número, porque `drawnIds` e `drawn` ficam vazios. Assim, duas listas diferentes podem ficar com "Rodada 1".
- Decisões do usuário (10/12/2026):
  - Retomar **por rodada** (não por sorteio), voltando ao estado em que a rodada estava quando foi encerrada.
  - Vale para **nomes e números**.
  - Retomar **substitui** a lista atual, com confirmação se ela for diferente (mesmo padrão de "Meus sorteios").
  - Guarda a cópia completa das **últimas 20 rodadas encerradas**. As mais antigas continuam visíveis no Histórico, mas sem "Retomar".
  - Tudo fica **só no aparelho**, mesmo com conta. "Meus sorteios" não muda.

## Regras de Negócio

### Rodada

- RN01. Cada modo (Nomes e Números) tem sempre **uma rodada atual**, independente da do outro modo. A rodada atual recebe um identificador único (`roundId`) quando começa.
- RN02. Cada sorteio concluído registra no Histórico o `roundId` da rodada em que aconteceu.
- RN03. A rodada atual **termina** quando acontece qualquer um destes eventos (os mesmos de hoje):
  - Nomes: "Limpar lista", usar um sorteio de "Meus sorteios", trocar "Não repetir quem já saiu" e "Nova rodada";
  - Números: mudar o mínimo, o máximo ou "Permitir repetição", e "Nova rodada";
  - os dois modos: retomar outra rodada do mesmo modo (RN10).
- RN04. **Mudança em relação a hoje:** a rodada termina e o número avança sempre que ela teve **pelo menos um sorteio**, inclusive com reposição. Hoje, com reposição, o número não avança. Se a rodada não teve nenhum sorteio, nada muda: o evento acontece, mas a rodada continua a mesma, com o mesmo número e `roundId`.
- RN05. O número da próxima rodada é sempre **o maior número já usado naquele modo + 1**, e não o da rodada atual + 1. Assim, retomar a "Rodada 3" quando já existe a "Rodada 7" e depois encerrá-la cria a "Rodada 8", sem repetir números.

### Cópia da rodada encerrada

- RN06. Quando uma rodada que teve pelo menos um sorteio termina, o app guarda uma **cópia dela exatamente como estava naquele momento**, incluindo edições feitas depois do último sorteio. A cópia é feita **antes** de aplicar o evento. Por exemplo, "Limpar lista" guarda a lista que existia antes de limpar.
  - **Nomes:** participantes (com os `id`s originais, na ordem), quantidade de vencedores, "Não repetir quem já saiu", quem já saiu (`drawnIds`), duplicados mantidos (`keptDuplicates`) e vínculo com "Meus sorteios" (`linkedDraw`).
  - **Números:** mínimo, máximo, quantidade, "Permitir repetição" e números já sorteados (`drawn`).
  - **Os dois modos:** `roundId`, número da rodada, modo e data e hora de encerramento.
- RN07. São guardadas no máximo **20 cópias** (somando nomes e números). Ao passar disso, sai a cópia da rodada encerrada há mais tempo.
- RN08. Há também um **limite de espaço**: as cópias juntas não passam de **2.000.000 caracteres** em JSON. Se passarem, saem as cópias mais antigas até caber. Uma única cópia maior que o limite não é guardada (só pode acontecer com listas próximas de 20.000 nomes muito longos). Nesse caso, a rodada aparece no Histórico sem "Retomar".
- RN09. Se o histórico perder **todos** os sorteios de uma rodada (limite de 200 sorteios ou "Limpar histórico"), a cópia dela também é apagada, porque não haveria onde exibir o botão.

### Retomar

- RN10. "Retomar" numa rodada encerrada com cópia:
  1. encerra a rodada atual daquele modo seguindo a RN03 e a RN06 (se ela teve sorteios, vira uma rodada encerrada que também pode ser retomada);
  2. muda para o modo da rodada retomada;
  3. restaura tudo o que a RN06 guardou, inclusive o número e o `roundId` originais, para que os próximos sorteios entrem **na mesma rodada** no Histórico;
  4. remove aquela cópia da lista de encerradas, porque ela volta a ser a rodada atual;
  5. limpa o resultado exibido no palco;
  6. **não altera** o Histórico, a numeração dos sorteios (`order`) nem a rodada do outro modo.
- RN11. **Confirmação (Nomes):** se a lista atual tiver participantes e for diferente da lista da rodada retomada, pede confirmação. Se a lista atual estiver vazia ou for igual, retoma direto. A comparação usa a mesma regra de "Meus sorteios": mesmos nomes, na mesma ordem.
  - Se a rodada atual teve sorteios, ela será guardada. Título: **"Retomar a rodada 3?"**. Texto: "A lista atual (45 participantes) será substituída. A rodada atual fica guardada no Histórico." Botão: "Retomar".
  - Se a rodada atual não teve sorteios, ela não será guardada. Título: **"Retomar a rodada 3?"**. Texto: "A lista atual (45 participantes) será substituída e não poderá ser recuperada pelo Histórico." Botão: "Substituir e retomar".
- RN12. **Números:** retoma sem confirmação, porque são só três campos e uma opção. O toast de sucesso oferece **"Desfazer"**, que retoma a rodada que estava ativa, se ela foi guardada. Se ela não teve sorteios, não foi guardada: o "Desfazer" restaura os campos anteriores sem criar uma rodada.
- RN13. Não é possível retomar enquanto um sorteio está em andamento: o reducer já ignora ações com `pending`, e o botão fica desabilitado.
- RN14. A rodada atual de cada modo aparece no Histórico marcada como **"Atual"**, sem botão. Uma rodada encerrada sem cópia (RN07 a RN09) aparece normalmente, sem "Retomar" e sem nenhuma mensagem de erro.
- RN15. Retomar uma rodada **sem reposição** em que todos já saíram é permitido. O app mostra o estado que já existe hoje, "todos já saíram", com a opção de "Nova rodada".
- RN16. Ao retomar, o `linkedDraw` guardado volta. Se o usuário não estiver logado ou se o sorteio salvo tiver sido excluído, valem as regras atuais de "Salvar sorteio" (nada muda nelas).

### Limpar histórico

- RN17. "Limpar histórico" apaga os sorteios **e todas as cópias de rodadas encerradas**. A rodada atual de cada modo não muda: lista, opções e quem já saiu continuam. O texto da confirmação passa a ser: "N registros serão apagados, junto com as rodadas guardadas. A lista e a rodada atual não mudam."

### Aleatoriedade

- RN18. **Nada muda no mecanismo de sorteio.** `src/lib/random.ts` e `src/lib/draw.ts` não são tocados. Retomar só restaura a lista e quem já saiu; o próximo sorteio usa `eligibleParticipants` e `validateNumbers` como hoje, e cada participante elegível tem a mesma probabilidade.

## Descrição Detalhada da Implementação

### 1. Tipos (`src/types.ts`)

```ts
export interface NamesRound { roundId: string; round: number; drawnIds: string[] }
export interface NumbersRound { roundId: string; round: number; drawn: number[] }

export type RoundSnapshot =
  | {
      kind: 'names';
      roundId: string;
      round: number;
      closedAt: number;
      participants: Participant[];
      names: NamesConfig;
      drawnIds: string[];
      keptDuplicates: string | null;
      linkedDraw: LinkedDraw | null;
    }
  | {
      kind: 'numbers';
      roundId: string;
      round: number;
      closedAt: number;
      numbers: NumbersConfig;
      drawn: number[];
    };
```

- `AppState.namesRound` e `AppState.numbersRound` ganham `roundId`.
- `AppState` ganha `roundSeq: { names: number; numbers: number }` (maior número de rodada já usado em cada modo, RN05) e `closedRounds: RoundSnapshot[]` (mais recente primeiro).
- `PendingDraw` e `DrawResult` ganham `roundId?: string`. É opcional porque os registros antigos não têm.

### 2. Reducer (`src/state/reducer.ts`)

- Uma única função `closeRound(state, kind)` concentra a RN03 a RN06:
  - se a rodada atual não tem nenhum sorteio no histórico (`!state.history.some(h => h.roundId === atual.roundId)`), devolve o estado sem mudança;
  - se tem, grava a cópia em `closedRounds` (aplicando os limites da RN07 e da RN08), incrementa `roundSeq[kind]` e cria a nova rodada: `{ roundId: randomId(), round: roundSeq[kind], drawnIds: [] }`.
- `nextNamesRound` e `nextNumbersRound` são substituídas por `closeRound` em `clearParticipants`, `setNamesConfig`, `setNumbersConfig`, `newRound` e `loadSavedDraw`. O `newRound` atual sempre avança o número, mesmo sem sorteios. Ele passa a seguir a RN04: sem sorteios na rodada, não faz nada.
- `startDraw` já recebe o `round` em `AppState.startDraw`. Passe também o `roundId`, que `finalizeDraw` copia para o `DrawResult`. Não é preciso mudar `draw.ts`: o `roundId` é acrescentado ao objeto que `createNamesDraw` e `createNumbersDraw` devolvem, dentro de `AppState.startDraw`, assim como o `round`.
- `finalizeDraw` e `clearHistory` aplicam a RN09: removem de `closedRounds` toda cópia cujo `roundId` não aparece mais em `history`. Em `clearHistory`, isso dá `closedRounds: []`.
- Nova ação `{ type: 'resumeRound'; roundId: string }` aplicando a RN10. Se o `roundId` não existir em `closedRounds`, devolve o estado sem mudança. Para o "Desfazer" da RN12, o componente guarda antes os campos `numbers` atuais. Se a rodada atual não tinha sorteios, o "Desfazer" despacha `setNumbersConfig` com esses campos. Se tinha, despacha `resumeRound` com o `roundId` dela.
- O limite de espaço (RN08) é medido com `JSON.stringify(cópia).length`, calculado só quando uma cópia é criada. O tamanho pode ser guardado num campo interno `size` da cópia para não medir de novo.

### 3. Persistência (`src/state/storage.ts`)

- As cópias ficam numa **chave própria**, `sorteiae:rodadas:v1`, e não em `sorteiae:estado:v1`. Motivo: hoje o estado inteiro é serializado a cada mudança (inclusive a cada tecla digitada). Juntar até 2 MB de cópias a isso deixaria a digitação lenta.
- `AppProvider` ganha um segundo `useEffect` que grava `closedRounds` só quando a **referência** do array muda.
- Se a gravação falhar por falta de espaço (`QuotaExceededError`), remover a cópia mais antiga e tentar de novo, até conseguir ou ficar sem cópias. Avisar com o toast de erro já existente só se nem a lista vazia puder ser gravada.
- Na leitura, validar campo a campo, como `sanitize` já faz:
  - cópias com `kind`, `roundId` ou `round` inválidos são descartadas;
  - participantes passam por `readParticipants`;
  - em `drawnIds` ficam só os `id`s que existem na cópia;
  - cópias cujo `roundId` não está no histórico são descartadas (RN09);
  - o resultado é limitado a 20 cópias.
- **Migração de dados antigos (v1 sem `roundId`):**
  - a rodada atual de cada modo recebe um `roundId` novo;
  - `roundSeq[kind]` passa a ser o maior entre o número da rodada atual e os números presentes no histórico daquele modo;
  - os itens do histórico sem `roundId` continuam exibidos, agrupados pela regra da seção 4, mas sem "Retomar".
  - A chave `sorteiae:estado:v1` **não muda de nome**: os campos novos são opcionais na leitura, como os demais.

### 4. Interface — Histórico (`src/components/HistorySheet.tsx`), seguir `DESIGN.md`

#### Agrupamento

- O Histórico passa a listar **rodadas**, da mais recente para a mais antiga, pela data do último sorteio de cada uma. Os sorteios ficam dentro da sua rodada, do mais recente para o mais antigo, com o mesmo visual de hoje (`Entry`).
- Agrupar por `roundId`. Para registros antigos sem `roundId`, agrupar os itens **consecutivos** com o mesmo modo e o mesmo número de rodada.
- Cada rodada mostra no máximo os **5 sorteios mais recentes**, com o botão "Mostrar mais N sorteios" para ver o resto. O "Ver anteriores" atual passa a paginar rodadas: 10 por vez.

#### Cabeçalho da rodada

```
Nomes · Rodada 3                                   [ Retomar ]
45 participantes · 12 já saíram · 10/12/2026 14:32
```

- Primeira linha:
  - "Nomes" ou "Números" e "Rodada N", em `font-medium`;
  - à direita, o **badge "Atual"** (RN14) ou o botão **"Retomar"** (`outline`, `size="sm"`, `rounded-full`, ícone `RotateCcw`).
- Segunda linha (`text-xs text-muted-foreground tabular-nums`):
  - **Nomes**: participantes da rodada (da cópia ou da lista atual) · "N já saíram" (sem reposição) ou "N sorteios" (com reposição) · data do último sorteio;
  - **Números**: "de 1 a 100" · "N já saíram" ou "N sorteios" · data;
  - rodadas sem cópia (antigas ou fora do limite) mostram só "N sorteios · data".
- O cabeçalho da rodada fica fixo no topo da área rolável enquanto os sorteios dela passam (`position: sticky`, fundo `bg-background/95` com `backdrop-blur`), para o botão continuar visível em rodadas longas.
- O botão "Retomar" tem `aria-label` com o contexto, por exemplo "Retomar rodada 3 de nomes, 45 participantes".

#### Ao retomar

- Nomes, se a RN11 exigir: abrir o `ConfirmDialog` já existente. Sem confirmação, ou depois de confirmar: despachar `resumeRound`, fechar a Sheet e mostrar o toast "Rodada 3 retomada · 12 já saíram, 33 ainda concorrem".
- Números: despachar, fechar a Sheet e mostrar o toast "Rodada 5 retomada · de 1 a 100, 8 já saíram", com a ação "Desfazer" (RN12).
- Depois de fechar a Sheet, levar o foco para o botão "Sortear" (onde ele estiver na tela), para a pessoa continuar direto.
- Botão "Retomar" desabilitado enquanto `state.pending !== null`.

#### Estados

- **Vazio:** como hoje ("Ainda não há sorteios").
- **Só a rodada atual:** o grupo aparece com o badge "Atual" e nenhum botão. A descrição da Sheet continua "N sorteios registrados".
- **Erro de espaço (RN08):** não aparece nada para a rodada; ela fica sem "Retomar".
- **Movimento reduzido:** nenhuma animação nova além da abertura e do fechamento já existentes da Sheet.

### 5. Textos e políticas

- `src/lib/legal.ts`: incluir `sorteiae:rodadas:v1` em `STORAGE_KEYS`, para que "Apagar tudo" na Privacidade remova a nova chave. Atualizar `LEGAL.updatedAt`.
- `PrivacyPage.tsx`, seção "O que fica salvo no seu navegador": acrescentar "e uma cópia das últimas 20 rodadas encerradas, para que você possa retomá-las". Os dados continuam no aparelho; nenhum dado novo vai para servidor.
- `CLAUDE.md`, "Regras de produto": registrar a RN04 (a rodada avança sempre que teve sorteio) e o recurso Retomar, com os limites de 20 rodadas e 2 MB, sempre no aparelho.

## Critérios de Aceitação

1. Cada sorteio concluído grava o `roundId` da rodada atual do seu modo.
2. O Histórico agrupa os sorteios por rodada, na ordem do último sorteio, com cabeçalho, badge "Atual" na rodada atual de cada modo e "Retomar" nas rodadas encerradas que têm cópia.
3. "Limpar lista", usar um sorteio de "Meus sorteios", trocar "Não repetir", mudar intervalo ou repetição e "Nova rodada" encerram a rodada e guardam a cópia, **só** quando ela teve pelo menos um sorteio.
4. Retomar uma rodada de nomes restaura a lista na ordem, a quantidade de vencedores, "Não repetir" e quem já saiu. O próximo sorteio exclui corretamente quem já saiu e aparece no Histórico **dentro da mesma rodada**.
5. Retomar uma rodada de números restaura mínimo, máximo, quantidade, "Permitir repetição" e os números já sorteados. "Desfazer" volta ao estado anterior.
6. A rodada que estava ativa no momento de retomar fica guardada e também pode ser retomada (se teve sorteios).
7. A confirmação de nomes aparece só quando a lista atual não está vazia e é diferente da retomada, com o texto correto para cada caso (RN11).
8. Nunca existem duas rodadas do mesmo modo com o mesmo número criadas depois desta versão (RN05).
9. No máximo 20 cópias e 2.000.000 caracteres. Ao passar do limite, a mais antiga perde o "Retomar" e continua visível.
10. "Limpar histórico" apaga também as cópias e não mexe na lista, nas opções nem na rodada atual.
11. Dados de versões anteriores carregam sem erro. O histórico antigo aparece agrupado e sem "Retomar".
12. "Apagar tudo" na Privacidade remove também `sorteiae:rodadas:v1`.
13. Digitar na lista ou nos campos de números não fica mais lento com 20 cópias grandes guardadas.
14. Funciona com teclado e leitor de tela (foco visível, `aria-label` do botão) e no celular (Sheet de baixo), sem rolagem horizontal.
15. `random.ts` e `draw.ts` não são alterados.

## Casos de Teste Sugeridos

Roteiros de teste manual. Comece com o histórico limpo, salvo quando o roteiro disser outra coisa.

1. **Caso principal (nomes, sem reposição)**
   1. Adicione 10 nomes, deixe "Não repetir quem já saiu" ligado e sorteie 3 vezes.
   2. Toque em "Limpar lista" e confirme.
   3. Adicione 5 nomes diferentes e sorteie 1 vez.
   4. Abra o Histórico.
   - Esperado: duas rodadas. A de 5 nomes aparece como "Atual"; a de 10 nomes mostra "10 participantes · 3 já saíram" e "Retomar".
   5. Toque em "Retomar" e confirme.
   - Esperado: a lista volta com os 10 nomes na ordem original e com 3 marcados como já sorteados, e o toast diz "7 ainda concorrem".
   6. Sorteie.
   - Esperado: o sorteado não é nenhum dos 3; no Histórico, o novo sorteio aparece dentro da mesma rodada. A rodada de 5 nomes agora tem "Retomar".
2. **Confirmação**
   1. Com a lista atual igual à da rodada encerrada, toque em "Retomar".
   - Esperado: retoma sem perguntar.
   2. Com a lista atual vazia, toque em "Retomar".
   - Esperado: retoma sem perguntar.
   3. Com uma lista diferente que ainda não teve nenhum sorteio, toque em "Retomar".
   - Esperado: pede confirmação com "não poderá ser recuperada".
   4. Cancele.
   - Esperado: nada muda.
3. **Edições depois do último sorteio**
   1. Sorteie 1 vez.
   2. Adicione mais 2 nomes e renomeie um.
   3. Toque em "Limpar lista" e depois em "Retomar".
   - Esperado: a lista volta com as edições (os 2 nomes novos e o nome alterado).
4. **Com reposição (mudança de regra)**
   1. Desligue "Não repetir quem já saiu" e sorteie 2 vezes.
   2. Toque em "Limpar lista", adicione outra lista e sorteie.
   - Esperado: no Histórico aparecem duas rodadas com números diferentes (por exemplo, 1 e 2), e a primeira mostra "2 sorteios" e "Retomar".
5. **Trocar "Não repetir"**
   1. Sorteie 2 vezes com "Não repetir" ligado.
   2. Desligue a opção.
   - Esperado: nova rodada.
   3. Retome a anterior.
   - Esperado: "Não repetir" volta ligado e os 2 sorteados ficam de fora.
6. **Números**
   1. Sorteie de 1 a 100, sem repetição, 3 vezes.
   2. Mude o máximo para 50 e sorteie 1 vez.
   3. Retome a rodada de 1 a 100.
   - Esperado: os campos voltam para 1, 100 e a quantidade anterior; os 3 números já sorteados não saem de novo.
   4. Toque em "Desfazer" no toast.
   - Esperado: volta a rodada de 1 a 50.
7. **Modos independentes**
   1. Com uma rodada de nomes e uma de números ativas, retome uma rodada antiga de números.
   - Esperado: a lista de nomes e a rodada atual de nomes não mudam.
8. **Numeração**
   1. Crie as rodadas 1, 2 e 3 de nomes (cada uma com um sorteio).
   2. Retome a 1 e sorteie.
   3. Toque em "Nova rodada" e sorteie.
   - Esperado: a rodada nova é a 4, e não a 2.
9. **Rodada sem sorteios**
   1. Em uma lista que nunca foi sorteada, toque em "Limpar lista".
   - Esperado: nenhuma rodada nova aparece no Histórico.
   2. Em "Nova rodada" (menu do resultado), sem nenhum sorteio na rodada atual:
   - Esperado: o número não muda.
10. **Limite de 20**
    1. Crie 22 rodadas encerradas (adicione 2 nomes, sorteie 1 vez e use "Nova rodada", repetindo).
    - Esperado: as 2 mais antigas aparecem sem "Retomar"; as outras 20 têm o botão.
11. **Lista grande e desempenho**
    1. Cole 20.000 nomes, sorteie e use "Limpar lista". Repita 3 vezes.
    2. Digite na caixa de nomes.
    - Esperado: a digitação continua fluida; o Histórico abre sem travar; retomar uma rodada grande restaura os 20.000 nomes.
12. **Limpar histórico**
    1. Com rodadas encerradas guardadas, toque em "Limpar histórico" e confirme.
    - Esperado: o Histórico fica vazio; a lista atual, as opções e quem já saiu continuam.
13. **Recarregar a página**
    1. Encerre uma rodada e recarregue.
    - Esperado: o "Retomar" continua lá e funciona.
14. **Dados antigos**
    1. No navegador com dados da versão 1.0.6 (com histórico), atualize para a nova versão.
    - Esperado: nada é perdido; o histórico antigo aparece agrupado por rodada, sem "Retomar"; o próximo sorteio entra na rodada "Atual".
15. **Durante a animação**
    1. Abra o Histórico enquanto um sorteio está em andamento.
    - Esperado: "Retomar" desabilitado.
16. **Privacidade**
    1. Em Privacidade, use "Apagar tudo" e recarregue.
    - Esperado: sem histórico e sem rodadas guardadas (confira em DevTools → Application → Local Storage que `sorteiae:rodadas:v1` sumiu).
17. **Celular e teclado**
    1. No celular, abra o Histórico (Sheet de baixo) e role uma rodada longa.
    - Esperado: o cabeçalho com "Retomar" fica fixo no topo e não há rolagem horizontal.
    2. No desktop, navegue só com Tab até "Retomar" e acione com Enter.
    - Esperado: depois de retomar, o foco vai para "Sortear".
18. **Remover sorteados (nomes com reposição)**
    1. Sorteie com reposição e escolha "Remover da lista".
    2. Encerre a rodada e retome.
    - Esperado: os removidos continuam fora da lista.

## Observações Importantes

- O "Retomar" volta ao **fim** da rodada (o momento em que ela foi encerrada). Não volta para um sorteio intermediário. Isso é intencional: voltar para um ponto no meio da rodada "desfaria" sorteios que já aconteceram, o que contradiz a confiabilidade do sorteio.
- Os `id`s originais dos participantes precisam ser mantidos na cópia. Sem eles, `drawnIds` e os `participantId` do histórico deixam de bater.
- Ao retomar, o `keptDuplicates` vem da cópia. Se o usuário tinha escolhido manter os duplicados, o aviso não reaparece.
- O `linkedDraw` restaurado pode apontar para um sorteio salvo que foi excluído em outro aparelho. O comportamento atual de "Salvar sorteio" nesse caso já existe e não é alterado por esta demanda. Se o "Atualizar" falhar, a mensagem de erro já existente aparece.
- 2.000.000 caracteres em `localStorage` correspondem a cerca de 4 MB em UTF-16 em alguns navegadores. Somado à lista atual, pode chegar perto do limite de cerca de 5 MB por origem com listas máximas. Por isso existe o tratamento de `QuotaExceededError` (seção 3), que remove as cópias mais antigas antes de desistir. O limite pode ser ajustado depois de testar com 20.000 nomes.
- Nenhuma dependência nova.

## Impactos e Dependências

| Área | Impacto |
| --- | --- |
| `src/types.ts` | `roundId` em `namesRound`/`numbersRound`/`PendingDraw`/`DrawResult`; tipos `RoundSnapshot`, `roundSeq`, `closedRounds`. |
| `src/state/reducer.ts` | `closeRound` substitui `nextNamesRound`/`nextNumbersRound`; nova ação `resumeRound`; `newRound` passa a respeitar a RN04; limpeza da RN09 em `finalizeDraw` e `clearHistory`. |
| `src/state/storage.ts` | Nova chave `sorteiae:rodadas:v1`, leitura validada, migração da v1 e tratamento de cota. |
| `src/state/AppState.tsx` | Passa o `roundId` para o sorteio; grava as cópias em efeito separado. |
| `src/components/HistorySheet.tsx` | Agrupamento por rodada, cabeçalho fixo, "Retomar", confirmação, paginação por rodada. |
| `src/components/stage/ResultView.tsx` | "Nova rodada" sem sorteios na rodada não faz nada (RN04). Hoje a opção só aparece depois de um resultado, então na prática não muda nada visível. |
| `src/components/names/NamesConfig.tsx`, `ParticipantsSheet.tsx`, `numbers/NumbersConfig.tsx` | Sem mudança de código; passam a refletir o estado restaurado. O "Rodada N" exibido em números pode mostrar números maiores por causa da RN04 e da RN05. |
| `src/state/AccountState.tsx` / `SavedDrawsSheet` | `loadSavedDraw` passa a encerrar a rodada com cópia. Sem outra mudança. |
| `src/lib/legal.ts`, `PrivacyPage.tsx` | Nova chave em `STORAGE_KEYS`, texto e data das políticas. |
| `src/lib/random.ts`, `src/lib/draw.ts` | **Nenhuma mudança.** |
| `CLAUDE.md` | Atualizar as regras de produto (rodadas e Retomar). |
