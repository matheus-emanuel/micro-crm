# DESIGN: WhatsApp Scheduling CRM (micro-crm)

> Technical design for implementing um SaaS multi-tenant de agendamento via chatbot de WhatsApp para profissionais de beleza, com painel web de gestão

## Metadata

| Attribute | Value |
|-----------|-------|
| **Feature** | WHATSAPP_SCHEDULING_CRM |
| **Date** | 2026-08-04 |
| **Author** | design-agent |
| **DEFINE** | [DEFINE_WHATSAPP_SCHEDULING_CRM.md](./DEFINE_WHATSAPP_SCHEDULING_CRM.md) |
| **Status** | Ready for Build |

---

## Architecture Overview

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│                              SYSTEM DIAGRAM                                  │
├──────────────────────────────────────────────────────────────────────────────┤
│                                                                                │
│  [Cliente WhatsApp] ◄──msgs──► [Evolution API]  (self-hosted, 1 instância    │
│                                   │      ▲          por tenant/salão, VPS)    │
│                              webhook   sendMessage                           │
│                                   │      │                                   │
│                                   ▼      │                                   │
│                        [Next.js API Route: /api/webhooks/whatsapp]          │
│                                   │                                          │
│                                   ▼                                          │
│                         [Bot Engine: State Machine]                         │
│                          │                        │                         │
│                   (resposta estruturada)   (texto livre)                    │
│                          │                        │                         │
│                          ▼                        ▼                         │
│                  [Booking Logic]         [LLM Intent Classifier             │
│                                            — Gemini Flash API]              │
│                          │                        │                         │
│                          └───────────┬────────────┘                         │
│                                      ▼                                      │
│                     [Supabase: Postgres + Auth + RLS + pg_cron]            │
│                          ▲                        │                         │
│                          │                        ▼                         │
│              [Next.js Dashboard]         [pg_cron: job diário de lembrete] │
│               (Vercel, protegido               │                            │
│                por Supabase Auth)               ▼                           │
│                          ▲            [/api/cron/reminders] ──► Evolution   │
│                          │                                       API ──►    │
│                  [Profissional/Salão]                        Cliente        │
│                                                                                │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## Components

| Component | Purpose | Technology |
|-----------|---------|------------|
| Web App (painel + API) | Painel da profissional (agenda, clientes, caixa, mensagens) e rotas de API que recebem webhooks/cron | Next.js 14+ (App Router), TypeScript, hospedado na Vercel (free tier) |
| Banco de dados / Auth | Fonte única de verdade: tenants, profissionais, clientes, agendamentos; login da profissional; isolamento multi-tenant | Supabase (Postgres + Auth + Row Level Security + pg_cron), free tier |
| Camada de WhatsApp | Conexão com o número de WhatsApp de cada salão; envio/recebimento de mensagens, botões e listas | Evolution API (open source, self-hosted via Docker em VPS gratuita/barata), modo Baileys no MVP |
| Bot Engine | Máquina de estados que conduz o fluxo de agendamento; decide quando chamar o LLM | TypeScript, rodando dentro das API routes do Next.js |
| Classificador de intenção (LLM) | Interpreta mensagens em texto livre fora do fluxo guiado e extrai intenção/entidades | Google Gemini Flash API (free tier), saída estruturada (JSON) |
| Job de lembretes | Verifica diariamente clientes elegíveis a lembrete e dispara mensagem | Supabase `pg_cron` chamando `/api/cron/reminders` |

---

## Key Decisions

### Decision 1: Camada de abstração do provedor de WhatsApp

| Attribute | Value |
|-----------|-------|
| **Status** | Accepted |
| **Date** | 2026-08-04 |

**Context:** O MVP precisa começar 100% grátis (Evolution API + Baileys, conexão não-oficial), mas o usuário quer poder migrar para a API oficial da Meta no futuro sem reescrever a lógica de negócio (requisito confirmado no DEFINE).

**Choice:** Definir uma interface `WhatsAppProvider` (`sendText`, `sendButtons`, `sendList`, `normalizeIncomingWebhook`) implementada inicialmente por `EvolutionApiProvider`. Toda a lógica do bot e do painel fala apenas com essa interface, nunca diretamente com a Evolution API.

