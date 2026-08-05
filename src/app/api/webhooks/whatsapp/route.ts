import { NextResponse, type NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { evolutionApiProvider } from "@/lib/whatsapp/evolutionApiProvider";
import { handleIncomingMessage } from "@/lib/bot/stateMachine";

// Recebe eventos da Evolution API. Registre esta URL no painel da Evolution
// API com o secret como query param: /api/webhooks/whatsapp?secret=XXX
// (ver DESIGN_WHATSAPP_SCHEDULING_CRM.md > Security Considerations).

export async function POST(request: NextRequest) {
  const secret = request.nextUrl.searchParams.get("secret");
  if (!secret || secret !== process.env.EVOLUTION_WEBHOOK_SECRET) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const payload = await request.json();
  const supabase = createServiceRoleClient();

  const incoming = evolutionApiProvider.normalizeIncomingWebhook(payload);
  if (!incoming) {
    return NextResponse.json({ ok: true, skipped: true });
  }

  const { error: dedupeError } = await supabase
    .from("processed_messages")
    .insert({ message_id: incoming.messageId });

  if (dedupeError) {
    // violação de PK = mensagem já processada (reenvio da Evolution API)
    return NextResponse.json({ ok: true, duplicate: true });
  }

  const { data: instance } = await supabase
    .from("whatsapp_instances")
    .select("tenant_id")
    .eq("evolution_instance_id", incoming.instanceId)
    .single();

  if (!instance) {
    return NextResponse.json({ error: "unknown instance" }, { status: 404 });
  }

  await handleIncomingMessage(
    supabase,
    evolutionApiProvider,
    instance.tenant_id,
    incoming.instanceId,
    incoming,
  );

  return NextResponse.json({ ok: true });
}
