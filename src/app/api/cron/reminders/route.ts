import { NextResponse, type NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/server";
import { evolutionApiProvider } from "@/lib/whatsapp/evolutionApiProvider";

// Chamado diariamente pelo pg_cron (ver supabase/migrations/0003_pg_cron_reminders.sql).
// Para cada regra de lembrete ativa, envia mensagem aos clientes cujo último
// atendimento concluído bateu exatamente o número de dias configurado —
// evita reenviar o mesmo lembrete em execuções seguintes.
//
// LIMITAÇÃO CONHECIDA (decisão autônoma de Build): se o cron não rodar num
// dia específico (ex: manutenção), o lembrete daquele dia é perdido em vez
// de disparado depois — aceitável para o MVP, revisar se virar problema real.

export async function POST(request: NextRequest) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = createServiceRoleClient();
  let sent = 0;
  let failed = 0;

  const { data: rules } = await supabase
    .from("message_rules")
    .select("id, tenant_id, dias_sem_visita, template_mensagem")
    .eq("ativo", true);

  for (const rule of rules ?? []) {
    const { data: instance } = await supabase
      .from("whatsapp_instances")
      .select("evolution_instance_id")
      .eq("tenant_id", rule.tenant_id)
      .single();

    if (!instance) continue;

    const targetDate = new Date();
    targetDate.setDate(targetDate.getDate() - rule.dias_sem_visita);
    const dayStart = new Date(targetDate);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(targetDate);
    dayEnd.setHours(23, 59, 59, 999);

    const { data: candidates } = await supabase
      .from("appointments")
      .select("client_id, clients(telefone, nome)")
      .eq("tenant_id", rule.tenant_id)
      .eq("status", "concluido")
      .gte("fim", dayStart.toISOString())
      .lte("fim", dayEnd.toISOString());

    for (const candidate of candidates ?? []) {
      const client = (candidate as unknown as { clients: { telefone: string; nome: string | null } }).clients;
      if (!client?.telefone) continue;

      const mensagem = rule.template_mensagem.replace(
        "{nome}",
        client.nome ?? "",
      );

      try {
        await evolutionApiProvider.sendText(
          instance.evolution_instance_id,
          client.telefone,
          mensagem,
        );
        await supabase.from("message_log").insert({
          tenant_id: rule.tenant_id,
          client_id: candidate.client_id,
          tipo: "lembrete",
          conteudo: mensagem,
          status_envio: "enviado",
        });
        sent++;
      } catch {
        await supabase.from("message_log").insert({
          tenant_id: rule.tenant_id,
          client_id: candidate.client_id,
          tipo: "lembrete",
          conteudo: mensagem,
          status_envio: "falhou",
        });
        failed++;
      }
    }
  }

  return NextResponse.json({ ok: true, sent, failed });
}
