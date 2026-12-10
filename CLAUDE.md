# Sorteiaê

Aplicação web brasileira de sorteios online — sorteio por **nomes** e por **números**. Foco em design extremamente bonito, responsividade total e excelente experiência do usuário, com um mecanismo de sorteio verdadeiramente aleatório e tecnicamente confiável.

> **Status:** v1.0.1 — em produção em https://sorteiae.vercel.app, com deploy automático pela Vercel a cada push na `main`.

## Idioma

- Interface, textos, mensagens e documentação em **português do Brasil**.
- Formatos brasileiros (números com `.` de milhar e `,` decimal, datas `dd/mm/aaaa`).

## Stack

- Framework: **Vite + React 19 + TypeScript** (SPA estática; `npm run dev` / `npm run build` → `dist/`).
- Estilização: **Tailwind CSS v4** (`@tailwindcss/vite`), tokens em `src/index.css` (inclui a cor `brand`).
- Componentes de UI: **shadcn/ui** (preset `radix-nova`, Radix UI) em `src/components/ui` — adicionar novos com `npx shadcn@latest add <nome>` ou pelo MCP `shadcn-ui`. Atenção: o CLI gerou `import { cn } from "cn"`; o correto é `@/lib/utils` (o pacote npm `cn` foi removido). Toasts: **sonner**. Tema: **next-themes** (classe `.dark`). Ícones: **lucide-react**. Fonte: **@fontsource-variable/geist**.
- Animação: CSS + `requestAnimationFrame` guiado por timestamp. Sem biblioteca de motion.
- Persistência local: `localStorage` (chave `sorteiae:estado:v1`; rodadas encerradas em `sorteiae:rodadas:v1`; tema em `sorteiae:tema`; sessão da conta em `sb-<ref>-auth-token`).
- Backend (só para a conta opcional): **Supabase** (`@supabase/supabase-js`, Auth por e-mail e senha + Postgres com RLS), projeto exclusivo do Sorteiaê, região São Paulo. Migrações versionadas em `supabase/migrations/` (aplicadas por conexão direta ao Postgres com as credenciais do `.env.local`, porque o `apply_migration` do MCP é recusado neste ambiente). Variáveis `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` em `.env.local` e na Vercel (modelo em `.env.example`); sem elas o app funciona e a interface de conta não aparece.
- Alias de import: `@/` → `src/`.
- Hospedagem: **Vercel** (plano Hobby), projeto `sorteiae` ligado a `angelotho/Sorteiae`, deploy automático da `main`. Produção: https://sorteiae.vercel.app

Não instale bibliotecas que não estejam listadas aqui ou que não tenham sido aprovadas pelo usuário. Antes de propor uma, use a skill `pick-ui-library`.

## Arquitetura

- `src/lib/random.ts` — única fonte de aleatoriedade (Web Crypto, rejeição, Fisher–Yates, algoritmo de Floyd). Auditável sozinho.
- `src/lib/draw.ts` — decide o resultado e só depois monta o roteiro visual (segmentos e carrosséis decorativos).
- `src/lib/validation.ts`, `names.ts`, `format.ts` — regras puras (validação, duplicados, formatação pt-BR).
- `src/state/` — reducer único (`reducer.ts`), persistência validada campo a campo (`storage.ts`), contexto (`AppState.tsx`).
- `src/hooks/useDrawClock.ts` — relógio do sorteio por `Date.now()` + Page Visibility; a conclusão nunca depende de quadros renderizados.
- `src/hooks/useVisualViewport.ts` — área visível real (VisualViewport API), usada para a Sheet de baixo acompanhar o teclado virtual no celular.
- `src/components/` — interface: `names/` (campo + lista em Sheet), `numbers/` (frase com campos), `stage/` (palco, carrossel, resultado), `HistorySheet`, `Splash` (abertura), `legal/` (Privacidade e Termos), `ui/` (shadcn).
- Rotas por hash (`src/hooks/useRoute.ts`): `#/` início, `#/privacidade`, `#/termos`. Sem biblioteca de rotas.
- Conta opcional e "Meus sorteios": `src/lib/supabase.ts` (cliente, fluxo PKCE para não conflitar com as rotas por hash), `src/lib/savedDraws.ts` (regras e chamadas da tabela `saved_draws`), `src/state/AccountState.tsx` (sessão, diálogos, cache da lista), `src/components/account/` (AuthDialog, AccountMenu, SavedDrawsSheet, SaveDrawDialog). Especificação: `docs/PO/result/contas-e-meus-sorteios.md`.
- `src/lib/legal.ts` — data das políticas. O Sorteiaê **não tem canal de contato** (decisão do usuário), e as políticas não citam contato; os direitos da LGPD são exercidos no próprio app (Meus sorteios e Excluir conta). As políticas já cobrem a conta opcional (Supabase); qualquer novo envio de dados, cookies ou analytics exige revisá-las.

