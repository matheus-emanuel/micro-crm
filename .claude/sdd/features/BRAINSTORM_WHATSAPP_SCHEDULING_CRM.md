# BRAINSTORM: WhatsApp Scheduling CRM (micro-crm)

> Sessão exploratória para esclarecer intenção e abordagem antes da captura de requisitos

## Metadata

| Attribute | Value |
|-----------|-------|
| **Feature** | WHATSAPP_SCHEDULING_CRM |
| **Date** | 2026-08-04 |
| **Author** | brainstorm-agent |
| **Status** | Approaches Identified / Ready for Define |

---

## Initial Idea

**Raw Input:** App web que resolve o problema de manicures/pedicures/cabeleireiras sem atendente, que hoje precisam gerenciar todas as marcações manualmente por WhatsApp. O app teria um chatbot que responde o cliente no WhatsApp e ajuda a marcar horário, consultável pela profissional via WhatsApp ou app web. No app web: histórico de clientes atendidos, relatórios simples de caixa, e gestão de relacionamento com cliente (mensagens personalizadas, lembretes automáticos de X dias desde o último atendimento). Stack em aberto, mas precisa de um chatbot capaz de mandar mensagens por WhatsApp usando uma SLM ou algo semelhante. Requisitos não-funcionais: grátis, seguro, otimizado.

**Context Gathered:**
- Repositório `micro-crm` está vazio (projeto greenfield, sem código, sem CLAUDE.md, sem stack definida ainda).
- Não é um repositório git inicializado.
- Não há dados de amostra, planilhas ou prints de referência disponíveis — modelagem será baseada em padrões comuns do setor de beleza/agendamento.

**Technical Context Observed (for Define):**

| Aspect | Observation | Implication |
|--------|-------------|-------------|
| Likely Location | Projeto novo — estrutura a definir (provável monorepo `apps/web` + infra) | Sem convenções herdadas a seguir |
| Relevant KB Domains | Nenhum KB de domínio específico carregado neste projeto | Design se apoiará em boas práticas gerais (Next.js, Supabase, multi-tenant SaaS) |
| IaC Patterns | N/A (projeto novo) | Definir do zero na fase de Design |

---

## Discovery Questions & Answers

| # | Question | Answer | Impact |
|---|----------|--------|--------|
| 1 | O app é para uso próprio de uma profissional ou para vender a várias (multi-tenant SaaS)? | SaaS multi-tenant | Exige login, isolamento de dados por conta (tenant), onboarding — não é um app de uso único |
| 2 | Como integrar com WhatsApp, dado o trade-off entre API oficial (paga) e não-oficial (grátis, risco de ban)? | Começar grátis (não-oficial) mas com facilidade de migrar para pago depois | Exige uma camada de abstração de provedor WhatsApp desde o início, não acoplar lógica ao Baileys diretamente |
| 3 | Como a IA do chatbot deve funcionar (SLM local vs LLM via API vs híbrido)? | Híbrido: fluxo guiado por regras/botões + IA (LLM) só quando necessário | Reduz custo e aumenta confiabilidade; LLM só entra pra interpretar texto livre fora do fluxo estruturado |
| 4 | Uma conta pode ter várias profissionais (salão) ou é sempre 1 profissional autônoma? | Suporte a múltiplas profissionais por conta (salão) | Modelo de dados precisa de entidade `Professional` com agenda própria dentro do `Tenant`, e o bot precisa lidar com seleção/sugestão de profissional |
| 5 | Preferência de hospedagem/infra? | Stack 100% free-tier, escolhida pelo agente | Design deve priorizar serviços com camada gratuita generosa (Vercel, Supabase, etc.) |
| 6 | O que é essencial no MVP vs. pode ficar para depois? | Tudo (agendamento, relatório de caixa, mensagens personalizadas, lembretes automáticos) já no MVP | MVP mais amplo que o mínimo padrão; YAGNI aplicado em funcionalidades adjacentes não pedidas (ver seção abaixo), não nas funcionalidades já listadas |
| 7 | Num salão com várias profissionais, é 1 número de WhatsApp por salão ou 1 por profissional? | Um número por salão | Simplifica: 1 conexão Evolution API por tenant; bot pergunta/sugere a profissional dentro da conversa |

