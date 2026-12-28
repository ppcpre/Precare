"use server";

import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { trackingSessions } from "@/db/schema";
import { editorAction, AppError } from "@/lib/safe-action";
import type { Db } from "@/db";
import { STALE_HOURS, TARGET_COUNT, parseEvents } from "@/lib/kicks";
import { MEALS, MEAL_MIN_COUNT, MEAL_WINDOW_MIN, isWindowOver, windowEnd } from "@/lib/kick-meal";

/** ทั้งสองวิธีนับ — มีรอบที่กำลังนับได้ทีละรอบ ไม่ว่าวิธีไหน */
const KICK_KINDS = ["kick", "kick_meal"] as const;

/**
 * เวลาจบชั่วโมงของรอบหลังอาหาร คิดใน SQL — รูปแบบเดียวกับ localIso
 * startedAt เป็นเวลาท้องถิ่นไม่มีโซน SQLite บวกเวลาตรงๆ โดยไม่แปลงโซน
 */
const mealEndSql = sql`strftime('%Y-%m-%dT%H:%M:%S', ${trackingSessions.startedAt}, ${`+${MEAL_WINDOW_MIN} minutes`})`;

/** กันข้อมูลบวมจากการแตะรัวโดยไม่ตั้งใจ — รอบจริงไม่มีทางเกินนี้ */
const MAX_EVENTS = 200;

/**
 * เวลาต้องมาจาก client เสมอ
 * worker รันในโซน UTC การสร้างเวลาฝั่งเซิร์ฟเวอร์จะได้เวลาที่ไม่ตรงกับนาฬิกา
 * ที่ผู้ใช้เห็น แล้วตัวจับเวลาจะเพี้ยนไปตามผลต่างของโซนเวลา
 */
const localTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/, "รูปแบบเวลาไม่ถูกต้อง");

export const startKickSession = editorAction
  .metadata({ name: "startKickSession" })
  .inputSchema(
    z.object({
      at: localTime,
      /** ใส่มื้อ = นับหลังอาหาร 1 ชั่วโมง · ไม่ใส่ = นับครบ 10 ครั้ง */
      meal: z.enum(MEALS).optional(),
    }),
  )
  .action(async ({ parsedInput, ctx }) => {
    const existing = await ctx.db
      .select({
        id: trackingSessions.id,
        startedAt: trackingSessions.startedAt,
        kind: trackingSessions.kind,
      })
      .from(trackingSessions)
      .where(
        and(
          eq(trackingSessions.familyId, ctx.familyId),
          inArray(trackingSessions.kind, [...KICK_KINDS]),
          isNull(trackingSessions.endedAt),
        ),
      )
      .orderBy(desc(trackingSessions.startedAt))
      .get();

    // มีรอบค้างที่ยังไม่เก่า = คนในบ้านอีกคนเพิ่งเริ่มไว้ ให้ใช้รอบเดิมต่อ
    // ไม่งั้นจะได้สองรอบที่นับเรื่องเดียวกันแยกกัน
    if (existing) {
      const fresh =
        existing.kind === "kick_meal"
          ? // รอบหลังอาหารหมดอายุเมื่อครบชั่วโมง ไม่ใช่ 12 ชั่วโมง — มื้อถัดไปต้องเริ่มใหม่ได้
            !isWindowOver(existing.startedAt, new Date(parsedInput.at).getTime())
          : new Date(existing.startedAt).getTime() >= Date.now() - STALE_HOURS * 3600_000;
      if (fresh) return { id: existing.id, resumed: true };
      // รอบเก่าที่ลืมปิด ปิดให้ก่อนเริ่มรอบใหม่
      await closeStale(ctx.db, ctx.familyId, existing.id);
    }

    const id = crypto.randomUUID();
    await ctx.db.insert(trackingSessions).values({
      id,
      familyId: ctx.familyId,
      createdBy: ctx.user.id,
      kind: parsedInput.meal ? "kick_meal" : "kick",
      meal: parsedInput.meal ?? null,
      mealDay: parsedInput.meal ? parsedInput.at.slice(0, 10) : null,
      startedAt: parsedInput.at,
      // รอบหลังอาหารเก็บเกณฑ์ต่อชั่วโมงไว้ในช่องเป้า — ย้อนดูได้ว่าตอนนั้นใช้เกณฑ์ไหน
      targetCount: parsedInput.meal ? MEAL_MIN_COUNT : TARGET_COUNT,
      events: "[]",
    });
    revalidatePath("/kicks");
    revalidatePath("/dashboard");
    return { id, resumed: false };
  });