Regras de produto já decididas:

- Nomes: vários vencedores no mesmo sorteio são sempre distintos; "Não repetir quem já saiu" (sem reposição) exclui vencedores até a próxima rodada.
- Números: "Permitir repetição" vale dentro do sorteio e entre sorteios da rodada. Limites: ±1 trilhão, até 1.000 números por sorteio.
- Alterar intervalo ou regra de repetição inicia nova rodada automaticamente.
- Lista: até 20.000 participantes, 120 caracteres por nome; duplicados comparados sem diferenciar maiúsculas e acentos. Nomes podem ser separados por quebra de linha ou vírgula (os dois combinados); por isso um nome nunca contém vírgula ao ser adicionado.
- Histórico: últimos 200 sorteios, sempre só no aparelho (mesmo com conta), agrupados por rodada.
- Rodadas: cada modo tem uma rodada atual com `roundId`. Ela termina (Limpar lista, usar Meus sorteios, trocar "Não repetir", mudar intervalo/repetição, Nova rodada, retomar outra) só se teve pelo menos um sorteio, inclusive com reposição; o número seguinte é sempre o maior já usado + 1 (`roundSeq`).
- Retomar rodada: ao terminar, a rodada guarda uma cópia (lista com ids, opções, quem já saiu) em `sorteiae:rodadas:v1`, separada do estado principal. Até 20 cópias e 2.000.000 caracteres; cópia sem sorteio no histórico é descartada. "Retomar" no Histórico restaura tudo e continua a mesma rodada; nomes confirmam se a lista atual for diferente, números oferecem "Desfazer". "Limpar histórico" apaga também as cópias. Especificação: `docs/PO/result/retomar-rodada-do-historico.md`.
- Conta é opcional; sem ela nada vai a servidores. O servidor nunca participa do sorteio.
- Meus sorteios (só nomes): guarda nome (1–60, único por conta sem diferenciar maiúsculas/acentos), lista na ordem, vencedores e "Não repetir". Até 50 por conta. Usar um salvo substitui a lista (confirma se a atual for diferente), aplica as opções e inicia nova rodada, sem mexer no histórico. O último carregado fica vinculado (`linkedDraw`) e "Salvar sorteio" oferece atualizá-lo.

Princípios gerais:

- Arquitetura **simples e organizada**, proporcional ao tamanho do projeto. Evite camadas, abstrações e dependências sem necessidade concreta.
- A **lógica de sorteio fica isolada** da interface (módulo próprio, sem dependência de componentes), para poder ser revisada e auditada sozinha.
- Componentes pequenos, nomes claros, sem código morto.

## Mecanismo de sorteio (requisito central)

O sorteio precisa ser **verdadeiramente aleatório e tecnicamente confiável**. Regras obrigatórias:

