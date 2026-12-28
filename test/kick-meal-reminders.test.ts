import { beforeEach, describe, expect, it } from "vitest";
import { env } from "cloudflare:test";
import { runKickMealReminders } from "../workers/cron/kick-meal";
import type { CronEnv } from "../workers/cron/reminders";
import type { PushResult } from "@/lib/push";

/**
 * เตือนให้นับลูกดิ้นหลังอาหาร — D1 จริง push ปลอม
 *
 * ผิดได้สองทางและทั้งคู่แย่: เตือนซ้ำทุก 5 นาที (คนปิดแจ้งเตือนทั้งแอป แล้วพลาดนัดตามไปด้วย)
 * หรือเตือนให้นับมื้อที่นับไปแล้ว (สอนให้คนเมินการแจ้งเตือน)
 */
const KEYS = { VAPID_PUBLIC_KEY: "pub", VAPID_PRIVATE_KEY: "priv", VAPID_SUBJECT: "mailto:t@example.com" };
const cronEnv = (over: Partial<CronEnv> = {}) => ({ DB: env.DB, ...KEYS, ...over }) as CronEnv;

/** 28 ธ.ค. 2569 08:35 เวลาไทย = 01:35 UTC */
const at = (hm: string, day = "2026-12-28") => new Date(`${day}T${hm}:00+07:00`).getTime();
const TODAY = "2026-12-28";

const sends: string[] = [];
const okPush = async (o: { endpoint: string }): Promise<PushResult> => {
  sends.push(o.endpoint);
  return { ok: true };
};

async function seed() {
  sends.length = 0;
  for (const t of ["kick_meal_reminders", "tracking_sessions", "pregnancy_profiles", "push_subscriptions",
                   "family_members", "families", "user"]) {
    await env.DB.prepare(`DELETE FROM ${t}`).run();
  }
  await env.DB.prepare(
    `INSERT INTO user (id, name, email, email_verified, created_at, updated_at)
     VALUES ('u1','แม่','m@test.dev',0,0,0), ('u2','พ่อ','d@test.dev',0,0,0)`,
  ).run();
  await env.DB.prepare("INSERT INTO families (id, name, owner_id) VALUES ('f1','บ้าน','u1')").run();
  await env.DB.prepare(
    `INSERT INTO family_members (id, family_id, user_id, role, status)
     VALUES ('m1','f1','u1','owner','active'), ('m2','f1','u2','editor','active')`,
  ).run();
  await env.DB.prepare("INSERT INTO pregnancy_profiles (family_id, lmp_date) VALUES ('f1','2026-06-01')").run();
  await env.DB.prepare(
    "INSERT INTO push_subscriptions (id, user_id, endpoint) VALUES ('d1','u1','https://push.test/d1'), ('d2','u2','https://push.test/d2')",
  ).run();
  await env.DB.prepare(
    "INSERT INTO kick_meal_reminders (id, family_id, user_id, meal, at) VALUES ('r1','f1','u1','breakfast','08:30')",
  ).run();
}

const run = (hm: string, day?: string) => runKickMealReminders(cronEnv(), { now: at(hm, day), send: okPush });

describe("เตือนให้นับลูกดิ้นหลังอาหาร", () => {
  beforeEach(seed);

  it("ถึงเวลาแล้วเตือน — เฉพาะเครื่องของคนตั้ง ไม่ใช่ทั้งบ้าน", async () => {
    expect((await run("08:29")).sent).toBe(0);
    const r = await run("08:35");
    expect(r.sent).toBe(1);
    expect(sends).toEqual(["https://push.test/d1"]);
  });

  it("วันละครั้งต่อมื้อ ไม่ใช่ทุก 5 นาที", async () => {
    await run("08:35");
    expect((await run("08:40")).sent).toBe(0);
    expect((await run("09:00")).sent).toBe(0);
    // พรุ่งนี้เตือนใหม่
    expect((await run("08:35", "2026-12-29")).sent).toBe(1);
  });

  it("มื้อที่คนในบ้านนับไปแล้ววันนี้ ไม่ต้องเตือน", async () => {
    // พ่อเป็นคนเริ่มนับให้ — ยังนับว่ามื้อนี้นับแล้ว
    await env.DB.prepare(
      `INSERT INTO tracking_sessions (id, family_id, created_by, kind, started_at, meal, meal_day)
       VALUES ('s1','f1','u2','kick_meal','2026-12-28T08:10:00','breakfast','2026-12-28')`,
    ).run();
    expect((await run("08:35")).sent).toBe(0);
  });

  it("นับมื้อเดียวกันของเมื่อวาน หรือมื้ออื่นของวันนี้ ไม่เกี่ยว ยังต้องเตือนมื้อนี้", async () => {
    await env.DB.prepare(
      `INSERT INTO tracking_sessions (id, family_id, created_by, kind, started_at, meal, meal_day)
       VALUES ('s1','f1','u1','kick_meal','2026-12-27T08:10:00','breakfast','2026-12-27'),
              ('s2','f1','u1','kick_meal','2026-12-28T00:30:00','dinner','2026-12-28')`,
    ).run();
    expect((await run("08:35")).sent).toBe(1);
  });

  it("เลยเวลาเกิน 1 ชั่วโมงไม่ตามเตือน — cron หยุดไปแล้วกลับมา ไม่ควรปลุกด้วยของที่หมดความหมาย", async () => {
    expect((await run("09:31")).sent).toBe(0);
  });

  it("หลังคลอดไม่เตือนอีก", async () => {
    await env.DB.prepare("UPDATE pregnancy_profiles SET status = 'postpartum' WHERE family_id = 'f1'").run();
    expect((await run("08:35")).sent).toBe(0);
  });

  it("ออกจากครอบครัวแล้วไม่เตือน", async () => {
    await env.DB.prepare("UPDATE family_members SET status = 'removed' WHERE user_id = 'u1'").run();
    expect((await run("08:35")).sent).toBe(0);
  });

  /** จดก่อนยิง — /api/push/next ใช้ last_sent_at บอกว่า push ใบนี้เรื่องอะไร */
  it("จดเวลาที่เตือนไว้ ให้ service worker รู้ว่าเตือนเรื่องอะไร", async () => {
    await run("08:35");
    const row = await env.DB.prepare("SELECT last_sent_on, last_sent_at FROM kick_meal_reminders WHERE id = 'r1'")
      .first<{ last_sent_on: string; last_sent_at: string }>();
    expect(row?.last_sent_on).toBe(TODAY);
    expect(row?.last_sent_at).toBe(new Date(at("08:35")).toISOString());
  });

  it("เครื่องที่ถอนการติดตั้งไปแล้วถูกลบทิ้ง", async () => {
    const r = await runKickMealReminders(cronEnv(), {
      now: at("08:35"),
      send: async () => ({ ok: false, gone: true, status: 410 }),
    });
    expect(r.removed).toBe(1);
    const left = await env.DB.prepare("SELECT id FROM push_subscriptions WHERE user_id = 'u1'").all();
    expect(left.results).toHaveLength(0);
  });

  it("ไม่มีกุญแจ VAPID = ข้ามทั้งรอบ ไม่ใช่พัง", async () => {
    const r = await runKickMealReminders(cronEnv({ VAPID_PRIVATE_KEY: undefined }), { now: at("08:35"), send: okPush });
    expect(r.skipped).toBe("no-key");
  });
});
