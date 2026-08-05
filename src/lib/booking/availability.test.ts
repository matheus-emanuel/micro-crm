import { describe, expect, it } from "vitest";
import { computeFreeSlots } from "./availability";

describe("computeFreeSlots", () => {
  const monday = new Date("2026-08-10T00:00:00");
  const businessHours = { weekday: 1, opensAt: "09:00", closesAt: "12:00" };

  it("retorna slots vazios quando não há expediente definido", () => {
    const slots = computeFreeSlots(monday, undefined, 60, []);
    expect(slots).toEqual([]);
  });

  it("divide o expediente em slots do tamanho da duração do serviço", () => {
    const slots = computeFreeSlots(monday, businessHours, 60, []);
    expect(slots).toHaveLength(3);
    expect(slots[0]!.start.getHours()).toBe(9);
    expect(slots[2]!.start.getHours()).toBe(11);
  });

  it("remove slots que colidem com agendamentos existentes", () => {
    const existing = [
      {
        start: new Date("2026-08-10T10:00:00"),
        end: new Date("2026-08-10T11:00:00"),
      },
    ];
    const slots = computeFreeSlots(monday, businessHours, 60, existing);
    expect(slots).toHaveLength(2);
    expect(slots.some((s) => s.start.getHours() === 10)).toBe(false);
  });

  it("não retorna slot parcial que ultrapasse o horário de fechamento", () => {
    const shortHours = { weekday: 1, opensAt: "09:00", closesAt: "09:45" };
    const slots = computeFreeSlots(monday, shortHours, 60, []);
    expect(slots).toEqual([]);
  });

  it("considera sobreposição parcial como conflito", () => {
    const existing = [
      {
        start: new Date("2026-08-10T09:30:00"),
        end: new Date("2026-08-10T10:30:00"),
      },
    ];
    const slots = computeFreeSlots(monday, businessHours, 60, existing);
    // 09:00-10:00 colide (09:30-10:00 sobreposto) e 10:00-11:00 colide (10:00-10:30 sobreposto)
    expect(slots).toHaveLength(1);
    expect(slots[0]!.start.getHours()).toBe(11);
  });
});