**Minimum Questions:** 3 ✅ (7 perguntas feitas)

---

## Sample Data Inventory

> Samples improve LLM accuracy through in-context learning and few-shot prompting.

| Type | Location | Count | Notes |
|------|----------|-------|-------|
| Input files | N/A | 0 | Usuário confirmou não ter prints, planilhas ou mensagens reais disponíveis |
| Output examples | N/A | 0 | — |
| Ground truth | N/A | 0 | — |
| Related code | N/A | 0 | Projeto greenfield |

**How samples will be used:**

- Não há amostras reais. O fluxo do bot e os prompts do LLM (fase de Design/Build) serão construídos com exemplos sintéticos de mensagens típicas em PT-BR ("quero marcar unha pra sexta", "vc tem horário amanhã de tarde?", "preciso remarcar", etc.), cobrindo gírias e erros de digitação comuns.
- Recomenda-se coletar mensagens reais de clientes assim que o MVP entrar em teste com a primeira profissional, para refinar o prompt do LLM com poucos exemplos (few-shot).

---

## Approaches Explored

### Approach A: Next.js + Supabase + Evolution API + LLM híbrido (Gemini Flash) ⭐ Recommended

**Description:** Aplicação web única (Next.js/TypeScript) que serve tanto o painel da profissional quanto as rotas de API que recebem webhooks do WhatsApp. Supabase (Postgres + Auth + Row Level Security) cuida do banco e do isolamento multi-tenant. Evolution API (open source, auto-hospedada) gerencia a conexão com o WhatsApp de cada salão — abstrai tanto a conexão não-oficial (Baileys) quanto a API oficial da Meta atrás da mesma interface REST, permitindo trocar de provedor via configuração, não via reescrita de código. O bot usa um fluxo guiado por botões/listas do WhatsApp para os casos comuns (marcar, remarcar, cancelar, ver horários), com um LLM (Gemini Flash, camada gratuita generosa) entrando só para interpretar mensagens em texto livre fora do fluxo esperado. Lembretes automáticos via cron (Supabase pg_cron) checando diariamente "dias desde o último atendimento" por cliente. Relatório de caixa é uma agregação simples de agendamentos concluídos por período.

**Pros:**
- Tudo em camadas gratuitas para começar (Vercel, Supabase, Gemini Flash free tier)
- Stack única em TypeScript (menos context-switching)
- Evolution API é amplamente usada no mercado brasileiro para exatamente esse caso de uso, com comunidade e documentação ativas
- Migração para API oficial da Meta no futuro é uma troca de configuração na Evolution API, não uma reescrita
- Row Level Security do Supabase resolve isolamento multi-tenant de forma nativa e auditável

**Cons:**
- Evolution API precisa rodar em algum servidor/container próprio (não é 100% serverless) — exige uma VPS pequena ou similar
- Enquanto usar a conexão não-oficial (Baileys), existe risco real de banimento do número do salão pelo WhatsApp

**Why Recommended:** É a única abordagem que atende simultaneamente todos os requisitos confirmados pelo usuário: custo zero para começar, caminho claro de migração para o pago, IA híbrida (regras + LLM), suporte a múltiplas profissionais por tenant, e um único codebase coeso para bot + painel web + relatórios.

---

### Approach B: Python + SLM local (Ollama) auto-hospedado

**Description:** Backend Python (FastAPI) para regras de negócio, microserviço Node separado rodando Baileys para a conexão WhatsApp, e um modelo pequeno (SLM, ex: Llama 3.2 1B/3B) auto-hospedado via Ollama para interpretar mensagens.

**Pros:**
- Custo zero mesmo em grande escala, sem depender de nenhuma API externa de LLM

