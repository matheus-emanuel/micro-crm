import { revalidatePath } from "next/cache";
import { getCurrentProfessional } from "@/lib/auth/currentProfessional";
import { evolutionApiProvider } from "@/lib/whatsapp/evolutionApiProvider";

async function createRule(formData: FormData) {
  "use server";

  const { supabase, professional } = await getCurrentProfessional();
  const dias = Number(formData.get("dias_sem_visita"));
  const template = String(formData.get("template_mensagem") ?? "");

  await supabase.from("message_rules").insert({
    tenant_id: professional.tenant_id,
    dias_sem_visita: dias,
    template_mensagem: template,
  });

  revalidatePath("/mensagens");
}

async function sendManualMessage(formData: FormData) {
  "use server";

  const { supabase, professional } = await getCurrentProfessional();
  const clientId = String(formData.get("client_id") ?? "");
  const mensagem = String(formData.get("mensagem") ?? "");

  const { data: client } = await supabase
    .from("clients")
    .select("telefone")
    .eq("id", clientId)
    .single();

  const { data: instance } = await supabase
    .from("whatsapp_instances")
    .select("evolution_instance_id")
    .eq("tenant_id", professional.tenant_id)
    .single();

  if (client && instance) {
    await evolutionApiProvider.sendText(
      instance.evolution_instance_id,
      client.telefone,
      mensagem,
    );
    await supabase.from("message_log").insert({
      tenant_id: professional.tenant_id,
      client_id: clientId,
      tipo: "manual",
      conteudo: mensagem,
      status_envio: "enviado",
    });
  }

  revalidatePath("/mensagens");
}

export default async function MensagensPage() {
  const { supabase } = await getCurrentProfessional();

  const [{ data: rules }, { data: clients }, { data: logs }] = await Promise.all([
    supabase.from("message_rules").select("id, dias_sem_visita, template_mensagem, ativo"),
    supabase.from("clients").select("id, nome, telefone").order("nome"),
    supabase
      .from("message_log")
      .select("id, tipo, conteudo, enviado_em, status_envio, clients(nome, telefone)")
      .order("enviado_em", { ascending: false })
      .limit(20),
  ]);

  return (
    <div className="flex flex-col gap-8">
      <section>
        <h1 className="mb-4 text-xl font-semibold">Regras de lembrete automático</h1>
        <ul className="mb-4 flex flex-col gap-1 text-sm">
          {(rules ?? []).map((r) => (
            <li key={r.id}>
              {r.dias_sem_visita} dias sem visita → &quot;{r.template_mensagem}&quot;
              {r.ativo ? "" : " (inativa)"}
            </li>
          ))}
        </ul>
        <form action={createRule} className="flex flex-wrap items-end gap-2">
          <input
            name="dias_sem_visita"
            type="number"
            min={1}
            placeholder="Dias sem visita"
            required
            className="rounded border px-3 py-2"
          />
          <input
            name="template_mensagem"
            placeholder="Mensagem (use {nome} para o nome do cliente)"
            required
            className="min-w-72 rounded border px-3 py-2"
          />
          <button type="submit" className="rounded bg-black px-3 py-2 text-white">
            Criar regra
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-4 text-xl font-semibold">Enviar mensagem manual</h2>
        <form action={sendManualMessage} className="flex flex-wrap items-end gap-2">
          <select name="client_id" required className="rounded border px-3 py-2">
            {(clients ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome ?? c.telefone}
              </option>
            ))}
          </select>
          <input
            name="mensagem"
            placeholder="Mensagem"
            required
            className="min-w-72 rounded border px-3 py-2"
          />
          <button type="submit" className="rounded bg-black px-3 py-2 text-white">
            Enviar
          </button>
        </form>
      </section>

      <section>
        <h2 className="mb-4 text-xl font-semibold">Histórico recente</h2>
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2">Data</th>
              <th>Cliente</th>
              <th>Tipo</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {(logs ?? []).map((l) => {
              const client = l.clients as unknown as { nome: string | null; telefone: string } | null;
              return (
                <tr key={l.id} className="border-b">
                  <td className="py-2">{new Date(l.enviado_em).toLocaleString("pt-BR")}</td>
                  <td>{client?.nome ?? client?.telefone}</td>
                  <td>{l.tipo}</td>
                  <td>{l.status_envio}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}
