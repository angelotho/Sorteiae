# Contas opcionais e "Meus sorteios"

> Status: **aprovada e implementada em 07/12/2026** (falta criar o projeto Supabase e aplicar a migração) · Data: 07/12/2026 · Versão-alvo: 1.1.0

## Objetivo

Permitir que o usuário, **se quiser**, crie uma conta com e-mail e senha e salve listas de nomes que sorteia com frequência ("Meus sorteios"). Com a conta, ele carrega um sorteio salvo com um clique e sorteia de novo, sem redigitar os nomes.

Exemplo: todo mês a pessoa sorteia uma das suas lanchonetes favoritas. Ela digita a lista uma vez, salva como "Lanchonetes" e, nos meses seguintes, abre "Meus sorteios" → "Lanchonetes" → Sortear.

## Contexto

- Hoje o Sorteiaê é uma SPA estática sem backend: tudo fica no `localStorage` (`sorteiae:estado:v1`). A lista atual sobrevive a recarregar a página, mas só existe uma lista por vez e só naquele navegador.
- Quem sorteia a mesma lista de tempos em tempos precisa redigitá-la ou substituir a lista atual por outra.
- Decisões já tomadas pelo usuário (07/12/2026):
  - Backend: **Supabase** (projeto novo, exclusivo do Sorteiaê).
  - Login: **e-mail e senha**.
  - Escopo: **só listas de nomes** (o modo Números fica de fora).
  - Nome da funcionalidade: **"Meus sorteios"**, com a ação **"Salvar sorteio"**.

## Regras de Negócio

### Conta

- RN01. A conta é **opcional**. Sem conta, o app funciona exatamente como hoje, sem nenhuma chamada a servidor além de carregar a página.
- RN02. Cadastro por e-mail e senha. Senha com no mínimo 8 caracteres. O e-mail precisa ser confirmado (link enviado por e-mail) antes do primeiro login.
- RN03. "Esqueci minha senha" envia um link de redefinição; ao abrir o link, o usuário define uma nova senha e já entra logado.
- RN04. A sessão fica salva no navegador (o usuário continua logado ao voltar) até clicar em "Sair".
- RN05. O usuário pode **excluir a conta** a qualquer momento (exigência da LGPD). A exclusão apaga a conta e todos os sorteios salvos, sem volta, após confirmação.
- RN06. Entrar ou sair da conta **não altera** a lista atual, as opções, a rodada nem o histórico locais. O histórico continua só no aparelho (não vai para o servidor).

### Sorteio salvo

- RN07. Um sorteio salvo guarda: **nome**, **lista de participantes** (na ordem atual), **quantidade de vencedores** e **"Não repetir quem já saiu"**. Não guarda histórico, rodada nem quem já saiu.
- RN08. Nome do sorteio: obrigatório, 1 a 60 caracteres após remover espaços nas pontas. Único por usuário, comparado sem diferenciar maiúsculas e acentos (mesma regra dos nomes duplicados, `src/lib/names.ts`).
- RN09. Só é possível salvar com **pelo menos 1 participante**. Vale o limite atual: até 20.000 participantes, 120 caracteres por nome.
- RN10. Limite de **50 sorteios salvos por conta**. Ao atingir, "Salvar sorteio" explica o limite e sugere excluir um antigo.
- RN11. Duplicados são salvos como estão na lista (se o usuário optou por mantê-los). O aviso de duplicados continua funcionando depois de carregar.
- RN12. "Salvar sorteio" quando o nome já existe: pergunta **"Já existe um sorteio com esse nome. Substituir?"**. Substituir troca a lista e as opções do existente.

### Usar um sorteio salvo

- RN13. "Usar" um sorteio salvo:
  1. muda para o modo Nomes;
  2. **substitui** a lista atual pela lista salva (com novos `id`s locais);
  3. aplica quantidade de vencedores e "Não repetir quem já saiu";
  4. inicia **nova rodada** (zera quem já saiu), seguindo a regra existente de nova rodada;
  5. limpa o resultado exibido no palco; o histórico fica intacto.
