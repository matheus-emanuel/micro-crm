import { getCurrentProfessional } from "@/lib/auth/currentProfessional";

export default async function AgendaPage() {
  const { supabase } = await getCurrentProfessional();

  const dayStart = new Date();
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date();
  dayEnd.setHours(23, 59, 59, 999);

  const { data: appointments } = await supabase
    .from("appointments")
    .select("id, inicio, fim, status, professionals(nome), clients(nome, telefone), services(nome)")
    .gte("inicio", dayStart.toISOString())
    .lte("inicio", dayEnd.toISOString())
    .order("inicio", { ascending: true });

  return (
    <div>
      <h1 className="mb-4 text-xl font-semibold">Agenda de hoje</h1>
      {!appointments || appointments.length === 0 ? (
        <p className="text-gray-500">Nenhum agendamento para hoje.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2">Horário</th>
              <th>Profissional</th>
              <th>Cliente</th>
              <th>Serviço</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {appointments.map((a) => {
              const professional = a.professionals as unknown as { nome: string } | null;
              const client = a.clients as unknown as { nome: string | null; telefone: string } | null;
              const service = a.services as unknown as { nome: string } | null;

              return (
                <tr key={a.id} className="border-b">
                  <td className="py-2">
                    {new Date(a.inicio).toLocaleTimeString("pt-BR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                  <td>{professional?.nome}</td>
                  <td>{client?.nome ?? client?.telefone}</td>
                  <td>{service?.nome}</td>
                  <td>{a.status}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
