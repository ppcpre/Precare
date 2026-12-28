"use client";

import { cn } from "@/lib/cn";
import { STRENGTH_LABELS } from "@/lib/kicks";

/**
 * ความแรง 1–5 — ใช้ทั้งสองวิธีนับ
 *
 * ตัวเลขจับเวลาและจำนวนได้ แต่ความแรงมีแต่แม่ที่รู้ และ "ดิ้นเบาลงกว่าเดิม"
 * เป็นสัญญาณที่ตัวเลขจับไม่ได้เลย (วิธีของ Count the Kicks)
 */
export function StrengthPicker({
  value,
  onChange,
  label = "วันนี้ลูกดิ้นแรงแค่ไหน",
}: {
  value: number | null;
  onChange: (v: number) => void;
  label?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm text-ink-600">{label}</span>
      <div className="flex gap-1.5">
        {STRENGTH_LABELS.map((text, i) => {
          const v = i + 1;
          const on = value === v;
          return (
            <button
              key={v}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(v)}
              className={cn(
                // min-w-0 จำเป็น: flex-1 มี min-width:auto ตามค่าตั้งต้น ข้อความยาวจะดันจนล้นขอบจอ
                "flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-sm border px-1 py-1.5",
                on ? "border-brown-500 bg-brown-100" : "border-cream-200 bg-white",
              )}
            >
              <span className={cn("text-[15px] font-semibold tabular-nums", on ? "text-brown-900" : "text-ink-600")}>
                {v}
              </span>
              <span className="w-full truncate text-center text-[10px] leading-tight text-ink-400">{text}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