- RN14. Se a lista atual tiver nomes e for diferente da lista salva, pedir confirmação: **"Substituir a lista atual por 'Lanchonetes'?"**. Se a lista atual estiver vazia ou for igual, carrega direto.
- RN15. O app lembra qual sorteio salvo foi carregado por último (vínculo local). Depois de editar a lista, "Salvar sorteio" oferece **"Atualizar 'Lanchonetes'"** (padrão) ou **"Salvar como novo"**. O vínculo some ao limpar a lista, ao sair da conta ou se o sorteio for excluído.
- RN16. Não é possível usar, salvar ou excluir sorteios enquanto um sorteio está em andamento (mesma trava `locked` usada hoje).
- RN17. A lista em "Meus sorteios" fica ordenada pelo **último uso** (ou criação, se nunca usado), do mais recente para o mais antigo.

### Aleatoriedade

- RN18. **Nada muda no mecanismo de sorteio.** `src/lib/random.ts` e `src/lib/draw.ts` não são tocados. O sorteio continua 100% no navegador; o servidor só guarda listas, nunca participa do resultado.

## Descrição Detalhada da Implementação

### 1. Supabase (projeto novo)

- Criar um projeto Supabase **novo e exclusivo** do Sorteiaê, plano Free, região **São Paulo (`sa-east-1`)**. Nenhuma operação em projetos existentes da conta.
- Restringir o MCP: adicionar `project_ref=<id>` na URL do servidor `supabase` em `.mcp.json`.
- Variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` em `.env.local` (não versionado) e nas variáveis de ambiente do projeto na Vercel (Production e Preview).
- Auth:
  - Provedor Email habilitado, "Confirm email" ligado, senha mínima de 8 caracteres.
  - Site URL `https://sorteiae.vercel.app`; Redirect URLs: produção, `http://localhost:5173/**` e o padrão de previews da Vercel.
  - Modelos de e-mail (confirmação, redefinição de senha, troca de e-mail) traduzidos para pt-BR, com o nome Sorteiaê.
  - **SMTP próprio** (ver Observações): o SMTP padrão do Supabase tem limite baixíssimo de envios e não serve para produção.

#### Banco de dados (migration)

```sql
create table public.saved_draws (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null check (char_length(btrim(name)) between 1 and 60),
  name_key        text not null,              -- nome normalizado (minúsculas, sem acento) para unicidade
  participants    text[] not null
                  check (cardinality(participants) between 1 and 20000),
  winners         int  not null default 1 check (winners >= 1),
  remove_winners  boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  last_used_at    timestamptz,
  unique (user_id, name_key)
);

create index saved_draws_user_recent on public.saved_draws (user_id, coalesce(last_used_at, created_at) desc);

alter table public.saved_draws enable row level security;

create policy "dono lê"     on public.saved_draws for select using  ((select auth.uid()) = user_id);
create policy "dono cria"   on public.saved_draws for insert with check ((select auth.uid()) = user_id);
create policy "dono altera" on public.saved_draws for update using  ((select auth.uid()) = user_id)
                                                           with check ((select auth.uid()) = user_id);
create policy "dono apaga"  on public.saved_draws for delete using  ((select auth.uid()) = user_id);
```

- Gatilho `before insert` que recusa o 51º sorteio do usuário (RN10) e gatilho `before update` que atualiza `updated_at`.
- Validação de cada nome (1–120 caracteres, sem vírgula) feita no cliente com `cleanName`; no banco, uma função de checagem simples que rejeita elementos vazios ou com mais de 120 caracteres.
- `name_key` calculado no cliente com a mesma normalização de `src/lib/names.ts` (o banco só garante a unicidade).
- Exclusão de conta: função `public.delete_own_account()` `security definer`, `set search_path = ''`, que executa `delete from auth.users where id = auth.uid()`; `grant execute` só para `authenticated`. O `on delete cascade` remove os sorteios.
- Após aplicar: rodar `get_advisors` (segurança e desempenho) e corrigir avisos.

### 2. Dependência

- **`@supabase/supabase-js`** — única dependência nova. Precisa de aprovação explícita do usuário antes de instalar (regra do CLAUDE.md).
- Cliente criado com `flowType: 'pkce'`. Motivo: o app usa rotas por hash (`#/privacidade`); o fluxo implícito devolve tokens no hash (`#access_token=...`) e conflitaria com `useRoute`. Com PKCE o retorno vem por `?code=...` na query, e o hash continua livre.
- Depois do `exchangeCode` automático, limpar o `?code=` da URL com `history.replaceState`.

### 3. Arquitetura no código

Mantém o padrão do projeto: regras puras separadas da interface; lógica de sorteio intocada.

