import type { SupabaseClient } from "@supabase/supabase-js";
import type { IncomingMessage, WhatsAppProvider } from "@/lib/whatsapp/provider";
import { getAvailableSlots } from "@/lib/booking/availability";
import { classifyIntent, type Intent } from "./llmIntent";

// Máquina de estados do bot de agendamento.
// Ver DESIGN_WHATSAPP_SCHEDULING_CRM.md > Decision 4 e > Code Patterns.
//
// Regra de ouro: resposta estruturada (botão/lista) avança direto pela state
// machine; texto livre fora do esperado cai no LLM só para classificar. O
// LLM nunca aciona uma ação sem essa classificação ser primeiro validada.

const LLM_CONFIDENCE_THRESHOLD = Number(
  process.env.LLM_CONFIDENCE_THRESHOLD ?? "0.6",
);

type BotStep =
  | "menu"
  | "escolher_servico"
  | "escolher_profissional"
  | "escolher_horario"
  | "confirmar"
  | "escolher_agendamento_para_cancelar";

interface SlotOption {
  professionalId: string;
  professionalNome: string;
  startIso: string;
  endIso: string;
}

interface ConversationContext {
  servicoId?: string;
  servicoNome?: string;
  professionalId?: string;
  professionalNome?: string;
  slotStartIso?: string;
  slotEndIso?: string;
  slotOptions?: Record<string, SlotOption>;
  appointmentsToCancel?: Record<string, { inicio: string; servicoNome: string }>;
  // Mapa "1", "2", ... -> id real da última opção enviada por texto numerado
  // (ver evolutionApiProvider.ts — botões nativos não são confiáveis via
  // Baileys). Resolvido em handleIncomingMessage antes de cair no LLM.
  pendingOptions?: Record<string, string>;
}

interface ConversationRow {
  id: string;
  current_step: BotStep;
  context_json: ConversationContext;
}

export async function handleIncomingMessage(
  supabase: SupabaseClient,
  provider: WhatsAppProvider,
  tenantId: string,
  instanceId: string,
  msg: IncomingMessage,
): Promise<void> {
  const conversation = await loadOrCreateConversation(
    supabase,
    tenantId,
    msg.fromPhone,
  );

  const resolvedButtonId =
    msg.selectedButtonId ??
    conversation.context_json.pendingOptions?.[msg.text.trim()];

  if (resolvedButtonId) {
    await advanceByButton(
      supabase,
      provider,
      tenantId,
      instanceId,
      { ...msg, selectedButtonId: resolvedButtonId },
      conversation,
    );
    return;
  }

  const intent = await safeClassify(msg.text, conversation.context_json);
  if (
    !intent ||
    intent.confidence < LLM_CONFIDENCE_THRESHOLD ||
    intent.intent === "desconhecido"
  ) {
    await resetToMenu(supabase, provider, instanceId, msg.fromPhone, conversation.id);
    return;
  }

  await routeByIntent(
    supabase,
    provider,
    tenantId,
    instanceId,
    msg,
    conversation,
    intent,
  );
}

async function safeClassify(
  text: string,
  context: ConversationContext,
): Promise<Intent | null> {
  try {
    return await classifyIntent(text, context);
  } catch {
    // Falha/timeout no LLM -> cai no fallback seguro (Decision 4 > Error Handling)
    return null;
  }
}

async function routeByIntent(
  supabase: SupabaseClient,
  provider: WhatsAppProvider,
  tenantId: string,
  instanceId: string,
  msg: IncomingMessage,
  conversation: ConversationRow,
  intent: Intent,
): Promise<void> {
  if (intent.intent === "marcar") {
    await startBookingFlow(supabase, provider, tenantId, instanceId, msg, conversation);
    return;
  }

  if (intent.intent === "cancelar" || intent.intent === "remarcar") {
    await startCancelFlow(supabase, provider, tenantId, instanceId, msg, conversation);
    return;
  }

  // "duvida" ou qualquer outro caso reconhecido sem ação automática segura
  await provider.sendText(
    instanceId,
    msg.fromPhone,
    "Posso te ajudar a marcar, remarcar ou cancelar um horário. Escolha uma opção abaixo:",
  );
  await resetToMenu(supabase, provider, instanceId, msg.fromPhone, conversation.id);
}

