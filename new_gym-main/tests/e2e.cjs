// Browser end-to-end test: drives the real UI in headless Chrome through every main workflow.
// Leaves sample sport types, trainers, members and payments behind (tagged with a number).
// Setup once: npm install --no-save playwright   (uses your installed Google Chrome)
// Usage:      node tests/e2e.cjs [outDir]          (screenshots of failures go to outDir)
const path = require("path");
const fs = require("fs");
const zlib = require("zlib");
const { chromium } = require("playwright");

const APP = "http://localhost:3000";
const outDir = process.argv[2] || path.join(__dirname, "output");
fs.mkdirSync(outDir, { recursive: true });
const tag = Date.now().toString().slice(-5);

// --- a small valid PNG to upload (64x64, solid green)
function png(w, h, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([r, g, b], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
const imgPath = path.join(outDir, "test-image.png");
fs.writeFileSync(imgPath, png(64, 64, [0, 171, 85]));

const results = [];
const issues = [];
let page;
let currentStep = "";

async function step(name, fn) {
  currentStep = name;
  try {
    await fn();
    results.push(["PASS", name]);
    console.log("PASS ", name);
  } catch (e) {
    results.push(["FAIL", name, e.message.split("\n")[0]]);
    console.log("FAIL ", name, "->", e.message.split("\n").slice(0, 3).join(" | "));
    await page.screenshot({ path: path.join(outDir, `fail-${results.length}.png`), fullPage: true }).catch(() => {});
    await page.keyboard.press("Escape").catch(() => {});
  }
}
const expectVisible = async (locator, timeout = 8000) => locator.first().waitFor({ state: "visible", timeout });
const snack = (text) => page.locator("#notistack-snackbar", { hasText: text });
const dialog = () => page.getByRole("dialog");
const field = (label) => dialog().getByLabel(label);

// MUI select inside the dialog: open by its label, then click the option
async function pick(label, option) {
  const control = dialog().locator(".MuiFormControl-root", { has: page.locator("label", { hasText: label }) }).locator('[role="button"]').first();
  await control.click();
  await page.getByRole("option", { name: option }).first().click();
  await page.getByRole("listbox").waitFor({ state: "hidden", timeout: 5000 });
}
async function typeDate(label, text) {
  const input = field(label);
  await input.click();
  await input.press("Control+A");
  await input.pressSequentially(text, { delay: 20 });
}
async function goto(p) {
  await page.goto(APP + p, { waitUntil: "networkidle" });
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await context.newPage();
  page.on("console", (m) => m.type() === "error" && issues.push(`[console] (${currentStep}) ${m.text().split("\n")[0].slice(0, 200)}`));
  page.on("pageerror", (e) => issues.push(`[exception] (${currentStep}) ${e.message.slice(0, 200)}`));
  page.on("response", (r) => r.status() >= 500 && issues.push(`[http ${r.status()}] (${currentStep}) ${r.request().method()} ${r.url()}`));
  page.on("requestfailed", (r) => !/favicon|iconify|google/.test(r.url()) && r.failure()?.errorText !== "net::ERR_ABORTED" && issues.push(`[netfail] (${currentStep}) ${r.url()} ${r.failure()?.errorText}`));

  // ---------------------------------------------------------------- auth
  await step("unauthenticated visit to /dashboard/members redirects to login", async () => {
    await goto("/dashboard/members");
    await page.waitForURL("**/login");
  });
  await step("login with wrong password shows an error", async () => {
    await page.getByLabel(/^Username/).fill("admin");
    await page.getByLabel(/^Password/).fill("nope");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expectVisible(page.getByText("Incorrect username or password."));
  });
  await step("login with admin/admin123 opens the dashboard", async () => {
    await page.getByLabel(/^Password/).fill("admin123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard/app");
    await expectVisible(page.getByText(/Good (morning|afternoon|evening), admin/));
  });

  // ---------------------------------------------------------------- sport types
  const sport = `Boxing ${tag}`;
  await step("create a sport type with a picture", async () => {
    await goto("/dashboard/sportType");
    await page.getByRole("button", { name: /New sport type/ }).first().click();
    await field(/^Name/).fill(sport);
    await field(/^Description/).fill("Technique, pads and sparring.");
    await dialog().locator('input[type="file"]').setInputFiles(imgPath);
    await dialog().getByRole("button", { name: "Add sport type" }).click();
    await expectVisible(snack("Sport type added"));
    await expectVisible(page.getByRole("heading", { name: sport }).or(page.getByText(sport, { exact: true })));
    const img = page.locator(`img[alt="${sport}"]`);
    await expectVisible(img);
    const ok = await img.evaluate((el) => el.complete && el.naturalWidth > 0);
    if (!ok) throw new Error("uploaded sport picture did not load");
  });
  const sport2 = `Yoga ${tag}`;
  await step("create a second sport type without picture", async () => {
    await page.getByRole("button", { name: /New sport type/ }).first().click();
    await field(/^Name/).fill(sport2);
    await dialog().getByRole("button", { name: "Add sport type" }).click();
    await expectVisible(snack("Sport type added"));
  });
  await step("sport type form rejects an empty name", async () => {
    await page.getByRole("button", { name: /New sport type/ }).first().click();
    await dialog().getByRole("button", { name: "Add sport type" }).click();
    await page.waitForTimeout(500);
    if (!(await dialog().isVisible())) throw new Error("dialog closed on empty submit");
    if (await field(/^Name/).evaluate((el) => el.validity.valid)) throw new Error("empty name considered valid");
    await dialog().getByRole("button", { name: "Cancel" }).click();
  });

  // ---------------------------------------------------------------- trainers
  const trainerLast = `Coach${tag}`;
  await step("create a trainer who teaches the sport", async () => {
    await goto("/dashboard/trainers");
    await page.getByRole("button", { name: /New trainer/ }).first().click();
    await field(/^First name/).fill("Sara");
    await field(/^Last name/).fill(trainerLast);
    await field(/^Email/).fill(`sara${tag}@gym.local`);
    await field(/^CIN/).fill(`TR${tag}`);
    await typeDate(/^Date of birth/, "03/14/1990");
    await dialog().locator(".react-tel-input input").fill("+212 661234567");
    const sportsSelect = dialog().locator(".MuiFormControl-root", { has: page.locator("label", { hasText: /^Sports taught/ }) }).locator('[role="button"]').first();
    await sportsSelect.click();
    await page.getByRole("option", { name: sport }).click();
    await page.getByRole("listbox").press("Escape");
    await page.getByRole("listbox").waitFor({ state: "hidden", timeout: 5000 });
    await dialog().locator('input[type="file"]').setInputFiles(imgPath);
    await dialog().getByRole("button", { name: "Add trainer" }).click();
    await expectVisible(snack("Trainer added"));
    const row = page.getByRole("row", { name: new RegExp(trainerLast) });
    await expectVisible(row);
    await expectVisible(row.getByText(sport));
  });
  await step("duplicate trainer email shows the server error in the dialog", async () => {
    await page.getByRole("button", { name: /New trainer/ }).first().click();
    await field(/^First name/).fill("Dup");
    await field(/^Last name/).fill("Licate");
    await field(/^Email/).fill(`sara${tag}@gym.local`);
    await field(/^CIN/).fill(`TRX${tag}`);
    await typeDate(/^Date of birth/, "01/01/1991");
    await dialog().locator(".react-tel-input input").fill("+212 661234568");
    await dialog().getByRole("button", { name: "Add trainer" }).click();
    await expectVisible(dialog().getByRole("alert").filter({ hasText: /already exists/ }));
    await dialog().getByRole("button", { name: "Cancel" }).click();
  });
  await step("edit a trainer", async () => {
    const row = page.getByRole("row", { name: new RegExp(trainerLast) });
    await row.getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await field(/^Last name/).fill(`${trainerLast}x`);
    await dialog().getByRole("button", { name: "Save changes" }).click();
    await expectVisible(snack("Trainer updated"));
    await expectVisible(page.getByRole("row", { name: new RegExp(`${trainerLast}x`) }));
  });

  // ---------------------------------------------------------------- members
  const memberLast = `Member${tag}`;
  await step("member form shows validation error when empty", async () => {
    await goto("/dashboard/members");
    await page.getByRole("button", { name: /New member/ }).first().click();
    await dialog().getByRole("button", { name: "Add member" }).click();
    await page.waitForTimeout(500);
    if (!(await dialog().isVisible())) throw new Error("dialog closed on empty submit");
    if (await field(/^First name/).evaluate((el) => el.validity.valid)) throw new Error("empty first name considered valid");
    // fill the native-required fields but leave the date empty: our own check must explain what's missing
    await field(/^First name/).fill("x");
    await field(/^Last name/).fill("y");
    await field(/^CIN/).fill("z");
    await dialog().getByRole("button", { name: "Add member" }).click();
    await page.waitForTimeout(300);
    const invalidDate = await field(/^Date of birth/).evaluate((el) => !el.validity.valid);
    if (!invalidDate) await expectVisible(dialog().getByRole("alert").filter({ hasText: /date of birth/i }));
  });
  await step("create a member with photo and a first payment", async () => {
    if (!(await dialog().isVisible())) await page.getByRole("button", { name: /New member/ }).first().click();
    await field(/^First name/).fill("Omar");
    await field(/^Last name/).fill(memberLast);
    await field(/^CIN/).fill(`MB${tag}`);
    await typeDate(/^Date of birth/, "07/21/1998");
    await dialog().locator(".react-tel-input input").fill("+212 671234567");
    await dialog().locator('input[type="file"]').setInputFiles(imgPath);
    await dialog().getByLabel("Record a first payment now").check();
    await pick(/^Sport/, sport);
    await field(/^Amount paid/).fill("300");
    await field(/^Still owed/).fill("50");
    await dialog().getByRole("button", { name: "Add member" }).click();
    await expectVisible(snack("Member added"));
    const row = page.getByRole("row", { name: new RegExp(memberLast) });
    await expectVisible(row);
    const avatarOk = await row.locator("img").first().evaluate((el) => el.complete && el.naturalWidth > 0);
    if (!avatarOk) throw new Error("member photo did not load");
  });
  await step("create a second member", async () => {
    await page.getByRole("button", { name: /New member/ }).first().click();
    await field(/^First name/).fill("Lina");
    await field(/^Last name/).fill(`Second${tag}`);
    await field(/^CIN/).fill(`MC${tag}`);
    await typeDate(/^Date of birth/, "02/02/2000");
    await dialog().locator(".react-tel-input input").fill("+212 681234567");
    await dialog().getByRole("button", { name: "Add member" }).click();
    await expectVisible(snack("Member added"));
  });
  await step("member search filters the table", async () => {
    await page.getByPlaceholder(/Search by name, CIN or phone/).fill(memberLast);
    await expectVisible(page.getByRole("row", { name: new RegExp(memberLast) }));
    if (await page.getByRole("row", { name: new RegExp(`Second${tag}`) }).count()) throw new Error("search did not filter");
    await page.getByPlaceholder(/Search by name, CIN or phone/).fill("zzzz-no-match");
    await expectVisible(page.getByText("No matches"));
    await page.getByRole("button", { name: "Clear search" }).click();
  });
  await step("membership card PDF is generated", async () => {
    const row = page.getByRole("row", { name: new RegExp(memberLast) });
    await row.getByRole("button", { name: "Actions" }).click();
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/api/members/card/"), { timeout: 30000 }),
      page.getByRole("menuitem", { name: "Membership card" }).click(),
    ]);
    if (resp.status() !== 200 || !(resp.headers()["content-type"] || "").includes("pdf"))
      throw new Error(`card response ${resp.status()} ${resp.headers()["content-type"]}`);
    // close the popup tab that window.open created
    for (const p of context.pages()) if (p !== page) await p.close();
  });

  // ---------------------------------------------------------------- attendance
  const quickBox = () => page.getByPlaceholder(/Type a name, CIN or phone/);
  await step("attendance: quick check-in by CIN + Enter (like scanning a card)", async () => {
    await goto("/dashboard/attendance");
    await quickBox().fill(`MB${tag}`);
    await page.getByRole("option", { name: new RegExp(memberLast) }).first().waitFor();
    await quickBox().press("Enter");
    await expectVisible(snack(`Omar ${memberLast} checked in`));
    const row = page.getByRole("row", { name: new RegExp(memberLast) });
    await expectVisible(row.getByText("In gym"));
  });
  await step("attendance: member without a payment is checked in with a warning", async () => {
    await page.getByRole("tab", { name: /Not checked in/ }).click();
    await page.getByRole("row", { name: new RegExp(`Second${tag}`) }).getByRole("button", { name: "Check in" }).click();
    await expectVisible(snack("has no payment on record"));
  });
  await step("attendance: a checked-in member is not offered for check-in again", async () => {
    await quickBox().fill(`MB${tag}`);
    await expectVisible(page.getByText(/Everyone is checked in|No member matches/));
    if (await page.getByRole("option", { name: new RegExp(memberLast) }).count()) throw new Error("member offered twice");
    await quickBox().fill("");
    await page.keyboard.press("Escape");
  });
  await step("attendance: check out shows time spent", async () => {
    await page.getByRole("tab", { name: /^Checked in/ }).click();
    const row = page.getByRole("row", { name: new RegExp(memberLast) });
    await row.getByRole("button", { name: "Check out" }).click();
    await expectVisible(snack(`Omar ${memberLast} checked out`));
    await expectVisible(row.getByText(/^\d+ (min|h)/));
  });
  await step("attendance: remove a mistaken check-in", async () => {
    await page.getByRole("row", { name: new RegExp(`Second${tag}`) }).getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Remove check-in" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
    await expectVisible(snack("Check-in removed"));
    await page.getByRole("tab", { name: /Not checked in/ }).click();
    await expectVisible(page.getByRole("row", { name: new RegExp(`Second${tag}`) }));
  });
  await step("attendance: mark a member present on yesterday's date", async () => {
    const y = new Date(Date.now() - 86400000);
    const typed = `${String(y.getMonth() + 1).padStart(2, "0")}/${String(y.getDate()).padStart(2, "0")}/${y.getFullYear()}`;
    const dateInput = page.getByLabel(/^Date/);
    await dateInput.click();
    await dateInput.press("Control+A");
    await dateInput.pressSequentially(typed, { delay: 20 });
    await expectVisible(page.getByRole("button", { name: "Today" }));
    await page.getByRole("tab", { name: /Not checked in/ }).click();
    await page.getByRole("row", { name: new RegExp(`Second${tag}`) }).getByRole("button", { name: "Mark present" }).click();
    await expectVisible(snack("checked in"));
    await page.getByRole("tab", { name: /^Checked in/ }).click();
    await expectVisible(page.getByRole("row", { name: new RegExp(`Second${tag}`) }).getByText("Marked present"));
    await page.getByRole("button", { name: "Today" }).click();
  });
  await step("members page shows last visit and attendance history", async () => {
    await goto("/dashboard/members");
    const row = page.getByRole("row", { name: new RegExp(memberLast) });
    await expectVisible(row.getByText("Today", { exact: true }));
    await expectVisible(page.getByRole("row", { name: new RegExp(`Second${tag}`) }).getByText("Yesterday"));
    await row.getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Attendance history" }).click();
    const dlg = page.getByRole("dialog");
    await expectVisible(dlg.getByText("Last 12 weeks"));
    await expectVisible(dlg.getByText(/^\d{2}:\d{2} – \d{2}:\d{2}/));
    await dlg.getByRole("button", { name: "Close" }).click();
  });

  // ---------------------------------------------------------------- payments
  await step("first payment shows on the payments page with credit owed", async () => {
    await goto("/dashboard/payment");
    const row = page.getByRole("row", { name: new RegExp(memberLast) });
    await expectVisible(row);
    await expectVisible(row.getByText("50 DHS"));
    await expectVisible(row.getByText("Active"));
  });
  await step("record a payment from the payments page", async () => {
    await page.getByRole("button", { name: /New payment/ }).first().click();
    await field(/^Member/).fill(`Second${tag}`);
    await page.getByRole("option", { name: new RegExp(`Second${tag}`) }).click();
    await pick(/^Sport/, sport2);
    await pick(/^Months/, "3 months");
    await field(/^Amount paid/).fill("450");
    await dialog().getByRole("button", { name: "Record payment" }).click();
    await expectVisible(snack("Payment recorded"));
    await expectVisible(page.getByRole("row", { name: new RegExp(`Second${tag}`) }));
  });

  // ---------------------------------------------------------------- calendar
  const weekly = `Weekly ${tag}`;
  const once = `Today ${tag}`;
  await step("add a weekly class on today's weekday", async () => {
    await goto("/dashboard/callender");
    await page.getByRole("button", { name: /New class/ }).click();
    await field(/^Title/).fill(weekly);
    await pick(/^Trainer/, new RegExp(trainerLast));
    await pick(/^Sport/, sport);
    await dialog().getByRole("button", { name: "Every week" }).click();
    const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date().getDay()];
    await dialog().getByRole("button", { name: day, exact: true }).click();
    await dialog().getByRole("button", { name: "Add to calendar" }).click();
    await expectVisible(snack("Class added"));
    await expectVisible(page.locator(".fc-event", { hasText: weekly }));
  });
  await step("add a one-time class today", async () => {
    await page.getByRole("button", { name: /New class/ }).click();
    await field(/^Title/).fill(once);
    await dialog().getByRole("button", { name: "Add to calendar" }).click();
    await expectVisible(snack("Class added"));
    await expectVisible(page.locator(".fc-event", { hasText: once }));
  });
  await step("one-time class is not repeated on other days", async () => {
    const count = await page.locator(".fc-event", { hasText: once }).count();
    if (count !== 1) throw new Error(`one-time class shown ${count} times`);
  });

  // ---------------------------------------------------------------- dashboard
  await step("dashboard shows today's classes, stats and charts", async () => {
    await goto("/dashboard/app");
    await expectVisible(page.getByText("Checked in today"));
    await expectVisible(page.getByText("Check-ins over the last 14 days", { exact: false }));
    await expectVisible(page.getByText(weekly));
    await expectVisible(page.getByText(once));
    await expectVisible(page.locator(".apexcharts-canvas").first());
    const incomeText = await page.getByText(/DHS$/).first().textContent();
    if (!/[1-9]/.test(incomeText)) throw new Error(`income looks empty: ${incomeText}`);
  });

  await step("remove a class by clicking it in the calendar", async () => {
    await goto("/dashboard/callender");
    await page.locator(".fc-event", { hasText: once }).first().click();
    await page.getByRole("button", { name: "Remove class" }).click();
    await expectVisible(snack("Class removed"));
    await page.locator(".fc-event", { hasText: once }).first().waitFor({ state: "detached", timeout: 8000 });
  });

  // ---------------------------------------------------------------- products
  const product = `Shaker ${tag}`;
  await step("create, edit and delete a product", async () => {
    await goto("/dashboard/products");
    await page.getByRole("button", { name: /New product/ }).first().click();
    await field(/^Name/).fill(product);
    await pick(/^Category/, "Accessories");
    await field(/^Price/).fill("60");
    await field(/^Was/).fill("80");
    await field(/^In stock/).fill("3");
    await dialog().getByRole("button", { name: "Black" }).click();
    await dialog().locator('input[type="file"]').setInputFiles(imgPath);
    await dialog().getByRole("button", { name: "Add product" }).click();
    await expectVisible(snack("Product added"));
    await expectVisible(page.getByText(product));
    await expectVisible(page.getByText("Only 3 left"));
    await expectVisible(page.getByText("Sale"));
    await page.getByRole("button", { name: `Actions for ${product}` }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await field(/^In stock/).fill("0");
    await dialog().getByRole("button", { name: "Save changes" }).click();
    await expectVisible(snack("Product updated"));
    await expectVisible(page.getByText("Out of stock"));
    await page.getByRole("button", { name: `Actions for ${product}` }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expectVisible(snack("Product deleted"));
  });

  // ---------------------------------------------------------------- notifications
  await step("notifications bell opens and lists notifications or an empty state", async () => {
    await goto("/dashboard/app");
    await page.getByRole("button", { name: /^Notifications/ }).click();
    await expectVisible(page.getByText(/You have \d+ unread|You're all caught up/));
    await page.keyboard.press("Escape");
  });

  // ---------------------------------------------------------------- staff & roles
  const recep = `desk${tag}`;
  await step("admin creates a receptionist account", async () => {
    await goto("/dashboard/staff");
    await page.getByRole("button", { name: /New account/ }).click();
    await field(/^Username/).fill(recep);
    await field(/^Email/).fill(`${recep}@gym.local`);
    await field(/^Temporary password/).fill("desk123");
    await dialog().getByRole("button", { name: "Create account" }).click();
    await expectVisible(snack(`Account created for ${recep}`));
    await expectVisible(page.getByRole("row", { name: new RegExp(recep) }));
  });
  await step("admin cannot delete their own account (no menu on own row)", async () => {
    const own = page.getByRole("row", { name: /admin.*\(you\)/ });
    await expectVisible(own);
    if (await own.getByRole("button", { name: "Actions" }).count()) throw new Error("own row has a delete menu");
  });
  await step("log out", async () => {
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.getByRole("button", { name: "Log out" }).click();
    await page.waitForURL("**/login");
  });
  await step("receptionist logs in and has no Staff accounts access", async () => {
    await page.getByLabel(/^Username/).fill(recep);
    await page.getByLabel(/^Password/).fill("desk123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard/app");
    if (await page.getByRole("link", { name: "Staff accounts" }).count()) throw new Error("receptionist sees Staff accounts");
    await goto("/dashboard/staff");
    await page.waitForURL("**/dashboard/app");
  });
  await step("settings: wrong current password is rejected, correct one updates", async () => {
    await goto("/dashboard/settings");
    await page.getByLabel(/^Current password/).fill("wrong-one");
    await page.getByLabel(/^New password/).fill("desk456");
    await page.getByLabel(/^Confirm new password/).fill("desk456");
    await page.getByRole("button", { name: "Update password" }).click();
    await expectVisible(page.getByText("Your current password is incorrect."));
    await page.getByLabel(/^Current password/).fill("desk123");
    await page.getByRole("button", { name: "Update password" }).click();
    await expectVisible(snack("Password updated"));
  });
  await step("expired login token sends the user back to the login page", async () => {
    await page.evaluate(() => {
      const u = JSON.parse(localStorage.getItem("user"));
      u.accessToken = "invalid.token.value";
      localStorage.setItem("user", JSON.stringify(u));
    });
    await goto("/dashboard/members");
    await page.waitForURL("**/login", { timeout: 10000 });
  });

  // ---------------------------------------------------------------- cleanup as admin
  await step("admin deletes the receptionist account and test data", async () => {
    await page.getByLabel(/^Username/).fill("admin");
    await page.getByLabel(/^Password/).fill("admin123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard/app");
    await goto("/dashboard/staff");
    await page.getByRole("row", { name: new RegExp(recep) }).getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expectVisible(snack("Account deleted"));
  });

  fs.writeFileSync(path.join(outDir, "issues.json"), JSON.stringify(issues, null, 2));
  const failed = results.filter((r) => r[0] === "FAIL");
  console.log(`\n${results.length - failed.length}/${results.length} steps passed`);
  const uniq = [...new Set(issues)];
  console.log(`${uniq.length} unique browser issues${uniq.length ? ":" : ""}`);
  uniq.slice(0, 25).forEach((i) => console.log("  " + i));
  await browser.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