| Arquivo | Papel |
| --- | --- |
| `src/lib/supabase.ts` | Cria o cliente (lê as variáveis `VITE_`). Se faltarem, exporta `null` e a interface de conta simplesmente não aparece (o app segue funcionando). |
| `src/lib/savedDraws.ts` | Regras puras + chamadas: `validateDrawName`, `nameKey`, `listSavedDraws`, `saveDraw`, `updateDraw`, `renameDraw`, `deleteDraw`, `markUsed`. Traduz erros do Supabase em mensagens pt-BR. |
| `src/state/AuthState.tsx` | Contexto com `session`, `user`, `status` (`loading` / `signedOut` / `signedIn`), assinando `onAuthStateChange`. Trata o evento `PASSWORD_RECOVERY` abrindo o diálogo de nova senha. |
| `src/state/reducer.ts` | Nova ação `loadSavedDraw { names, winners, removeWinners, savedId, savedName }` aplicando RN13. Novo campo `linkedDraw: { id, name } \| null` no `AppState` (RN15), limpo em `clearParticipants`. |
| `src/state/storage.ts` | Ler/validar `linkedDraw`. |
| `src/components/account/AuthDialog.tsx` | Entrar / Criar conta / Esqueci a senha / Nova senha (abas ou passos no mesmo Dialog). |
| `src/components/account/AccountMenu.tsx` | Botão no cabeçalho + menu da conta. |
| `src/components/account/SavedDrawsSheet.tsx` | Sheet "Meus sorteios". |
| `src/components/account/SaveDrawDialog.tsx` | Diálogo "Salvar sorteio". |

A lista de sorteios salvos **não** vai para o reducer nem para o `localStorage`: é estado do servidor, buscado ao abrir a Sheet (cache simples em memória durante a sessão).

### 4. Interface (seguir `DESIGN.md`)

#### Cabeçalho

Ordem à direita: **Meus sorteios** (ícone `Bookmark`) · Histórico · Tema · **Conta** (ícone `CircleUserRound`). Todos `icon` ghost, como os atuais, com Tooltip. Se `supabase` for `null`, os dois novos não aparecem.

- **Conta, deslogado**: abre o AuthDialog na aba "Entrar".
- **Conta, logado**: DropdownMenu com o e-mail (truncado, só leitura), "Meus sorteios", "Sair" e, separado, "Excluir conta" (vermelho).
- **Meus sorteios, deslogado**: abre a Sheet com estado vazio explicativo — "Salve listas que você sorteia sempre e use de novo com um clique." — botões "Criar conta" (principal) e "Entrar".

#### Ação "Salvar sorteio"

- Novo `QuickAction` com ícone `BookmarkPlus`, ao lado de "Embaralhar" e "Limpar lista" em `NamesConfig.tsx`, visível quando há participantes. Rótulo/tooltip: "Salvar sorteio".
- Deslogado: abre o AuthDialog com o título "Crie uma conta para salvar este sorteio". Depois de entrar, abre direto o SaveDrawDialog (a intenção é preservada).
- Logado: abre o **SaveDrawDialog**:
  - Campo "Nome do sorteio", foco automático, placeholder "Ex.: Lanchonetes do mês", contador 0/60.
  - Resumo abaixo: "12 participantes · 1 vencedor · não repete quem já saiu".
  - Se há vínculo (RN15): duas opções em RadioGroup simples ou dois botões — "Atualizar 'Lanchonetes'" (padrão, nome preenchido e bloqueado) e "Salvar como novo".
  - Botão principal "Salvar" com estado de carregamento. Sucesso: fecha e mostra toast "Sorteio salvo em Meus sorteios", com ação "Ver".
  - Erros inline: nome vazio, nome repetido (RN12, oferece "Substituir"), limite de 50 (RN10), sem conexão.

#### Sheet "Meus sorteios" (logado)