- Use um gerador **criptograficamente seguro** (`crypto.getRandomValues` na Web Crypto API, ou equivalente no ambiente). **Nunca** use `Math.random()` para sortear.
- Para gerar um inteiro num intervalo, use **amostragem por rejeição** — nunca `valor % n`, que introduz viés de módulo.
- Para embaralhar ou sortear vários itens sem repetição, use **Fisher–Yates** alimentado pelo gerador seguro.
- Toda entrada de participante (nome ou número) deve ter **exatamente a mesma probabilidade**, salvo regra explícita configurada pelo usuário.
- Animações de suspense são apenas visuais: o resultado é decidido pelo gerador seguro e **a animação nunca pode alterar ou influenciar o resultado**.
- Validar as entradas antes de sortear (lista vazia, intervalo inválido, quantidade a sortear maior que o disponível, duplicados conforme a regra escolhida) com mensagens claras ao usuário.

## Design e experiência do usuário

- O visual é prioridade: cada tela deve ter identidade própria e acabamento cuidadoso — nada com cara de template genérico.
- **Mobile-first e totalmente responsivo** (celular, tablet, desktop). Nenhuma rolagem horizontal indesejada.
- Acessibilidade: contraste adequado, foco visível, navegação por teclado, `prefers-reduced-motion` respeitado nas animações do sorteio.
- Estados sempre tratados: vazio, carregando, erro, sucesso.
- A identidade visual oficial está em `DESIGN.md` e deve ser seguida em todas as telas.

## Testes

- **Não crie nem execute testes automatizados** (unitários, integração, E2E) e não instale bibliotecas de teste. O usuário faz todos os testes manualmente.
- Ao concluir uma entrega, descreva de forma objetiva **o que testar manualmente** (passos e resultado esperado).
- Na skill `product-owner`, a seção "Casos de Teste Sugeridos" deve trazer **roteiros de teste manual**.

## Skills do projeto

Antes de começar uma tarefa, verifique se alguma skill abaixo se aplica. Se sim, **leia o `SKILL.md` correspondente e siga as instruções dele**, mesmo que o usuário não peça a skill pelo nome.

