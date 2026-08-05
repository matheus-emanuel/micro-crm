import { getCurrentProfessional } from "@/lib/auth/currentProfessional";

export default async function CaixaPage() {
  const { supabase } = await getCurrentProfessional();

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

  const { data: appointments } = await supabase
    .from("appointments")
    .select("id, fim, services(nome, preco)")
    .eq("status", "concluido")
    .gte("fim", monthStart.toISOString())
    .order("fim", { ascending: false });

  const rows = (appointments ?? []).map((a) => ({
    id: a.id,
    fim: a.fim,
    servico: (a.services as unknown as { nome: string; preco: number } | null)?.nome ?? "—",
    preco: (a.services as unknown as { nome: string; preco: number } | null)?.preco ?? 0,
  }));

  const total = rows.reduce((sum, r) => sum + Number(r.preco), 0);

  return (
    <div>
      <h1 className="mb-4 text-xl font-semibold">Caixa do mês</h1>
      <p className="mb-4 text-lg font-medium">
        Total: {total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}
      </p>
      {rows.length === 0 ? (
        <p className="text-gray-500">Nenhum atendimento concluído neste mês.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-2">Data</th>
              <th>Serviço</th>
              <th>Valor</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-b">
                <td className="py-2">{new Date(r.fim).toLocaleDateString("pt-BR")}</td>
                <td>{r.servico}</td>
                <td>
                  {Number(r.preco).toLocaleString("pt-BR", {
                    style: "currency",
                    currency: "BRL",
                  })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