- Mesmo padrão do `HistorySheet`: à direita no desktop, de baixo no celular, acompanhando o teclado (`useVisualViewport`).
- Cabeçalho: "Meus sorteios" + contagem "8 de 50".
- Cada linha: nome (600, truncado), abaixo "12 participantes · 1 vencedor" e "usado em 03/12/2026" (tabular-nums). A linha inteira é um botão **"Usar"**; à direita, menu "…" com **Renomear**, **Atualizar com a lista atual** (desabilitado se a lista atual estiver vazia) e **Excluir** (vermelho, com AlertDialog).
- Prévia: tocar na seta/expandir mostra os primeiros nomes (até 5, "+7 outros"). Opcional para a primeira entrega.
- Estados obrigatórios:
  - **Carregando**: 3 linhas em skeleton.
  - **Vazio**: "Você ainda não salvou nenhum sorteio. Monte uma lista e toque em Salvar sorteio." (ícone `BookmarkPlus` desenhado, sem ilustração pesada).
  - **Erro**: "Não foi possível carregar seus sorteios." + "Tentar de novo".
  - **Sem conexão**: mesma mensagem, citando a conexão.
- Busca por nome **só se** houver mais de 8 sorteios (seguir skill `search-ux`).
- Ao usar: aplica RN13/RN14, fecha a Sheet, rola até o cartão, toast "'Lanchonetes' pronto para sortear", e grava `last_used_at` em segundo plano (falha aqui é silenciosa).

#### AuthDialog

- Dialog `rounded-2xl sm:max-w-sm`, um formulário por vez:
  - **Entrar**: e-mail, senha (com botão mostrar/ocultar), "Esqueci minha senha", botão "Entrar", link "Criar conta".
  - **Criar conta**: e-mail, senha (mín. 8, indicação abaixo do campo), aceite implícito: "Ao criar a conta você concorda com os Termos de uso e a Política de privacidade" (links). Sucesso: tela "Confirme seu e-mail — enviamos um link para fulano@…". Botão "Reenviar e-mail" com espera de 60s.
  - **Esqueci minha senha**: e-mail → "Se houver uma conta com esse e-mail, enviamos um link." (não revelar se o e-mail existe).
  - **Nova senha** (aberto pelo link de redefinição): nova senha + confirmação.
- `autocomplete` correto (`email`, `current-password`, `new-password`), `type="email"`, Enter envia, foco no primeiro campo, erros com `aria-live`.
- Mensagens de erro em pt-BR (mapear códigos do Supabase): credenciais inválidas → "E-mail ou senha incorretos."; e-mail não confirmado → "Confirme seu e-mail antes de entrar." + reenviar; e-mail já cadastrado; muitas tentativas → "Muitas tentativas. Aguarde alguns minutos."; sem conexão.

#### Textos que mudam

- Subtítulo da home: "Nomes ou números, com resultado justo e sem cadastro." → **"Nomes ou números, com resultado justo. Cadastro só se quiser."** (sugestão; aprovar o texto).
- Diálogo "Como garantimos um sorteio justo", último parágrafo → "O sorteio acontece no seu aparelho. Sem conta, nada é enviado a servidores. Com conta, guardamos apenas as listas que você salvar em Meus sorteios — nunca os resultados."
- `package.json` `description`: trocar "Sem cadastro." por "Cadastro opcional.".

### 5. Páginas legais (obrigatório antes de publicar)

Como o app passa a enviar dados a um servidor, Privacidade e Termos **precisam** ser revistos (regra do CLAUDE.md), e `LEGAL.updatedAt` atualizado:

- Privacidade: quais dados (e-mail, senha armazenada com hash pelo Supabase, listas salvas e datas), finalidade (permitir salvar e reutilizar listas), base legal (execução de contrato a pedido do titular), operador/suboperador (Supabase, servidores em São Paulo; Vercel para hospedagem; provedor de SMTP), retenção (até o usuário excluir o sorteio ou a conta), direitos do titular (acesso, correção, exclusão — feitos pelo próprio app), cookies/armazenamento local (incluir a chave de sessão do Supabase `sb-<ref>-auth-token` em `STORAGE_KEYS`).
- Termos: conta pessoal, responsabilidade pela senha, conteúdo das listas é do usuário (sem dados sensíveis de terceiros), possibilidade de excluir a conta, serviço gratuito sem garantia de disponibilidade.

## Critérios de Aceitação

