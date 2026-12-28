"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { AlertCircle, Footprints, Play, RotateCcw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/cn";
import { formatDuration, localIso, type SessionView } from "@/lib/kicks";
import {
  MEALS,
  MEAL_LABEL,
  MEAL_MIN_COUNT,
  MEAL_WINDOW_MIN,
  countInWindow,
  isBelowMin,
  isWindowOver,
  latestAttempt,
  remainingMs,
  type Meal,
  type MealDay,
} from "@/lib/kick-meal";
import {
  continueMealSession,
  discardKickSession,
  finishKickSession,
  recordKick,
  undoKick,
} from "@/actions/kicks";
import { StrengthPicker } from "./strength-picker";

/**
 * หน้าจอตอนนับหลังอาหาร — ล็อกเวลา 1 ชั่วโมง ไม่ล็อกจำนวน
 *
 * ⚠️ ข้อห้ามเดียวกับ KickCounter: ห้ามมีข้อความที่แปลว่าปกติหรือปลอดภัย
 *    ถึงเกณฑ์ = บอกจำนวนเฉยๆ · ต่ำกว่าเกณฑ์ = บอกให้ติดต่อโรงพยาบาล
 *
 * ครบชั่วโมงแล้วปุ่มแตะหายเอง ไม่ต้องรอให้ใครกดหยุด — คนที่วางมือถือแล้วหลับไป
 * กลับมาจะเห็นผลของชั่วโมงนั้น ไม่ใช่ตัวจับเวลาที่วิ่งเลยไปแล้ว
 */