/**
 * ปิดรอบที่ลืมทิ้งไว้ ใช้เวลาแตะครั้งสุดท้ายเป็นเวลาจบ
 * ไม่ใช้เวลาปัจจุบัน ไม่งั้นประวัติจะขึ้นว่าใช้เวลา 14 ชั่วโมง ซึ่งไม่จริง
 *
 * กรอง familyId ทุก statement แม้ id จะผ่านการตรวจมาแล้ว
 * ฟังก์ชันนี้อาจถูกเรียกจากที่อื่นในอนาคตโดยไม่ได้ตรวจมาก่อน
 */
async function closeStale(db: Db, familyId: string, id: string) {
  const scope = and(eq(trackingSessions.id, id), eq(trackingSessions.familyId, familyId));
  const row = await db
    .select({
      events: trackingSessions.events,
      startedAt: trackingSessions.startedAt,
      kind: trackingSessions.kind,
    })
    .from(trackingSessions)
    .where(scope)
    .get();
  if (!row) return;
  const events = parseEvents(row.events);
  // รอบหลังอาหารจบที่ครบชั่วโมงเสมอ — นั่นคือช่วงที่นับจริง ไม่ใช่ตอนแตะครั้งสุดท้าย
  const endedAt =
    row.kind === "kick_meal"
      ? windowEnd(row.startedAt)
      : events.length
        ? events[events.length - 1].at
        : row.startedAt;
  await db.update(trackingSessions).set({ endedAt }).where(scope);
}

const idInput = z.object({ sessionId: z.string().min(1) });

/**
 * บันทึกการดิ้นหนึ่งครั้ง
 *
 * เขียนทันทีทุกครั้งที่แตะ ไม่รวบไว้ส่งทีเดียวตอนจบ
 * เพราะรอบหนึ่งกินเวลาถึง 2 ชั่วโมง ระหว่างนั้นแอปอาจถูกปิดเมื่อไหร่ก็ได้
 * รอบหนึ่งมีราว 10 ครั้ง ต้นทุนการเขียนจึงไม่ใช่ประเด็น
 */
export const recordKick = editorAction
  .metadata({ name: "recordKick" })
  .inputSchema(idInput.extend({ at: localTime }))
  .action(async ({ parsedInput, ctx }) => {
    /**
     * ต่อท้าย events ด้วย SQL statement เดียว ไม่อ่านมาแก้แล้วเขียนกลับ
     *
     * แม่แตะรัวๆ ได้ตลอด สองคำขอที่ทับกันจะอ่าน events ชุดเดียวกันแล้วเขียนทับกัน
     * ครั้งที่แตะจะหายไปเงียบๆ โดยที่หน้าจอยังขึ้นเลขถูก เพราะนับฝั่ง client
     * (CI จับได้เพราะเครื่องช้ากว่าเครื่องพัฒนา คำขอจึงทับกันจริง)
     *
     * json_insert กับ '$[#]' ต่อท้าย array ให้ในตัว statement เดียว จึง atomic
     * และ json_array_length นับจากค่าหลังเขียนแล้ว ไม่ใช่ค่าที่อ่านมาก่อนหน้า
     */
    const res = await ctx.db
      .update(trackingSessions)
      .set({
        events: sql`json_insert(${trackingSessions.events}, '$[#]', json_object('at', ${parsedInput.at}))`,
      })
      .where(
        and(
          eq(trackingSessions.id, parsedInput.sessionId),
          eq(trackingSessions.familyId, ctx.familyId),
          isNull(trackingSessions.endedAt),
          sql`json_array_length(${trackingSessions.events}) < ${MAX_EVENTS}`,
          // แตะหลังครบชั่วโมงของรอบหลังอาหารไม่นับ — ตัวเลขต้องเป็นของชั่วโมงนั้นจริงๆ
          sql`(${trackingSessions.kind} <> 'kick_meal' OR ${parsedInput.at} < ${mealEndSql})`,
        ),
      );

    if (!res.meta.changes) {
      // แยกให้ชัดว่าไม่เจอ ปิดไปแล้ว หรือครบจำนวนสูงสุด ไม่งั้นดีบักไม่ออก
      const row = await ctx.db
        .select({
          endedAt: trackingSessions.endedAt,
          events: trackingSessions.events,
          kind: trackingSessions.kind,
          startedAt: trackingSessions.startedAt,
        })
        .from(trackingSessions)
        .where(
          and(
            eq(trackingSessions.id, parsedInput.sessionId),
            eq(trackingSessions.familyId, ctx.familyId),
          ),
        )
        .get();
      if (!row) throw new AppError("ไม่พบรอบการนับนี้");
      if (row.endedAt) throw new AppError("รอบนี้ปิดไปแล้ว");
      if (row.kind === "kick_meal" && parsedInput.at >= windowEnd(row.startedAt)) {
        throw new AppError("ครบ 1 ชั่วโมงแล้ว ครั้งนี้ไม่นับรวม");
      }
      throw new AppError("บันทึกครบจำนวนสูงสุดแล้ว");
    }

    revalidatePath("/kicks");
    return { ok: true };
  });

