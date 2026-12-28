/**
 * นับลูกดิ้นหลังอาหาร 3 มื้อ
 *
 * จุดที่พลาดแล้วอันตราย: ตัวเลขที่ดูผ่านเกณฑ์ทั้งที่ไม่ผ่าน
 * และมื้อที่ไม่ได้นับกลายเป็น 0 ซึ่งอ่านได้ว่าลูกไม่ดิ้น
 */
import { describe, expect, it } from "vitest";
import {
  MEAL_MIN_COUNT,
  buildMealDays,
  countInWindow,
  emptyDay,
  isBelowMin,
  isWindowOver,
  kickCardStatus,
  latestAttempt,
  remainingMs,
  windowEnd,
  type MealSessionRow,
} from "@/lib/kick-meal";

const ev = (...times: string[]) => JSON.stringify(times.map((t) => ({ at: t })));

const row = (p: Partial<MealSessionRow> & { startedAt: string }): MealSessionRow => ({
  id: crypto.randomUUID(),
  endedAt: p.startedAt,
  events: "[]",
  meal: "breakfast",
  mealDay: null,
  ...p,
});

describe("ชั่วโมงเดียวต่อรอบ", () => {
  const start = "2026-12-28T08:00:00";

  it("นับเฉพาะครั้งที่อยู่ในชั่วโมง — แตะหลังหมดเวลาไม่นับ", () => {
    const events = [
      { at: "2026-12-28T08:05:00" },
      { at: "2026-12-28T08:59:59" },
      { at: "2026-12-28T09:00:00" }, // ครบชั่วโมงพอดี = นอกรอบแล้ว
      { at: "2026-12-28T09:30:00" },
    ];
    expect(countInWindow(start, events)).toBe(2);
  });

  it("หมดเวลาที่ 60 นาทีพอดี", () => {
    const t0 = new Date(start).getTime();
    expect(isWindowOver(start, t0 + 59 * 60_000)).toBe(false);
    expect(isWindowOver(start, t0 + 60 * 60_000)).toBe(true);
    expect(remainingMs(start, t0 + 18 * 60_000)).toBe(42 * 60_000);
    expect(remainingMs(start, t0 + 90 * 60_000)).toBe(0);
  });

  it("เวลาจบอยู่ในรูปแบบเดียวกับเวลาเริ่ม ข้ามวันได้", () => {
    expect(windowEnd(start)).toBe("2026-12-28T09:00:00");
    expect(windowEnd("2026-12-31T23:30:00")).toBe("2027-01-01T00:30:00");
  });

  it(`ต่ำกว่า ${MEAL_MIN_COUNT} คือต่ำกว่าเกณฑ์ เท่ากับเกณฑ์ไม่ใช่`, () => {
    expect(isBelowMin(MEAL_MIN_COUNT - 1)).toBe(true);
    expect(isBelowMin(MEAL_MIN_COUNT)).toBe(false);
  });
});