**Rationale:** Isola o ponto de troca de provedor numa única camada. Trocar para a API oficial da Meta no futuro (ou até usar a própria Evolution API em modo Cloud API) vira uma questão de implementar um novo `MetaCloudApiProvider` e trocar a injeção de dependência — zero mudança na lógica de agendamento.

**Alternatives Rejected:**
1. Chamar a Evolution API diretamente de qualquer lugar do código — rejeitado porque acopla toda a base de código ao formato de payload da Evolution API, tornando a migração futura uma reescrita ampla.
2. Começar direto na API oficial da Meta — rejeitado porque tem custo por conversa além de um limite gratuito mensal, violando o requisito de custo zero no MVP.

**Consequences:**
- Uma pequena camada de tradução extra (mapear formatos de mensagem) precisa ser mantida.
- Ganha-se a capacidade de trocar de provedor por tenant no futuro (ex: tenants grandes migram para API oficial, tenants pequenos continuam no Baileys).

---

### Decision 2: Estado da conversa persistido no banco, não em memória

| Attribute | Value |
|-----------|-------|
| **Status** | Accepted |
| **Date** | 2026-08-04 |

**Context:** Funções serverless da Vercel são efêmeras — cada mensagem recebida via webhook pode ser processada por uma instância diferente da função, então não é possível manter o "passo atual" da conversa em memória do processo.

**Choice:** Criar uma tabela `conversations` (`tenant_id, client_phone, current_step, context_json, updated_at`) no Supabase. Cada webhook recebido carrega o estado atual, decide a próxima ação, e persiste o novo estado antes de responder.

**Rationale:** Garante que o fluxo de agendamento sobrevive a múltiplas invocações de função serverless e a picos de tráfego, sem exigir infraestrutura adicional (ex: Redis) fora do free tier já escolhido.

**Alternatives Rejected:**
1. Estado em memória do processo — rejeitado, incompatível com serverless stateless.
2. Redis gerenciado — rejeitado por ora, adicionaria outro serviço externo (custo/latência) quando o Postgres já resolve no volume esperado do MVP.

**Consequences:**
- Toda mensagem recebida faz pelo menos uma leitura e uma escrita no Postgres — aceitável no volume do MVP.
- Estados de conversa "presos" (cliente some no meio do fluxo) precisam de um timeout/expiração (ver Configuration).

---

### Decision 3: Modelo de dados (multi-tenant)

| Attribute | Value |
|-----------|-------|
| **Status** | Accepted |
| **Date** | 2026-08-04 |

**Context:** O sistema precisa suportar múltiplos salões (tenants), cada um com múltiplas profissionais, clientes, serviços e agendamentos, com isolamento de dados garantido.

**Choice:** Modelo relacional com `tenant_id` em toda tabela relevante, isolado via Row Level Security do Supabase:

| Tabela | Colunas principais | Notas |
|--------|--------------------|-------|
| `tenants` | id, nome, whatsapp_number, created_at | Representa o salão |
| `professionals` | id, tenant_id, user_id (auth), nome, ativo | user_id liga com Supabase Auth para login no painel |
| `services` | id, tenant_id, nome, duracao_minutos, preco | Serviço oferecido pelo salão |
| `clients` | id, tenant_id, telefone (E.164), nome, criado_em | Telefone é a chave de identidade no bot |
| `appointments` | id, tenant_id, professional_id, client_id, service_id, inicio, fim, status | status: pendente/confirmado/cancelado/concluído; constraint de exclusão evita overlap por profissional |
| `conversations` | id, tenant_id, client_phone, current_step, context_json, updated_at | Estado da conversa do bot (Decision 2) |
| `message_rules` | id, tenant_id, dias_sem_visita, template_mensagem, ativo | Regra de lembrete automático |
| `message_log` | id, tenant_id, client_id, tipo (lembrete/manual/confirmacao), conteudo, enviado_em, status_envio | Auditoria de mensagens enviadas |
| `whatsapp_instances` | id, tenant_id, evolution_instance_id, status_conexao | 1:1 com tenant — único número por salão |

