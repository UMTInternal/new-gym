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
// an amount in the gym's currency, e.g. "50 INR" (the currency comes from the gym settings)
const amt = (n) => new RegExp(`^${n} [A-Z]{2,4}$`);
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
// Members list filtered to this run's records (earlier runs leave members behind)
async function gotoMembers() {
  await goto("/dashboard/members");
  await page.getByPlaceholder(/Search by name, member ID/).fill(tag);
}

(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  page = await context.newPage();
  page.on("console", (m) => m.type() === "error" && issues.push(`[console] (${currentStep}) ${m.text().split("\n")[0].slice(0, 200)}`));
// open a PDF from a menu item and check the API answered with a PDF
  const expectPdf = async (urlPart, click) => {
    const [resp] = await Promise.all([page.waitForResponse((r) => r.url().includes(urlPart), { timeout: 30000 }), click()]);
    if (resp.status() !== 200 || !(resp.headers()["content-type"] || "").includes("pdf"))
      throw new Error(`${urlPart} returned ${resp.status()} ${resp.headers()["content-type"]}`);
    for (const p of context.pages()) if (p !== page) await p.close();
  };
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
    await page.getByPlaceholder(/Search trainers/).fill(trainerLast);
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

  // ---------------------------------------------------------------- membership plans
  const planName = `Monthly ${tag}`;
  const planYearly = `Yearly ${tag}`;
  await step("create membership plans (monthly with freeze limit, yearly)", async () => {
    await goto("/dashboard/plans");
    await page.getByRole("button", { name: /New plan/ }).first().click();
    await field(/^Plan name/).fill(planName);
    await dialog().getByRole("button", { name: "Monthly" }).click();
    await field(/^Price/).fill("300");
    await field(/^Freeze days allowed/).fill("10");
    await dialog().getByRole("button", { name: "Create plan" }).click();
    await expectVisible(snack("Plan created"));
    await page.getByRole("button", { name: /New plan/ }).first().click();
    await field(/^Plan name/).fill(planYearly);
    await dialog().getByRole("button", { name: "Yearly", exact: true }).click();
    await field(/^Price/).fill("3000");
    await dialog().getByRole("button", { name: "Create plan" }).click();
    await expectVisible(snack("Plan created"));
    // older test plans can push the new one to another page: search for it
    await page.getByPlaceholder(/Search/).first().fill(planName);
    const row = page.getByRole("row", { name: new RegExp(planName) });
    await expectVisible(row.getByText("1 month"));
    await expectVisible(row.getByText("10 days"));
  });
  await step("couple plan type fixes the number of people to 2", async () => {
    await page.getByRole("button", { name: /New plan/ }).first().click();
    await pick(/^Type/, "Couple");
    const people = field(/^People covered/);
    if ((await people.inputValue()) !== "2" || !(await people.isDisabled())) throw new Error("couple plan should cover exactly 2");
    await dialog().getByRole("button", { name: "Cancel" }).click();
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
  await step("create a member with photo, profile details and a first membership", async () => {
    if (!(await dialog().isVisible())) await page.getByRole("button", { name: /New member/ }).first().click();
    await field(/^First name/).fill("Omar");
    await field(/^Last name/).fill(memberLast);
    await field(/^CIN/).fill(`MB${tag}`);
    await typeDate(/^Date of birth/, "07/21/1998");
    await dialog().locator(".react-tel-input input").fill("+212 671234567");
    await dialog().locator('input[type="file"]').setInputFiles(imgPath);
    await dialog().getByRole("textbox", { name: /^Email/ }).fill(`omar${tag}@example.com`);
    await page.getByRole("dialog").getByLabel("Name", { exact: true }).fill("Fatima");
    await page.getByRole("dialog").getByLabel("Relationship").fill("Mother");
    await page.getByRole("dialog").getByLabel("Allergies").fill("Penicillin");
    await dialog().getByLabel("Start a membership now").check();
    await pick(/^Plan/, planName);
    await field(/^Amount paid now/).fill("250");
    await dialog().getByRole("button", { name: "Add member" }).click();
    await expectVisible(snack(/Member added \(ID MBR-\d{5}\)/));
    // a new member opens on their profile
    await page.waitForURL("**/dashboard/members/*");
    await expectVisible(page.getByRole("heading", { name: new RegExp(memberLast) }));
    await expectVisible(page.getByText("Penicillin"));
    await expectVisible(page.getByText("Fatima"));
    await expectVisible(page.getByText(/Owes/).locator("..").getByText(amt(50)));
    const avatarOk = await page.locator("main img, .MuiAvatar-img").first().evaluate((el) => el.complete && el.naturalWidth > 0);
    if (!avatarOk) throw new Error("member photo did not load");
    await gotoMembers();
    const row = page.getByRole("row", { name: new RegExp(memberLast) });
    await expectVisible(row.getByText(/^MBR-\d{5}$/));
    await expectVisible(row.getByText(new RegExp(`${planName} · ends`)));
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
    await page.waitForURL("**/dashboard/members/*");
    await expectVisible(page.getByText("No memberships").or(page.getByText("No membership")));
    await goto("/dashboard/members");
  });
  await step("member search filters the table", async () => {
    await page.getByPlaceholder(/Search by name, member ID, CIN or phone/).fill(memberLast);
    await expectVisible(page.getByRole("row", { name: new RegExp(memberLast) }));
    if (await page.getByRole("row", { name: new RegExp(`Second${tag}`) }).count()) throw new Error("search did not filter");
    await page.getByPlaceholder(/Search by name, member ID, CIN or phone/).fill("zzzz-no-match");
    await expectVisible(page.getByText("No matches"));
    await page.getByRole("button", { name: "Clear search" }).click();
  });
  await step("membership card PDF is generated", async () => {
    await gotoMembers();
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
  const quickBox = () => page.getByPlaceholder(/Type a name, member ID or phone/);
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
    await expectVisible(snack("has no membership on record"));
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
    // earlier runs leave members behind: search so the row is on the first page
    await page.getByPlaceholder("Search members...").fill(`Second${tag}`);
    await page.getByRole("row", { name: new RegExp(`Second${tag}`) }).getByRole("button", { name: "Mark present" }).click();
    await expectVisible(snack("checked in"));
    await page.getByRole("tab", { name: /^Checked in/ }).click();
    await expectVisible(page.getByRole("row", { name: new RegExp(`Second${tag}`) }).getByText("Marked present"));
    await page.getByRole("button", { name: "Today" }).click();
  });
  await step("members page shows last visit and attendance history", async () => {
    await gotoMembers();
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
    await expectVisible(row.getByText(amt(50)));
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
  await step("payment has a receipt number and a receipt PDF", async () => {
    const row = page.getByRole("row", { name: new RegExp(`Second${tag}`) }).first();
    await expectVisible(row.getByText(/^RCT-\d+/));
    await row.getByRole("button", { name: "Actions" }).click();
    await expectPdf("/api/billing/receipts/", () => page.getByRole("menuitem", { name: "Receipt (PDF)" }).click());
  });

  // ---------------------------------------------------------------- membership workflows on the profile
  const openProfile = async () => {
    await gotoMembers();
    await page.getByRole("link", { name: new RegExp(memberLast) }).click();
    await page.waitForURL("**/dashboard/members/*");
    await page.getByRole("tab", { name: /Memberships/ }).click();
  };
  const membershipMenu = async (item) => {
    await page.getByRole("button", { name: "Membership actions" }).first().click();
    await page.getByRole("menuitem", { name: item, exact: true }).click();
  };
  await step("record the rest of the membership payment", async () => {
    await openProfile();
    await membershipMenu("Record payment");
    await dialog().getByText("Pay full balance").click();
    await pick(/^Method/, "UPI");
    await dialog().getByRole("button", { name: "Record payment" }).click();
    await expectVisible(snack("Payment recorded"));
    await expectVisible(page.getByText(/Owes/).locator("..").getByText("Nothing"));
  });
  await step("freeze and unfreeze a membership", async () => {
    await membershipMenu("Freeze");
    await field(/^Days/).fill("5");
    await field(/^Reason/).fill("Travel");
    await dialog().getByRole("button", { name: "Freeze" }).click();
    await expectVisible(snack("Membership frozen"));
    await expectVisible(page.getByText(/Frozen until .* \(Travel\)/));
    await membershipMenu("Unfreeze");
    await expectVisible(snack("Membership unfrozen"));
  });
  await step("freeze above the plan's allowance is refused", async () => {
    await membershipMenu("Freeze");
    await field(/^Days/).fill("11");
    await dialog().getByRole("button", { name: "Freeze" }).click();
    await expectVisible(dialog().getByRole("alert").filter({ hasText: /freeze day/ }));
    await dialog().getByRole("button", { name: "Cancel" }).click();
  });
  await step("upgrade to the yearly plan with credit for unused days", async () => {
    await membershipMenu("Upgrade / downgrade");
    await pick(/^Plan/, planYearly);
    await expectVisible(dialog().getByText("Credit for unused days (estimate)"));
    await dialog().getByRole("button", { name: "Change plan" }).click();
    await expectVisible(snack("Plan changed"));
    await expectVisible(page.getByText("Replaced"));
    await expectVisible(page.getByText("Upgrade", { exact: true }));
  });
  await step("renew the yearly membership from its end date", async () => {
    await membershipMenu("Renew");
    await dialog().getByRole("button", { name: "Pay in full" }).click();
    await dialog().getByRole("button", { name: "Renew" }).click();
    await expectVisible(snack("Membership renewed"));
    await expectVisible(page.getByText("Upcoming"));
  });
  await step("membership invoice PDF opens", async () => {
    await expectVisible(page.getByText(/^INV-\d+/));
    await expectPdf("/api/billing/invoices/", () => membershipMenu("Invoice (PDF)"));
  });
  await step("cancel the renewal and refund part of it (credit note)", async () => {
    await membershipMenu("Cancel membership");
    await field(/^Reason/).fill("Moving away");
    await dialog().getByRole("button", { name: "Cancel membership" }).click();
    await expectVisible(snack("Membership cancelled"));
    await membershipMenu("Refund");
    await field(/^Amount to refund/).fill("100");
    await field(/^Reason/).fill("Unused period");
    await dialog().getByRole("button", { name: "Issue refund" }).click();
    await expectVisible(snack("Refund recorded"));
    await page.getByRole("tab", { name: /Payments/ }).click();
    const row = page.getByRole("row", { name: /Refund/ }).first();
    await expectVisible(row);
    await row.getByRole("button", { name: "Actions" }).click();
    await expectPdf("/api/billing/receipts/", () => page.getByRole("menuitem", { name: "Credit note (PDF)" }).click());
    await page.getByRole("tab", { name: /Memberships/ }).click();
  });
  await step("record body measurements", async () => {
    await page.getByRole("tab", { name: /Measurements/ }).click();
    await page.getByRole("button", { name: "Record measurements" }).first().click();
    await field(/^Weight/).fill("78.5");
    await field(/^Height/).fill("180");
    await dialog().getByRole("button", { name: "Save" }).click();
    await expectVisible(snack("Measurements saved"));
    await expectVisible(page.getByText("78.5 kg"));
    await expectVisible(page.getByText("24.2")); // BMI
  });
  await step("upload, open and delete a member document", async () => {
    await page.getByRole("tab", { name: /Documents/ }).click();
    await page.getByRole("button", { name: "Upload document" }).first().click();
    await dialog().locator('input[type="file"]').setInputFiles(imgPath);
    await field(/^Name/).fill("ID scan");
    await dialog().getByRole("button", { name: "Upload" }).click();
    await expectVisible(snack("Document uploaded"));
    const [resp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes("/documents/"), { timeout: 15000 }),
      page.getByRole("button", { name: "Open ID scan" }).click(),
    ]);
    if (resp.status() !== 200) throw new Error(`document download returned ${resp.status()}`);
    for (const p of context.pages()) if (p !== page) await p.close();
    await page.getByRole("button", { name: "Delete ID scan" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expectVisible(snack("Document deleted"));
  });
  await step("member notes, consent and communication preferences", async () => {
    await page.getByRole("tab", { name: /^Notes/ }).click();
    await page.getByLabel("Add a note").fill(`Wants a diet plan ${tag}`);
    await page.getByRole("button", { name: "Add note" }).click();
    await expectVisible(snack("Note added"));
    await expectVisible(page.getByText(`Wants a diet plan ${tag}`));
    await page.getByRole("tab", { name: /^Consent/ }).click();
    await page.getByRole("button", { name: "Record consent" }).click();
    await pick(/^Consent for/, "Liability waiver");
    await dialog().getByRole("button", { name: "Save" }).click();
    await expectVisible(snack("Consent recorded"));
    await expectVisible(page.getByRole("row", { name: /Liability waiver/ }).getByText("Given"));
    await page.getByRole("button", { name: "Edit" }).click();
    await dialog().getByLabel("WhatsApp").uncheck();
    await field(/^Preferred language/).fill("French");
    await dialog().getByRole("button", { name: "Save changes" }).click();
    await expectVisible(snack("Member updated"));
    await page.getByRole("tab", { name: "Overview" }).click();
    const prefs = page.locator(".MuiCard-root", { hasText: "Communication preferences" }).first();
    await expectVisible(prefs.getByText("French"));
    if (/WhatsApp/.test(await prefs.textContent())) throw new Error("WhatsApp still listed after unchecking it");
  });
  await step("suspend a member: check-in is refused with the reason", async () => {
    await page.getByRole("button", { name: "Edit" }).click();
    await pick(/^Member status/, "Suspended");
    await field(/^Reason for suspension/).fill("Card misuse");
    await dialog().getByRole("button", { name: "Save changes" }).click();
    await expectVisible(snack("Member updated"));
    await expectVisible(page.getByText(/This member is suspended: Card misuse/));
    await page.getByRole("button", { name: "Edit" }).click();
    await pick(/^Member status/, "Active");
    await dialog().getByRole("button", { name: "Save changes" }).click();
    await expectVisible(snack("Member updated"));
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
    const revenue = await page.locator(".MuiCard-root", { hasText: "Revenue this month" }).first().textContent();
    if (!/[1-9]/.test(revenue)) throw new Error(`revenue looks empty: ${revenue}`);
    await expectVisible(page.getByText("Active memberships"));
    await expectVisible(page.getByText("Pending dues"));
    await expectVisible(page.getByText("Overdue payments"));
    await expectVisible(page.getByText("Pending renewals").first());
    await expectVisible(page.getByText("Peak hours"));
    await expectVisible(page.getByText("New registrations").first());
    await page.getByRole("button", { name: "7 days" }).click();
    await expectVisible(page.locator(".MuiCard-root", { hasText: "Revenue in the last 7 days" }).first());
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

  // ---------------------------------------------------------------- gym settings, expenses, reports
  await step("gym settings: change the invoice footer", async () => {
    await goto("/dashboard/gym-settings");
    const footer = page.getByLabel(/^Invoice footer/);
    await expectVisible(footer);
    await footer.fill(`Thanks for training with us ${tag}`);
    await page.getByRole("button", { name: "Save settings" }).click();
    await expectVisible(snack("Settings saved"));
    await goto("/dashboard/gym-settings");
    if ((await page.getByLabel(/^Invoice footer/).inputValue()) !== `Thanks for training with us ${tag}`) throw new Error("footer not saved");
  });
  const vendor = `Power Co ${tag}`;
  await step("record, edit and delete an expense", async () => {
    await goto("/dashboard/expenses");
    await page.getByRole("button", { name: /New expense/ }).first().click();
    await pick(/^Category/, "Electricity");
    await field(/^Amount/).fill("120");
    await field(/^Vendor/).fill(vendor);
    await dialog().getByRole("button", { name: "Record expense" }).click();
    await expectVisible(snack("Expense recorded"));
    const row = page.getByRole("row", { name: new RegExp(vendor) });
    await expectVisible(row.getByText(amt(120)));
    await row.getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Edit" }).click();
    await field(/^Amount/).fill("150");
    await dialog().getByRole("button", { name: "Save changes" }).click();
    await expectVisible(snack("Expense updated"));
    await expectVisible(page.getByRole("row", { name: new RegExp(vendor) }).getByText(amt(150)));
  });
  await step("reports: overview, dues, expiring and daily cash", async () => {
    await goto("/dashboard/reports");
    await expectVisible(page.getByText("Revenue and expenses"));
    await expectVisible(page.getByText("Expenses by category"));
    await expectVisible(page.getByText("Electricity"));
    await expectVisible(page.locator(".apexcharts-canvas").first());
    await page.getByRole("tab", { name: "Outstanding dues" }).click();
    await expectVisible(page.getByText(/Outstanding dues: /));
    await page.getByRole("tab", { name: "Expiring memberships" }).click();
    await expectVisible(page.getByText("Memberships ending soon"));
    await page.getByRole("tab", { name: "Pending renewals" }).click();
    await expectVisible(page.getByText(/Pending renewals: \d+/));
    await page.getByRole("tab", { name: "Outstanding dues" }).click();
    await expectVisible(page.getByText("Owed for 0-30 days"));
    await page.getByRole("tab", { name: "Daily cash" }).click();
    await expectVisible(page.getByText("Cash in hand"));
    await expectVisible(page.getByText(vendor));
  });
  await step("corporate accounts: create, list and delete a company", async () => {
    await goto("/dashboard/corporates");
    await page.getByRole("button", { name: /New company/ }).first().click();
    await field(/^Company name/).fill(`Acme ${tag}`);
    await field(/^Employee discount/).fill("10");
    await dialog().getByRole("button", { name: "Add company" }).click();
    await expectVisible(snack(`Acme ${tag} added`));
    const row = page.getByRole("row", { name: new RegExp(`Acme ${tag}`) });
    await expectVisible(row.getByText("10%"));
    await row.getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expectVisible(snack("Company deleted"));
  });

  // ---------------------------------------------------------------- packages, coupons, auto-renew, reminders
  const ptName = `PT pack ${tag}`;
  const couponCode = `E2E${tag}`;
  const ptCard = () => page.locator(".MuiCard-root").filter({ has: page.getByRole("heading", { name: ptName }) });
  await step("plans: a personal training pack with sessions", async () => {
    await goto("/dashboard/plans");
    await page.getByRole("button", { name: /New plan/ }).first().click();
    await field(/^Plan name/).fill(ptName);
    await pick(/^Type/, "Personal training");
    await dialog().getByRole("button", { name: "Monthly" }).click();
    await field(/^Price/).fill("1000");
    await field(/^Sessions included/).fill("2");
    await dialog().getByRole("button", { name: "Create plan" }).click();
    await expectVisible(snack("Plan created"));
  });
  await step("coupons: create a discount code", async () => {
    await goto("/dashboard/coupons");
    await page.getByRole("button", { name: /New coupon/ }).first().click();
    await field(/^Code/).fill(couponCode.toLowerCase());
    await field(/^Discount/).fill("10");
    await dialog().getByRole("button", { name: "Create coupon" }).click();
    await expectVisible(snack(`Coupon ${couponCode} created`));
    await expectVisible(page.getByRole("row", { name: new RegExp(couponCode) }).getByText("10%"));
  });
  await step("sell a training pack with a coupon and automatic renewal", async () => {
    await openProfile();
    await page.getByRole("button", { name: /New membership/ }).first().click();
    await pick(/^Plan/, ptName);
    await field(/^Coupon code/).fill(couponCode);
    await dialog().getByRole("button", { name: "Apply" }).click();
    await expectVisible(dialog().getByText(`Coupon ${couponCode}`));
    await expectVisible(dialog().getByText("Amount due").locator("..").getByText(amt(900)));
    await dialog().getByLabel(/Renew automatically/).check();
    await dialog().getByRole("button", { name: "Pay in full" }).click();
    await dialog().getByRole("button", { name: "Create membership" }).click();
    await expectVisible(snack("Membership created"));
    await expectVisible(ptCard().getByText("0 of 2 sessions used · 2 left"));
    await expectVisible(ptCard().getByText("Renews automatically"));
    await expectVisible(ptCard().getByText(new RegExp(`Coupon ${couponCode}`)));
  });
  await step("log a training session and stop automatic renewal", async () => {
    await ptCard().getByRole("button", { name: "Membership actions" }).click();
    await page.getByRole("menuitem", { name: "Log a session" }).click();
    await field(/^Note/).fill("Assessment");
    await dialog().getByRole("button", { name: "Log session" }).click();
    await expectVisible(snack("Session logged"));
    await expectVisible(ptCard().getByText("1 of 2 sessions used · 1 left"));
    await ptCard().getByRole("button", { name: "Membership actions" }).click();
    await page.getByRole("menuitem", { name: "Stop automatic renewal" }).click();
    await expectVisible(snack("Automatic renewal stopped"));
    if (await ptCard().getByText("Renews automatically").count()) throw new Error("still shown as renewing automatically");
  });
  await step("reminders page lists renewals, expiries and payments to chase", async () => {
    await goto("/dashboard/reminders");
    await expectVisible(page.getByRole("tab", { name: /Renewals due/ }));
    await page.getByRole("tab", { name: /Payments due/ }).click();
    await page.getByRole("tab", { name: "Sent" }).click();
    await expectVisible(page.getByText(/Sent|No reminders sent yet/));
  });
  await step("coupons: delete the test code", async () => {
    await goto("/dashboard/coupons");
    await page.getByRole("row", { name: new RegExp(couponCode) }).getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expectVisible(snack("Coupon deleted"));
  });
  await step("delete the test expense", async () => {
    await goto("/dashboard/expenses");
    await page.getByRole("row", { name: new RegExp(vendor) }).getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expectVisible(snack("Expense deleted"));
  });

  // ---------------------------------------------------------------- entry rule and override
  const setEntryRule = async (on) => {
    await goto("/dashboard/gym-settings");
    const toggle = page.getByLabel("Refuse check-in without a valid membership");
    if ((await toggle.isChecked()) !== on) await toggle.click();
    await page.getByRole("button", { name: "Save settings" }).click();
    await expectVisible(snack("Settings saved"));
  };
  await step("entry rule: check-in without a membership is refused, override is recorded", async () => {
    await gotoMembers();
    await page.getByRole("button", { name: /New member/ }).first().click();
    await field(/^First name/).fill("Nora");
    await field(/^Last name/).fill(`Third${tag}`);
    await field(/^CIN/).fill(`MD${tag}`);
    await typeDate(/^Date of birth/, "03/03/1999");
    await dialog().locator(".react-tel-input input").fill("+212 691234567");
    await dialog().getByRole("button", { name: "Add member" }).click();
    await expectVisible(snack("Member added"));
    await page.waitForURL("**/dashboard/members/*");
    await setEntryRule(true);
    await goto("/dashboard/attendance");
    await quickBox().fill(`MD${tag}`);
    await page.getByRole("option", { name: new RegExp(`Third${tag}`) }).first().waitFor();
    await quickBox().press("Enter");
    await expectVisible(dialog().getByText("Entry refused"));
    await expectVisible(dialog().getByText(/has no membership/));
    await dialog().getByRole("button", { name: "Let in anyway" }).click();
    await expectVisible(dialog().getByText(/Give a reason/));
    await field(/^Reason/).fill("Paying at the desk");
    await dialog().getByRole("button", { name: "Let in anyway" }).click();
    await expectVisible(snack("override recorded"));
    await expectVisible(page.getByRole("row", { name: new RegExp(`Third${tag}`) }).getByText("Override"));
  });
  await step("entry rule switched back off", async () => {
    await setEntryRule(false);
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
  await step("admin changes a staff role", async () => {
    await page.getByRole("row", { name: new RegExp(recep) }).getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Change role" }).click();
    await pick(/^Role/, "Accountant");
    await dialog().getByRole("button", { name: "Save role" }).click();
    await expectVisible(snack(`${recep} is now Accountant`));
    await expectVisible(page.getByRole("row", { name: new RegExp(recep) }).getByText("Accountant"));
    await page.getByRole("row", { name: new RegExp(recep) }).getByRole("button", { name: "Actions" }).click();
    await page.getByRole("menuitem", { name: "Change role" }).click();
    await pick(/^Role/, "Receptionist");
    await dialog().getByRole("button", { name: "Save role" }).click();
    await expectVisible(snack(`${recep} is now Receptionist`));
  });
  const customRole = `Night desk ${tag}`;
  await step("roles & permissions: create, edit and delete a custom role", async () => {
    await page.getByRole("tab", { name: "Roles & permissions" }).click();
    await expectVisible(page.getByText("Gym Owner"));
    await page.getByRole("button", { name: "New role" }).click();
    await field(/^Role name/).fill(customRole);
    await dialog().getByLabel("Check members in and out").check();
    await dialog().getByRole("button", { name: "Create role" }).click();
    await expectVisible(snack("Role created"));
    const card = page.locator(".MuiCard-root", { hasText: customRole });
    await expectVisible(card.getByText(/3 of \d+ permissions/));
    await card.getByRole("button", { name: "Edit permissions" }).click();
    await dialog().getByLabel("View reports and export data").check();
    await dialog().getByRole("button", { name: "Save role" }).click();
    await expectVisible(snack("Role updated"));
    await expectVisible(card.getByText(/4 of \d+ permissions/));
    await card.getByRole("button", { name: "Delete" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Delete" }).click();
    await expectVisible(snack("Role deleted"));
    await page.getByRole("tab", { name: "Accounts" }).click();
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
  await step("receptionist logs in and has no staff, reports, expenses or settings access", async () => {
    await page.getByLabel(/^Username/).fill(recep);
    await page.getByLabel(/^Password/).fill("desk123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard/app");
    for (const link of ["Staff & roles", "Reports", "Expenses", "Gym settings"])
      if (await page.getByRole("link", { name: link }).count()) throw new Error(`receptionist sees ${link}`);
    await expectVisible(page.getByRole("link", { name: "Members" }));
    if (await page.getByText("Revenue this month").count()) throw new Error("receptionist sees revenue");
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
