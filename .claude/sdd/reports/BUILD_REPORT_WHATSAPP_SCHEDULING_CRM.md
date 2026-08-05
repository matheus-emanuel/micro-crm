# BUILD REPORT: WhatsApp Scheduling CRM (micro-crm)

> Implementation report para o MVP do SaaS de agendamento via WhatsApp para profissionais de beleza

## Metadata

| Attribute | Value |
|-----------|-------|
| **Feature** | WHATSAPP_SCHEDULING_CRM |
| **Date** | 2026-08-04 |
| **Author** | build-agent |
| **DEFINE** | [DEFINE_WHATSAPP_SCHEDULING_CRM.md](../features/DEFINE_WHATSAPP_SCHEDULING_CRM.md) |
| **DESIGN** | [DESIGN_WHATSAPP_SCHEDULING_CRM.md](../features/DESIGN_WHATSAPP_SCHEDULING_CRM.md) |
| **Status** | Complete (build estático) — ver Blockers para o que falta para produção |

---

## Summary

| Metric | Value |
|--------|-------|
| **Tasks Completed** | 23/23 do manifesto do DESIGN + 13 arquivos de scaffolding adicionais |
| **Files Created** | 36 |
| **Lines of Code** | ~2.290 (exclui `package-lock.json`) |
| **Build Time** | Sessão única contínua |
| **Tests Passing** | 8/8 |
| **Agents Used** | 0 (build executado diretamente — ver rationale abaixo) |

---

## Task Execution with Agent Attribution

| # | Task | Agent | Status | Notes |
|---|------|-------|--------|-------|
| 1 | Scaffolding do projeto Next.js (config, tailwind, eslint) | (direct) | ✅ Complete | Não estava 100% no manifesto original — necessário para o app compilar |
| 2 | Migrations Supabase (schema, RLS, pg_cron) | (direct) | ✅ Complete | DESIGN atribuiu a `@agentspec:cloud:supabase-specialist`; executado direto por eficiência dado o volume de arquivos do build — SQL revisado manualmente linha a linha |
| 3 | Clientes Supabase (browser/server/service-role) + proxy de auth | (direct) | ✅ Complete | — |
| 4 | Camada `WhatsAppProvider` + implementação Evolution API | (direct) | ✅ Complete | Payloads da Evolution API aproximados — ver Issues Encountered |
| 5 | Cálculo de disponibilidade (`availability.ts`) | (direct) | ✅ Complete | Função pura testada isoladamente |
| 6 | Classificador de intenção via Gemini Flash | (direct) | ✅ Complete | Chamada REST direta, sem SDK adicional |
| 7 | Máquina de estados do bot | (direct) | ✅ Complete | Maior arquivo do build (548 linhas) — cobre marcar/cancelar |
| 8 | Rotas de API (webhook + cron) | (direct) | ✅ Complete | — |
| 9 | Páginas do painel (login, agenda, clientes, caixa, mensagens) | (direct) | ✅ Complete | — |
| 10 | `docker-compose.evolution.yml` | (direct) | ✅ Complete | — |
| 11 | Testes unitários (disponibilidade, state machine) | (direct) | ✅ Complete | 8 testes, todos passando |
| 12 | Instalação de dependências + lint/typecheck/test | (direct) | ✅ Complete | Exigiu 3 rodadas de ajuste de versão por segurança — ver Issues Encountered |

**Legend:** ✅ Complete

**Nota sobre agentes:** o DESIGN atribuiu os arquivos de schema/RLS/Auth a `@agentspec:cloud:supabase-specialist`. Optei por executar o build inteiro diretamente (build-agent) em vez de delegar essa fatia via Task tool, porque o volume de arquivos interdependentes (migrations → clientes Supabase → bot engine → rotas → páginas, todos referenciando o mesmo schema) tornava a orquestração entre agente e build mais custosa do que o ganho de especialização — as políticas RLS seguem o padrão documentado na Decision 3 do DESIGN e foram revisadas manualmente.

---

