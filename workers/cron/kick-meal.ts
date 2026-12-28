/**
 * ตัวจับเวลาเตือนให้นับลูกดิ้นหลังอาหาร
 *
 * เหมือนเตือนกินยาตรงที่เวลาตายตัวทุกวัน ต่างตรงที่**ข้ามมื้อที่นับไปแล้ว**
 * — ใครในบ้านเป็นคนกดเริ่มก็นับ เพราะลูกดิ้นในท้องคนเดียว
 *
 * ยิงเข้าเครื่องของคนตั้งเท่านั้น ไม่ใช่ทั้งบ้าน
 */
import { sendPush, type PushResult } from "../../src/lib/push";
import { localNowIso } from "../../src/lib/local-time";
import type { CronEnv } from "./reminders";

/**
 * เลยเวลาเกินนี้ไม่ตามเตือน — ตรงกับยา cron ที่รันทุก 5 นาทีพลาดรอบได้บ้าง
 * แต่ถ้าหยุดไปเป็นชั่วโมง เตือนให้นับมื้อเช้าตอนเที่ยงไม่มีความหมายแล้ว
 */
export const KICK_REMIND_LATE_MIN = 60;

interface DueRow {
  id: string;
  user_id: string;
}

/**
 * มื้อที่ถึงเวลาเตือนวันนี้ ยังไม่ได้เตือน และยังไม่มีใครในบ้านเริ่มนับมื้อนั้น
 * ข้ามคนที่ออกจากครอบครัวแล้ว และครอบครัวที่คลอดแล้ว
 */
async function dueReminders(db: D1Database, day: string, nowHm: string, cutoffHm: string) {
  const { results } = await db
    .prepare(
      `SELECT r.id, r.user_id
         FROM kick_meal_reminders r
         JOIN family_members m
           ON m.family_id = r.family_id AND m.user_id = r.user_id AND m.status = 'active'
         LEFT JOIN pregnancy_profiles p ON p.family_id = r.family_id
        WHERE r.at <= ?2 AND r.at >= ?3
          AND (r.last_sent_on IS NULL OR r.last_sent_on <> ?1)
          AND COALESCE(p.status, 'pregnant') <> 'postpartum'
          AND NOT EXISTS (
                SELECT 1 FROM tracking_sessions s
                 WHERE s.family_id = r.family_id AND s.kind = 'kick_meal'
                   AND s.meal = r.meal AND s.meal_day = ?1)
        LIMIT 200`,
    )
    .bind(day, nowHm, cutoffHm)
    .all<DueRow>();
  return results ?? [];
}

export interface KickMealRunResult {
  due: number;
  sent: number;
  removed: number;
  skipped?: "no-key";
}

export async function runKickMealReminders(
  env: CronEnv,
  opts: { now?: number; send?: typeof sendPush } = {},
): Promise<KickMealRunResult> {
  const now = opts.now ?? Date.now();
  const send = opts.send ?? sendPush;
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return { due: 0, sent: 0, removed: 0, skipped: "no-key" };
  }

  const nowLocal = localNowIso(now);
  const day = nowLocal.slice(0, 10);
  const nowHm = nowLocal.slice(11, 16);
  const cutoffLocal = localNowIso(now - KICK_REMIND_LATE_MIN * 60_000);
  // ข้ามเที่ยงคืนแล้วเวลาย้อนหลังจะเป็นของเมื่อวาน — ตัดที่ 00:00 ของวันนี้แทน
  const cutoffHm = cutoffLocal.slice(0, 10) === day ? cutoffLocal.slice(11, 16) : "00:00";
  const sentAt = new Date(now).toISOString();

  const rows = await dueReminders(env.DB, day, nowHm, cutoffHm);
  let sent = 0;
  let removed = 0;

  for (const r of rows) {
    /**
     * จดก่อนยิง — last_sent_at คือสิ่งที่ /api/push/next ใช้ตอบว่า push ใบนี้เรื่องอะไร
     * และจดแม้ไม่มีเครื่องไหนรับ ไม่งั้นแถวนี้จะถูกหยิบใหม่ทุก 5 นาทีจนพ้นช่วง
     */
    await env.DB.prepare("UPDATE kick_meal_reminders SET last_sent_on = ?1, last_sent_at = ?2 WHERE id = ?3")
      .bind(day, sentAt, r.id)
      .run();

    const { results: devices } = await env.DB.prepare(
      "SELECT id, endpoint FROM push_subscriptions WHERE user_id = ?1",
    )
      .bind(r.user_id)
      .all<{ id: string; endpoint: string }>();

    for (const device of devices ?? []) {
      let res: PushResult;
      try {
        res = await send({
          endpoint: device.endpoint,
          publicKey: env.VAPID_PUBLIC_KEY,
          privateKey: env.VAPID_PRIVATE_KEY,
          subject: env.VAPID_SUBJECT ?? "mailto:support@precare.app",
          ttlSeconds: KICK_REMIND_LATE_MIN * 60,
        });
      } catch {
        continue;
      }
      if (res.ok) {
        sent++;
        await env.DB.prepare("UPDATE push_subscriptions SET last_success_at = ?1 WHERE id = ?2")
          .bind(sentAt, device.id)
          .run();
      } else if (res.gone) {
        await env.DB.prepare("DELETE FROM push_subscriptions WHERE id = ?1").bind(device.id).run();
        removed++;
      }
    }
  }

  return { due: rows.length, sent, removed };
}
