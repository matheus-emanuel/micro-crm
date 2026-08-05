# DEFINE: WhatsApp Scheduling CRM (micro-crm)

> SaaS multi-tenant que permite manicures/pedicures/cabeleireiras sem recepcionista gerenciarem agendamentos via um chatbot de WhatsApp, com painel web para agenda, clientes, caixa e relacionamento com cliente.

## Metadata

| Attribute | Value |
|-----------|-------|
| **Feature** | WHATSAPP_SCHEDULING_CRM |
| **Date** | 2026-08-04 |
| **Author** | define-agent |
| **Status** | Ready for Design |
| **Clarity Score** | 14/15 |

---

## Problem Statement

Profissionais de beleza (manicures, pedicures, cabeleireiras) que trabalham sem recepcionista perdem tempo respondendo manualmente cada cliente no WhatsApp para marcar horário, e não têm nenhum sistema de histórico de clientes, controle financeiro simples ou relacionamento pós-atendimento — tudo depende de memória e de conversas espalhadas no WhatsApp pessoal/comercial.

---

## Target Users

| User | Role | Pain Point |
|------|------|------------|
| Profissional/salão de beleza | Dona da conta (tenant), pode ter múltiplas profissionais sob o mesmo salão | Gasta tempo respondendo WhatsApp manualmente para marcar horários; não tem visão consolidada de agenda, histórico de clientes ou caixa; não tem processo de retenção/relacionamento pós-atendimento |
| Cliente final | Quem marca horário pelo WhatsApp | Precisa esperar resposta manual para saber horários disponíveis e confirmar agendamento, especialmente fora do horário comercial |

---

## Goals

What success looks like (prioritized):

| Priority | Goal |
|----------|------|
| **MUST** | Bot no WhatsApp conduz o fluxo completo de marcar/remarcar/cancelar horário para os casos comuns, sem intervenção humana |
| **MUST** | Isolamento multi-tenant seguro: cada salão só acessa seus próprios dados; suporte a múltiplas profissionais por salão, cada uma com agenda própria |
| **MUST** | Painel web permite à profissional visualizar e gerenciar a agenda de todas as profissionais do salão |
| **SHOULD** | Painel web mostra histórico de clientes atendidos e um relatório simples de caixa por período |
| **SHOULD** | Sistema envia lembrete automático configurável (ex: "X dias sem vir") |
| **COULD** | Profissional consegue enviar mensagem manual personalizada para um cliente específico pelo painel |

**Priority Guide:**
- **MUST** = MVP fica sem sentido sem isso (é o core do problema: falta de atendente)
- **SHOULD** = Esperado pelo usuário no MVP e já confirmado no brainstorm; entra depois do fluxo de agendamento estar sólido
- **COULD** = Confirmado como desejado pelo usuário, mas é o primeiro a ceder espaço se o tempo de build apertar

---

## Success Criteria

Measurable outcomes (must include numbers):

- [ ] Bot resolve marcar/remarcar/cancelar sem handoff humano em pelo menos 80% das interações que seguem o fluxo guiado (meta inicial proposta — ajustar após dados reais de uso)
- [ ] Custo de infraestrutura em $0/mês durante a fase de validação do MVP (camadas gratuitas: Vercel, Supabase, LLM free tier, Evolution API em VPS gratuita/baixo custo)
- [ ] Painel web carrega a agenda do dia em menos de 2 segundos
- [ ] Job de lembrete automático roda diariamente e dispara mensagens dentro de uma janela de tempo definida (ex: até às 10h do dia)
- [ ] Troca do provedor WhatsApp (Baileys → API oficial da Meta) é possível trocando configuração/adapter, sem alterar a lógica de negócio de agendamento
- [ ] Zero vazamento de dados entre tenants (validado por testes de isolamento/RLS)

---

## Acceptance Tests

