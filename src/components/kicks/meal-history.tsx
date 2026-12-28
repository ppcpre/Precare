import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { dayMonth } from "@/lib/format";
import { MEAL_LABEL, isBelowMin, latestAttempt, windowEnd, type MealDay } from "@/lib/kick-meal";
import { DeleteKickSession } from "@/components/kicks/delete-session";

/** ลบแล้วสิ่งที่เปลี่ยนคือตัวเลขของมื้อนั้น ไม่มีค่าเฉลี่ยให้คำนวณใหม่เหมือนวิธีนับครบ 10 */
export const MEAL_DELETE_CONFIRM = "ลบแล้วกู้คืนไม่ได้";

/**
 * ประวัติวิธีหลังอาหาร — รายวัน แยกสามมื้อ
 *
 * แท่งคือยอดรวมของวัน สีแดงเมื่อมีมื้อที่ต่ำกว่าเกณฑ์ ไม่ใช่เพราะยอดรวมน้อย
 * (ยังไม่มีเกณฑ์รวมต่อวันที่เชื่อถือได้ — ดู src/lib/kick-meal.ts)
 *
 * มื้อที่ไม่ได้นับแสดง — ไม่ใช่ 0 เพราะ 0 แปลว่าลูกไม่ดิ้น
 */
export function MealHistory({ days, canEdit }: { days: MealDay[]; canEdit: boolean }) {
  if (days.length === 0) return null;
  const recent = days.slice(0, 7).reverse();
  const max = Math.max(...recent.map((d) => d.total ?? 0), 1);

  return (
    <div className="flex flex-col gap-3">
      {recent.length > 1 && (
        <div className="flex flex-col gap-3 rounded-md border border-cream-200 bg-white p-4 shadow-[var(--shadow-card)]">
          <span className="text-sm text-ink-600">รวมต่อวัน</span>
          <div className="flex items-end gap-1">
            {recent.map((d) => (
              <span key={d.day} className="flex flex-1 flex-col items-center gap-1.5">
                <span className="flex h-16 items-end">
                  <span
                    aria-hidden
                    style={{ height: `${Math.max(4, Math.round(((d.total ?? 0) / max) * 64))}px` }}
                    className={cn("block w-5 rounded-[5px]", d.anyLow ? "bg-danger" : "bg-peach-500")}
                  />
                </span>
                <span className="text-[10px] text-ink-400">{d.day.slice(8, 10)}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-sm text-ink-600">ย้อนหลัง</span>
        {days.map((d) => (
          <details
            key={d.day}
            className="group rounded-md border border-cream-200 bg-white shadow-[var(--shadow-card)]"
          >
            <summary className="flex cursor-pointer list-none items-center gap-1 p-3 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0 flex-[1.4] truncate text-sm text-ink-900">{dayMonth(`${d.day}T00:00:00`)}</span>
              {d.slots.map((s) => {
                const last = latestAttempt(s);
                const low = last != null && !last.open && isBelowMin(last.count);
                return (
                  <span key={s.meal} className="flex flex-1 flex-col items-center gap-px">
                    <span className="text-[11px] text-ink-400">{MEAL_LABEL[s.meal]}</span>
                    <span
                      className={cn(
                        "text-[15px] font-semibold tabular-nums",
                        low ? "text-danger" : last ? "text-ink-900" : "text-ink-400",
                      )}
                    >
                      {last ? last.count : "—"}
                    </span>
                  </span>
                );
              })}
              <span className="flex flex-1 flex-col items-end gap-px">
                <span className="text-[11px] text-ink-400">รวม</span>
                <span className="text-[15px] font-semibold tabular-nums text-ink-900">{d.total ?? "—"}</span>
              </span>
              <ChevronDown
                size={16}
                strokeWidth={1.9}
                aria-hidden
                className="ml-1 shrink-0 text-ink-400 transition-transform group-open:rotate-180"
              />
            </summary>

            {/* ทุกรอบของวันนั้น รวมชั่วโมงแรกที่ถูกนับต่อ — ลบได้ทีละรอบ */}
            <ul className="flex flex-col border-t border-cream-200 px-3">
              {d.slots.flatMap((s) =>
                s.attempts.map((a) => {
                  const label = `มื้อ${MEAL_LABEL[s.meal]} ${a.startedAt.slice(11, 16)}`;
                  return (
                    <li key={a.id} className="flex min-h-12 items-center gap-2 border-b border-cream-200 py-1.5 last:border-b-0">
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="text-sm text-ink-900">
                          {MEAL_LABEL[s.meal]} · {a.count} ครั้ง
                        </span>
                        <span className="text-xs text-ink-400 tabular-nums">
                          {a.startedAt.slice(11, 16)}–{windowEnd(a.startedAt).slice(11, 16)}
                          {a.strength != null && ` · แรง ${a.strength}/5`}
                        </span>
                      </span>
                      {canEdit && <DeleteKickSession id={a.id} label={label} confirmText={MEAL_DELETE_CONFIRM}
                      after="/kicks?m=meal" />}
                    </li>
                  );
                }),
              )}
            </ul>
          </details>
        ))}
      </div>
    </div>
  );
}
