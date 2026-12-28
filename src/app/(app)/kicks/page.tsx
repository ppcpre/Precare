import { redirect } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Bell, Footprints } from "lucide-react";
import {
  requireFamilyContext,
  getActiveKickSession,
  getDashboard,
  lastKickKind,
  listKickSessions,
  listMealSessions,
} from "@/lib/queries";
import { can } from "@/lib/authz";
import { cn } from "@/lib/cn";
import { thaiDate } from "@/lib/format";
import {
  START_WEEK,
  STRENGTH_LABELS,
  averageMs,
  formatMinutes,
  isSlowVsAverage,
  type SessionView,
} from "@/lib/kicks";
import { KickCounter } from "@/components/kicks/counter";
import { StartKickButton } from "@/components/kicks/start-button";
import { DeleteKickSession } from "@/components/kicks/delete-session";
import { MealCounter } from "@/components/kicks/meal-counter";
import { MealHistory } from "@/components/kicks/meal-history";
import { MealToday } from "@/components/kicks/meal-today";
import { MethodSwitch, type KickMethod } from "@/components/kicks/method-switch";
import { buildMealDays, emptyDay } from "@/lib/kick-meal";
import { localToday, shiftDay } from "@/lib/local-time";

export const metadata = { title: "นับลูกดิ้น · Pre Care" };

export default async function KicksPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string }>;
}) {
  const sp = await searchParams;
  let ctx;
  try {
    ctx = await requireFamilyContext("viewer");
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg === "UNAUTHENTICATED") redirect("/login");
    if (msg === "NO_ACTIVE_FAMILY") redirect("/onboarding");
    throw e;
  }

  // วันของแม่ ไม่ใช่วันของ worker (UTC) — เวลาที่เก็บเป็นเวลาไทยแบบไม่มีโซน
  const today = localToday();
  const [active, sessions, dash, mealRows, lastKind] = await Promise.all([
    getActiveKickSession(ctx.db, ctx.familyId),
    listKickSessions(ctx.db, ctx.familyId),
    getDashboard(ctx.db, ctx.familyId, ctx.user.id),
    listMealSessions(ctx.db, ctx.familyId, shiftDay(today, -29)),
    lastKickKind(ctx.db, ctx.familyId),
  ]);

  const canEdit = can.writeRecords(ctx.role);
  const week = dash.ga?.weeks ?? null;
  const avg = averageMs(sessions);

  const mealDays = buildMealDays(mealRows);
  const todayMeals = mealDays.find((d) => d.day === today) ?? emptyDay(today);

  /**
   * วิธีที่แสดง: รอบที่กำลังนับอยู่ชนะทุกอย่าง → ที่เลือกจากแถบสลับ → วิธีที่ครอบครัวใช้ล่าสุด
   * ไม่เก็บเป็นการตั้งค่าแยก — วิธีที่นับจริงล่าสุดคือคำตอบที่ตรงที่สุดอยู่แล้ว
   */
  const method: KickMethod = active
    ? active.kind === "kick_meal"
      ? "meal"
      : "ten"
    : sp.m === "meal" || sp.m === "ten"
      ? sp.m
      : lastKind === "kick_meal"
        ? "meal"
        : "ten";

  return (
    <div className="flex flex-col gap-3">
      <header className="flex items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-ink-900">
          <Footprints size={22} strokeWidth={1.9} className="text-peach-700" />
          นับลูกดิ้น
        </h1>
        {/* เตือนมีแค่วิธีหลังอาหาร — วิธีนับครบ 10 ไม่ผูกกับเวลาไหนของวัน */}
        {method === "meal" && !active && (
          <Link
            href="/kicks/reminders"
            aria-label="ตั้งเตือนนับหลังอาหาร"
            className="-mr-2 flex size-11 items-center justify-center rounded-full text-brown-700 hover:bg-cream-100"
          >
            <Bell size={20} strokeWidth={1.9} />
          </Link>
        )}
      </header>

      {/* ระหว่างนับไม่มีแถบสลับ — สลับวิธีกลางรอบไม่มีความหมาย และกดพลาดได้ง่าย */}
      {!active && <MethodSwitch method={method} />}

      {active ? (
        active.kind === "kick_meal" ? (
          <MealCounter session={active} today={todayMeals} canEdit={canEdit} />
        ) : (
          <KickCounter session={active} canEdit={canEdit} />
        )
      ) : method === "meal" ? (
        <>
          {week != null && week < START_WEEK && <EarlyNote week={week} />}
          <MealToday day={todayMeals} canEdit={canEdit} />
        </>
      ) : (
        <StartPanel week={week} avg={avg} sessions={sessions} canEdit={canEdit} />
      )}

      {/* ข้อความนี้ต้องอยู่ทุกสถานะ รวมถึงตอนยังไม่ถึงสัปดาห์ที่เริ่มนับ
          ตัวเลขที่ครบไม่ได้แปลว่าปลอดภัย และการยังไม่ถึงเวลานับก็ไม่ได้แปลว่าไม่ต้องสนใจ */}
      <p className="flex items-start gap-2 rounded-md border border-cream-300 bg-cream-100 px-4 py-3.5 text-[13px] leading-relaxed text-ink-600">
        <AlertCircle size={17} strokeWidth={1.9} className="mt-0.5 shrink-0 text-warning" />
        ถ้ารู้สึกว่าลูกดิ้นน้อยลงหรือผิดไปจากเดิม ให้ติดต่อโรงพยาบาลทันที ไม่ต้องรอนับให้ครบ
      </p>

      {method === "meal" ? (
        <MealHistory days={mealDays.filter((d) => d.day !== today)} canEdit={canEdit} />
      ) : (
        sessions.length > 0 && <History sessions={sessions} avg={avg} canEdit={canEdit} />
      )}
    </div>
  );
}

