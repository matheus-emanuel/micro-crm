import { getCurrentProfessional } from "@/lib/auth/currentProfessional";

export default async function ClientesPage() {
  const { supabase } = await getCurrentProfessional();

  const { data: clients } = await supabase
    .from("clients")
    .select("id, nome, telefone, criado_em, appointments(id)")
    .order("criado_em", { ascending: false });

  return (
    <div>
      <h1 className="mb-4 text-xl font-semibold">Clientes atendidos</h1>
      {!clients || clients.length === 0 ? (
        <p className="text-gray-500">Nenhum cliente cadastrado ainda.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2">Nome</th>
              <th>Telefone</th>
              <th>Cliente desde</th>
              <th>Total de agendamentos</th>
            </tr>
          </thead>
          <tbody>
            {clients.map((c) => (
              <tr key={c.id} className="border-b">
                <td className="py-2">{c.nome ?? "—"}</td>
                <td>{c.telefone}</td>
                <td>{new Date(c.criado_em).toLocaleDateString("pt-BR")}</td>
                <td>{(c.appointments as unknown[])?.length ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
