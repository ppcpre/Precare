import { AlertCircle, Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { MEAL_LABEL, MEAL_WINDOW_MIN, isBelowMin, latestAttempt, windowEnd, type MealDay } from "@/lib/kick-meal";
import { StartKickButton } from "@/components/kicks/start-button";
import { DeleteKickSession } from "@/components/kicks/delete-session";
import { MEAL_DELETE_CONFIRM } from "@/components/kicks/meal-history";

/**
 * การ์ด "วันนี้" ของวิธีหลังอาหาร — สามแถวเสมอ มื้อที่ยังไม่นับมีปุ่มเริ่มในแถวนั้นเลย
 *
 * ข้อความตั้งใจให้น้อย: กติกาการนับอยู่ในหน้านับแล้ว ตรงนี้บอกแค่ว่าเริ่มเมื่อไหร่ นานแค่ไหน
 */
export function MealToday({ day, canEdit }: { day: MealDay; canEdit: boolean }) {
  return (
    <section
      aria-label="วันนี้"
      className="flex flex-col gap-1 rounded-md border border-cream-200 bg-white p-4 shadow-[var(--shadow-card)]"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink-900">วันนี้</h2>
        {day.total != null && <span className="text-sm text-ink-600">รวม {day.total} ครั้ง</span>}
      </div>

      <ul className="flex flex-col">
        {day.slots.map((slot, i) => {
          const last = latestAttempt(slot);
          const low = last != null && !last.open && isBelowMin(last.count);
          return (
            <li
              key={slot.meal}
              className={cn(
                "flex min-h-16 items-center justify-between gap-3 py-2.5",
                i < day.slots.length - 1 && "border-b border-cream-200",
              )}
            >
              <span className="flex flex-col gap-0.5">
                <span className="text-[15px] font-medium text-ink-900">{MEAL_LABEL[slot.meal]}</span>
                <span className="text-xs text-ink-400 tabular-nums">
                  {last
                    ? `${last.startedAt.slice(11, 16)}–${windowEnd(last.startedAt).slice(11, 16)}${
                        last.strength != null ? ` · แรง ${last.strength}/5` : ""
                      }`
                    : "ยังไม่ได้นับ"}
                </span>
              </span>
              {last ? (
                <span className="flex items-center gap-2">
                  <span
                    className={cn(
                      "text-base font-semibold tabular-nums",
                      low ? "text-danger" : "text-ink-900",
                    )}
                  >
                    {last.count} ครั้ง
                  </span>
                  {low ? (
                    <AlertCircle size={18} strokeWidth={2} className="text-danger" aria-label="ต่ำกว่าเกณฑ์" />
                  ) : last.open ? null : (
                    <Check size={18} strokeWidth={2} className="text-success" aria-hidden />
                  )}
                  {canEdit && !last.open && (
                    <DeleteKickSession
                      id={last.id}
                      label={`มื้อ${MEAL_LABEL[slot.meal]} ${last.startedAt.slice(11, 16)}`}
                      confirmText={MEAL_DELETE_CONFIRM}
                      after="/kicks?m=meal"
                    />
                  )}
                </span>
              ) : canEdit ? (
                <StartKickButton meal={slot.meal} />
              ) : null}
            </li>
          );
        })}
      </ul>

      <p className="text-xs text-ink-400">เริ่มหลังกินเสร็จ นับ {MEAL_WINDOW_MIN / 60} ชั่วโมง</p>
    </section>
  );
}
