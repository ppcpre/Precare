import Link from "next/link";
import { redirect } from "next/navigation";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { ChevronLeft } from "lucide-react";
import { requireFamilyContext, listMyKickMealReminders } from "@/lib/queries";
import { PushToggle } from "@/components/push-toggle";
import { MealReminders } from "@/components/kicks/meal-reminders";
import { MEALS, type Meal } from "@/lib/kick-meal";

export const metadata = { title: "เตือนนับลูกดิ้น · Pre Care" };

/**
 * เตือนให้นับลูกดิ้นหลังอาหาร — ของคนตั้งคนเดียว
 * viewer เข้าได้ ตั้งให้เครื่องตัวเองได้ (ไม่ได้แก้ข้อมูลของครอบครัว)
 */
export default async function KickRemindersPage() {
  let ctx;
  try {
    ctx = await requireFamilyContext("viewer");
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    if (msg === "UNAUTHENTICATED") redirect("/login");
    if (msg === "NO_ACTIVE_FAMILY") redirect("/onboarding");
    throw e;
  }

  const [rows, { env }] = await Promise.all([
    listMyKickMealReminders(ctx.db, ctx.familyId, ctx.user.id),
    getCloudflareContext({ async: true }),
  ]);
  const initial: Partial<Record<Meal, string>> = {};
  for (const r of rows) {
    if ((MEALS as readonly string[]).includes(r.meal)) initial[r.meal as Meal] = r.at;
  }

  return (
    <div className="flex flex-col gap-3">
      <header className="flex items-center gap-1">
        <Link
          href="/kicks?m=meal"
          aria-label="กลับหน้านับลูกดิ้น"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-ink-600 hover:bg-cream-100"
        >
          <ChevronLeft size={22} />
        </Link>
        <h1 className="text-lg font-semibold text-ink-900">เตือนนับลูกดิ้น</h1>
      </header>

      <MealReminders initial={initial} />
      <PushToggle vapidPublicKey={env.VAPID_PUBLIC_KEY ?? ""} />
    </div>
  );
}