/** ลบครั้งล่าสุด — แตะพลาดได้ตลอด โดยเฉพาะตอนง่วง */
export const undoKick = editorAction
  .metadata({ name: "undoKick" })
  .inputSchema(idInput)
  .action(async ({ parsedInput, ctx }) => {
    // json_remove กับ '$[#-1]' ตัดตัวท้ายออกใน statement เดียว ด้วยเหตุผลเดียวกับ recordKick
    const res = await ctx.db
      .update(trackingSessions)
      .set({ events: sql`json_remove(${trackingSessions.events}, '$[#-1]')` })
      .where(
        and(
          eq(trackingSessions.id, parsedInput.sessionId),
          eq(trackingSessions.familyId, ctx.familyId),
          isNull(trackingSessions.endedAt),
          sql`json_array_length(${trackingSessions.events}) > 0`,
        ),
      );
    if (!res.meta.changes) throw new AppError("ไม่มีรายการให้ลบ");

    revalidatePath("/kicks");
    return { ok: true };
  });

export const finishKickSession = editorAction
  .metadata({ name: "finishKickSession" })
  .inputSchema(
    idInput.extend({
      at: localTime,
      note: z.string().max(500).nullable().optional(),
      /** 1-5 ตามวิธีของ Count the Kicks — ไม่บังคับ เผื่อรอบที่ปิดก่อนครบเป้า */
      strength: z.number().int().min(1).max(5).nullable().optional(),
    }),
  )
  .action(async ({ parsedInput, ctx }) => {
    const res = await ctx.db
      .update(trackingSessions)
      .set({
        // รอบหลังอาหาร: กดบันทึกช้าก็ยังจบที่ครบชั่วโมง ไม่ใช่ตอนกด
        endedAt: sql`CASE WHEN ${trackingSessions.kind} = 'kick_meal' AND ${parsedInput.at} > ${mealEndSql}
          THEN ${mealEndSql} ELSE ${parsedInput.at} END`,
        note: parsedInput.note?.trim() || null,
        strength: parsedInput.strength ?? null,
      })
      .where(
        and(
          eq(trackingSessions.id, parsedInput.sessionId),
          eq(trackingSessions.familyId, ctx.familyId),
          isNull(trackingSessions.endedAt),
        ),
      );
    if (!res.meta.changes) throw new AppError("ไม่พบรอบที่กำลังนับอยู่");
    revalidatePath("/kicks");
    revalidatePath("/dashboard");
    return { ok: true };
  });

/** ทิ้งรอบที่เพิ่งเริ่มแล้วเปลี่ยนใจ — ไม่เก็บเข้าประวัติเพราะไม่มีข้อมูลอะไร */
export const discardKickSession = editorAction
  .metadata({ name: "discardKickSession" })
  .inputSchema(idInput)
  .action(async ({ parsedInput, ctx }) => {
    await ctx.db
      .delete(trackingSessions)
      .where(
        and(
          eq(trackingSessions.id, parsedInput.sessionId),
          eq(trackingSessions.familyId, ctx.familyId),
          isNull(trackingSessions.endedAt),
        ),
      );
    revalidatePath("/kicks");
    revalidatePath("/dashboard");
    return { ok: true };
  });