async function advanceByButton(
  supabase: SupabaseClient,
  provider: WhatsAppProvider,
  tenantId: string,
  instanceId: string,
  msg: IncomingMessage,
  conversation: ConversationRow,
): Promise<void> {
  const buttonId = msg.selectedButtonId!;

  switch (conversation.current_step) {
    case "menu": {
      if (buttonId === "marcar") {
        await startBookingFlow(supabase, provider, tenantId, instanceId, msg, conversation);
      } else if (buttonId === "cancelar") {
        await startCancelFlow(supabase, provider, tenantId, instanceId, msg, conversation);
      } else {
        await resetToMenu(supabase, provider, instanceId, msg.fromPhone, conversation.id);
      }
      return;
    }

    case "escolher_servico": {
      const { data: service } = await supabase
        .from("services")
        .select("id, nome")
        .eq("tenant_id", tenantId)
        .eq("id", buttonId)
        .single();

      if (!service) {
        await resetToMenu(supabase, provider, instanceId, msg.fromPhone, conversation.id);
        return;
      }

      const { data: professionals } = await supabase
        .from("professionals")
        .select("id, nome")
        .eq("tenant_id", tenantId)
        .eq("ativo", true);

      const items = [
        { id: "qualquer", label: "Qualquer profissional disponível" },
        ...(professionals ?? []).map((p) => ({ id: p.id, label: p.nome })),
      ];

      await provider.sendList(
        instanceId,
        msg.fromPhone,
        "Com quem você prefere marcar?",
        items,
      );
      await saveConversation(supabase, conversation.id, "escolher_profissional", {
        servicoId: service.id,
        servicoNome: service.nome,
        pendingOptions: optionsMap(items),
      });
      return;
    }

    case "escolher_profissional": {
      const context = conversation.context_json;
      const professionalId = buttonId === "qualquer" ? undefined : buttonId;

      const availability = await getAvailableSlots(supabase, {
        tenantId,
        serviceId: context.servicoId!,
        date: nextBusinessDate(),
        professionalId,
      });

      const slotOptions: Record<string, SlotOption> = {};
      const items: { id: string; label: string }[] = [];
      let counter = 1;

      for (const entry of availability) {
        for (const slot of entry.slots.slice(0, 3)) {
          const shortId = String(counter++);
          slotOptions[shortId] = {
            professionalId: entry.professionalId,
            professionalNome: entry.professionalNome,
            startIso: slot.start.toISOString(),
            endIso: slot.end.toISOString(),
          };
          items.push({
            id: shortId,
            label: `${entry.professionalNome} — ${formatTime(slot.start)}`,
          });
        }
      }

      if (items.length === 0) {
        await provider.sendText(
          instanceId,
          msg.fromPhone,
          "Não encontrei horários disponíveis para amanhã. Fale com o salão para outras datas.",
        );
        await resetToMenu(supabase, provider, instanceId, msg.fromPhone, conversation.id);
        return;
      }

      await provider.sendList(
        instanceId,
        msg.fromPhone,
        "Escolha um horário:",
        items,
      );
      await saveConversation(supabase, conversation.id, "escolher_horario", {
        ...context,
        slotOptions,
        pendingOptions: optionsMap(items),
      });
      return;
    }

    case "escolher_horario": {
      const context = conversation.context_json;
      const chosen = context.slotOptions?.[buttonId];

      if (!chosen) {
        await resetToMenu(supabase, provider, instanceId, msg.fromPhone, conversation.id);
        return;
      }

      const confirmItems = [
        { id: "confirmar", label: "Confirmar" },
        { id: "cancelar_fluxo", label: "Cancelar" },
      ];

      await provider.sendButtons(
        instanceId,
        msg.fromPhone,
        `Confirmar ${context.servicoNome} com ${chosen.professionalNome} às ${formatTime(new Date(chosen.startIso))}?`,
        confirmItems,
      );
      await saveConversation(supabase, conversation.id, "confirmar", {
        ...context,
        professionalId: chosen.professionalId,
        professionalNome: chosen.professionalNome,
        slotStartIso: chosen.startIso,
        slotEndIso: chosen.endIso,
        pendingOptions: optionsMap(confirmItems),
      });
      return;
    }

    case "confirmar": {
      const context = conversation.context_json;

      if (buttonId !== "confirmar") {
        await resetToMenu(supabase, provider, instanceId, msg.fromPhone, conversation.id);
        return;
      }

      const client = await findOrCreateClient(supabase, tenantId, msg.fromPhone);

      const { error } = await supabase.from("appointments").insert({
        tenant_id: tenantId,
        professional_id: context.professionalId,
        client_id: client.id,
        service_id: context.servicoId,
        inicio: context.slotStartIso,
        fim: context.slotEndIso,
        status: "confirmado",
      });

      if (error) {
        // Conflito de horário (constraint de exclusão) ou outro erro de gravação
        await provider.sendText(
          instanceId,
          msg.fromPhone,
          "Esse horário acabou de ficar indisponível. Vamos tentar de novo?",
        );
        await resetToMenu(supabase, provider, instanceId, msg.fromPhone, conversation.id);
        return;
      }

      await provider.sendText(
        instanceId,
        msg.fromPhone,
        `Agendamento confirmado: ${context.servicoNome} com ${context.professionalNome} às ${formatTime(new Date(context.slotStartIso!))}. Até lá!`,
      );
      await provider.sendText(
        instanceId,
        msg.fromPhone,
        "Se precisar de mais alguma coisa é só falar.",
      );
      await logMessage(supabase, tenantId, client.id, "confirmacao");
      await saveConversation(supabase, conversation.id, "menu", {});
      return;
    }

    case "escolher_agendamento_para_cancelar": {
      const context = conversation.context_json;
      const appointment = context.appointmentsToCancel?.[buttonId];

      if (!appointment) {
        await resetToMenu(supabase, provider, instanceId, msg.fromPhone, conversation.id);
        return;
      }

      await supabase
        .from("appointments")
        .update({ status: "cancelado" })
        .eq("tenant_id", tenantId)
        .eq("id", buttonId);

      await provider.sendText(
        instanceId,
        msg.fromPhone,
        `Agendamento de ${appointment.servicoNome} cancelado.`,
      );
      await resetToMenu(supabase, provider, instanceId, msg.fromPhone, conversation.id);
      return;
    }

    default:
      await resetToMenu(supabase, provider, instanceId, msg.fromPhone, conversation.id);
  }
}

