import { expect, test, type Page } from "@playwright/test";
import { completeOnboarding, gotoApp, signUp, tapAndSave, uniqueEmail } from "./helpers";

/**
 * นับลูกดิ้นแบบหลังอาหาร 3 มื้อ
 *
 * ต้องรอให้ครบชั่วโมงจริงไม่ได้ จึงเลื่อนนาฬิกาของเบราว์เซอร์แทน — ทำได้เพราะ
 * ทุกเวลาที่เก็บมาจากฝั่ง client (ดู localIso ใน src/lib/kicks.ts)
 * เซิร์ฟเวอร์จึงเห็นเวลาเดียวกับที่หน้าจอเห็น
 */

const BANNED = ["ปกติดี", "ปลอดภัย", "สบายใจได้", "ไม่ต้องกังวล", "ทุกอย่างเรียบร้อย"];

async function expectNoReassurance(page: Page) {
  const text = await page.locator("main").innerText();
  for (const word of BANNED) expect(text, `หน้านี้ห้ามมีคำว่า "${word}"`).not.toContain(word);
}

test("หลังอาหาร: ต่ำกว่าเกณฑ์ต้องบอกให้ติดต่อโรงพยาบาล แล้วนับต่ออีกชั่วโมงได้", async ({ page }) => {
  /**
   * 23:30 ของวันนี้ (เวลาไทย) — ชั่วโมงที่นับต่อจึงข้ามเที่ยงคืนทุกครั้งที่รัน
   * มื้อเย็นดึกที่นับต่อหลังเที่ยงคืนต้องยังเป็นของวันเดิม เคยหลุดไปเป็นวันใหม่
   * และเทสต์จับได้เฉพาะตอนบังเอิญรันใกล้เที่ยงคืน
   *
   * วันที่ต้องเป็นวันจริง เพราะ "วันนี้" ของเซิร์ฟเวอร์ใช้นาฬิกาจริง (เลื่อนได้แค่ฝั่งเบราว์เซอร์)
   */
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
  await page.clock.install({ time: new Date(`${today}T23:30:00+07:00`) });

  await signUp(page, uniqueEmail("kickmeal"), "แม่นับหลังอาหาร");
  await completeOnboarding(page, "ครอบครัวนับหลังอาหาร");

  await test.step("สลับไปวิธีหลังอาหาร เห็นสามมื้อ และทางไปหาหมอยังอยู่", async () => {
    await gotoApp(page, "/kicks?m=meal");
    await expect(page.getByRole("link", { name: "หลังอาหาร 3 มื้อ" })).toHaveAttribute("aria-current", "page");
    for (const meal of ["เช้า", "กลางวัน", "เย็น"]) {
      await expect(page.getByRole("button", { name: `เริ่มนับหลังมื้อ${meal}` })).toBeVisible();
    }
    await expect(page.getByText(/ให้ติดต่อโรงพยาบาลทันที/)).toBeVisible();
  });

  const tap = page.getByRole("button", { name: /บันทึกการดิ้น/ });

  await test.step("ชั่วโมงแรกได้ 2 ครั้ง = ต่ำกว่าเกณฑ์", async () => {
    await page.getByRole("button", { name: "เริ่มนับหลังมื้อเย็น" }).click();
    await expect(page.getByText("เหลือเวลา")).toBeVisible({ timeout: 30_000 });
    await tapAndSave(page, tap);
    await tapAndSave(page, tap);
    await expect(page.getByText("2 ครั้ง", { exact: true })).toBeVisible();

    await page.clock.fastForward("01:01:00");
    await expect(page.getByText("มื้อนี้ได้ 2 ครั้ง ไม่ถึง 3 ครั้ง")).toBeVisible();
    await expect(page.getByText(/ควรติดต่อโรงพยาบาล/)).toBeVisible();
    // ครบชั่วโมงแล้วต้องแตะเพิ่มไม่ได้ — ตัวเลขต้องเป็นของชั่วโมงนั้นเท่านั้น
    await expect(tap).toHaveCount(0);
    await expectNoReassurance(page);
  });

  await test.step("นับต่ออีก 1 ชั่วโมง ได้ 3 ครั้ง แล้วบันทึก", async () => {
    await page.getByRole("button", { name: "นับต่ออีก 1 ชั่วโมง" }).click();
    await expect(page.getByText("0 ครั้ง", { exact: true })).toBeVisible({ timeout: 30_000 });
    for (let i = 0; i < 3; i++) await tapAndSave(page, tap);

    await page.clock.fastForward("01:01:00");
    await expect(page.getByText("มื้อเย็น 3 ครั้ง")).toBeVisible();
    await expectNoReassurance(page);
    await page.getByRole("button", { name: "บันทึก", exact: true }).click();
  });

  await test.step("การ์ดวันนี้ใช้ชั่วโมงล่าสุด (แม้จะเริ่มหลังเที่ยงคืน) และยอดรวมตรงกับที่เห็น", async () => {
    const today = page.getByRole("region", { name: "วันนี้" });
    await expect(today).toBeVisible({ timeout: 30_000 });
    // ค่าจากเซิร์ฟเวอร์ ไม่ใช่จากหน้าจอที่นับไว้ — พิสูจน์ว่าทุกการแตะถึงฐานข้อมูล
    await expect(today.getByText("3 ครั้ง", { exact: true })).toBeVisible();
    await expect(today.getByText("รวม 3 ครั้ง")).toBeVisible();
    // มื้อที่ยังไม่นับยังเป็นปุ่ม ไม่ใช่ 0 ครั้ง
    await expect(page.getByRole("button", { name: "เริ่มนับหลังมื้อกลางวัน" })).toBeVisible();
  });

  await test.step("เปิดหน้าใหม่โดยไม่ระบุวิธี ต้องกลับมาที่วิธีหลังอาหารเอง", async () => {
    await gotoApp(page, "/kicks");
    await expect(page.getByRole("link", { name: "หลังอาหาร 3 มื้อ" })).toHaveAttribute("aria-current", "page");
  });
});