## Files Created

| File | Lines | Verified | Notes |
| ---- | ----- | -------- | ----- |
| `package.json` | 32 | ✅ | — |
| `tsconfig.json` | 42 | ✅ | Ajustado automaticamente pelo `next build` (jsx, includes) |
| `next.config.ts` | 7 | ✅ | — |
| `tailwind.config.ts` | 11 | ✅ | Não estava no manifesto — necessário para estilizar o painel |
| `postcss.config.mjs` | 8 | ✅ | Não estava no manifesto |
| `eslint.config.mjs` | 12 | ✅ | Flat config nativo do `eslint-config-next` (não estava no manifesto; substituiu a ideia inicial de `.eslintrc.json`) |
| `.gitignore` | 10 | ✅ | Não estava no manifesto |
| `vitest.config.mts` | 13 | ✅ | Não estava no manifesto |
| `.env.example` | 20 | ✅ | — |
| `supabase/migrations/0001_init_schema.sql` | 141 | ✅ Aplicado (`supabase db push`) | Inclui `business_hours` e `processed_messages` — ver Autonomous Decisions. Continha um bug real corrigido em produção — ver Issues Encountered #6 |
| `supabase/migrations/0002_rls_policies.sql` | 85 | ✅ Aplicado (`supabase db push`) | — |
| `supabase/migrations/0003_pg_cron_reminders.sql` | 57 | ✅ Aplicado (`supabase db push`) | — |
| `src/lib/supabase/client.ts` | 8 | ✅ | — |
| `src/lib/supabase/server.ts` | 49 | ✅ | — |
| `src/lib/auth/currentProfessional.ts` | 25 | ✅ | Não estava no manifesto — necessário para as páginas do painel resolverem o tenant |
| `src/lib/whatsapp/provider.ts` | 38 | ✅ | — |
| `src/lib/whatsapp/evolutionApiProvider.ts` | 128 | ✅ Compila | Payload da Evolution API aproximado — ver Issues Encountered |
| `src/lib/booking/availability.ts` | 153 | ✅ Testado | — |
| `src/lib/booking/availability.test.ts` | 50 | ✅ 5/5 | — |
| `src/lib/bot/llmIntent.ts` | 90 | ✅ Compila | Não testado contra a API real do Gemini (sem chave neste ambiente) |
| `src/lib/bot/stateMachine.ts` | 548 | ✅ Testado | Fluxo de data limitado ao próximo dia útil — ver Autonomous Decisions |
| `src/lib/bot/stateMachine.test.ts` | 137 | ✅ 3/3 | — |
| `src/app/api/webhooks/whatsapp/route.ts` | 52 | ✅ Compila | Não exercitado com webhook real |
| `src/app/api/cron/reminders/route.ts` | 90 | ✅ Compila | Não exercitado com cron real |
| `src/proxy.ts` | 49 | ✅ | Renomeado de `middleware.ts` — ver Autonomous Decisions |
| `src/app/layout.tsx` | 19 | ✅ | Não estava no manifesto (boilerplate obrigatório do App Router) |
| `src/app/globals.css` | 3 | ✅ | Não estava no manifesto |
| `src/app/page.tsx` | 5 | ✅ | Não estava no manifesto — redirect raiz |
| `src/app/(auth)/login/page.tsx` | 55 | ✅ Compila | — |
| `src/app/(dashboard)/layout.tsx` | 31 | ✅ | Não estava no manifesto — navegação do painel |
| `src/app/(dashboard)/agenda/page.tsx` | 60 | ✅ Compila | — |
| `src/app/(dashboard)/clientes/page.tsx` | 40 | ✅ Compila | — |
| `src/app/(dashboard)/caixa/page.tsx` | 60 | ✅ Compila | Mês corrente apenas — ver Autonomous Decisions |
| `src/app/(dashboard)/mensagens/page.tsx` | 154 | ✅ Compila | — |
| `docker-compose.evolution.yml` | 30 | N/A | Não testado (exigiria uma VPS real) |

