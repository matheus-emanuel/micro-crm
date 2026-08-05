import { describe, expect, it, vi } from "vitest";
import { handleIncomingMessage } from "./stateMachine";
import type { WhatsAppProvider } from "@/lib/whatsapp/provider";

vi.mock("./llmIntent", () => ({
  classifyIntent: vi.fn(),
}));

import { classifyIntent } from "./llmIntent";

function makeChain(result: { data: unknown; error: unknown }) {
  const chain: Record<string, unknown> = {};
  const self = () => chain;
  chain.select = self;
  chain.eq = self;
  chain.in = self;
  chain.gte = self;
  chain.lte = self;
  chain.order = self;
  chain.limit = self;
  chain.insert = self;
  chain.update = self;
  chain.single = () => Promise.resolve(result);
  chain.maybeSingle = () => Promise.resolve(result);
  chain.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(result).then(resolve);
  return chain;
}

function createFakeSupabase(responses: Record<string, { data: unknown; error: unknown }>) {
  const calls: Array<{ table: string }> = [];
  return {
    from(table: string) {
      calls.push({ table });
      return makeChain(responses[table] ?? { data: null, error: null });
    },
    _calls: calls,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

function createFakeProvider() {
  return {
    sendText: vi.fn().mockResolvedValue(undefined),
    sendButtons: vi.fn().mockResolvedValue(undefined),
    sendList: vi.fn().mockResolvedValue(undefined),
    normalizeIncomingWebhook: vi.fn(),
  } satisfies WhatsAppProvider;
}

const baseMsg = {
  instanceId: "inst-1",
  fromPhone: "+5511999999999",
  text: "",
  messageId: "msg-1",
};

describe("handleIncomingMessage", () => {
  it("botão 'marcar' no menu envia a lista de serviços e avança o estado", async () => {
    const supabase = createFakeSupabase({
      conversations: {
        data: { id: "conv-1", current_step: "menu", context_json: {} },
        error: null,
      },
      services: {
        data: [{ id: "svc-1", nome: "Manicure" }],
        error: null,
      },
    });
    const provider = createFakeProvider();

    await handleIncomingMessage(supabase, provider, "tenant-1", "inst-1", {
      ...baseMsg,
      selectedButtonId: "marcar",
    });

    expect(provider.sendList).toHaveBeenCalledWith(
      "inst-1",
      "+5511999999999",
      expect.any(String),
      [{ id: "svc-1", label: "Manicure" }],
    );
  });

  it("'cancelar_fluxo' na etapa de confirmação volta ao menu sem criar agendamento", async () => {
    const supabase = createFakeSupabase({
      conversations: {
        data: {
          id: "conv-1",
          current_step: "confirmar",
          context_json: { servicoNome: "Manicure", professionalNome: "Ana" },
        },
        error: null,
      },
    });
    const provider = createFakeProvider();

    await handleIncomingMessage(supabase, provider, "tenant-1", "inst-1", {
      ...baseMsg,
      selectedButtonId: "cancelar_fluxo",
    });

    expect(provider.sendButtons).toHaveBeenCalled();
    const insertCalls = supabase._calls.filter(
      (c: { table: string }) => c.table === "appointments",
    );
    expect(insertCalls).toHaveLength(0);
  });

  it("texto livre com baixa confiança do LLM cai no menu principal", async () => {
    vi.mocked(classifyIntent).mockResolvedValueOnce({
      intent: "marcar",
      confidence: 0.2,
      entities: {},
    });

    const supabase = createFakeSupabase({
      conversations: {
        data: { id: "conv-1", current_step: "menu", context_json: {} },
        error: null,
      },
    });
    const provider = createFakeProvider();

    await handleIncomingMessage(supabase, provider, "tenant-1", "inst-1", {
      ...baseMsg,
      text: "sei lá, queria marcar algo talvez",
    });

    expect(provider.sendButtons).toHaveBeenCalledWith(
      "inst-1",
      "+5511999999999",
      "Como posso ajudar?",
      expect.any(Array),
    );
  });
});