export function MealCounter({
  session,
  today,
  canEdit,
}: {
  session: SessionView;
  today: MealDay;
  canEdit: boolean;
}) {
  const router = useRouter();
  const now = useNow();
  const meal = (MEALS as readonly string[]).includes(session.meal ?? "")
    ? (session.meal as Meal)
    : "breakfast";

  // นับฝั่ง client ก่อนแล้วค่อยยิงไปเก็บ — เหตุผลเดียวกับ KickCounter
  const [times, setTimes] = useState<string[]>(session.events.map((e) => e.at));
  const [failed, setFailed] = useState(false);

  const record = useAction(recordKick, { onError: () => setFailed(true) });
  const undo = useAction(undoKick, { onError: () => setFailed(true) });
  const refresh = { onSuccess: () => router.refresh() };
  const finish = useAction(finishKickSession, refresh);
  const discard = useAction(discardKickSession, refresh);
  const again = useAction(continueMealSession, refresh);

  const count = countInWindow(
    session.startedAt,
    times.map((at) => ({ at })),
  );
  // now = 0 ก่อน hydrate — ยังไม่รู้เวลา ถือว่ายังนับอยู่ไปก่อน
  const over = now !== 0 && isWindowOver(session.startedAt, now);
  const pending = finish.isPending || discard.isPending || again.isPending;

  function tap() {
    const at = localIso();
    setTimes((cur) => [...cur, at]);
    setFailed(false);
    record.execute({ sessionId: session.id, at });
  }

  function undoOne() {
    setTimes((cur) => cur.slice(0, -1));
    setFailed(false);
    undo.execute({ sessionId: session.id });
  }

  /** ไม่บังคับเลือก — มื้อที่ต่ำกว่าเกณฑ์ สิ่งสำคัญคือติดต่อโรงพยาบาล ไม่ใช่กรอกให้ครบ */
  const [strength, setStrength] = useState<number | null>(null);
  const save = () => finish.execute({ sessionId: session.id, at: localIso(), strength });

  if (over) {
    const low = isBelowMin(count);
    // สรุปวันนี้: มื้อนี้ใช้ตัวเลขบนจอ (ตรงกับที่เพิ่งแตะ) มื้ออื่นใช้ของที่บันทึกไว้
    const perMeal = today.slots.map((s) => {
      const last = latestAttempt(s);
      return { meal: s.meal, count: s.meal === meal ? count : (last?.count ?? null) };
    });
    const counted = perMeal.filter((m) => m.count != null);
    const total = counted.reduce((n, m) => n + (m.count ?? 0), 0);

    return (
      <div className="flex flex-col gap-3">
        {low ? (
          <>
            <div className="flex gap-2.5">
              <Stat label="ครบ" value={`${MEAL_WINDOW_MIN / 60} ชั่วโมง`} />
              <Stat label="ได้" value={`${count} ครั้ง`} warn />
            </div>
            <div role="alert" className="flex items-start gap-2 rounded-md border border-danger bg-[#FBF0EE] p-4">
              <AlertCircle size={18} strokeWidth={2} className="mt-0.5 shrink-0 text-danger" />
              <span className="flex flex-col gap-1">
                <span className="text-[15px] font-medium text-ink-900">
                  มื้อนี้ได้ {count} ครั้ง ไม่ถึง {MEAL_MIN_COUNT} ครั้ง
                </span>
                <span className="text-[13px] leading-relaxed text-ink-600">
                  ควรติดต่อโรงพยาบาล นับต่ออีก 1 ชั่วโมงไปพร้อมกันได้
                </span>
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-col items-center gap-2.5 py-4">
              <span className="flex size-20 items-center justify-center rounded-full bg-peach-100">
                <Footprints size={38} strokeWidth={1.6} className="text-peach-700" />
              </span>
              <p className="text-xl font-semibold text-ink-900">
                มื้อ{MEAL_LABEL[meal]} {count} ครั้ง
              </p>
              <p className="text-[15px] text-ink-600">ครบ {MEAL_WINDOW_MIN / 60} ชั่วโมง</p>
            </div>
            <div className="flex gap-2">
              {perMeal.map((m) => (
                <Stat key={m.meal} label={MEAL_LABEL[m.meal]} value={m.count == null ? "—" : String(m.count)} />
              ))}
            </div>
            <p className="flex items-center justify-between px-1 text-sm text-ink-600">
              รวมวันนี้
              <span className="text-base font-semibold text-ink-900 tabular-nums">{total} ครั้ง</span>
            </p>
          </>
        )}

        {canEdit && <StrengthPicker value={strength} onChange={setStrength} label="มื้อนี้ลูกดิ้นแรงแค่ไหน" />}

        {canEdit && (
          <div className="flex flex-col gap-2 pt-1">
            {low && (
              <Button
                full
                loading={again.isPending}
                disabled={pending}
                onClick={() => again.execute({ sessionId: session.id, at: localIso() })}
              >
                <Play size={17} strokeWidth={2} />
                นับต่ออีก 1 ชั่วโมง
              </Button>
            )}
            <Button full variant={low ? "secondary" : "primary"} loading={finish.isPending} disabled={pending} onClick={save}>
              {low ? "บันทึกแค่นี้" : "บันทึก"}
            </Button>
          </div>
        )}
      </div>
    );
  }

  const left = now === 0 ? null : remainingMs(session.startedAt, now);
  const pct = left == null ? 0 : 100 - Math.round((left / (MEAL_WINDOW_MIN * 60_000)) * 100);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2.5">
        <Stat label="เหลือเวลา" value={left == null ? "—" : formatDuration(left)} />
        <Stat label="ได้แล้ว" value={`${count} ครั้ง`} />
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-cream-200" aria-hidden>
        <div className="h-full bg-peach-500" style={{ width: `${pct}%` }} />
      </div>

      <button
        type="button"
        disabled={!canEdit}
        aria-label={`บันทึกการดิ้น ตอนนี้ ${count} ครั้ง`}
        onClick={tap}
        className={cn(
          "mx-auto mt-2 flex min-h-0 flex-col items-center justify-center gap-1 rounded-full",
          "border-[3px] border-peach-300 bg-peach-100 disabled:opacity-60",
          "active:scale-[0.97] transition-transform",
        )}
        style={{ width: 232, height: 232 }}
      >
        <span className="text-[68px] font-semibold leading-none text-peach-700 tabular-nums">{count}</span>
        <span className="text-[13px] text-ink-600">ครั้ง</span>
      </button>
      <p className="text-center text-sm text-ink-600">
        {canEdit ? "แตะเมื่อรู้สึกลูกดิ้น" : "คุณมีสิทธิ์ดูอย่างเดียว"}
      </p>

      <p className="flex items-start gap-2 rounded-sm bg-cream-100 px-3 py-2.5 text-xs leading-relaxed text-ink-600">
        <AlertCircle size={15} strokeWidth={1.9} className="mt-0.5 shrink-0 text-ink-400" />
        ดิ้นรัวๆ ติดกันนับเป็น 1 ครั้ง · สะอึกไม่นับ
      </p>

      {failed && (
        <p role="alert" className="rounded-sm border border-danger bg-cream-100 px-3.5 py-3 text-sm">
          บันทึกครั้งล่าสุดไม่สำเร็จ ตรวจสัญญาณเน็ตแล้วแตะใหม่อีกครั้ง
        </p>
      )}

      {canEdit && (
        <div className="flex flex-col gap-2">
          {count > 0 && (
            <Button variant="ghost" onClick={undoOne}>
              <RotateCcw size={17} strokeWidth={1.9} />
              ลบครั้งล่าสุด
            </Button>
          )}
          <Button
            variant="secondary"
            loading={pending}
            onClick={() =>
              // ยังไม่ได้แตะสักครั้ง = ไม่มีอะไรให้เก็บ — แต่ 0 ครั้งในชั่วโมงเต็มต้องเก็บ
              // ซึ่งไม่มาถึงตรงนี้ เพราะครบชั่วโมงแล้วจะไปหน้าสรุปแทน
              count === 0 ? discard.execute({ sessionId: session.id }) : save()
            }
          >
            <Square size={16} strokeWidth={1.9} />
            {count === 0 ? "ยกเลิกรอบนี้" : "หยุดและบันทึก"}
          </Button>
          <p className="text-center text-xs text-ink-400">
            ครบ {MEAL_WINDOW_MIN / 60} ชั่วโมง ระบบหยุดให้เอง · ปิดจอได้
          </p>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-[10px] border border-cream-200 bg-white px-3 py-2.5">
      <span className="text-xs text-ink-600">{label}</span>
      <span className={cn("text-lg font-semibold tabular-nums", warn ? "text-danger" : "text-ink-900")}>
        {value}
      </span>
    </div>
  );
}
