import { cn } from "@/lib/cn";
import { dayMonth } from "@/lib/format";
import { MEAL_LABEL, isBelowMin, latestAttempt, type MealDay } from "@/lib/kick-meal";

/**
 * ประวัติวิธีหลังอาหาร — รายวัน แยกสามมื้อ
 *
 * แท่งคือยอดรวมของวัน สีแดงเมื่อมีมื้อที่ต่ำกว่าเกณฑ์ ไม่ใช่เพราะยอดรวมน้อย
 * (ยังไม่มีเกณฑ์รวมต่อวันที่เชื่อถือได้ — ดู src/lib/kick-meal.ts)
 *
 * มื้อที่ไม่ได้นับแสดง — ไม่ใช่ 0 เพราะ 0 แปลว่าลูกไม่ดิ้น
 */
export function MealHistory({ days }: { days: MealDay[] }) {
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
          <div
            key={d.day}
            className="flex items-center gap-1 rounded-md border border-cream-200 bg-white p-3 shadow-[var(--shadow-card)]"
          >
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
          </div>
        ))}
      </div>
    </div>
  );
}