function StartPanel({
  week,
  avg,
  sessions,
  canEdit,
}: {
  week: number | null;
  avg: number | null;
  sessions: SessionView[];
  canEdit: boolean;
}) {
  // ก่อนสัปดาห์ที่กำหนด การดิ้นยังไม่เป็นเวลา นับไปก็ตีความไม่ได้
  /**
   * ก่อนถึงสัปดาห์ที่กำหนด — **บอกไว้ แต่ไม่ห้าม**
   *
   * เดิมซ่อนปุ่มเริ่มนับทั้งหมด ผลคือคนที่อยากลองใช้ดูก่อนทำอะไรไม่ได้เลย
   * ตอนนี้เหลือเป็นป้ายบอกว่าช่วงนี้ตัวเลขยังตีความไม่ได้ แล้วปล่อยให้กดนับได้
   *
   * ⚠️ ข้อความต้องไม่แปลว่า "ไม่เป็นไร" หรือ "ปกติ" — บอกแค่ว่าการดิ้นช่วงนี้
   *    ยังไม่เป็นเวลา ตัวเลขจึงเทียบอะไรไม่ได้ ส่วนคำเตือนให้ติดต่อโรงพยาบาล
   *    เมื่อลูกดิ้นน้อยลง อยู่ท้ายหน้าทุกสถานะอยู่แล้ว
   */
  const tooEarly = week != null && week < START_WEEK;

  const last = sessions[0];
  return (
    <div className="flex flex-col gap-3 rounded-md border border-cream-200 bg-white p-4 shadow-[var(--shadow-card)]">
      {tooEarly && <EarlyNote week={week} />}
      <p className="text-[13px] leading-relaxed text-ink-600">
        แนะนำให้นับวันละครั้ง เวลาเดิมทุกวัน เพราะลูกมีช่วงตื่นเป็นเวลาของตัวเอง
      </p>

      {(last || avg != null) && (
        <div className="flex gap-2.5">
          <Cell label="ครั้งล่าสุด" value={last?.durationMs ? formatMinutes(last.durationMs) : "—"} />
          <Cell label="เฉลี่ยของคุณ" value={avg != null ? formatMinutes(avg) : "—"} />
        </div>
      )}

      {canEdit ? (
        <StartKickButton />
      ) : (
        <p className="rounded-sm bg-cream-100 px-3 py-2.5 text-[13px] text-ink-600">
          คุณมีสิทธิ์ดูอย่างเดียวในครอบครัวนี้
        </p>
      )}
    </div>
  );
}