**Rationale:** `tenant_id` em toda tabela + políticas RLS (`tenant_id = (select tenant_id from professionals where user_id = auth.uid())`) é o padrão recomendado do Supabase para multi-tenancy e cobre o requisito de segurança "zero vazamento entre tenants" do DEFINE.

**Alternatives Rejected:**
1. Schema separado por tenant — rejeitado, complexidade operacional alta demais para um MVP (migrations por schema, provisionamento dinâmico).
2. Isolamento só na camada de aplicação (sem RLS) — rejeitado, risco de bug em uma query vazar dados entre tenants; RLS garante isolamento mesmo com bug de aplicação.

**Consequences:**
- Toda query precisa considerar RLS; queries administrativas (cron, webhook) usam a service role key do Supabase, que ignora RLS — essas rotas precisam filtrar por `tenant_id` manualmente e com cuidado redobrado.

---

### Decision 4: Bot híbrido — máquina de estados + LLM só para texto livre

| Attribute | Value |
|-----------|-------|
| **Status** | Accepted |
| **Date** | 2026-08-04 |

**Context:** O usuário confirmou no brainstorm que quer um fluxo guiado por regras/botões, com IA entrando só quando necessário, para reduzir custo e aumentar previsibilidade (Goal MUST do DEFINE).

**Choice:** Implementar o fluxo de agendamento como uma máquina de estados explícita (`menu → escolher_servico → escolher_profissional → escolher_horario → confirmar`), usando listas/botões interativos do WhatsApp. Quando a mensagem recebida não corresponde a uma opção esperada do estado atual, chamar o LLM (Gemini Flash) com um prompt restrito que retorna JSON estruturado (`{intent: "marcar"|"remarcar"|"cancelar"|"duvida"|"desconhecido", entities: {...}}`), validado contra um schema antes de ser usado para decidir a próxima transição de estado.

**Rationale:** Limita o LLM a um papel de classificação/extração, nunca de execução direta de ações — reduz custo (poucas chamadas), aumenta previsibilidade e mitiga risco de prompt injection (a saída do LLM nunca aciona uma ação sem passar pela validação de schema/allowlist de intenções).

**Alternatives Rejected:**
1. LLM conduzindo toda a conversa (sem máquina de estados) — rejeitado, mais caro, menos previsível, e viola a decisão já validada com o usuário no brainstorm.
2. SLM local — rejeitado no brainstorm por infraestrutura extra e pior precisão em PT-BR coloquial.

**Consequences:**
- Precisa manter dois "cérebros" sincronizados: os estados da máquina e o schema de intenções que o LLM pode retornar.
- Se o LLM classificar como "desconhecido" ou falhar, o bot cai num fallback seguro (reapresenta o menu estruturado) — nunca trava a conversa.

---

## File Manifest