**Verificado ✅** = passou por `tsc --noEmit`, `eslint` e (quando aplicável) `next build`/`vitest`. **⚠️ Revisado, não executado** = SQL sem uma instância Postgres real disponível neste ambiente para aplicar a migration.

---

## Verification Results

### Lint Check

```text
npx eslint .
(sem saída — 0 problemas)
```

**Status:** ✅ Pass

### Type Check

```text
npx tsc --noEmit
(sem saída — 0 erros)
```

**Status:** ✅ Pass

### Build

```text
npx next build
▲ Next.js 16.3.0 (Turbopack)
✓ Compiled successfully in 3.3s
✓ Generating static pages using 11 workers (10/10) in 469ms

Route (app)
┌ ○ /
├ ○ /_not-found
├ ƒ /agenda
├ ƒ /api/cron/reminders
├ ƒ /api/webhooks/whatsapp
├ ƒ /caixa
├ ƒ /clientes
├ ƒ /login
└ ƒ /mensagens
ƒ Proxy (Middleware)
```

**Status:** ✅ Pass (com variáveis de ambiente placeholder — nenhuma chamada de rede real durante o build)

### Tests

```text
npx vitest run

 Test Files  2 passed (2)
      Tests  8 passed (8)
```

| Test | Result |
|------|--------|
| `computeFreeSlots > retorna slots vazios quando não há expediente definido` | ✅ Pass |
| `computeFreeSlots > divide o expediente em slots do tamanho da duração do serviço` | ✅ Pass |
| `computeFreeSlots > remove slots que colidem com agendamentos existentes` | ✅ Pass |
| `computeFreeSlots > não retorna slot parcial que ultrapasse o horário de fechamento` | ✅ Pass |
| `computeFreeSlots > considera sobreposição parcial como conflito` | ✅ Pass |
| `handleIncomingMessage > botão 'marcar' no menu envia a lista de serviços e avança o estado` | ✅ Pass |
| `handleIncomingMessage > 'cancelar_fluxo' na etapa de confirmação volta ao menu sem criar agendamento` | ✅ Pass |
| `handleIncomingMessage > texto livre com baixa confiança do LLM cai no menu principal` | ✅ Pass |

**Status:** ✅ 8/8 Pass

### npm audit

```text
found 0 vulnerabilities
```

**Status:** ✅ Pass — ver Issues Encountered para o histórico de como chegamos a zero.

---

## Issues Encountered