describe("buildMealDays()", () => {
  it("มื้อที่ไม่ได้นับต้องว่าง ไม่ใช่ 0 ครั้ง", () => {
    const [day] = buildMealDays([
      row({ startedAt: "2026-12-28T08:00:00", events: ev("2026-12-28T08:10:00") }),
    ]);
    const lunch = day.slots.find((s) => s.meal === "lunch")!;
    expect(lunch.attempts).toEqual([]);
    expect(latestAttempt(lunch)).toBeNull();
  });

  it("ทั้งวันยังไม่ได้นับ ยอดรวมเป็น null ไม่ใช่ 0", () => {
    expect(emptyDay("2026-12-28").total).toBeNull();
  });

  it("รวมยอดทั้งวันจากทุกมื้อ และเรียงวันใหม่ไปเก่า", () => {
    const days = buildMealDays([
      row({ startedAt: "2026-12-27T08:00:00", events: ev("2026-12-27T08:10:00") }),
      row({
        startedAt: "2026-12-28T08:00:00",
        events: ev("2026-12-28T08:10:00", "2026-12-28T08:20:00", "2026-12-28T08:30:00"),
      }),
      row({
        meal: "dinner",
        startedAt: "2026-12-28T19:00:00",
        events: ev("2026-12-28T19:10:00", "2026-12-28T19:20:00", "2026-12-28T19:30:00", "2026-12-28T19:40:00"),
      }),
    ]);
    expect(days.map((d) => d.day)).toEqual(["2026-12-28", "2026-12-27"]);
    expect(days[0].total).toBe(7);
  });

  /**
   * นับต่ออีก 1 ชั่วโมงแล้วได้ถึงเกณฑ์ — มื้อนั้นต้องไม่ถูกชี้ว่าต่ำอีก
   * แต่ถ้ารอบที่สองยังต่ำ ต้องชี้ — ตัดสินจากรอบล่าสุด ไม่ว่าจะส่งมาลำดับไหน
   */
  it("ตัดสินจากรอบล่าสุดของมื้อ ไม่ขึ้นกับลำดับที่ส่งมา", () => {
    const first = row({ startedAt: "2026-12-28T19:00:00", events: ev("2026-12-28T19:10:00") });
    const second = row({
      startedAt: "2026-12-28T20:00:00",
      events: ev("2026-12-28T20:10:00", "2026-12-28T20:20:00", "2026-12-28T20:30:00"),
    });
    for (const order of [[first, second], [second, first]]) {
      const [day] = buildMealDays(order.map((r) => ({ ...r, meal: "dinner" })));
      const dinner = day.slots.find((s) => s.meal === "dinner")!;
      expect(dinner.attempts).toHaveLength(2);
      expect(latestAttempt(dinner)?.count).toBe(3);
      expect(day.anyLow).toBe(false);
      // ยอดรวมต้องตรงกับตัวเลขในแถว (3) ไม่ใช่รวมชั่วโมงแรกที่ถูกแทนไปแล้ว (1 + 3)
      expect(day.total).toBe(3);
    }
  });

  /**
   * มื้อเย็นดึก + นับต่ออีกชั่วโมง ข้ามเที่ยงคืนได้จริง — ชั่วโมงที่สองยังเป็นมื้อเย็นของเมื่อวาน
   * ไม่ใช่มื้อเย็นของวันใหม่ (e2e เจอตอนรันเวลา 23:14)
   */
  it("ชั่วโมงที่นับต่อข้ามเที่ยงคืน ยังอยู่ในวันของมื้อนั้น", () => {
    const days = buildMealDays([
      row({ meal: "dinner", mealDay: "2026-12-28", startedAt: "2026-12-28T23:14:00", events: ev("2026-12-28T23:20:00") }),
      row({
        meal: "dinner",
        mealDay: "2026-12-28",
        startedAt: "2026-12-29T00:15:00",
        events: ev("2026-12-29T00:20:00", "2026-12-29T00:30:00", "2026-12-29T00:40:00"),
      }),
    ]);
    expect(days.map((d) => d.day)).toEqual(["2026-12-28"]);
    const dinner = days[0].slots.find((s) => s.meal === "dinner")!;
    expect(dinner.attempts).toHaveLength(2);
    expect(latestAttempt(dinner)?.count).toBe(3);
  });

  it("รอบล่าสุดต่ำกว่าเกณฑ์ = ชี้ว่ามีมื้อต่ำ", () => {
    const [day] = buildMealDays([
      row({ startedAt: "2026-12-28T08:00:00", events: ev("2026-12-28T08:10:00", "2026-12-28T08:20:00") }),
    ]);
    expect(day.anyLow).toBe(true);
  });

  /** รอบที่ยังนับอยู่ยังไม่จบชั่วโมง จะเรียกว่าต่ำไม่ได้ */
  it("รอบที่ยังนับอยู่ไม่ถูกชี้ว่าต่ำ", () => {
    const [day] = buildMealDays([
      row({ startedAt: "2026-12-28T08:00:00", endedAt: null, events: ev("2026-12-28T08:10:00") }),
    ]);
    expect(day.anyLow).toBe(false);
  });

  it("ข้ามรอบที่ไม่มีมื้อ (ข้อมูลเสีย) แทนที่จะพังทั้งหน้า", () => {
    expect(buildMealDays([row({ startedAt: "2026-12-28T08:00:00", meal: null })])).toEqual([]);
  });
});

describe("ความแรงของมื้อ", () => {
  it("ส่งต่อถึงรอบ — แถวเก่าที่ไม่มีค่าเป็น null ไม่ใช่ 0", () => {
    const [d] = buildMealDays([
      row({ startedAt: "2026-12-28T08:00:00", strength: 4 }),
      row({ startedAt: "2026-12-28T12:30:00", meal: "lunch" }),
    ]);
    expect(latestAttempt(d.slots[0])?.strength).toBe(4);
    expect(latestAttempt(d.slots[1])?.strength).toBeNull();
  });
});

describe("ป้ายบนการ์ดหน้าแรก", () => {
  const day = (rows: MealSessionRow[]) => buildMealDays(rows)[0];

  it("วิธีหลังอาหาร: นับเฉพาะมื้อที่จบชั่วโมงแล้ว", () => {
    const d = day([
      row({ startedAt: "2026-12-28T08:00:00" }),
      row({ startedAt: "2026-12-28T12:30:00", meal: "lunch", endedAt: null }),
    ]);
    expect(kickCardStatus({ active: false, meal: d, tenCountedToday: false })).toBe("นับแล้ว 1/3 มื้อ");
    expect(kickCardStatus({ active: false, meal: emptyDay("2026-12-28"), tenCountedToday: false })).toBe(
      "วันนี้ยังไม่ได้นับ",
    );
  });

  it("กำลังนับมาก่อนทุกอย่าง", () => {
    expect(kickCardStatus({ active: true, meal: null, tenCountedToday: true })).toBe("กำลังนับอยู่");
  });

  // เดิมการ์ดขึ้น "วันนี้ยังไม่ได้นับ" เสมอแม้เพิ่งนับเสร็จ
  it("วิธีนับครบ 10: นับวันนี้แล้วต้องไม่บอกว่ายังไม่ได้นับ", () => {
    expect(kickCardStatus({ active: false, meal: null, tenCountedToday: true })).toBe("วันนี้นับแล้ว");
    expect(kickCardStatus({ active: false, meal: null, tenCountedToday: false })).toBe("วันนี้ยังไม่ได้นับ");
  });

  it("ไม่มีคำปลอบใจบนป้าย", () => {
    const d = day([
      row({ startedAt: "2026-12-28T08:00:00" }),
      row({ startedAt: "2026-12-28T12:30:00", meal: "lunch" }),
      row({ startedAt: "2026-12-28T19:00:00", meal: "dinner" }),
    ]);
    const text = kickCardStatus({ active: false, meal: d, tenCountedToday: false });
    expect(text).toBe("นับแล้ว 3/3 มื้อ");
    for (const w of ["ปกติ", "ปลอดภัย", "ครบแล้ว", "เรียบร้อย"]) expect(text).not.toContain(w);
  });
});