| # | File | Action | Purpose | Agent | Dependencies |
|---|------|--------|---------|-------|--------------|
| 1 | `package.json` | Create | Dependências (Next.js, @supabase/supabase-js, zod, vitest) | (general) | None |
| 2 | `.env.example` | Create | Template de variáveis de ambiente (Supabase, Evolution API, Gemini) | (general) | None |
| 3 | `supabase/migrations/0001_init_schema.sql` | Create | Tabelas do Decision 3 + índices | @agentspec:cloud:supabase-specialist | None |
| 4 | `supabase/migrations/0002_rls_policies.sql` | Create | Políticas RLS por tenant em todas as tabelas | @agentspec:cloud:supabase-specialist | 3 |
| 5 | `supabase/migrations/0003_pg_cron_reminders.sql` | Create | Agendamento do cron diário de lembretes | @agentspec:cloud:supabase-specialist | 3, 4 |
| 6 | `src/lib/supabase/client.ts` | Create | Cliente Supabase para o browser (painel) | @agentspec:cloud:supabase-specialist | 3 |
| 7 | `src/lib/supabase/server.ts` | Create | Cliente Supabase server-side (service role, usado em webhook/cron) | @agentspec:cloud:supabase-specialist | 3 |
| 8 | `src/lib/whatsapp/provider.ts` | Create | Interface `WhatsAppProvider` (Decision 1) | (general) | None |
| 9 | `src/lib/whatsapp/evolutionApiProvider.ts` | Create | Implementação da interface via Evolution API | (general) | 8 |
| 10 | `src/lib/bot/stateMachine.ts` | Create | Máquina de estados do fluxo de agendamento (Decision 4) | (general) | 6, 7, 9 |
| 11 | `src/lib/bot/llmIntent.ts` | Create | Chamada ao Gemini Flash com saída estruturada + validação de schema | (general) | None |
| 12 | `src/lib/booking/availability.ts` | Create | Cálculo de horários livres por profissional/serviço | (general) | 3 |
| 13 | `src/app/api/webhooks/whatsapp/route.ts` | Create | Recebe webhook da Evolution API, identifica tenant, aciona a state machine | (general) | 7, 9, 10 |
| 14 | `src/app/api/cron/reminders/route.ts` | Create | Endpoint chamado pelo pg_cron; envia lembretes elegíveis | (general) | 7, 9 |
| 15 | `src/middleware.ts` | Create | Protege rotas do painel exigindo sessão Supabase Auth | @agentspec:cloud:supabase-specialist | 6 |
| 16 | `src/app/(auth)/login/page.tsx` | Create | Tela de login da profissional | (general) | 6 |
| 17 | `src/app/(dashboard)/agenda/page.tsx` | Create | Visão de agenda por profissional/dia | (general) | 6, 12 |
| 18 | `src/app/(dashboard)/clientes/page.tsx` | Create | Histórico de clientes atendidos | (general) | 6 |
| 19 | `src/app/(dashboard)/caixa/page.tsx` | Create | Relatório simples de caixa por período | (general) | 6 |
| 20 | `src/app/(dashboard)/mensagens/page.tsx` | Create | Regras de lembrete + envio manual de mensagem | (general) | 6, 9 |
| 21 | `docker-compose.evolution.yml` | Create | Config de deploy da Evolution API na VPS | (general) | None |
| 22 | `src/lib/booking/availability.test.ts` | Create | Testes unitários de cálculo de disponibilidade | (general) | 12 |
| 23 | `src/lib/bot/stateMachine.test.ts` | Create | Testes unitários de transições da máquina de estados | (general) | 10 |

**Total Files:** 23

---

## Agent Assignment Rationale

> Agents discovered from `${CLAUDE_PLUGIN_ROOT}/agents/` - Build phase invokes matched specialists.

| Agent | Files Assigned | Why This Agent |
|-------|----------------|-----------------|
| @agentspec:cloud:supabase-specialist | 3, 4, 5, 6, 7, 15 | Especialista em Supabase (Postgres, RLS, Auth, Edge Functions/pg_cron) — cobre exatamente o schema multi-tenant, políticas RLS e clientes Supabase deste projeto |
| (general) | 1, 2, 8-14, 16-23 | Nenhum agente especialista em Next.js/TypeScript de aplicação web está disponível no roster atual; código de aplicação, integração com Evolution API, bot engine e páginas do painel são implementados diretamente no Build |

**Agent Discovery:**
- Roster verificado: nenhum agente específico de "Next.js" ou "WhatsApp bot" existe no catálogo atual — apenas `supabase-specialist` tem correspondência direta de domínio.
- `agentspec:python:ai-prompt-specialist` e `agentspec:cloud:ai-prompt-specialist-gcp` foram considerados para o arquivo 11 (prompt do LLM), mas são focados em extração de documentos/Python — os princípios de prompt estruturado deles devem informar a implementação, mas não há match direto o suficiente para atribuição formal.

---

## Code Patterns

### Pattern 1: Interface do provedor de WhatsApp (Decision 1)

```typescript
// src/lib/whatsapp/provider.ts
export interface WhatsAppProvider {
  sendText(instanceId: string, to: string, text: string): Promise<void>;
  sendButtons(instanceId: string, to: string, text: string, buttons: { id: string; label: string }[]): Promise<void>;
  sendList(instanceId: string, to: string, text: string, items: { id: string; label: string }[]): Promise<void>;
  normalizeIncomingWebhook(payload: unknown): IncomingMessage | null;
}

export interface IncomingMessage {
  instanceId: string;
  fromPhone: string; // E.164
  text: string;
  selectedButtonId?: string;
}
```

