/**
 * นับลูกดิ้นแบบหลังอาหาร 3 มื้อ
 *
 * วิธีของ Sadovsky & Polishuk ที่โรงพยาบาลไทยสอนคู่กับนับครบ 10 ครั้ง
 * ต่างกันที่ **ล็อกเวลา ไม่ล็อกจำนวน** — มื้อละ 1 ชั่วโมง นับได้เท่าไหร่ก็เท่านั้น
 * วันหนึ่งจึงมีได้ 3 รอบ (เช้า กลางวัน เย็น)
 *
 * ⚠️ ข้อห้ามเดียวกับ src/lib/kicks.ts: คืนข้อเท็จจริงเท่านั้น ห้ามมีฟังก์ชันไหน
 *    บอกว่าปกติหรือปลอดภัย การตีความเป็นหน้าที่ของแพทย์
 *
 * ⚠️ เกณฑ์ (MEAL_MIN_COUNT) ยังรอแพทย์ตรวจ เหมือนเนื้อหาการแพทย์ชุดอื่นของแอป
 *    ไม่ใช้เกณฑ์รวมต่อวัน — แหล่งที่มีอยู่ขัดกันเอง จึงแสดงยอดรวมเฉยๆ ไม่ตัดสิน
 */
import { localIso, parseEvents, type KickEvent } from "@/lib/kicks";

export const MEALS = ["breakfast", "lunch", "dinner"] as const;
export type Meal = (typeof MEALS)[number];

export const MEAL_LABEL: Record<Meal, string> = {
  breakfast: "เช้า",
  lunch: "กลางวัน",
  dinner: "เย็น",
};

/** นับมื้อละเท่านี้ — ครบแล้วหยุดเอง */
export const MEAL_WINDOW_MIN = 60;

/**
 * ต่ำกว่านี้ภายใน 1 ชั่วโมง = ให้ติดต่อโรงพยาบาล
 *
 * Sadovsky & Polishuk: หลังอาหาร 1 ชั่วโมงควรรู้สึกได้อย่างน้อย 3 ครั้ง
 * (ตามที่วารสารพยาบาลศาสตร์ไทยสรุปไว้ และตรงกับที่โรงพยาบาลไทยสอน)
 */
export const MEAL_MIN_COUNT = 3;

const WINDOW_MS = MEAL_WINDOW_MIN * 60_000;

/** เวลาสิ้นสุดของรอบ เป็นเวลาท้องถิ่นรูปแบบเดียวกับ startedAt */
export function windowEnd(startedAt: string): string {
  return localIso(new Date(new Date(startedAt).getTime() + WINDOW_MS));
}

/**
 * นับเฉพาะครั้งที่อยู่ในชั่วโมงนั้น
 *
 * แตะหลังหมดเวลาไม่นับ — ไม่งั้นคนที่เปิดจอทิ้งไว้แล้วมาแตะตอนชั่วโมงครึ่ง
 * จะได้ตัวเลขที่ดูผ่านเกณฑ์ ทั้งที่ในชั่วโมงจริงลูกดิ้นไม่ถึง
 */
export function countInWindow(startedAt: string, events: readonly KickEvent[]): number {
  const start = new Date(startedAt).getTime();
  return events.filter((e) => {
    const t = new Date(e.at).getTime();
    return t >= start && t < start + WINDOW_MS;
  }).length;
}

export const isWindowOver = (startedAt: string, nowMs: number) =>
  nowMs - new Date(startedAt).getTime() >= WINDOW_MS;

export const remainingMs = (startedAt: string, nowMs: number) =>
  Math.max(0, WINDOW_MS - (nowMs - new Date(startedAt).getTime()));

export const isBelowMin = (count: number) => count < MEAL_MIN_COUNT;

export type MealSessionRow = {
  id: string;
  startedAt: string;
  endedAt: string | null;
  events: string;
  meal: string | null;
  /**
   * วันของมื้อ (YYYY-MM-DD) — null สำหรับแถวที่ไม่มี ใช้วันของเวลาเริ่มแทน
   * แยกจาก startedAt เพราะชั่วโมงที่นับต่อของมื้อเย็นดึกข้ามเที่ยงคืนได้
   */
  mealDay: string | null;
  /** 1–5 ไม่บังคับ — แถวเก่าก่อนมีให้เลือกเป็น null */
  strength?: number | null;
};

export type MealAttempt = {
  id: string;
  startedAt: string;
  count: number;
  open: boolean;
  strength: number | null;
};

