import { z } from "zod";

// Classificador de intenção via LLM — só é chamado quando a mensagem do
// cliente não corresponde a uma opção estruturada esperada pela state
// machine. Ver DESIGN_WHATSAPP_SCHEDULING_CRM.md > Decision 4.
//
// A saída do LLM NUNCA é usada diretamente: é sempre validada contra este
// schema antes de acionar qualquer transição de estado (mitigação de prompt
// injection vindo do texto do cliente).
//
// Usa Ollama local (self-hosted, grátis) via o parâmetro "format" (saída
// estruturada por JSON Schema). DECISÃO DE ESCOPO: isso só funciona porque
// há uma instância do Ollama alcançável em OLLAMA_API_URL — em produção
// (VPS) isso não existe automaticamente; ver nota no final do arquivo.
//
// LIMITAÇÃO CONHECIDA (medida, não estimada): mesmo com o modelo já
// carregado em memória, uma classificação leva ~15s no hardware testado
// (76s no cold start, quando o modelo ainda não está em memória). Isso só
// afeta texto livre fora do fluxo numerado — a maior parte da conversa
// (menus) nunca passa por aqui. Aceito conscientemente pelo usuário em
// troca de custo zero; revisitar se a demora incomodar no uso real.

export const IntentSchema = z.object({
  intent: z.enum(["marcar", "remarcar", "cancelar", "duvida", "desconhecido"]),
  confidence: z.number().min(0).max(1),
  entities: z.object({
    servico: z.string().optional(),
    data_preferida: z.string().optional(),
  }),
});

export type Intent = z.infer<typeof IntentSchema>;

const OLLAMA_API_URL = process.env.OLLAMA_API_URL ?? "http://localhost:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL ?? "gemma4:e4b";

const SYSTEM_PROMPT = `Você é um classificador de intenção para um bot de agendamento de salão de beleza em português do Brasil.
Dada a mensagem do cliente, classifique a intenção em uma das opções: marcar, remarcar, cancelar, duvida, desconhecido.
Se a mensagem mencionar um serviço (ex: manicure, pedicure, escova) ou uma data/dia preferido, extraia em "entities".
Se não tiver certeza, use "desconhecido" com confidence baixa — nunca invente uma intenção.
Responda apenas com o JSON, sem texto adicional.`;

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    intent: {
      type: "string",
      enum: ["marcar", "remarcar", "cancelar", "duvida", "desconhecido"],
    },
    confidence: { type: "number" },
    entities: {
      type: "object",
      properties: {
        servico: { type: "string" },
        data_preferida: { type: "string" },
      },
    },
  },
  required: ["intent", "confidence", "entities"],
};

export async function classifyIntent(
  text: string,
  context: unknown,
): Promise<Intent> {
  const res = await fetch(`${OLLAMA_API_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      stream: false,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        {
          role: "user",
          content: `Contexto da conversa: ${JSON.stringify(context)}\n\nMensagem do cliente: "${text}"`,
        },
      ],
      format: RESPONSE_SCHEMA,
    }),
  });

  if (!res.ok) {
    throw new Error(`Ollama request failed: ${res.status} ${await res.text()}`);
  }

  const payload = await res.json();
  const rawText = payload?.message?.content;

  if (!rawText) {
    throw new Error("Resposta do Ollama sem conteúdo utilizável");
  }

  return IntentSchema.parse(JSON.parse(rawText));
}

// NOTA DE PRODUÇÃO: OLLAMA_API_URL aponta pro Ollama rodando na máquina do
// desenvolvedor (fora do WSL2, só acessível via IP do host do Windows —
// não é "localhost" nem um endereço estável). Isso é só pra ambiente local.
// Em produção (VPS), não há Ollama disponível a menos que se suba um
// container próprio ali (exige VPS com RAM suficiente pro modelo — o
// gemma4:e4b já não coube nem localmente em RAM sobrando de ~19GB junto
// com qwen2.5:32b). Ver DESIGN_WHATSAPP_SCHEDULING_CRM.md > Decision 4 e
// BUILD_REPORT > Autonomous Decisions para o histórico dessa escolha.
