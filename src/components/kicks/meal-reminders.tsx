"use client";

import { useState } from "react";
import { useAction } from "next-safe-action/hooks";
import { cn } from "@/lib/cn";
import { setKickMealReminder } from "@/actions/kick-reminder";
import { MEALS, MEAL_LABEL, type Meal } from "@/lib/kick-meal";

/** เวลาตั้งต้นตอนเปิด — ราวครึ่งชั่วโมงหลังมื้อทั่วไป แก้ได้ทันที */
const DEFAULT_AT: Record<Meal, string> = { breakfast: "08:30", lunch: "13:00", dinner: "19:00" };

/**
 * ตั้งเตือนสามมื้อ — บันทึกทันทีที่สลับหรือเปลี่ยนเวลา ไม่มีปุ่มบันทึก
 * (ของสามแถว ปุ่มบันทึกแยกคือขั้นตอนที่ลืมกดได้)
 */
export function MealReminders({ initial }: { initial: Partial<Record<Meal, string>> }) {
  const [times, setTimes] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const save = useAction(setKickMealReminder, {
    onError: ({ error: e }) => setError(e.serverError ?? "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง"),
    onSuccess: () => setError(null),
  });

  function set(meal: Meal, at: string | null) {
    setTimes((cur) => ({ ...cur, [meal]: at ?? undefined }));
    save.execute({ meal, at });
  }

  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col rounded-md border border-cream-200 bg-white px-4 shadow-[var(--shadow-card)]">
        {MEALS.map((meal, i) => {
          const at = times[meal];
          const on = at != null;
          return (
            <li
              key={meal}
              className={cn(
                "flex min-h-16 items-center justify-between gap-3 py-2.5",
                i < MEALS.length - 1 && "border-b border-cream-200",
              )}
            >
              <span className="text-[15px] font-medium text-ink-900">หลังมื้อ{MEAL_LABEL[meal]}</span>
              <span className="flex items-center gap-2">
                {on && (
                  <label className="flex min-h-11 items-center">
                    <span className="sr-only">เวลาเตือนมื้อ{MEAL_LABEL[meal]}</span>
                    <input
                      type="time"
                      value={at}
                      onChange={(e) => e.target.value && set(meal, e.target.value)}
                      className="h-11 rounded-sm border border-cream-200 bg-white px-2 text-base text-ink-900 tabular-nums"
                    />
                  </label>
                )}
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={`เตือนมื้อ${MEAL_LABEL[meal]}`}
                  onClick={() => set(meal, on ? null : DEFAULT_AT[meal])}
                  className="flex h-11 shrink-0 items-center"
                >
                  <span
                    className={cn(
                      "relative h-[26px] w-11 rounded-full transition-colors",
                      on ? "bg-brown-700" : "bg-cream-200",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-[3px] size-5 rounded-full bg-white transition-all",
                        on ? "right-[3px]" : "left-[3px]",
                      )}
                    />
                  </span>
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      {error && (
        <p role="alert" className="rounded-sm border border-danger bg-cream-100 px-3.5 py-3 text-sm">
          {error}
        </p>
      )}
      <p className="text-center text-xs text-ink-400">มื้อที่นับไปแล้ววันนี้จะไม่เตือนซ้ำ</p>
    </div>
  );
}