export type MealSlot = {
  meal: Meal;
  /**
   * รอบของมื้อนี้ เก่าไปใหม่ — มีได้มากกว่าหนึ่งเมื่อกด "นับต่ออีก 1 ชั่วโมง"
   * ว่างเปล่า = ยังไม่ได้นับ ซึ่ง**ไม่ใช่ 0 ครั้ง** (0 แปลว่าลูกไม่ดิ้น)
   */
  attempts: MealAttempt[];
};

export type MealDay = {
  day: string; // YYYY-MM-DD
  slots: MealSlot[];
  /** รวมรอบล่าสุดของแต่ละมื้อ — null เมื่อทั้งวันยังไม่ได้นับเลย */
  total: number | null;
  /** มีมื้อไหนที่รอบล่าสุดได้ต่ำกว่าเกณฑ์ */
  anyLow: boolean;
};

const isMeal = (v: string | null): v is Meal => (MEALS as readonly string[]).includes(v ?? "");

/** รอบล่าสุดของมื้อ — คือตัวที่ใช้แสดงและใช้ตัดสินว่าต่ำกว่าเกณฑ์ไหม */
export const latestAttempt = (slot: MealSlot) => slot.attempts[slot.attempts.length - 1] ?? null;

/** จัดรอบเป็นรายวัน ใหม่ไปเก่า — วันของมื้อ ซึ่งเป็นเวลาท้องถิ่นของแม่ */
export function buildMealDays(rows: readonly MealSessionRow[]): MealDay[] {
  const byDay = new Map<string, Map<Meal, MealAttempt[]>>();
  for (const r of rows) {
    if (!isMeal(r.meal)) continue;
    const day = r.mealDay ?? r.startedAt.slice(0, 10);
    const meals = byDay.get(day) ?? new Map<Meal, MealAttempt[]>();
    const list = meals.get(r.meal) ?? [];
    list.push({
      id: r.id,
      startedAt: r.startedAt,
      count: countInWindow(r.startedAt, parseEvents(r.events)),
      open: r.endedAt == null,
      strength: r.strength ?? null,
    });
    meals.set(r.meal, list);
    byDay.set(day, meals);
  }

  return [...byDay.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .map(([day, meals]) => {
      const slots = MEALS.map((meal) => ({
        meal,
        attempts: (meals.get(meal) ?? []).sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1)),
      }));
      // รวมจากรอบล่าสุดของแต่ละมื้อ = ตัวเลขที่เห็นในแถว ไม่งั้นยอดรวมจะไม่ตรงกับที่ตาเห็น
      // (มื้อที่นับต่ออีกชั่วโมง ชั่วโมงแรกยังอยู่ในฐานข้อมูล แต่ไม่ใช่ตัวเลขของมื้อนั้นแล้ว)
      const shown = slots.map(latestAttempt).filter((a): a is MealAttempt => a != null);
      return {
        day,
        slots,
        total: shown.length ? shown.reduce((n, a) => n + a.count, 0) : null,
        anyLow: slots.some((s) => {
          const last = latestAttempt(s);
          return last != null && !last.open && isBelowMin(last.count);
        }),
      };
    });
}

/** วันว่างของวันนี้ — ให้การ์ด "วันนี้" มีสามแถวเสมอแม้ยังไม่ได้นับเลย */
export function emptyDay(day: string): MealDay {
  return { day, slots: MEALS.map((meal) => ({ meal, attempts: [] })), total: null, anyLow: false };
}

/**
 * ป้ายสถานะบนการ์ด — บอกข้อเท็จจริงว่านับไปแล้วหรือยัง ไม่ใช่คำชมว่าครบ
 *
 * `meal` มีค่าเมื่อครอบครัวใช้วิธีหลังอาหาร (วันนี้ของวิธีนั้น)
 * มื้อที่ยังเปิดอยู่ไม่นับว่า "นับแล้ว" — ยังไม่จบชั่วโมง
 */
export function kickCardStatus(o: { active: boolean; meal: MealDay | null; tenCountedToday: boolean }) {
  if (o.active) return "กำลังนับอยู่";
  if (o.meal) {
    const done = o.meal.slots.filter((s) => {
      const last = latestAttempt(s);
      return last != null && !last.open;
    }).length;
    return done === 0 ? "วันนี้ยังไม่ได้นับ" : `นับแล้ว ${done}/${MEALS.length} มื้อ`;
  }
  return o.tenCountedToday ? "วันนี้นับแล้ว" : "วันนี้ยังไม่ได้นับ";
}