async function startBookingFlow(
  supabase: SupabaseClient,
  provider: WhatsAppProvider,
  tenantId: string,
  instanceId: string,
  msg: IncomingMessage,
  conversation: ConversationRow,
): Promise<void> {
  const { data: services } = await supabase
    .from("services")
    .select("id, nome")
    .eq("tenant_id", tenantId)
    .eq("ativo", true);

  if (!services || services.length === 0) {
    await provider.sendText(
      instanceId,
      msg.fromPhone,
      "Este salão ainda não configurou os serviços disponíveis.",
    );
    return;
  }

  const items = services.map((s) => ({ id: s.id, label: s.nome }));

  await provider.sendList(
    instanceId,
    msg.fromPhone,
    "Qual serviço você quer marcar?",
    items,
  );
  await saveConversation(supabase, conversation.id, "escolher_servico", {
    pendingOptions: optionsMap(items),
  });
}

async function startCancelFlow(
  supabase: SupabaseClient,
  provider: WhatsAppProvider,
  tenantId: string,
  instanceId: string,
  msg: IncomingMessage,
  conversation: ConversationRow,
): Promise<void> {
  const client = await findOrCreateClient(supabase, tenantId, msg.fromPhone);

  const { data: appointments } = await supabase
    .from("appointments")
    .select("id, inicio, services(nome)")
    .eq("tenant_id", tenantId)
    .eq("client_id", client.id)
    .in("status", ["pendente", "confirmado"])
    .gte("inicio", new Date().toISOString())
    .order("inicio", { ascending: true })
    .limit(5);

  if (!appointments || appointments.length === 0) {
    await provider.sendText(
      instanceId,
      msg.fromPhone,
      "Você não tem agendamentos futuros.",
    );
    await resetToMenu(supabase, provider, instanceId, msg.fromPhone, conversation.id);
    return;
  }

  const appointmentsToCancel: Record<string, { inicio: string; servicoNome: string }> = {};
  const items = appointments.map((a) => {
    const servicoNome = (a as unknown as { services: { nome: string } }).services?.nome ?? "serviço";
    appointmentsToCancel[a.id] = { inicio: a.inicio, servicoNome };
    return { id: a.id, label: `${servicoNome} — ${formatTime(new Date(a.inicio))}` };
  });

  await provider.sendList(
    instanceId,
    msg.fromPhone,
    "Qual agendamento você quer cancelar?",
    items,
  );
  await saveConversation(
    supabase,
    conversation.id,
    "escolher_agendamento_para_cancelar",
    { appointmentsToCancel, pendingOptions: optionsMap(items) },
  );
}