1. Sem conta, todas as funções atuais continuam idênticas e nenhuma requisição ao Supabase é feita até o usuário abrir Conta/Meus sorteios/Salvar.
2. É possível criar conta, receber e-mail de confirmação em pt-BR, confirmar, entrar, sair e entrar de novo.
3. "Esqueci minha senha" envia link; o link abre o app, pede nova senha e deixa o usuário logado. As rotas `#/privacidade` e `#/termos` continuam funcionando.
4. Com conta, "Salvar sorteio" grava nome, lista (na ordem), vencedores e "Não repetir". Aparece em "Meus sorteios" em outro navegador logado na mesma conta.
5. "Usar" substitui a lista, aplica as opções, inicia nova rodada, não mexe no histórico e pede confirmação quando a lista atual é diferente e não vazia.
6. Depois de usar e editar, "Salvar sorteio" oferece "Atualizar" e "Salvar como novo"; atualizar altera o existente.
7. Renomear, atualizar com a lista atual e excluir funcionam, com validação de nome único e limite de 50.
8. Um usuário não consegue ler nem alterar sorteios de outro (RLS testada com duas contas).
9. "Excluir conta" apaga a conta e os sorteios; tentar entrar de novo com o mesmo e-mail falha como "e-mail ou senha incorretos".
10. Estados de carregando, vazio, erro e sem conexão aparecem conforme descrito; nenhum erro em inglês chega ao usuário.
11. Tudo funciona em 360px de largura sem rolagem horizontal, com teclado virtual aberto, por teclado e com leitor de tela (rótulos e `aria-live`).
12. Privacidade, Termos, subtítulo e diálogo de sorteio justo atualizados; `random.ts` e `draw.ts` sem alterações.
13. Build (`npm run build`) sem erros; variáveis configuradas na Vercel; `get_advisors` sem avisos de segurança.

## Casos de Teste Sugeridos

Roteiros de teste manual (o usuário executa; nada automatizado).

1. **Uso sem conta** — Abra o app em aba anônima, adicione nomes, sorteie, veja o histórico. Esperado: igual à versão atual; na aba Rede do DevTools, nenhuma chamada a `supabase.co`.
2. **Cadastro** — Conta → "Criar conta" com e-mail real e senha de 8+ caracteres. Esperado: tela "Confirme seu e-mail"; e-mail chega em pt-BR; o link abre o Sorteiaê logado.
3. **Cadastro inválido** — Senha com 7 caracteres; e-mail malformado; e-mail já cadastrado. Esperado: mensagens claras em pt-BR, sem fechar o diálogo.
4. **Login errado** — Senha incorreta. Esperado: "E-mail ou senha incorretos."
5. **Esqueci a senha** — Peça o link, abra-o, defina nova senha. Esperado: logado; a senha antiga deixa de funcionar; `#/termos` continua abrindo normalmente.
6. **Salvar deslogado** — Monte uma lista, toque em "Salvar sorteio" sem conta. Esperado: pede para criar conta/entrar; após entrar, abre o diálogo de salvar com a lista intacta.
7. **Salvar e usar (caso das lanchonetes)** — Lista com 6 lanchonetes, 1 vencedor, salve como "Lanchonetes". Limpe a lista. Meus sorteios → "Lanchonetes". Esperado: lista volta na mesma ordem, opções aplicadas, palco vazio, toast; sortear funciona.
8. **Substituir lista atual** — Com outra lista na tela, use "Lanchonetes". Esperado: confirmação; "Cancelar" mantém a lista atual.
9. **Nova rodada** — Com "Não repetir" ligado, sorteie 2 vezes, depois use um sorteio salvo. Esperado: todos voltam à disputa; histórico continua com os 2 sorteios.
10. **Atualizar vs. salvar como novo** — Use "Lanchonetes", adicione uma, toque em Salvar. Esperado: opção "Atualizar 'Lanchonetes'" pré-selecionada; teste as duas opções.
11. **Nome repetido** — Salve outro sorteio como "lanchonetes" (minúsculo) ou "Lanchonétes". Esperado: aviso de nome existente com opção de substituir.
12. **Limite** — Com 50 sorteios, tente salvar o 51º. Esperado: mensagem do limite.
13. **Outro aparelho** — Entre na mesma conta no celular. Esperado: mesmos sorteios, ordenados pelo último uso.
14. **Isolamento** — Conta A e conta B em navegadores diferentes. Esperado: cada uma vê só os próprios sorteios.
15. **Durante o sorteio** — Inicie um sorteio e tente abrir Meus sorteios/Usar/Salvar. Esperado: ações desabilitadas até terminar.
16. **Sem internet** — Desligue a rede e abra Meus sorteios / tente salvar. Esperado: mensagem de conexão e "Tentar de novo"; o sorteio local continua funcionando.
17. **Lista grande** — Cole 20.000 nomes, salve, use em outro navegador. Esperado: salva e carrega sem travar a interface (indicador de carregamento visível).
18. **Excluir conta** — Conta → Excluir conta → confirmar. Esperado: deslogado, sorteios apagados, login com o mesmo e-mail falha; lista e histórico locais permanecem.
19. **Celular** — Em 360px, abra Meus sorteios e o diálogo de salvar com teclado aberto. Esperado: nada cortado, sem rolagem horizontal, campo visível acima do teclado.
20. **Teclado e tema** — Navegue por Tab em todos os diálogos; repita no tema escuro. Esperado: foco visível, contraste adequado.