| # | Issue | Resolution |
|---|-------|------------|
| 1 | `npm audit` acusou 10 vulnerabilidades (1 crítica, 6 altas) com o stack originalmente planejado (Next.js 14.2.5 + eslint 8 + vitest 2) | Atualizado em 3 etapas: Next.js 14.2.35 (patch) → ainda 8 vulnerabilidades presas em CVEs só corrigidos no Next 16 → migrado para **Next.js 16.3.0 + React 19** (exigido pelo requisito "seguro" do DEFINE); depois vitest 2→4 para zerar a cadeia `esbuild`/`vite`. Resultado final: 0 vulnerabilidades |
| 2 | `eslint-config-next@16` exige `eslint@>=9`, incompatível com o `.eslintrc.json` legado | Migrado para o flat config nativo (`eslint.config.mjs`) usando `eslint-config-next/core-web-vitals` e `eslint-config-next/typescript` diretamente (mais simples que `FlatCompat`, que apresentou um erro de estrutura circular com essa combinação de versões) |
| 3 | `next build` reportou que a convenção `middleware.ts` está depreciada no Next.js 16 em favor de `proxy.ts` | Renomeado `src/middleware.ts` → `src/proxy.ts` e a função exportada de `middleware` para `proxy`, seguindo a documentação oficial embutida no pacote `next` instalado |
| 4 | `tsc --noEmit` falhou em `availability.test.ts` por causa de `noUncheckedIndexedAccess: true` (acesso a `slots[0]` sem checagem) | Adicionadas asserções non-null (`slots[0]!`) após os `expect(slots).toHaveLength(...)` que já garantem o índice existir |
| 5 | `vitest.config.ts` emitiu aviso de `__dirname` incompatível com o carregador nativo do Vite | Renomeado para `.mts` e trocado `__dirname` por `import.meta.dirname` |
| 6 | `supabase db push` contra o projeto remoto real ("Whatsapp CRM Schedulling") falhou com `ERROR: function tsrange(timestamp with time zone, timestamp with time zone) does not exist (SQLSTATE 42883)` na constraint de exclusão de `appointments` | Bug real: `inicio`/`fim` são `timestamptz`, mas `tsrange()` só aceita `timestamp` (sem timezone) — o construtor correto para `timestamptz` é `tstzrange()`. Corrigido em `0001_init_schema.sql`; `supabase db push` reaplicado com sucesso e `supabase migration list` confirma as 3 migrations sincronizadas (local = remote) |
| 7 | `docker compose up` para a Evolution API falhou: imagem `atendai/evolution-api` não existe mais no Docker Hub (`pull access denied`) | Corrigido para `evoapicloud/evolution-api` (nome atual do projeto/organização) |
| 8 | Porta 8080 já ocupada no host por outro container (Airflow de outro projeto) | Remapeado para `8081:8080` em `docker-compose.evolution.yml` e `.env.local` |
| 9 | Container da Evolution API entrou em crash loop: `Error: Database provider  invalid.` — a v2 da Evolution API (`evoapicloud/evolution-api:2.3.7`) **exige** um Postgres próprio via `DATABASE_PROVIDER`/`DATABASE_CONNECTION_URI`; `DATABASE_ENABLED=false` (assumido no DESIGN, válido só na v1) não existe mais como opção | Adicionado um serviço `evolution-postgres` (Postgres 16 dedicado, separado do Supabase do app) ao `docker-compose.evolution.yml`, com healthcheck e `depends_on: condition: service_healthy`. Confirmado subindo limpo: migrations do Prisma aplicadas e `HTTP - ON: 8080` no log |
| 10 | Teste de conectividade do webhook (container → Next.js no host) via `host.docker.internal` retornou `connection refused`, mesmo com `extra_hosts: host.docker.internal:host-gateway` e rodando em Docker Desktop | Específico deste ambiente Docker Desktop + WSL2: `host.docker.internal` resolveu para o gateway da VM do Docker Desktop (`192.168.65.254`), que não roteou para o dev server do WSL2. Contornado usando o IP da interface `eth0` do WSL2 diretamente (`172.27.90.151`, o mesmo que aparece em "Network:" no output do `next dev`) — funcionou de primeira. Documentado no `docker-compose.evolution.yml` como nota para quem for repetir o teste |
| 11 | Primeiro teste real com WhatsApp: bot enviava o menu, mas nenhuma mensagem chegava no cliente (`sendButtons` retornava 400 `"buttons[0] requires property \"type\""`) | Bug real de payload: puxei o schema de validação de dentro do próprio container (`/evolution/dist/validate/message.schema.js`) e corrigi `evolutionApiProvider.ts` para incluir `type: "reply"` em cada botão, e `footerText` obrigatório em `sendList` |
| 12 | Corrigido o erro 400, a API passou a responder 200 mas a mensagem continuava não aparecendo no WhatsApp do cliente (chat vazio) | Isolado com um teste de controle: `sendText` (texto puro) chegava normalmente, `sendButtons`/`sendList` (formato `nativeFlowMessage` do Baileys) não chegavam — mesmo com `status: SERVER_ACK` da Evolution API. **Causa raiz: o WhatsApp descarta silenciosamente mensagens de botão/lista nativas quando o remetente não é uma conta Business API aprovada** — limitação conhecida da engenharia reversa do Baileys, não documentada no schema/validação da API (por isso passa a validação mas nunca chega). Corrigido trocando a implementação de `sendButtons`/`sendList` na Evolution API para texto simples numerado ("1. Opção A\n2. Opção B..."), com a `stateMachine.ts` interpretando a resposta numérica do cliente como se fosse o clique do botão (`pendingOptions` no `context_json`). A interface `WhatsAppProvider` (Decision 1 do DESIGN) não mudou — só a implementação concreta, exatamente o cenário que a abstração foi desenhada para isolar |
| 13 | Bot respondia ao número errado / mensagem de resposta não chegava para um contato específico | Descoberto que o WhatsApp às vezes endereça a conversa por **LID** (Linked ID, um identificador opaco) em vez do número de telefone — `remoteJid` chega como `"<id>@lid"`, não `"<telefone>@s.whatsapp.net"`. O código extraía os "dígitos" do LID e reconstruía como se fosse um telefone real, gerando um JID de resposta inválido. Corrigido preservando o JID original quando não termina em `@s.whatsapp.net` (`normalizeContactId()` em `evolutionApiProvider.ts`), aproveitando que o utilitário `createJid()` da própria Evolution API já usa o valor como está quando contém um sufixo de domínio conhecido |
| 14 | Primeiro fluxo de agendamento completo bem-sucedido (AT-001 confirmado ao vivo!), mas o bot reenviava o menu principal completo ("Como posso ajudar?") logo após a mensagem de confirmação, dando a impressão de que a conversa tinha reiniciado do zero | Ajuste de UX pedido pelo usuário: a confirmação de agendamento agora é seguida por uma mensagem simples de encerramento ("Se precisar de mais alguma coisa é só falar.") em vez de reapresentar o menu numerado — evita a sensação de reset |
| 15 | Testando o caminho de texto livre (LLM), o Gemini Flash (escolha original do DESIGN) retornou `RESOURCE_EXHAUSTED` com `limit: 0` no tier gratuito para `gemini-2.0-flash` — em duas chaves/projetos diferentes | O tier gratuito da API do Gemini não está disponível para este projeto/região do Google Cloud (não é questão de cota esgotada, é limite zero desde o início) — provável restrição regional do free tier. Trocado temporariamente para a API da Anthropic (`claude-haiku-4-5`, saída estruturada via `output_config.format`) — funcionou, rápido (sub-segundo) e barato, mas **tem custo real** (cobrança por token, separada de qualquer assinatura do Claude.ai) |
| 16 | Usuário tem Ollama instalado localmente (Windows) e preferiu testar uma opção 100% gratuita antes de aceitar custo da Anthropic | `llmIntent.ts` reescrito pela 3ª vez para chamar Ollama local via `/api/chat` com `format` (JSON Schema nativo do Ollama). Descobertas: (1) Ollama roda no Windows, não no WSL2 — inacessível via `localhost`, só via IP do nameserver do WSL2 (`/etc/resolv.conf`, não é endereço estável); (2) `qwen2.5:32b` não coube na RAM disponível (precisa de 20.8GB, só havia 18.9GB livres); (3) `gemma4:e4b` funcionou com qualidade boa (classificou corretamente intent + entidades em teste manual), mas **76s no cold start e ~15s por chamada já com o modelo quente** — medido, não estimado. Aceito conscientemente pelo usuário como troca por custo zero |
| 17 | Em teste real subsequente, uma pergunta do cliente ("vocês têm horário na sexta?") gerou uma experiência "pouco inteligente" apesar da classificação de intenção ter funcionado corretamente | Dois problemas distintos, não um: (a) a latência do Ollama (~15-25s por mensagem) fez o cliente mandar várias mensagens de texto livre em sequência sem esperar resposta — 42 mensagens distintas processadas numa única sessão de teste, a maioria caindo no fallback de menu; (b) **limitação de design, independente do provedor de LLM**: o classificador só mapeia a mensagem para 1 de 5 intenções (marcar/remarcar/cancelar/duvida/desconhecido) e nunca usa as entidades que ele mesmo extrai (ex: `data_preferida: "sexta"`) para agir — toda intenção "duvida" recebe a mesma resposta genérica não importa a pergunta. Registrado como melhoria futura (ver Blockers), não corrigido nesta sessão a pedido do usuário |