const MAIN_MENU_ITEMS = [
  { id: "marcar", label: "Marcar horário" },
  { id: "cancelar", label: "Cancelar agendamento" },
];

async function sendMainMenu(
  provider: WhatsAppProvider,
  instanceId: string,
  toPhone: string,
): Promise<void> {
  await provider.sendButtons(instanceId, toPhone, "Como posso ajudar?", MAIN_MENU_ITEMS);
}

async function resetToMenu(
  supabase: SupabaseClient,
  provider: WhatsAppProvider,
  instanceId: string,
  toPhone: string,
  conversationId: string,
): Promise<void> {
  await sendMainMenu(provider, instanceId, toPhone);
  await saveConversation(supabase, conversationId, "menu", {
    pendingOptions: optionsMap(MAIN_MENU_ITEMS),
  });
}

function optionsMap(items: { id: string }[]): Record<string, string> {
  const map: Record<string, string> = {};
  items.forEach((item, i) => {
    map[String(i + 1)] = item.id;
  });
  return map;
}

async function loadOrCreateConversation(
  supabase: SupabaseClient,
  tenantId: string,
  clientPhone: string,
): Promise<ConversationRow> {
  const { data: existing } = await supabase
    .from("conversations")
    .select("id, current_step, context_json")
    .eq("tenant_id", tenantId)
    .eq("client_phone", clientPhone)
    .maybeSingle();

  if (existing) {
    return existing as ConversationRow;
  }

  const { data: created, error } = await supabase
    .from("conversations")
    .insert({ tenant_id: tenantId, client_phone: clientPhone, current_step: "menu", context_json: {} })
    .select("id, current_step, context_json")
    .single();

  if (error || !created) {
    throw new Error(`Falha ao criar conversa: ${error?.message}`);
  }

  return created as ConversationRow;
}

async function saveConversation(
  supabase: SupabaseClient,
  conversationId: string,
  step: BotStep,
  context: ConversationContext,
): Promise<void> {
  await supabase
    .from("conversations")
    .update({ current_step: step, context_json: context, updated_at: new Date().toISOString() })
    .eq("id", conversationId);
}

async function findOrCreateClient(
  supabase: SupabaseClient,
  tenantId: string,
  phone: string,
): Promise<{ id: string }> {
  const { data: existing } = await supabase
    .from("clients")
    .select("id")
    .eq("tenant_id", tenantId)
    .eq("telefone", phone)
    .maybeSingle();

  if (existing) return existing;

  const { data: created, error } = await supabase
    .from("clients")
    .insert({ tenant_id: tenantId, telefone: phone })
    .select("id")
    .single();

  if (error || !created) {
    throw new Error(`Falha ao criar cliente: ${error?.message}`);
  }

  return created;
}

async function logMessage(
  supabase: SupabaseClient,
  tenantId: string,
  clientId: string,
  tipo: "lembrete" | "manual" | "confirmacao",
): Promise<void> {
  await supabase.from("message_log").insert({
    tenant_id: tenantId,
    client_id: clientId,
    tipo,
    conteudo: "Mensagem enviada via bot",
    status_envio: "enviado",
  });
}

function nextBusinessDate(): Date {
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow;
}

function formatTime(date: Date): string {
  return date.toLocaleString("pt-BR", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}