/** ป้ายก่อนสัปดาห์ที่เริ่มนับ — บอกไว้ แต่ไม่ห้าม (ใช้ทั้งสองวิธี) */
function EarlyNote({ week }: { week: number }) {
  return (
    <div className="flex flex-col gap-2 rounded-sm bg-cream-100 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-ink-900">ยังไม่ถึงช่วงที่นับได้</span>
        <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] text-ink-600">
          เริ่มสัปดาห์ที่ {START_WEEK}
        </span>
      </div>
      <p className="text-xs leading-relaxed text-ink-600">
        ตอนนี้อายุครรภ์ {week} สัปดาห์ การดิ้นยังไม่เป็นเวลา ตัวเลขที่นับได้จึงยังเทียบอะไรไม่ได้
        — ลองใช้ดูก่อนได้ และลบรอบที่ไม่ต้องการทิ้งได้
      </p>
    </div>
  );
}

function Cell({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-1 flex-col gap-0.5 rounded-[10px] border border-cream-200 bg-cream-50 px-3 py-2.5">
      <span className="text-xs text-ink-600">{label}</span>
      <span className="text-[17px] font-semibold text-ink-900">{value}</span>
    </div>
  );
}

function History({
  sessions,
  avg,
  canEdit,
}: {
  sessions: SessionView[];
  avg: number | null;
  canEdit: boolean;
}) {
  // แท่งเทียบกันเองในชุดที่แสดง เห็นได้ทันทีว่าวันไหนต่างจากวันอื่น
  const recent = sessions.slice(0, 7).reverse();
  const max = Math.max(...recent.map((s) => s.durationMs ?? 0), 1);

  return (
    <div className="flex flex-col gap-3">
      {recent.length > 1 && (
        <div className="flex flex-col gap-3 rounded-md border border-cream-200 bg-white p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-ink-600">เวลาที่ใช้จนครบ</span>
            {avg != null && (
              <span className="text-[11px] text-ink-400">เฉลี่ยของคุณ {formatMinutes(avg)}</span>
            )}
          </div>
          <div className="flex items-end gap-1">
            {recent.map((s) => {
              const slow = isSlowVsAverage(s, avg);
              const h = Math.max(4, Math.round(((s.durationMs ?? 0) / max) * 64));
              return (
                <span key={s.id} className="flex flex-1 flex-col items-center gap-1.5">
                  <span className="flex h-16 items-end">
                    <span
                      aria-hidden
                      style={{ height: `${h}px` }}
                      className={cn("block w-5 rounded-[5px]", slow ? "bg-danger" : "bg-peach-500")}
                    />
                  </span>
                  <span className="text-[10px] text-ink-400">{s.startedAt.slice(8, 10)}</span>
                </span>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-sm text-ink-600">รอบที่ผ่านมา</span>
        {sessions.map((s) => {
          const slow = isSlowVsAverage(s, avg);
          return (
            <div
              key={s.id}
              className="flex items-center justify-between gap-3 rounded-md border border-cream-200 bg-white p-3 shadow-[var(--shadow-card)]"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="truncate text-sm text-ink-900">
                  {thaiDate(s.startedAt)} · {s.startedAt.slice(11, 16)}
                </span>
                {slow && <span className="text-[11px] text-danger">ช้ากว่าปกติของคุณ</span>}
                {s.strength != null && (
                  <span className="text-[11px] text-ink-400">
                    แรง {s.strength}/5 · {STRENGTH_LABELS[s.strength - 1]}
                  </span>
                )}
                {s.note && <span className="truncate text-[11px] text-ink-400">{s.note}</span>}
              </span>
              <span className="flex shrink-0 items-center gap-3">
                <span className="flex flex-col items-end gap-0.5">
                  <span
                    className={cn(
                      "text-[15px] font-semibold tabular-nums",
                      slow ? "text-danger" : "text-ink-900",
                    )}
                  >
                    {s.durationMs != null ? formatMinutes(s.durationMs) : "—"}
                  </span>
                  <span className="text-[11px] text-ink-400">{s.count} ครั้ง</span>
                </span>
                {canEdit && (
                  <DeleteKickSession id={s.id} label={`${thaiDate(s.startedAt)} ${s.startedAt.slice(11, 16)}`} />
                )}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
