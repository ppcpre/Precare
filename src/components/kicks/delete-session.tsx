"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Trash2 } from "lucide-react";
import { deleteKickSession } from "@/actions/kicks";

/**
 * ลบรอบที่นับไปแล้ว
 *
 * ถามยืนยันก่อนเสมอ — ลบแล้วไม่มีทางกู้ และการลบทำให้ค่าเฉลี่ยของตัวเอง
 * เปลี่ยนไปด้วย ซึ่งกระทบทั้งป้าย "ช้ากว่าปกติของคุณ" และหน้าสรุปให้หมอดู
 */
export function DeleteKickSession({
  id,
  label,
  confirmText = "ค่าเฉลี่ยของคุณจะคำนวณใหม่จากรอบที่เหลือ",
  after,
}: {
  id: string;
  label: string;
  /** ผลของการลบที่ต้องบอกก่อนกด — สองวิธีนับเสียของต่างกัน */
  confirmText?: string;
  /**
   * หน้าที่จะไปหลังลบ — ไม่ใส่ = โหลดหน้าเดิมใหม่
   * วิธีหลังอาหารต้องใส่ เพราะ /kicks เฉยๆ เลือกวิธีจากรอบล่าสุดที่เหลือ
   * ลบรอบหลังอาหารรอบสุดท้ายแล้วหน้าจะเด้งไปวิธีนับครบ 10 เอง
   */
  after?: string;
}) {
  const router = useRouter();
  const { execute, isPending } = useAction(deleteKickSession, {
    onSuccess: () => (after ? router.replace(after) : router.refresh()),
  });

  return (
    <button
      type="button"
      aria-label={`ลบรอบ ${label}`}
      disabled={isPending}
      onClick={() => {
        if (confirm(`ลบรอบ ${label}? ${confirmText}`)) {
          execute({ sessionId: id });
        }
      }}
      className="-m-2 flex size-11 shrink-0 items-center justify-center rounded-sm text-ink-400 hover:bg-cream-100 disabled:opacity-50"
    >
      <Trash2 size={16} strokeWidth={1.9} />
    </button>
  );
}
