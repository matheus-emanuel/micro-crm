import type { SupabaseClient } from "@supabase/supabase-js";

export interface BusinessHours {
  weekday: number; // 0 = domingo .. 6 = sábado
  opensAt: string; // "HH:MM"
  closesAt: string; // "HH:MM"
}

export interface ExistingAppointment {
  start: Date;
  end: Date;
}

export interface TimeSlot {
  start: Date;
  end: Date;
}

/**
 * Função pura: calcula os horários livres de um dia dado o expediente,
 * a duração do serviço e os agendamentos já existentes. Sem I/O — testável
 * isoladamente (ver availability.test.ts).
 */
export function computeFreeSlots(
  date: Date,
  hours: BusinessHours | undefined,
  durationMinutes: number,
  existingAppointments: ExistingAppointment[],
): TimeSlot[] {
  if (!hours) return [];

  const slots: TimeSlot[] = [];
  const dayStart = atTime(date, hours.opensAt);
  const dayEnd = atTime(date, hours.closesAt);
  const durationMs = durationMinutes * 60_000;

  for (
    let cursor = dayStart;
    cursor.getTime() + durationMs <= dayEnd.getTime();
    cursor = new Date(cursor.getTime() + durationMs)
  ) {
    const slotEnd = new Date(cursor.getTime() + durationMs);
    const overlaps = existingAppointments.some(
      (a) => cursor < a.end && slotEnd > a.start,
    );
    if (!overlaps) {
      slots.push({ start: cursor, end: slotEnd });
    }
  }

  return slots;
}

function atTime(date: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(":").map(Number);
  const result = new Date(date);
  result.setHours(h ?? 0, m ?? 0, 0, 0);
  return result;
}

/**
 * Busca horários livres de uma profissional específica (ou de todas as
 * profissionais ativas do tenant que oferecem o serviço, se `professionalId`
 * não for informado) para uma data.
 */
export async function getAvailableSlots(
  supabase: SupabaseClient,
  params: {
    tenantId: string;
    serviceId: string;
    date: Date;
    professionalId?: string;
  },
): Promise<Array<{ professionalId: string; professionalNome: string; slots: TimeSlot[] }>> {
  const { tenantId, serviceId, date, professionalId } = params;

  const { data: service, error: serviceError } = await supabase
    .from("services")
    .select("duracao_minutos")
    .eq("tenant_id", tenantId)
    .eq("id", serviceId)
    .single();

  if (serviceError || !service) {
    throw new Error(`Serviço não encontrado: ${serviceError?.message}`);
  }

  let professionalsQuery = supabase
    .from("professionals")
    .select("id, nome")
    .eq("tenant_id", tenantId)
    .eq("ativo", true);

  if (professionalId) {
    professionalsQuery = professionalsQuery.eq("id", professionalId);
  }

  const { data: professionals, error: professionalsError } =
    await professionalsQuery;

  if (professionalsError || !professionals) {
    throw new Error(
      `Erro ao buscar profissionais: ${professionalsError?.message}`,
    );
  }

  const weekday = date.getDay();
  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(date);
  dayEnd.setHours(23, 59, 59, 999);

  const results = [];

  for (const professional of professionals) {
    const { data: hoursRow } = await supabase
      .from("business_hours")
      .select("opens_at, closes_at")
      .eq("tenant_id", tenantId)
      .eq("professional_id", professional.id)
      .eq("weekday", weekday)
      .maybeSingle();

    const { data: appointments } = await supabase
      .from("appointments")
      .select("inicio, fim")
      .eq("tenant_id", tenantId)
      .eq("professional_id", professional.id)
      .in("status", ["pendente", "confirmado"])
      .gte("inicio", dayStart.toISOString())
      .lte("inicio", dayEnd.toISOString());

    const slots = computeFreeSlots(
      date,
      hoursRow
        ? { weekday, opensAt: hoursRow.opens_at, closesAt: hoursRow.closes_at }
        : undefined,
      service.duracao_minutos,
      (appointments ?? []).map((a) => ({
        start: new Date(a.inicio),
        end: new Date(a.fim),
      })),
    );

    results.push({
      professionalId: professional.id,
      professionalNome: professional.nome,
      slots,
    });
  }

  return results;
}