### Pattern 2: Máquina de estados do bot (Decision 4)

```typescript
// src/lib/bot/stateMachine.ts
type BotStep = "menu" | "escolher_servico" | "escolher_profissional" | "escolher_horario" | "confirmar";

async function handleIncoming(msg: IncomingMessage, conversation: Conversation): Promise<void> {
  if (msg.selectedButtonId) {
    // resposta estruturada — segue direto pela state machine, sem chamar o LLM
    return advanceState(conversation, msg.selectedButtonId);
  }

  // texto livre fora do fluxo esperado — cai no LLM só para classificar
  const intent = await classifyIntent(msg.text, conversation.context);
  if (intent.confidence < 0.6 || intent.intent === "desconhecido") {
    return sendFallbackMenu(conversation); // nunca trava — sempre volta pro fluxo guiado
  }
  return routeByIntent(conversation, intent);
}
```

### Pattern 3: Classificação de intenção com saída estruturada validada (Decision 4)

```typescript
// src/lib/bot/llmIntent.ts
import { z } from "zod";

const IntentSchema = z.object({
  intent: z.enum(["marcar", "remarcar", "cancelar", "duvida", "desconhecido"]),
  confidence: z.number().min(0).max(1),
  entities: z.object({
    servico: z.string().optional(),
    data_preferida: z.string().optional(), // ISO date, extraído pelo LLM
  }),
});

export async function classifyIntent(text: string, context: unknown) {
  const raw = await callGeminiFlash({ text, context, responseSchema: IntentSchema });
  return IntentSchema.parse(raw); // nunca confia em saída não validada do LLM
}
```

### Pattern 4: Política RLS por tenant (Decision 3)

```sql
-- supabase/migrations/0002_rls_policies.sql
alter table appointments enable row level security;

create policy "tenant_isolation_appointments"
on appointments
for all
using (
  tenant_id = (
    select tenant_id from professionals where user_id = auth.uid()
  )
);
```

---

## Data Flow

```text
1. Cliente manda mensagem para o número de WhatsApp do salão
   │
   ▼
2. Evolution API recebe e dispara webhook para /api/webhooks/whatsapp
   │
   ▼
3. Rota identifica o tenant pelo instanceId, carrega/cria o registro em `conversations`
   │
   ▼
4. State machine decide: resposta estruturada (botão/lista) → avança direto
                          texto livre → chama LLM para classificar intenção
   │
   ▼
5. Ação executada (consulta disponibilidade / cria ou altera `appointments`)
   │
   ▼
6. Resposta enviada ao cliente via WhatsAppProvider.sendText/sendButtons/sendList
   │
   ▼
7. Estado da conversa atualizado em `conversations` para a próxima mensagem
```

---

## Integration Points

| External System | Integration Type | Authentication |
|-----------------|-------------------|-----------------|
| Evolution API (WhatsApp) | REST API + webhook | API key da instância Evolution + secret de validação do webhook |
| Google Gemini Flash | REST API | API key (variável de ambiente, nunca exposta ao client) |
| Supabase | SDK (`@supabase/supabase-js`) + Postgres direto (migrations) | Anon key (client), Service Role key (server-only, rotas de webhook/cron) |

---

## Testing Strategy

| Test Type | Scope | Files | Tools | Coverage Goal |
|-----------|-------|-------|-------|-----------------|
| Unit | Cálculo de disponibilidade, transições da state machine, validação de schema do LLM | `src/lib/booking/availability.test.ts`, `src/lib/bot/stateMachine.test.ts` | Vitest | 80% da lógica de negócio |
| Integration | Webhook recebendo payload simulado da Evolution API → grava agendamento no Supabase local | `src/app/api/webhooks/whatsapp/*.test.ts` | Vitest + Supabase local (Docker) | Caminhos principais (AT-001 a AT-006 do DEFINE) |
| E2E | Fluxo completo: mensagem real no WhatsApp de teste → agendamento aparece no painel | Manual, com número de teste da Evolution API | - | Caminho feliz de agendamento (AT-001) |