**Cons:**
- Três serviços distintos para manter (backend, serviço de WhatsApp, servidor do modelo) — muito mais infraestrutura para gerenciar
- SLMs locais têm desempenho sensivelmente pior interpretando português coloquial, gírias e erros de digitação
- Maior complexidade operacional para alguém que ainda não decidiu a stack

---

### Approach C: n8n (no-code) + Evolution API

**Description:** Usar n8n (automação de workflows open source, auto-hospedável) para orquestrar a lógica do bot conectada à Evolution API e a um LLM, com um painel web separado para a profissional.

**Pros:**
- Prototipagem visual rápida do fluxo conversacional do bot

**Cons:**
- n8n não é adequado para construir um painel web polido (agenda, clientes, caixa) — resultaria em dois sistemas separados para manter (n8n para o bot + app web para o painel), aumentando complexidade e dificultando a coesão do modelo de dados multi-tenant

---

## Data Engineering Context

Não aplicável — este projeto é uma aplicação transacional (CRUD + mensageria), não um pipeline de dados/ETL.

---

## Selected Approach

| Attribute | Value |
|-----------|-------|
| **Chosen** | Approach A — Next.js + Supabase + Evolution API + LLM híbrido |
| **User Confirmation** | 2026-08-04 |
| **Reasoning** | Único approach que cobre todos os requisitos confirmados (grátis, caminho de migração para pago, IA híbrida, multi-profissional por tenant, stack única) sem introduzir complexidade operacional desnecessária |

---

## Key Decisions Made

| # | Decision | Rationale | Alternative Rejected |
|---|----------|-----------|----------------------|
| 1 | SaaS multi-tenant desde o início | Usuário quer oferecer para várias profissionais, não só uso próprio | App de uso único |
| 2 | WhatsApp via Evolution API (abstração de provedor) | Permite começar grátis (Baileys) e migrar para API oficial da Meta trocando configuração, não código | Acoplar direto ao Baileys; ou começar já na API oficial (paga) |
| 3 | IA híbrida: fluxo guiado por regras + LLM só para texto livre | Reduz custo de chamadas de LLM e aumenta confiabilidade/previsibilidade do fluxo de agendamento | SLM local (mais infra, pior precisão em PT-BR); LLM puro para tudo (mais caro, menos previsível) |
| 4 | Suporte a múltiplas profissionais por tenant (salão) | Reflete a realidade de salões com mais de uma profissional, não só autônomas | Modelo 1 profissional = 1 conta |
| 5 | Um número de WhatsApp por salão (não por profissional) | Reflete como salões operam hoje; simplifica para 1 conexão Evolution API por tenant | Um número por profissional (multiplicaria conexões WhatsApp por tenant) |
| 6 | Stack 100% free-tier (Next.js + Supabase + Vercel + Gemini Flash) | Requisito explícito de custo zero para validar o MVP | Stack paga desde o início |

---

## Features Removed (YAGNI)

> O usuário confirmou querer todas as funcionalidades já listadas (agendamento, relatório de caixa, mensagens personalizadas, lembretes automáticos) no MVP. As remoções abaixo são de funcionalidades **adjacentes que não foram pedidas** mas que costumam "colar" nesse tipo de produto.

| Feature Suggested | Reason Removed | Can Add Later? |
|-------------------|----------------|----------------|
| Cobrança/assinatura do próprio SaaS (Stripe/Mercado Pago para cobrar as profissionais) | Não mencionado pelo usuário; é uma preocupação de monetização pós-validação, não do MVP funcional | Yes |
| Pagamento de serviços pelo cliente final dentro do app | Fora do problema central (falta de atendente para agendar); complexidade de integração de pagamento não se justifica ainda | Yes |
| Automação de marketing avançada (segmentação, campanhas multi-etapa) | O que foi pedido é simples: mensagem manual + 1 regra de lembrete por dias-desde-último-atendimento; um motor de campanhas é escopo muito maior | Yes |
| Multi-canal (Instagram DM, Telegram, etc.) | Usuário pediu especificamente WhatsApp | Yes |
| App mobile nativo | Usuário pediu "app web"; responsivo é suficiente para MVP | Yes |
| Fila de espera / overbooking inteligente | Não mencionado; agendamento simples por disponibilidade já resolve o problema central | Yes |
| Programa de fidelidade/pontos | Não mencionado; é uma extensão do CRM, não o core | Yes |
| Suporte multi-idioma | Público-alvo é PT-BR | No (não é prioridade previsível) |

