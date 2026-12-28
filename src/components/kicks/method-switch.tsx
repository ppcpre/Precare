import Link from "next/link";
import { cn } from "@/lib/cn";

export type KickMethod = "ten" | "meal";

/**
 * สลับวิธีนับ — เป็นลิงก์ ไม่ใช่ state ของหน้า
 *
 * ไม่ต้องมีปุ่ม "จำค่านี้" เพราะหน้าเปิดมาที่วิธีที่ครอบครัวนับล่าสุดเอง
 * (ดู lastKickKind) — คนที่สลับไปดูแล้วไม่ได้นับ วันหลังก็ยังเจอวิธีเดิม
 */
export function MethodSwitch({ method }: { method: KickMethod }) {
  const items: [KickMethod, string][] = [
    ["ten", "ครบ 10 ครั้ง"],
    ["meal", "หลังอาหาร 3 มื้อ"],
  ];
  return (
    <nav aria-label="วิธีนับ" className="flex gap-1 rounded-[10px] bg-cream-100 p-1">
      {items.map(([m, label]) => {
        const on = m === method;
        return (
          <Link
            key={m}
            href={`/kicks?m=${m}`}
            replace
            prefetch={false}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex min-h-11 flex-1 items-center justify-center rounded-lg text-[13px] whitespace-nowrap",
              on
                ? "bg-white font-medium text-brown-900 shadow-[var(--shadow-card)]"
                : "text-ink-600 hover:text-ink-900",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