| Skill                           | Arquivo                                               | Quando usar                                                                                                                                                                      |
| ------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **commit-expert**               | `.claude/skills/commit-expert/SKILL.md`               | Usuário pede para commitar, "subir código" ou gerar versão. Sobe a versão no `package.json` e entrega os comandos git no chat (não executa).                                     |
| **product-owner**               | `.claude/skills/product-owner/SKILL.md`               | Pedido de análise de regra de negócio, nova funcionalidade a especificar ou estudo de impacto. Gera especificação `.md` em `docs/PO/result/` e **para** — não implementa código. |
| **frontend-design**             | `.claude/skills/frontend-design/SKILL.md`             | Criar tela nova ou redesenhar uma existente: direção visual, tipografia, layout com identidade própria.                                                                          |
| **make-interfaces-feel-better** | `.claude/skills/make-interfaces-feel-better/SKILL.md` | Acabamento de UI: animações (incluindo a animação do sorteio), hover, sombras, bordas, ícones, números tabulares, microinterações, "a tela parece estranha".                     |
| **web-design-guidelines**       | `.claude/skills/web-design-guidelines/SKILL.md`       | Revisar/auditar UI: acessibilidade, UX, boas práticas de interface.                                                                                                              |
| **search-ux**                   | `.claude/skills/search-ux/SKILL.md`                   | Busca e filtros em listas (ex.: localizar participantes numa lista grande de nomes): campo de busca, filtros, estado "sem resultados".                                           |
| **design-consultation**         | `.claude/skills/design-consultation/SKILL.md`         | Criar ou formalizar o design system / identidade visual do projeto (marca, tipografia, cores, espaçamento, motion). Pesquisa referências, gera preview HTML e escreve `DESIGN.md`. |
| **break-ui**                    | `.claude/skills/break-ui/SKILL.md`                    | Testar tela com dados extremos: nomes longos, listas vazias ou enormes, intervalos numéricos gigantes, emoji, estados de erro e carregamento.                                     |
| **learn-taste**                 | `.claude/skills/learn-taste/SKILL.md`                 | Ao fim de uma sessão com correções de design do usuário: transformar as preferências em regras no `DESIGN.md`.                                                                   |
| **pick-ui-library**             | `.claude/skills/pick-ui-library/SKILL.md`             | Antes de construir componente complexo (modal, toast, drawer, animação de números etc.): escolher biblioteca consolidada em vez de fazer na mão.                                  |
| **impeccable**                  | `.claude/skills/impeccable/SKILL.md`                  | Projetar, redesenhar, criticar, auditar, polir ou animar frontend e design system. Subcomandos: `shape`, `audit`, `critique`, `polish`, `animate`, `typeset`, `colorize`, `layout`, `harden` etc. O launcher (`scripts/impeccable`) baixa um binário verificado por checksum na primeira execução. |
| **react-bits**                  | `.claude/skills/react-bits/SKILL.md`                  | Adicionar componente animado do React Bits (reactbits.dev): efeito de texto, animação, efeito de cursor/hover ou fundo WebGL/canvas. Busca o código atual no registro (`scripts/rb-add.mjs`), nunca de memória, e informa as dependências a instalar. Dependências novas só com aprovação do usuário. |
| **transitions-dev** | `.claude/skills/transitions-dev/SKILL.md` | Adicionar transição pronta em CSS puro (transitions.dev): dropdown, modal, painel, abas, tooltip, toast, accordion, toggle, skeleton, troca de ícone/texto, contador. Cada transição usa classes `t-*`, variáveis de motion e proteção `prefers-reduced-motion`. Sem dependências. |
| **transitions-polish** | `.claude/skills/transitions-polish/SKILL.md` | Refinar animações existentes pela escala de tokens do transitions.dev (duração, distância, escala, blur, easing): abrir/fechar, hover, stagger, delays. Comandos `transitions review` / `transitions polish`. |
| **transitions-ui-generation** | `.claude/skills/transitions-ui-generation/SKILL.md` | Efeito de "IA gerando a interface": wireframe pontilhado → UI real, texto/imagem sendo gerados, varredura e análise de tela. Runtime JS/CSS sem dependências. |
| **gsap-core** | `.claude/skills/gsap-core/SKILL.md` | API principal do GSAP: `gsap.to()` / `from()` / `fromTo()`, easing, duração, stagger, defaults e `gsap.matchMedia()` (responsivo e `prefers-reduced-motion`). |
| **gsap-timeline** | `.claude/skills/gsap-timeline/SKILL.md` | Sequenciar animações com `gsap.timeline()`: parâmetro de posição, labels, aninhamento e controle de reprodução. |
| **gsap-scrolltrigger** | `.claude/skills/gsap-scrolltrigger/SKILL.md` | Animações ligadas à rolagem com ScrollTrigger: pin, scrub, parallax, gatilhos, refresh e limpeza. |
| **gsap-plugins** | `.claude/skills/gsap-plugins/SKILL.md` | Plugins do GSAP e seu registro: ScrollToPlugin, ScrollSmoother, Flip, Draggable, Inertia, Observer, SplitText, ScrambleText, SVG, CustomEase, GSDevTools etc. |
| **gsap-utils** | `.claude/skills/gsap-utils/SKILL.md` | Funções de `gsap.utils`: `clamp`, `mapRange`, `normalize`, `interpolate`, `random`, `snap`, `toArray`, `wrap`, `pipe`. |
| **gsap-react** | `.claude/skills/gsap-react/SKILL.md` | GSAP em React: hook `useGSAP`, refs, `gsap.context()`, escopo de seletores e limpeza ao desmontar (inclui SSR). |
| **gsap-performance** | `.claude/skills/gsap-performance/SKILL.md` | Desempenho de animações GSAP: `transform`/`opacity` em vez de propriedades de layout, `will-change`, agrupamento, evitar travamentos. |
| **gsap-frameworks** | `.claude/skills/gsap-frameworks/SKILL.md` | GSAP em Vue, Nuxt, Svelte e outros frameworks fora do React: ciclo de vida, escopo de seletores e limpeza ao desmontar. |