---

## Incremental Validations

| Section | Presented | User Feedback | Adjusted? |
|---------|-----------|---------------|-----------|
| Comparação de abordagens (A/B/C) e recomendação | ✅ | Confirmou Approach A sem ajustes | No |
| Modelo de dados + fluxo do bot + fluxo do painel web | ✅ | Confirmou, mas revelou decisão pendente sobre número de WhatsApp único vs por profissional (resolvida: 1 por salão) | Yes — decisão nova incorporada (item 7 das perguntas, decisão-chave #5) |

**Minimum Validations:** 2 ✅

---

## Suggested Requirements for /define

### Problem Statement (Draft)

Profissionais de beleza (manicures, pedicures, cabeleireiras) que trabalham sem recepcionista perdem tempo e clientes gerenciando manualmente marcações de horário via WhatsApp, sem sistema de histórico de clientes, controle financeiro ou relacionamento pós-atendimento.

### Target Users (Draft)

| User | Pain Point |
|------|------------|
| Profissional/salão de beleza (dono da conta) | Gasta tempo respondendo WhatsApp manualmente para marcar horários, sem visão consolidada de agenda, clientes ou caixa |
| Cliente final (quem marca horário) | Precisa esperar resposta manual no WhatsApp para saber horários disponíveis e confirmar agendamento |

### Success Criteria (Draft)

- [ ] Cliente consegue marcar, remarcar e cancelar um horário via conversa no WhatsApp sem intervenção humana, para os casos comuns
- [ ] Profissional consegue ver e gerenciar a agenda (todas as profissionais do salão) pelo app web
- [ ] Profissional consegue ver histórico de clientes atendidos e um relatório simples de caixa por período
- [ ] Sistema envia lembrete automático configurável (ex: "X dias sem vir") e permite mensagem manual personalizada
- [ ] Custo de infraestrutura em zero (camadas gratuitas) para o volume de um MVP em validação
- [ ] Arquitetura permite trocar o provedor WhatsApp de não-oficial para oficial (Meta Cloud API) sem reescrever a lógica de negócio

### Constraints Identified

- Orçamento zero para infraestrutura na fase de MVP — priorizar camadas gratuitas
- Conexão WhatsApp não-oficial (Baileys via Evolution API) carrega risco de banimento do número — deve ser comunicado como risco aceito temporariamente
- Sem dados de amostra reais disponíveis — fluxo do bot e prompts do LLM partem de exemplos sintéticos em PT-BR
- Multi-tenant desde o início — isolamento de dados entre salões é requisito de segurança, não opcional
- Um número de WhatsApp por salão (não por profissional)

### Out of Scope (Confirmed)

- Cobrança/assinatura do próprio SaaS às profissionais
- Pagamento de serviços pelo cliente final dentro do app
- Automação de marketing avançada (campanhas multi-etapa, segmentação)
- Canais além do WhatsApp (Instagram, Telegram, etc.)
- App mobile nativo (web responsivo cobre o MVP)
- Fila de espera / overbooking inteligente
- Programa de fidelidade/pontos
- Suporte multi-idioma

---

## Session Summary

| Metric | Value |
|--------|-------|
| Questions Asked | 7 |
| Approaches Explored | 3 |
| Features Removed (YAGNI) | 8 |
| Validations Completed | 2 |
| Duration | ~1 sessão |

---

## Next Step

**Ready for:** `/define .claude/sdd/features/BRAINSTORM_WHATSAPP_SCHEDULING_CRM.md`