/**
 * ลบรอบที่นับจบไปแล้ว
 *
 * ต่างจาก discardKickSession ที่ลบได้เฉพาะรอบที่**ยังนับอยู่** (กดเริ่มผิด แล้วทิ้ง)
 * ตัวนี้ลบของที่บันทึกไว้แล้ว เช่น กดเริ่มค้างไว้ข้ามคืนจนเวลาเพี้ยน
 * หรือให้คนอื่นลองเล่นแล้วติดอยู่ในประวัติ
 *
 * ลบจริง ไม่ใช่ซ่อน — ค่าเฉลี่ยของตัวเองคำนวณจากรอบที่เหลือ
 * ถ้าเก็บรอบขยะไว้ ค่าเฉลี่ยจะเพี้ยนและ "ช้ากว่าปกติของคุณ" จะเตือนผิด
 */
export const deleteKickSession = editorAction
  .metadata({ name: "deleteKickSession" })
  .inputSchema(idInput)
  .action(async ({ parsedInput, ctx }) => {
    const res = await ctx.db
      .delete(trackingSessions)
      .where(
        and(
          eq(trackingSessions.id, parsedInput.sessionId),
          eq(trackingSessions.familyId, ctx.familyId),
          inArray(trackingSessions.kind, [...KICK_KINDS]),
        ),
      );
    if (!res.meta.changes) throw new AppError("ไม่พบรอบการนับนี้");
    revalidatePath("/kicks");
    revalidatePath("/dashboard");
    revalidatePath("/visit");
    return { ok: true };
  });

/**
 * นับต่ออีก 1 ชั่วโมง — ใช้เมื่อมื้อนั้นได้ต่ำกว่าเกณฑ์
 *
 * ปิดรอบเดิม (จบที่ครบชั่วโมง) แล้วเปิดรอบใหม่ของมื้อเดียวกันทันที
 * แยกเป็นสองรอบ ไม่ขยายรอบเดิมเป็นสองชั่วโมง เพราะเกณฑ์เป็นต่อชั่วโมง
 * และหมอจะถามว่าชั่วโมงแรกได้เท่าไหร่ ชั่วโมงที่สองได้เท่าไหร่
 */
export const continueMealSession = editorAction
  .metadata({ name: "continueMealSession" })
  .inputSchema(idInput.extend({ at: localTime }))
  .action(async ({ parsedInput, ctx }) => {
    const scope = and(
      eq(trackingSessions.id, parsedInput.sessionId),
      eq(trackingSessions.familyId, ctx.familyId),
      eq(trackingSessions.kind, "kick_meal"),
      isNull(trackingSessions.endedAt),
    );
    const row = await ctx.db
      .select({
        startedAt: trackingSessions.startedAt,
        meal: trackingSessions.meal,
        mealDay: trackingSessions.mealDay,
      })
      .from(trackingSessions)
      .where(scope)
      .get();
    if (!row) throw new AppError("ไม่พบรอบที่กำลังนับอยู่");

    const end = windowEnd(row.startedAt);
    const at = parsedInput.at < end ? parsedInput.at : end;
    const id = crypto.randomUUID();
    // batch = ทำทั้งสองอย่างหรือไม่ทำเลย ไม่มีทางได้รอบเดิมปิดแต่รอบใหม่ไม่เกิด
    await ctx.db.batch([
      ctx.db
        .update(trackingSessions)
        .set({ endedAt: at })
        .where(
          and(
            eq(trackingSessions.id, parsedInput.sessionId),
            eq(trackingSessions.familyId, ctx.familyId),
            isNull(trackingSessions.endedAt),
          ),
        ),
      ctx.db.insert(trackingSessions).values({
        id,
        familyId: ctx.familyId,
        createdBy: ctx.user.id,
        kind: "kick_meal",
        meal: row.meal,
        // วันเดียวกับชั่วโมงแรก แม้ชั่วโมงนี้จะเริ่มหลังเที่ยงคืน
        mealDay: row.mealDay ?? row.startedAt.slice(0, 10),
        startedAt: parsedInput.at,
        targetCount: MEAL_MIN_COUNT,
        events: "[]",
      }),
    ]);
    revalidatePath("/kicks");
    revalidatePath("/dashboard");
    return { id };
  });