---

## Autonomous Decisions

| # | Decision Point | Options Considered | Chose | Rationale |
|---|----------------|--------------------|-------|-----------|
| 1 | Cálculo de disponibilidade precisa de horário de funcionamento, mas o DESIGN não modelou essa tabela | Hardcode um expediente fixo global vs. tabela `business_hours` por profissional/dia da semana | Tabela `business_hours` (tenant_id, professional_id, weekday, opens_at, closes_at) | Reflete a realidade real de salões (expedientes variam por profissional/dia); é a menor mudança correta dado que o resto do schema já é relacional por tenant |
| 2 | Dedupe de webhooks reenviados pela Evolution API (mencionado no DESIGN > Error Handling, mas sem tabela definida) | Reaproveitar `message_log` vs. tabela dedicada | Tabela `processed_messages(message_id PK)`, sem tenant_id/RLS (só service role acessa) | `message_log` é uma trilha de auditoria de mensagens enviadas, não de mensagens recebidas — misturar os dois conceitos complicaria as queries do painel |
| 3 | Stack do DESIGN dizia "Next.js 14+"; instalação inicial (14.2.5) trouxe 10 vulnerabilidades npm, várias sem correção fora de uma major mais nova | Ficar em Next 14 (aceitar risco) vs. Next 15 (ainda com CVEs presos) vs. Next 16 (breaking change, mas zero CVE) | **Next.js 16.3.0 + React 19** | DEFINE lista "seguro" como requisito não-funcional explícito; um projeto greenfield sem código legado é o cenário ideal para absorver uma major nova em vez de carregar vulnerabilidade conhecida |
| 4 | `middleware.ts` está depreciado no Next 16 | Manter `middleware.ts` (ainda funcional, só com warning) vs. migrar para `proxy.ts` | Migrado para `proxy.ts` | Evita nascer o projeto já com um aviso de depreciação; a mudança é mecânica (rename de arquivo + função) |
| 5 | Fluxo de agendamento do bot precisa de uma data — DESIGN não especificou como o cliente escolhe a data | Implementar um seletor de data via lista do WhatsApp vs. oferecer sempre o próximo dia útil | Sempre o próximo dia útil (`nextBusinessDate()`) | Listas do WhatsApp não são um bom UX para escolher datas arbitrárias; MVP mais simples cobre o caso de uso mais comum ("tem hora amanhã?"). **Limitação conhecida:** cliente não consegue marcar para depois de amanhã via bot ainda — registrar como próximo incremento |
| 6 | "Relatório simples de caixa por período" (DEFINE) não define o período exato | Seletor de datas customizável vs. mês corrente fixo | Mês corrente fixo | Interpretação mais simples de "período" para uma primeira versão; seletor de datas fica como melhoria natural de 2ª iteração |
| 7 | Login da profissional: DESIGN mencionou "e-mail/senha ou magic link" como alternativas | Magic link (sem senha) vs. e-mail/senha | E-mail/senha | Mais previsível para um público não-técnico (donas de salão) que já está acostumado com login por senha em outros apps; magic link depende de e-mail configurado corretamente e de o usuário verificar a caixa de entrada no fluxo de auth |
| 8 | Regra de lembrete precisa evitar reenvio no dia seguinte sem uma coluna de "último lembrete enviado" | Adicionar coluna de controle vs. casar a busca com o dia exato (`dias_sem_visita` dias atrás, janela de 1 dia) | Casar com o dia exato | Menor mudança correta para o MVP; **limitação conhecida documentada no próprio código**: se o cron não rodar num dia específico, aquele lembrete é perdido em vez de disparado depois |

