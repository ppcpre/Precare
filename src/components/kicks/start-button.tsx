"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { startKickSession } from "@/actions/kicks";
import { localIso } from "@/lib/kicks";
import { MEAL_LABEL, type Meal } from "@/lib/kick-meal";

/**
 * ปุ่มเริ่มนับ — ใส่ meal = นับหลังอาหารมื้อนั้น 1 ชั่วโมง, ไม่ใส่ = นับครบ 10 ครั้ง
 * แบบมื้อเป็นปุ่มเล็กในแถวของมื้อ จึงต้องมีชื่อมื้อใน aria-label ให้แยกกันออก
 */
export function StartKickButton({ meal }: { meal?: Meal }) {
  const router = useRouter();
  const { execute, isPending, result } = useAction(startKickSession, {
    onSuccess: () => router.refresh(),
  });

  return (
    <div className="flex flex-col gap-2">
      {result.serverError && (
        <p role="alert" className="rounded-sm border border-danger bg-cream-100 px-3.5 py-3 text-sm">
          {result.serverError}
        </p>
      )}
      <Button
        full={!meal}
        variant={meal ? "secondary" : "primary"}
        loading={isPending}
        aria-label={meal ? `เริ่มนับหลังมื้อ${MEAL_LABEL[meal]}` : undefined}
        onClick={() => execute({ at: localIso(), meal })}
      >
        <Play size={meal ? 15 : 18} strokeWidth={2} />
        เริ่มนับ
      </Button>
    </div>
  );
}
