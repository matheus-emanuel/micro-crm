import type {
  IncomingMessage,
  WhatsAppButton,
  WhatsAppProvider,
} from "./provider";

// Implementação concreta via Evolution API (self-hosted, Baileys no MVP).
// Ver DESIGN_WHATSAPP_SCHEDULING_CRM.md > Decision 1.
//
// NOTA: os endpoints/payloads abaixo seguem o formato da Evolution API v2.
// Confirme contra a versão realmente implantada na VPS antes de ir para
// produção — a Evolution API evolui rápido e alguns campos podem variar
// entre versões (ver docs oficiais do projeto).

const EVOLUTION_API_URL = process.env.EVOLUTION_API_URL!;
const EVOLUTION_API_KEY = process.env.EVOLUTION_API_KEY!;

async function evolutionFetch(path: string, body: unknown) {
  const res = await fetch(`${EVOLUTION_API_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: EVOLUTION_API_KEY,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(
      `Evolution API request failed: ${res.status} ${await res.text()}`,
    );
  }
}

export const evolutionApiProvider: WhatsAppProvider = {
  async sendText(instanceId, to, text) {
    await evolutionFetch(`/message/sendText/${instanceId}`, {
      number: to,
      text,
    });
  },

  // Botões/listas nativos ("nativeFlowMessage") enviados via Baileys chegam
  // a ser aceitos pela API (SERVER_ACK), mas o WhatsApp os descarta em
  // silêncio quando o remetente não é uma conta Business API aprovada —
  // confirmado empiricamente (mensagem nunca chega no aparelho do cliente,
  // mesmo com status de entrega "ok" na Evolution API). Por isso essa
  // implementação usa texto simples numerado em vez de botões/listas
  // nativos — sempre entrega, em qualquer conta. A interpretação da
  // resposta numérica do cliente como "clique" acontece em stateMachine.ts.
  async sendButtons(instanceId, to, text, buttons: WhatsAppButton[]) {
    await evolutionFetch(`/message/sendText/${instanceId}`, {
      number: to,
      text: formatNumberedMenu(text, buttons),
    });
  },

  async sendList(instanceId, to, text, items: WhatsAppButton[]) {
    await evolutionFetch(`/message/sendText/${instanceId}`, {
      number: to,
      text: formatNumberedMenu(text, items),
    });
  },

  normalizeIncomingWebhook(payload: unknown): IncomingMessage | null {
    const evt = payload as EvolutionWebhookPayload;

    if (evt?.event !== "messages.upsert" || evt.data?.key?.fromMe) {
      return null;
    }

    const remoteJid = evt.data?.key?.remoteJid;
    const messageId = evt.data?.key?.id;
    if (!remoteJid || !messageId) {
      return null;
    }

    const fromPhone = normalizeContactId(remoteJid);
    const message = evt.data?.message;

    const buttonId =
      message?.buttonsResponseMessage?.selectedButtonId ??
      message?.listResponseMessage?.singleSelectReply?.selectedRowId;

    const text =
      message?.conversation ??
      message?.extendedTextMessage?.text ??
      message?.buttonsResponseMessage?.selectedDisplayText ??
      message?.listResponseMessage?.title ??
      "";

    return {
      instanceId: evt.instance,
      fromPhone,
      text,
      selectedButtonId: buttonId,
      messageId,
    };
  },
};

// O WhatsApp às vezes endereça a conversa por LID (Linked ID, um
// identificador opaco) em vez do número de telefone real — remoteJid vem
// como "<id>@lid" nesses casos, não "<telefone>@s.whatsapp.net". O util
// createJid() da própria Evolution API usa o valor como está quando já
// contém um sufixo de domínio (@lid/@s.whatsapp.net/@g.us/@broadcast), e só
// reconstrói a partir de dígitos crus caso contrário — por isso preservamos
// o JID original em vez de extrair "dígitos" que podem não ser um telefone
// de verdade. Só normalizamos para E.164 quando o JID é comprovadamente
// baseado em número de telefone.
function formatNumberedMenu(text: string, options: WhatsAppButton[]): string {
  const numbered = options
    .map((opt, i) => `${i + 1}. ${opt.label}`)
    .join("\n");
  return `${text}\n\n${numbered}\n\nResponda com o número da opção.`;
}

function normalizeContactId(remoteJid: string): string {
  if (remoteJid.endsWith("@s.whatsapp.net")) {
    const digits = remoteJid.split("@")[0]!.replace(/\D/g, "");
    return `+${digits}`;
  }
  return remoteJid;
}

interface EvolutionWebhookPayload {
  event: string;
  instance: string;
  data?: {
    key?: { remoteJid?: string; fromMe?: boolean; id?: string };
    message?: {
      conversation?: string;
      extendedTextMessage?: { text?: string };
      buttonsResponseMessage?: {
        selectedButtonId?: string;
        selectedDisplayText?: string;
      };
      listResponseMessage?: {
        singleSelectReply?: { selectedRowId?: string };
        title?: string;
      };
    };
  };
}