**Skills GSAP (`gsap-*`):** valem só se o projeto adotar o GSAP. Hoje a animação é feita com CSS + `requestAnimationFrame` (sem biblioteca de motion). Não instalar o pacote `gsap` nem trocar a forma de animar sem aprovação do usuário, mesmo que as skills recomendem o GSAP por padrão.

### Combinações comuns

- Identidade visual (primeiro passo de design) → `design-consultation` (gera `DESIGN.md`), depois `frontend-design` para aplicar nas telas
- Tela nova → `frontend-design` + `make-interfaces-feel-better`
- Tela de sorteio / revelação do resultado → `frontend-design` + `make-interfaces-feel-better` (motion) + `break-ui` (listas e intervalos extremos)
- Lista de participantes com busca → `search-ux` + `make-interfaces-feel-better`
- Revisão de tela pronta → `web-design-guidelines`
- Crítica de design ou auditoria visual mais profunda → `impeccable` (`critique` / `audit`), depois `impeccable polish` para o acabamento
- Funcionalidade grande → `product-owner` primeiro (especificar), implementar só após aprovação do usuário
- Efeito animado pontual (texto, fundo, cursor) → `react-bits` + `make-interfaces-feel-better`
- Animação com GSAP (só se o projeto adotar o GSAP) → `gsap-react` + `gsap-core` (+ `gsap-timeline` / `gsap-scrolltrigger` / `gsap-plugins` conforme o caso) + `gsap-performance` + `make-interfaces-feel-better`

## Instalação de skills

Toda skill que for pedida para ser instalada deve ser adicionada **SOMENTE** em `.claude/skills/<nome>/`. Nunca crie nem use a pasta `.agents/` — ela não deve existir no projeto. Se um instalador (ex.: `npx skills add`) colocar a skill em outro lugar, mova para `.claude/skills/` e remova a pasta criada.

Após instalar uma skill, **sempre** adicione uma linha para ela na tabela "Skills do projeto" acima (nome, caminho `.claude/skills/<nome>/SKILL.md` e quando usar, com base na `description` do `SKILL.md`). Se fizer sentido, inclua-a também em "Combinações comuns". Ao remover uma skill, remova a linha correspondente.

## MCPs do projeto

Configurados em `.mcp.json`:

| Servidor      | Uso                                                                                                   |
| ------------- | ----------------------------------------------------------------------------------------------------- |
| **shadcn-ui** | Consultar componentes, blocos e exemplos do shadcn/ui (React). Só use se a stack adotar shadcn/ui.    |
| **supabase**  | Docs e gestão do projeto Supabase do Sorteiaê (contas e Meus sorteios), restrito por `project_ref=jxnwudcwbfpgqjenjurr`. |

- **Nunca** execute operações no Supabase (SQL, migrations, deploy de functions) sem pedido explícito do usuário. A conta pode conter projetos de outros sistemas; confirme sempre qual projeto será afetado.
- Se o Sorteiaê passar a usar Supabase, adicione `project_ref=<id>` na URL do servidor em `.mcp.json` para restringir o acesso ao projeto correto.
- Credenciais e tokens nunca vão para arquivos versionados — use `.env.local` (ignorado pelo git).

## Documentação

- Especificações do PO: `docs/PO/result/`.
- Identidade visual: `DESIGN.md`.
- Mantenha este `CLAUDE.md` atualizado sempre que uma decisão de stack, arquitetura ou regra de produto for tomada.

## Design System

Read DESIGN.md before visual or UI work: it defines the fonts, colors, spacing, and
aesthetic direction. Ask the user before departing from it. When reviewing UI, flag
code that doesn't match DESIGN.md.

## Versionamento

Após `X.Y.9` vem `X.(Y+1).0` — nunca `X.Y.10`.
