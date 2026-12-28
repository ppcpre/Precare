"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { kickMealReminders } from "@/db/schema";
import { memberAction } from "@/lib/safe-action";
import { MEALS } from "@/lib/kick-meal";

/**
 * เตือนให้นับลูกดิ้นหลังอาหาร — ของคนตั้งคนเดียว
 *
 * memberAction ไม่ใช่ editorAction ด้วยเหตุผลเดียวกับเตือนบันทึกลูก:
 * viewer (เช่น ตายาย) อยากช่วยเตือนแม่ได้ การตั้งเตือนไม่ได้แก้ข้อมูลของครอบครัว
 */
const hm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "รูปแบบเวลาไม่ถูกต้อง");

export const setKickMealReminder = memberAction
  .metadata({ name: "setKickMealReminder" })
  .inputSchema(
    z.object({
      meal: z.enum(MEALS),
      /** null = ปิดเตือนมื้อนี้ */
      at: hm.nullable(),
    }),
  )
  .action(async ({ parsedInput: p, ctx }) => {
    if (p.at == null) {
      await ctx.db
        .delete(kickMealReminders)
        .where(
          and(
            eq(kickMealReminders.userId, ctx.user.id),
            eq(kickMealReminders.familyId, ctx.familyId),
            eq(kickMealReminders.meal, p.meal),
          ),
        );
    } else {
      await ctx.db
        .insert(kickMealReminders)
        .values({
          id: crypto.randomUUID(),
          userId: ctx.user.id,
          familyId: ctx.familyId,
          meal: p.meal,
          at: p.at,
        })
        .onConflictDoUpdate({
          target: [kickMealReminders.userId, kickMealReminders.familyId, kickMealReminders.meal],
          // เปลี่ยนเวลาเป็นช่วงที่ยังไม่ถึงของวันนี้ ต้องเตือนได้อีกรอบ
          set: { at: p.at, lastSentOn: null },
        });
    }
    revalidatePath("/kicks/reminders");
    revalidatePath("/kicks");
    return { ok: true };
  });