## Observações Importantes

- **Envio de e-mails**: o SMTP padrão do Supabase permite pouquíssimos e-mails por hora e é só para testes. Para produção é preciso um SMTP próprio (ex.: Resend, que tem plano gratuito) e, idealmente, um domínio próprio para o remetente. Sem isso, cadastros e redefinições de senha vão falhar com poucos usuários.
- **Pausa do plano Free**: projetos Supabase gratuitos são pausados após ~7 dias sem atividade. Enquanto estiver pausado, login e Meus sorteios falham (o sorteio local continua). A interface deve tratar isso como erro de conexão, e vale decidir se aceita esse risco no início.
- **LGPD e canal de contato**: hoje o Sorteiaê não tem canal de contato (decisão registrada no CLAUDE.md). Ao coletar e-mail e manter contas, a LGPD espera que o titular consiga exercer direitos e que haja um meio de contato do controlador. A exclusão de conta pelo próprio app cobre o principal, mas recomendo rever essa decisão (por exemplo, um e-mail só para privacidade).
- **Segurança**: só a chave publicável vai para o front-end; nunca a `service_role`. Toda proteção de dados depende da RLS — revisar as policies antes de publicar.
- A animação, o palco e o resultado não mudam. Carregar um sorteio salvo é só preencher a lista.
- Seguir `DESIGN.md`: nenhum novo destaque de cor (o `brand` não vai para os novos botões), sem cartões dentro de cartões, ações secundárias em menu "…".
- Implementar em etapas sugeridas: (1) Supabase + Auth + menu de conta; (2) Salvar sorteio; (3) Meus sorteios + Usar; (4) excluir conta + páginas legais + textos.

## Impactos e Dependências

- **Arquitetura**: o app deixa de ser "somente `localStorage`". Atualizar o `CLAUDE.md` (Stack, Arquitetura, MCPs — vincular `project_ref`) e o `DESIGN.md` (novos componentes, ordem do cabeçalho, Decisions Log).
- **Dependência nova**: `@supabase/supabase-js` (aguarda aprovação).
- **Vercel**: novas variáveis de ambiente; previews precisam das Redirect URLs.
- **Estado local**: novo campo `linkedDraw` em `AppState` e em `storage.ts` (validação campo a campo, com padrão `null` para estados antigos — sem migração de chave).
- **Arquivos afetados**: `App.tsx` (cabeçalho, subtítulo, diálogo de sorteio justo), `NamesConfig.tsx` (QuickAction), `reducer.ts`, `types.ts`, `storage.ts`, `lib/legal.ts` (`STORAGE_KEYS`, data), `PrivacyPage.tsx`, `TermsPage.tsx`, `package.json` (descrição, dependência, versão 1.1.0).
- **Não afetados**: `random.ts`, `draw.ts`, `useDrawClock.ts`, palco, modo Números.

## Decisões (resolvidas em 07/12/2026)

O usuário aprovou a execução; nas perguntas sem resposta valeram as sugestões: biblioteca instalada; organização Supabase nova, criada pelo usuário; SMTP padrão do Supabase por enquanto (trocar antes de divulgar); limite de 50; sem canal de contato; subtítulo aprovado.

Perguntas originais:

1. Aprova instalar `@supabase/supabase-js`?
2. Posso criar o projeto Supabase novo ("sorteiae", região São Paulo, plano Free) pela sua conta, via MCP? Em qual organização?
3. Provedor de SMTP para os e-mails (sugestão: Resend) e remetente — tem domínio próprio ou usamos o domínio do provedor por enquanto?
4. Limite de 50 sorteios por conta está bom?
5. Canal de contato para privacidade (LGPD): mantém sem contato ou cria um e-mail?
6. Aprova o novo subtítulo "Nomes ou números, com resultado justo. Cadastro só se quiser."?