| ID | Scenario | Given | When | Then |
|----|----------|-------|------|------|
| AT-001 | Agendamento feliz via fluxo guiado | Tenant com serviços e horários configurados | Cliente manda mensagem pro WhatsApp do salão pedindo para marcar um serviço | Bot apresenta profissionais/horários disponíveis, cliente confirma, agendamento é criado e uma mensagem de confirmação é enviada |
| AT-002 | Sem disponibilidade | Nenhum horário livre compatível com o pedido do cliente | Cliente pede para marcar em um horário/dia sem vaga | Bot informa que não há disponibilidade e oferece as próximas opções livres |
| AT-003 | Interpretação de texto livre via LLM | Cliente fora do fluxo guiado de botões | Cliente escreve algo livre como "posso remarcar pra quinta?" | LLM classifica a intenção como "remarcar" e o bot direciona para o fluxo correto de remarcação |
| AT-004 | Isolamento multi-tenant | Dois salões (tenants) distintos cadastrados no sistema | Profissional do Tenant A faz login no painel web | Somente clientes, agendamentos e dados do Tenant A são visíveis; nada do Tenant B é exposto |
| AT-005 | Lembrete automático | Cliente cuja última visita ultrapassou o limite configurado (ex: 30 dias) | Cron diário de lembretes executa | Mensagem automática de lembrete é enviada ao cliente via WhatsApp e o envio é registrado no log de mensagens |
| AT-006 | Múltiplas profissionais no mesmo número | Salão com 2+ profissionais cadastradas, único número de WhatsApp | Cliente pede um serviço sem especificar profissional | Bot lista as profissionais disponíveis para aquele serviço/horário (ou sugere automaticamente) antes de confirmar |

---

## Out of Scope

Explicitly NOT included in this feature:

- Cobrança/assinatura do próprio SaaS às profissionais (billing do produto)
- Pagamento de serviços pelo cliente final dentro do app
- Automação de marketing avançada (campanhas multi-etapa, segmentação de público)
- Canais de mensagem além do WhatsApp (Instagram DM, Telegram, etc.)
- App mobile nativo (web responsivo cobre o MVP)
- Fila de espera / overbooking inteligente
- Programa de fidelidade/pontos
- Suporte multi-idioma (foco é PT-BR)
- Um número de WhatsApp por profissional (é sempre um número por salão no MVP)

---

## Constraints

| Type | Constraint | Impact |
|------|------------|--------|
| Resource | Orçamento zero para infraestrutura durante o MVP | Obriga uso de camadas gratuitas (Vercel, Supabase, LLM free tier) e hospedagem barata/gratuita para a Evolution API |
| Technical | Conexão WhatsApp via Evolution API não-oficial (Baileys) no MVP | Risco real de banimento do número do salão; exige camada de abstração de provedor desde o início para migração futura sem reescrita |
| Technical | Sem dados de amostra/ground truth reais disponíveis | Fluxo do bot e prompts do LLM partem de exemplos sintéticos em PT-BR; precisam ser revalidados com dados reais após o primeiro salão em uso |
| Technical | Isolamento multi-tenant é requisito de segurança desde o dia um | Não é uma feature que pode ser adicionada depois — precisa estar no modelo de dados e nas políticas de acesso desde a primeira versão |
| Business | Um número de WhatsApp por salão, não por profissional | Bot precisa lidar com desambiguação de profissional dentro da mesma conversa/número |

---

## Technical Context

> Essential context for Design phase - prevents misplaced files and missed infrastructure needs.

| Aspect | Value | Notes |
|--------|-------|-------|
| **Deployment Location** | Repositório novo (greenfield) — provável estrutura `apps/web` (Next.js: painel + rotas de API/webhook) + config de deploy da Evolution API | Estrutura exata a confirmar na fase de Design; não há convenção herdada a seguir |
| **KB Domains** | Nenhum domínio de KB específico carregado neste projeto | Design deve se apoiar em boas práticas gerais de Next.js, Supabase (multi-tenant + RLS) e na documentação pública da Evolution API |
| **IaC Impact** | New resources | Provisionar: projeto Supabase (Postgres/Auth/RLS/pg_cron), hospedagem da Evolution API (VPS/container), projeto Vercel, e gestão de secrets (chave da LLM, tokens de instância WhatsApp por tenant) |