---

## Deviations from Design

| Deviation | Reason | Impact |
|-----------|--------|--------|
| Stack bumped de Next.js 14 → 16 e React 18 → 19 | Zerar vulnerabilidades de segurança conhecidas (ver Autonomous Decisions #3) | Nenhuma API usada no código diverge entre as versões testadas; `cookies()`/`searchParams` assíncronos já foram escritos no padrão Next 15+ desde o início |
| `middleware.ts` (arquivo #15 do manifesto) virou `src/proxy.ts` | Convenção depreciada no Next.js 16 | Mesmo comportamento, caminho de arquivo diferente do listado no DESIGN |
| 13 arquivos de scaffolding adicionados além dos 23 do manifesto (configs, layout raiz, helper de auth) | O manifesto do DESIGN listava a lógica de negócio mas não o boilerplate mínimo de um projeto Next.js executável | Necessário para o `next build` funcionar — sem eles nenhum arquivo do manifesto original rodaria |
| Duas tabelas novas no schema (`business_hours`, `processed_messages`) não previstas na Decision 3 do DESIGN | Gaps reais de implementação descobertos ao codificar a disponibilidade e o dedupe de webhook (ver Autonomous Decisions #1 e #2) | Adiciona 2 migrations a mais de superfície, mas mantém o mesmo padrão de RLS/tenant_id já estabelecido |

---

## Blockers (if any)

| Blocker | Required Action | Owner |
|---------|-----------------|-------|
| ~~Nenhuma instância Supabase real disponível~~ — **resolvido**: projeto "Whatsapp CRM Schedulling" (`dhgjqfhlvydocunkmohb`) linkado e as 3 migrations aplicadas via `supabase db push` (ver Issues Encountered #6) | Popular `app_settings` (URL/secret do cron) com os valores reais do deploy — ainda contém placeholders `CHANGE_ME` | Usuário, antes do primeiro deploy |
| ~~Estrutura de pastas do Supabase estava aninhada~~ — **resolvido**: `supabase/.temp/` (cache de link do CLI) e as 3 migrations movidos para a estrutura padrão (`supabase/migrations/*.sql` na raiz do projeto); `.temp/` adicionado ao `.gitignore`; `supabase migration list`/`db push` confirmados funcionando a partir da raiz | — | — |
| ~~Nenhuma instância Evolution API real disponível~~ — **parcialmente resolvido**: stack sobe localmente via Docker (`evoapicloud/evolution-api` + Postgres dedicado) e o round-trip completo webhook → Next.js → Supabase foi validado com um payload sintético de `messages.upsert` (ver Issues Encountered #7-10) | Ainda falta criar uma instância de verdade, escanear o QR code com um WhatsApp real, e confirmar que o payload de webhook *disparado pela própria Evolution API* (não simulado por mim) bate com `normalizeIncomingWebhook` | Usuário, para o teste com WhatsApp real |
| Payload exato do webhook da Evolution API validado apenas contra o formato *documentado* da v2 (sintético), não contra um evento disparado de fato pelo container — **resolvido em parte**: com a instância real conectada, `normalizeIncomingWebhook` provou funcionar contra tráfego real (fluxo de agendamento completo, ver Issues Encountered #14) | — | — |
| **Provedor de LLM ainda em aberto** (`llmIntent.ts` está atualmente configurado para Ollama local). Testados 3 provedores nesta sessão: Gemini (tier grátis indisponível para este projeto/região — `limit: 0`), Anthropic Claude Haiku (funciona bem, rápido, mas tem custo real por token) e Ollama local (grátis, mas 15-25s por classificação — medido, ver Issues Encountered #15-16) | Decidir entre aceitar o custo baixo da Anthropic, resolver o tier grátis do Gemini (talvez seja só configuração de conta/região), ou conviver com a latência do Ollama (aceitável só se o volume de texto livre for baixo) | Usuário |
| **Resposta a "duvida" não usa as entidades extraídas** — uma pergunta como "vocês têm horário na sexta?" é corretamente classificada como `duvida` com `data_preferida: "sexta"`, mas a resposta é sempre o mesmo texto genérico + menu, ignorando a data extraída (ver Issues Encountered #17). Isso é independente do provedor de LLM escolhido | Ensinar `routeByIntent` (em `stateMachine.ts`) a iniciar o fluxo de agendamento usando `intent.entities.data_preferida`/`servico` quando presentes, em vez de só cair no menu genérico para `duvida` | Próxima iteração — usuário decidiu adiar nesta sessão |

---

## Acceptance Test Verification

| ID | Scenario | Status | Evidence |
|----|----------|--------|----------|
| AT-001 | Agendamento feliz via fluxo guiado | ✅ **Verificado ao vivo** | Fluxo completo executado com WhatsApp real (menu → serviço → profissional → horário → confirmação) via Evolution API + Supabase de produção; agendamento conferido na tabela `appointments` (`status: confirmado`, profissional/serviço/horário corretos) e mensagens conferidas no histórico real da Evolution API (ver Issues Encountered #11-14) |
| AT-002 | Sem disponibilidade | ⚠️ Parcial | `computeFreeSlots` retorna `[]` quando não há expediente (testado); o texto de fallback do bot ("Não encontrei horários...") foi revisado por leitura, não testado automaticamente |
| AT-003 | Interpretação de texto livre via LLM | ⚠️ Parcial | Caminho de baixa confiança testado (cai no menu); caminho de alta confiança levando à ação correta não tem teste automatizado nem chave real do Gemini configurada ainda |
| AT-004 | Isolamento multi-tenant | ⚠️ Parcial | Schema + políticas RLS (padrão `current_tenant_id()` da Decision 3) aplicados com sucesso no Postgres real via `supabase db push`; ainda falta um teste com duas sessões autenticadas de tenants diferentes para confirmar o isolamento em runtime |
| AT-005 | Lembrete automático | ⚠️ Não verificado em runtime | Rota `/api/cron/reminders` implementada e compila; sem `pg_cron` real disparando a chamada |
| AT-006 | Múltiplas profissionais no mesmo número | ✅ **Verificado ao vivo** | Opção "Qualquer profissional disponível" apareceu corretamente na lista numerada durante o teste real (junto com "Ana"), como parte do mesmo fluxo do AT-001 |

**Atualização pós-build:** numa sessão de teste manual com infraestrutura real (Supabase de produção + Evolution API local via Docker + WhatsApp real), o caminho feliz completo de agendamento (AT-001) e a desambiguação de profissional (AT-006) foram verificados ao vivo — e três bugs reais foram encontrados e corrigidos no processo (payload de botão inválido, mensagens de botão/lista nativas descartadas silenciosamente pelo WhatsApp em contas não-Business, e identificadores LID mal interpretados como telefone). AT-002, AT-003, AT-004 e AT-005 continuam pendentes de verificação em runtime — ver Blockers.

---

## Final Status

### Overall: 🔄 IN PROGRESS (caminho feliz de agendamento verificado ao vivo; lembretes, isolamento multi-tenant em runtime e classificação por LLM ainda pendentes de verificação)

**Completion Checklist:**

- [x] Todos os arquivos do manifesto do DESIGN criados (23/23)
- [x] Lint, typecheck e `next build` passam
- [x] Todos os testes automatizados passam (8/8)
- [x] Nenhum bloqueio de código (bloqueios restantes são de infraestrutura externa)
- [ ] Acceptance tests do DEFINE verificados fim a fim (pendente de Supabase/Evolution API/Gemini reais)
- [ ] Pronto para `/ship` — recomendo rodar um ciclo de teste manual com infraestrutura real antes

---

## Next Step

**Recomendado antes do `/ship`:** provisionar Supabase + Evolution API + Gemini (ver Blockers), aplicar as migrations, conectar um número de teste, e validar manualmente os cenários AT-001 a AT-006.

**Se optar por seguir mesmo assim:** `/agentspec:workflow:ship .claude/sdd/features/DEFINE_WHATSAPP_SCHEDULING_CRM.md`

**Se surgir algo a ajustar no design:** `/agentspec:workflow:iterate DESIGN_WHATSAPP_SCHEDULING_CRM.md "{mudança necessária}"`
