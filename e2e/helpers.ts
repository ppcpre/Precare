import { expect, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";

/** อีเมลไม่ซ้ำต่อรัน — เทสต์เขียนลง D1 ตัวเดียวกัน ถ้าใช้อีเมลตายตัวจะชนกันเอง */
export const uniqueEmail = (tag: string) =>
  `e2e-${tag}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}@example.test`;

export const PASSWORD = "e2e-Passw0rd!";

/** วันที่ ISO ย้อนหลัง n วันจากวันนี้ */
/**
 * วันที่ตามเวลาไทย ย้อนจากวันนี้ — ต้องตรงกับ "วันนี้" ของเบราว์เซอร์ (timezoneId: Asia/Bangkok)
 *
 * เดิมใช้วันที่ของเครื่องที่รันเทสต์ ซึ่งบน CI เป็น UTC: ตั้งแต่เที่ยงคืนถึง 7 โมงเช้าเวลาไทย
 * สองฝั่งเห็นคนละวัน "เมื่อวาน" ของเทสต์จึงเป็นเมื่อวานซืนของแอป (food.spec ล้มตอน 00:12)
 * ไทยไม่มีเวลาออมแสง บวก 7 ชั่วโมงตรงๆ ได้
 */
export function daysAgo(n: number) {
  return new Date(Date.now() + 7 * 3600_000 - n * 86_400_000).toISOString().slice(0, 10);
}

/**
 * สามวันที่สำหรับทดสอบการจัดกลุ่มตามเดือน/วัน — สองใบเดือนเดียวกัน อีกใบคนละเดือน
 *
 * ห้ามใช้ daysAgo(2) กับ daysAgo(4) แล้วสมมติว่าอยู่เดือนเดียวกัน: จริงเฉพาะ
 * ตอนรันหลังวันที่ 5 ของเดือน วันที่ 4 ต.ค. 2026 daysAgo(4) ตกไปเป็น ก.ย.
 * หัวเดือนกลายเป็นสามกลุ่ม แล้ว CI แดงทั้งที่โค้ดของแอปไม่ได้เปลี่ยนอะไรเลย
 */
export function groupingDates() {
  const now = new Date();
  // ต้นเดือนให้ถอยไปสิบวันก่อน เพื่อให้ยังเหลือที่ถอยอีกสองวันในเดือนเดียวกัน
  const anchor = now.getDate() >= 5 ? now : new Date(now.getTime() - 10 * 86_400_000);
  const minus = (d: number) =>
    new Date(anchor.getTime() - d * 86_400_000).toISOString().slice(0, 10);
  return { recent: minus(0), sameMonth: minus(2), otherMonth: minus(40) };
}

export function daysAhead(n: number) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * สร้างไฟล์ PNG จริงในหน่วยความจำ ด้วยเนื้อภาพแบบ noise
 *
 * ไม่ commit ไฟล์รูปเข้า repo เพราะต้องคุมขนาดพิกเซลกับจำนวนไบต์ให้ตรงกับที่
 * เทสต์ต้องการ ขนาดต้องเกิน PHOTO_EDGE (1600) ถึงจะได้เดินผ่าน path ย่อรูปจริง
 *
 * ที่ต้องเป็น noise ไม่ใช่ gradient เพราะ gradient บีบอัดได้ดีมาก webp
 * ที่ย่อแล้วเหลือหลักสิบ KB ซึ่งเล็กกว่า bodySizeLimit เดิม (1 MB) เยอะ
 * เทสต์เลยผ่านทั้งที่ลิมิตพัง — พิสูจน์มาแล้วด้วยการใส่บั๊กกลับเข้าไป
 * noise บีบไม่ลง จึงใกล้เคียงรูปถ่ายจากมือถือจริงและกดดัน body limit ได้จริง
 *
 * ใช้ PRNG ที่ seed ได้ ไม่ใช่ Math.random เพื่อให้ขนาดไฟล์ซ้ำเดิมทุกครั้ง
 */
export function makePng(width: number, height: number, seed = 0): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const t = Buffer.from(type, "ascii");
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
    return Buffer.concat([len, t, data, crc]);
  };

  // xorshift32 — เร็วพอสำหรับ 7.5 ล้าน byte และให้ผลเดิมทุกครั้งที่ seed เท่ากัน
  let state = (seed + 1) * 2654435761 % 4294967296 || 1;
  const next = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) & 0xff;
  };

  const raw = Buffer.alloc(height * (width * 3 + 1));
  let p = 0;
  for (let y = 0; y < height; y++) {
    raw[p++] = 0;
    for (let x = 0; x < width; x++) {
      raw[p++] = next();
      raw[p++] = next();
      raw[p++] = next();
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 1 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}


/**
 * รอจน React ผูก event handler เสร็จ ก่อนจะไปแตะอะไรบนหน้า
 *
 * Playwright ถือว่า navigation จบตอน load event ซึ่งเกิดก่อน hydrate
 * คลิกหรือเลือกไฟล์ในช่วงนั้นจะ "สำเร็จ" ในสายตา Playwright แต่ handler
 * ของ React ยังไม่ติด event เลยหายไปเงียบๆ แล้วเทสต์จะ fail แบบสับสน
 * เหมือนโค้ดพัง ทั้งที่ไม่ได้พัง — เจอมาแล้วทั้งกับ signup และหน้าอัปโหลดรูป
 *
 * ตรวจจาก __reactProps ซึ่งเป็น internal ของ React จริง แต่เป็นสัญญาณเดียว
 * ที่ใช้ได้กับทุกหน้าโดยไม่ต้องไปเติม data attribute ลงโค้ด production
 * ถ้า React เปลี่ยนชื่อ key เทสต์จะ fail ตรงนี้พร้อมข้อความชัดเจน
 */
export async function waitForHydration(page: Page) {
  const problems = watchTransport(page);
  if (await hydrated(page)) return;

  // ถ้าเจอ request ที่ตายกลางทาง แปลว่าเป็นปัญหาขนส่ง ไม่ใช่หน้าพัง
  // (wrangler dev มีบั๊ก ProxyWorker ที่ตัดการเชื่อมต่อเป็นครั้งคราว — docs/tech-notes.md §3.10)
  // โหลดใหม่หนึ่งครั้งเท่านั้น ถ้ายังไม่ขึ้นอีกก็ปล่อยให้ fail
  // จงใจไม่ retry เวลาไม่มี request ตาย เพราะนั่นคือหน้าพังจริง ต้องแดงทันที
  const transportDied = problems.some((p) => p.startsWith("requestfailed"));
  if (transportDied) {
    problems.length = 0;
    await page.reload();
    if (await hydrated(page)) return;
  }

  throw new Error(
    `หน้า ${page.url()} ไม่ hydrate ภายใน ${HYDRATE_TIMEOUT / 1000} วินาที` +
      (transportDied ? " (โหลดใหม่แล้วหนึ่งครั้ง)" : "") +
      "\n" +
      (problems.length
        ? `สิ่งที่พังระหว่างโหลด:\n  ${problems.slice(0, 8).join("\n  ")}`
        : "ไม่มี request ไหนพังและไม่มี error ใน console — " +
          "แปลว่าหน้านี้อาจไม่มี client component เลย หรือ hydrate ช้าผิดปกติ"),
  );
}

const HYDRATE_TIMEOUT = 20_000;

/** true ถ้า React ผูก handler เสร็จภายในเวลาที่กำหนด */
function hydrated(page: Page) {
  return page
    .waitForFunction(
      () => {
        /**
         * ดูทุก element ที่ควรมี handler ไม่ใช่แค่ตัวแรก
         *
         * เดิมเช็ค querySelector("button, input") ตัวเดียว ซึ่งพังสองแบบ:
         * หน้าแรกที่อายุครรภ์ 24 สัปดาห์ไม่มีปุ่มหรือช่องกรอกเลยแม้แต่อันเดียว
         * (ปุ่มอธิบายวิธีวัดโผล่แค่สัปดาห์ <= 22) จึงรอจนหมดเวลาแล้วฟ้องว่า
         * หน้าไม่ hydrate ทั้งที่ hydrate ไปแล้ว — และถ้าตัวแรกเป็นปุ่มที่
         * ไม่มี handler ของตัวเอง ก็ได้ผลเดียวกัน
         *
         * ลิงก์นับด้วยเพราะ next/link ผูก onClick ของตัวเองตอน hydrate
         * ทุกหน้าในแอปมีลิงก์อยู่แล้วอย่างน้อยในแถบเมนู
         */
        const bound = (el: Element) => {
          const key = Object.keys(el).find((k) => k.startsWith("__reactProps"));
          if (!key) return false;
          const props = (el as unknown as Record<string, Record<string, unknown>>)[key];
          return Boolean(props.onClick ?? props.onChange ?? props.onSubmit);
        };

        // ปุ่มกับช่องกรอกมาก่อน เพราะนั่นคือสิ่งที่เทสต์กำลังจะไปแตะ
        const controls = [...document.querySelectorAll("button, input")];
        if (controls.length > 0) return controls.some(bound);
        // ไม่มีเลยก็ยอมรับลิงก์ — ไม่งั้นหน้าที่อ่านอย่างเดียวรอจนหมดเวลาเปล่าๆ
        return [...document.querySelectorAll("a[href]")].some(bound);
      },
      undefined,
      { timeout: HYDRATE_TIMEOUT },
    )
    .then(
      () => true,
      () => false,
    );
}

const watched = new WeakMap<Page, string[]>();

/**
 * เก็บ request ที่ตายและ error ใน console ไว้ใช้ตอน hydrate ไม่ผ่าน
 *
 * ข้อความ "ไม่ hydrate ภายใน 20 วินาที" เฉยๆ บอกไม่ได้ว่าโค้ดพัง
 * หรือ dev server ตัดการเชื่อมต่อ — สองอย่างนี้ต้องแก้คนละทาง
 * และบน CI เราย้อนไปดูหน้าจอตอนนั้นไม่ได้ จึงต้องเก็บหลักฐานไว้ตั้งแต่แรก
 */
function watchTransport(page: Page) {
  const existing = watched.get(page);
  if (existing) return existing;

  const problems: string[] = [];
  watched.set(page, problems);
  page.on("requestfailed", (r) => {
    const why = r.failure()?.errorText ?? "";
    // ERR_ABORTED คือคำขอที่เบราว์เซอร์ยกเลิกเอง เช่น Next prefetch ลิงก์ (?_rsc=)
    // ตอนเปลี่ยนหน้า ไม่ใช่การเชื่อมต่อหลุด ถ้านับด้วย ข้อความจะบอกผิดว่า
    // "request ตายกลางทาง" แล้วไปโหลดหน้าใหม่ทั้งที่ปัญหาจริงอยู่ที่อื่น
    // (เจอตอนเขียนเทสต์ใบเสร็จ: หน้าไม่มีปุ่มเลย แต่ข้อความชี้ไปที่ prefetch)
    if (why.includes("ERR_ABORTED")) return;
    problems.push(`requestfailed ${r.method()} ${r.url()} — ${why}`);
  });
  page.on("response", (r) => {
    if (r.status() >= 400) problems.push(`http ${r.status()} ${r.url()}`);
  });
  page.on("pageerror", (e) => problems.push(`pageerror ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") problems.push(`console ${m.text().slice(0, 200)}`);
  });
  return problems;
}

/** goto แล้วรอ hydrate — ใช้ตัวนี้แทน page.goto เสมอในเทสต์ */
export async function gotoApp(page: Page, path: string) {
  // ต้องดักก่อน goto — chunk ที่ตายจะตายระหว่างโหลดหน้า ถ้าไปดักทีหลัง
  // จะไม่เห็นอะไรเลยแล้วรายงานผิดว่า "ไม่มี request ไหนพัง"
  // (เขียนดักทีหลังมาแล้วรอบหนึ่ง เทสต์พิสูจน์จับได้)
  watchTransport(page).length = 0;
  await page.goto(path);
  await waitForHydration(page);
}

/** สมัครสมาชิกใหม่ — จบที่ /onboarding เพราะยังไม่มีครอบครัว */
export async function signUp(page: Page, email: string, name = "แม่ทดสอบ") {
  await gotoApp(page, "/signup");
  await page.getByLabel("ชื่อ-นามสกุล").fill(name);
  await page.getByLabel("อีเมล", { exact: true }).fill(email);
  await page.getByLabel("รหัสผ่าน", { exact: true }).fill(PASSWORD);
  // หน้าสมัครแยกความยินยอมเป็นสามข้อ ติ๊กเฉพาะสองข้อที่จำเป็น
  // ข้อที่สาม (อีเมลแจ้งเตือน) จงใจไม่ติ๊ก เพื่อให้เส้นทางปกติของเทสต์
  // เป็นเส้นทางของคนที่ปฏิเสธสิ่งที่ไม่บังคับ ซึ่งต้องใช้งานได้เหมือนกัน
  const consent = page.getByRole("checkbox");
  await consent.nth(0).check();
  await consent.nth(1).check();
  await page.getByRole("button", { name: "สมัครสมาชิก" }).click();
  await page.waitForURL(/\/onboarding/, { timeout: 30_000 });
}

export async function logIn(page: Page, email: string) {
  await gotoApp(page, "/login");
  await page.getByLabel("อีเมล", { exact: true }).fill(email);
  await page.getByLabel("รหัสผ่าน", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "เข้าสู่ระบบ", exact: true }).click();
}

/**
 * เชิญคนเข้าครอบครัวแล้วให้เขากดรับจริง — คืน page ของสมาชิกใหม่
 *
 * ผ่าน browser context แยก เพราะ session ของสองคนต้องไม่ปนกัน
 * ผู้เรียกต้องปิด ctx เองเมื่อใช้เสร็จ
 */
export async function inviteMember(
  owner: Page,
  browser: Browser,
  email: string,
  name: string,
): Promise<{ page: Page; ctx: BrowserContext }> {
  await gotoApp(owner, "/family/invite");
  await owner.getByLabel("อีเมลผู้ถูกเชิญ").fill(email);
  await owner.getByRole("button", { name: "สร้างลิงก์เชิญ" }).click();
  const url = (await owner.getByText(/\/invite\//).first().innerText()).trim();

  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signUp(page, email, name);
  await page.goto(new URL(url.startsWith("http") ? url : `http://x${url}`).pathname);
  await page.getByRole("button", { name: /รับคำเชิญ|เข้าร่วม/ }).first().click();
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
  return { page, ctx };
}

/** ผ่าน onboarding wizard ให้จบ แล้วมีครรภ์อายุ ~24 สัปดาห์ */
export async function completeOnboarding(page: Page, familyName: string) {
  await page.getByRole("button", { name: "เริ่มเลย" }).click();
  await page.getByLabel("ชื่อครอบครัว").fill(familyName);
  await page.getByRole("button", { name: "ถัดไป" }).click();
  // ขั้นนี้ต้องเลือกก่อนว่าตั้งครรภ์หรือไม่ — ช่องวันที่จะโผล่ก็ต่อเมื่อเลือกว่าตั้งครรภ์
  await page.getByRole("button", { name: "กำลังตั้งครรภ์" }).click();
  await page.getByLabel(/วันประจำเดือนครั้งสุดท้าย/).fill(daysAgo(168));
  await page.getByRole("button", { name: "ถัดไป" }).click();
  await page.getByRole("button", { name: "เริ่มใช้ Pre Care" }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
  await expectWeek(page, 24);
}

/**
 * ยึด accessible name ของ progressbar แทนข้อความในการ์ด
 * ข้อความจริงคือ "อายุครรภ์ 24 สัปดาห์ 0 วัน" ซึ่งแตกเป็นหลาย node
 * และเปลี่ยนได้ทุกครั้งที่ปรับ copy — aria-label ผูกกับความหมาย ไม่ใช่การจัดหน้า
 */
export async function expectWeek(page: Page, week: number) {
  await expect(
    page.getByRole("progressbar", { name: new RegExp(`สัปดาห์ที่ ${week}`) }),
  ).toBeVisible();
}

type FilePayload = { name: string; mimeType: string; buffer: Buffer };

/**
 * เลือกไฟล์ผ่านทางที่ผู้ใช้จริงเดิน: กดปุ่ม -> file chooser -> เลือกไฟล์
 *
 * ไม่ใช้ setInputFiles ตรงๆ กับ input ที่ซ่อนอยู่ เพราะแบบนั้นข้ามปุ่มไปเลย
 * ทางนี้ได้ทดสอบว่าปุ่มเปิด file picker ได้จริงไปด้วยในตัว
 */
export async function pickFiles(page: Page, files: FilePayload[]) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    page.getByRole("button", { name: "เลือกไฟล์", exact: true }).click(),
  ]);
  await chooser.setFiles(files);
}

/**
 * แตะปุ่มบนหน้าที่ขยับตัวเลขก่อนเซิร์ฟเวอร์ตอบ (นับลูกดิ้น จับเวลาการบีบตัว) แล้วรอให้คำขอของ**การแตะนี้**ถึงฐานข้อมูล
 *
 * ตัวเลขบนจอพิสูจน์แค่ว่า React ทำงาน ไม่ได้พิสูจน์ว่าเก็บลงฐานแล้ว
 * ถ้าแตะแล้วเปลี่ยนหน้าทันที เบราว์เซอร์จะยกเลิกคำขอที่ยังค้าง
 *
 * ผูกกับคำขอที่การคลิกนี้สร้าง ไม่ใช่ waitForResponse เฉยๆ ซึ่งจะได้คำตอบของการแตะครั้งก่อน
 * และไม่รอ response.finished() — สตรีม RSC ของ server action ปิดไม่ทัน เทสต์จะค้าง
 */
export async function tapAndSave(page: Page, button: Locator) {
  const req = page.waitForRequest((r) => r.method() === "POST");
  await button.click();
  await (await req).response();
}