---

## Error Handling

| Error Type | Handling Strategy | Retry? |
|------------|---------------------|--------|
| Webhook duplicado (Evolution API reenvia evento) | Idempotência via `message_id` já processado (tabela/coluna de dedupe) | No (ignora duplicata) |
| Evolution API desconectada (número deslogado) | Marca `whatsapp_instances.status_conexao = 'desconectado'`, notifica profissional no painel para reconectar via QR code | Yes (reconexão manual pela profissional) |
| Falha/timeout na chamada ao Gemini Flash | Cai no fallback de menu estruturado (Decision 4) em vez de travar a conversa | Yes (1 retry curto, depois fallback) |
| Conflito de horário (dois clientes tentando o mesmo slot) | Constraint de exclusão no Postgres (`appointments`) rejeita o segundo insert; bot informa indisponibilidade e sugere outro horário | No (usuário escolhe outro horário) |
| Falha no job de lembretes (`pg_cron`) | Log estruturado do erro por lembrete individual; falha em 1 cliente não interrompe os demais do lote | Yes (próxima execução diária) |

---

## Configuration

| Config Key | Type | Default | Description |
|------------|------|---------|-------------|
| `EVOLUTION_API_URL` | string | — | URL base da instância Evolution API |
| `EVOLUTION_API_KEY` | string | — | Chave de autenticação da Evolution API |
| `GEMINI_API_KEY` | string | — | Chave da API do Gemini Flash |
| `SUPABASE_SERVICE_ROLE_KEY` | string | — | Usada apenas em rotas server-side (webhook/cron), nunca no client |
| `CONVERSATION_TIMEOUT_MINUTES` | int | `30` | Tempo após o qual uma conversa "presa" no meio do fluxo expira e reinicia no menu |
| `REMINDER_DEFAULT_DAYS` | int | `30` | Valor padrão sugerido ao criar uma regra de lembrete, configurável por tenant |
| `LLM_CONFIDENCE_THRESHOLD` | float | `0.6` | Confiança mínima da classificação de intenção para agir automaticamente; abaixo disso, cai no menu estruturado |

---

## Security Considerations

- Row Level Security ativa em toda tabela com `tenant_id` — isolamento multi-tenant garantido no banco, não só na aplicação (cobre a Success Criteria "zero vazamento de dados entre tenants" do DEFINE).
- `SUPABASE_SERVICE_ROLE_KEY` usada exclusivamente nas rotas server-side de webhook e cron, nunca enviada ao client; rotas que a usam filtram `tenant_id` manualmente com cuidado redobrado (RLS não se aplica à service role).
- Endpoint `/api/webhooks/whatsapp` valida um secret/assinatura configurado na Evolution API antes de processar qualquer payload, evitando que terceiros injetem mensagens falsas.
- Saída do LLM é sempre validada contra um schema (Zod) e uma allowlist de intenções antes de acionar qualquer ação de negócio — mitiga prompt injection vindo do texto do cliente.
- Telefone do cliente é normalizado para E.164 antes de qualquer busca/gravação, evitando duplicidade de registros de cliente por formatação inconsistente.
- Login da profissional via Supabase Auth (e-mail/senha ou magic link); nenhuma rota do painel acessível sem sessão válida (`middleware.ts`).

---

## Observability

| Aspect | Implementation |
|--------|------------------|
| Logging | Logs estruturados (JSON) nas rotas de webhook, cron e nas chamadas ao LLM (latência, sucesso/falha, intent classificado) |
| Metrics | `message_log` funciona como trilha de auditoria de todas as mensagens enviadas (tipo, status de envio); dashboards simples podem ser construídos sobre essa tabela no futuro |
| Tracing | Fora de escopo para o MVP — reavaliar se a complexidade operacional crescer (ex: múltiplos tenants com volume alto) |

---

## Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-08-04 | design-agent | Versão inicial, a partir de DEFINE_WHATSAPP_SCHEDULING_CRM.md |

---

## Next Step

**Ready for:** `/build .claude/sdd/features/DESIGN_WHATSAPP_SCHEDULING_CRM.md`