**Why This Matters:**

- **Location** → Design phase usa a estrutura correta do projeto, evita arquivos mal posicionados
- **KB Domains** → Sem KB específico disponível; Design vai precisar documentar decisões de padrão (multi-tenant, integração WhatsApp) diretamente no documento de Design
- **IaC Impact** → Aciona planejamento de infraestrutura (Supabase, VPS da Evolution API, secrets) já na fase de Design, evitando "funciona local mas não em produção"

---

## Data Contract

Não aplicável — esta feature é uma aplicação transacional (CRUD + mensageria em tempo real via webhook), não um pipeline de dados/ETL/analytics.

---

## Assumptions

Assumptions that if wrong could invalidate the design:

| ID | Assumption | If Wrong, Impact | Validated? |
|----|------------|------------------|------------|
| A-001 | Evolution API auto-hospedada (VPS gratuita/barata) mantém conexão WhatsApp estável para o volume de um MVP (poucos salões, baixo volume de mensagens) | Precisaria de hospedagem paga mais robusta ou migrar para a API oficial mais cedo do que planejado | [ ] |
| A-002 | O free tier do LLM escolhido (ex: Gemini Flash) é suficiente para o volume de mensagens em texto livre do MVP | Precisaria de cache de respostas, rate limiting, ou trocar de provedor de LLM | [ ] |
| A-003 | Um fluxo guiado por botões/listas resolve a maioria dos pedidos de agendamento sem precisar do LLM | Custo e latência do LLM passariam a dominar mais do fluxo do que o planejado, afetando a meta de 80% sem handoff humano | [ ] |
| A-004 | Profissionais estão dispostas a usar um painel web (não só WhatsApp) para gerenciar agenda/clientes/caixa | Precisaria expor mais ações de gestão diretamente pelo WhatsApp da profissional | [ ] |
| A-005 | Um único número de WhatsApp por salão é aceitável mesmo com múltiplas profissionais (desambiguação dentro da conversa) | Precisaria de conexão WhatsApp separada por profissional, multiplicando a infraestrutura de conexão por tenant | [ ] |

**Note:** Validate critical assumptions before DESIGN phase. Unvalidated assumptions become risks.

---

## Clarity Score Breakdown

| Element | Score (0-3) | Notes |
|---------|-------------|-------|
| Problem | 3 | Claro, específico, com público e impacto bem definidos (herdado do brainstorm validado) |
| Users | 3 | Duas personas identificadas com dores explícitas |
| Goals | 3 | Priorizados em MUST/SHOULD/COULD com justificativa clara |
| Success | 2 | Critérios mensuráveis, mas alguns números (ex: 80% de resolução sem handoff) são metas propostas ainda não validadas pelo usuário — ver Open Questions |
| Scope | 3 | Out of Scope extenso e explícito, herdado diretamente do brainstorm confirmado |
| **Total** | **14/15** | |

**Scoring Guide:**
- 0 = Missing entirely
- 1 = Vague or incomplete
- 2 = Clear but missing details
- 3 = Crystal clear, actionable

**Minimum to proceed: 12/15** ✅

---

## Open Questions

- Os números propostos em Success Criteria (80% de resolução sem handoff humano, painel carregando em <2s, janela do cron de lembretes) são metas razoáveis por padrão, mas não foram validados explicitamente pelo usuário — podem ser ajustados sem impacto na fase de Design, e devem ser revisitados com dados reais após o primeiro salão em uso.
- Nenhuma outra pendência bloqueante — documento pronto para Design.

---

## Revision History

| Version | Date | Author | Changes |
|---------|------|--------|---------|
| 1.0 | 2026-08-04 | define-agent | Versão inicial, extraída do BRAINSTORM_WHATSAPP_SCHEDULING_CRM.md |

---

## Next Step

**Ready for:** `/design .claude/sdd/features/DEFINE_WHATSAPP_SCHEDULING_CRM.md`
