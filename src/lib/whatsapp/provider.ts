// Interface de provedor de WhatsApp.
// Ver DESIGN_WHATSAPP_SCHEDULING_CRM.md > Decision 1.
//
// Toda a lógica de negócio (bot engine, rotas de API) depende apenas desta
// interface, nunca de um provedor concreto. Trocar de Baileys (via Evolution
// API) para a API oficial da Meta no futuro significa implementar um novo
// WhatsAppProvider e trocar a injeção de dependência — zero mudança aqui.

export interface WhatsAppButton {
  id: string;
  label: string;
}

export interface IncomingMessage {
  instanceId: string;
  // E.164 quando o contato é endereçável por número de telefone; caso o
  // WhatsApp use LID (Linked ID), vem como o JID original ("<id>@lid") —
  // ver normalizeContactId() em evolutionApiProvider.ts
  fromPhone: string;
  text: string;
  selectedButtonId?: string;
  messageId: string; // usado para deduplicação de webhooks
}

export interface WhatsAppProvider {
  sendText(instanceId: string, to: string, text: string): Promise<void>;
  sendButtons(
    instanceId: string,
    to: string,
    text: string,
    buttons: WhatsAppButton[],
  ): Promise<void>;
  sendList(
    instanceId: string,
    to: string,
    text: string,
    items: WhatsAppButton[],
  ): Promise<void>;
  /** Retorna null se o payload não for uma mensagem reconhecível (ex: evento de status). */
  normalizeIncomingWebhook(payload: unknown): IncomingMessage | null;
}
