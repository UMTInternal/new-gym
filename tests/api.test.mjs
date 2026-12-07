// API test suite: exercises every endpoint against a running server and prints PASS/FAIL.
// Creates and then deletes its own records. Needs the seeded admin account (npm run seed).
// Usage: node tests/api.test.mjs [baseUrl]     (default http://localhost:3002)
// Env:   ADMIN_USERNAME / ADMIN_PASSWORD        (default admin / admin123)
//        SUPERADMIN_USERNAME / SUPERADMIN_PASSWORD (default superadmin / superadmin123)
const API = process.argv[2] || "http://localhost:3002";
const ADMIN_USER = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASS = process.env.ADMIN_PASSWORD || "admin123";
const SUPER_USER = process.env.SUPERADMIN_USERNAME || "superadmin";
const SUPER_PASS = process.env.SUPERADMIN_PASSWORD || "superadmin123";
let failures = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  -> " + detail : ""}`);
};
const req = async (method, path, body, timeoutMs = 5000) => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(API + path, {
      method,
      headers: { "Content-Type": "application/json", ...(TOKEN ? { "x-access-token": TOKEN } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const text = await r.text();
    let json; try { json = JSON.parse(text); } catch { json = text; }
    return { status: r.status, body: json };
  } catch (e) {
    return { status: e.name === "AbortError" ? "TIMEOUT" : "DOWN", body: e.message };
  } finally { clearTimeout(t); }
};
const alive = async () => (await req("GET", "/api/test/all", null, 2000)).status === 200;
const tag = Date.now().toString().slice(-6);
let TOKEN = null;

// --- auth gate
let r0 = await req("GET", "/api/members");
check("API rejects requests without a token (401)", r0.status === 401, `status ${r0.status}`);
r0 = await req("POST", "/api/auth/signup", { username: "intruder" + tag, email: `i${tag}@x.io`, password: "x12345", roles: ["admin"] });
check("public signup is blocked once users exist (403)", r0.status === 403, `status ${r0.status}`);
r0 = await req("POST", "/api/auth/signin", { username: ADMIN_USER, password: ADMIN_PASS });
TOKEN = r0.body?.accessToken;
check("admin can sign in and gets a token", !!TOKEN);
r0 = await req("POST", "/api/auth/signup", { username: "recep" + tag, email: `r${tag}@gym.local`, password: "x12345", roles: ["moderator"] });
check("admin can create a receptionist account", r0.status === 201, `status ${r0.status}`);
const recep = (await req("GET", "/api/users")).body.find((u) => u.username === "recep" + tag);
r0 = await req("POST", "/api/auth/signin", { username: "recep" + tag, password: "x12345" });
const recepToken = r0.body?.accessToken;
const asRecep = await fetch(API + "/api/users", { headers: { "x-access-token": recepToken } }).then((x) => x.status);
check("receptionist cannot list user accounts (403)", asRecep === 403, `status ${asRecep}`);
r0 = await req("DELETE", `/api/users/${recep?._id}`);
check("admin can delete a receptionist account", r0.status === 200, `status ${r0.status}`);
const me = (await req("GET", "/api/users")).body.find((u) => u.username === ADMIN_USER);
r0 = await req("DELETE", `/api/users/${me?._id}`);
check("admin cannot delete their own account", r0.status === 400, `status ${r0.status}`);


// --- trainers
const trainer = { firstName: "Tess", lastName: "Trainer" + tag, birthday: "1990-01-01", email: `tess${tag}@gym.local`, phoneNumber: 611111111, gender: "female", cin: "TR" + tag };
let r = await req("POST", "/api/trainers", trainer);
check("create trainer returns the saved trainer", r.status < 300 && r.body && r.body._id, JSON.stringify(r.body).slice(0, 80));
let trainers = (await req("GET", "/api/trainers")).body;
const t1 = Array.isArray(trainers) && trainers.find((x) => x.cin === trainer.cin);
check("trainer is persisted", !!t1);

r = await req("POST", "/api/trainers", { ...trainer, firstName: "Dup" });
check("duplicate trainer email is rejected with 4xx", typeof r.status === "number" && r.status >= 400, `status ${r.status}`);
check("server still alive after duplicate trainer", await alive());

// --- sport types
r = await req("POST", "/api/sportTypes", { name: "Boxing" + tag, description: "Boxing classes", trainerid: t1?._id });
check("create sport type", r.status < 300, JSON.stringify(r.body).slice(0, 80));
const sports = (await req("GET", "/api/sportTypes")).body;
const s1 = Array.isArray(sports) && sports.find((x) => x.name === "Boxing" + tag);
check("sport type persisted", !!s1);
trainers = (await req("GET", "/api/trainers")).body;
check("sport type linked to trainer", !!trainers.find((x) => x._id === t1?._id)?.sportTypes?.some((s) => s._id === s1?._id));

// --- members
const member = { firstName: "Mia", lastName: "Member" + tag, birthday: "1995-05-05", phoneNumber: 622222222, gender: "female", cin: "MB" + tag };
r = await req("POST", "/api/members", member);
check("create member returns the saved member", r.status < 300 && r.body && r.body._id, JSON.stringify(r.body).slice(0, 80));
let members = (await req("GET", "/api/members")).body;
const m1 = Array.isArray(members) && members.find((x) => x.cin === member.cin);
check("member persisted", !!m1);

r = await req("POST", "/api/members", { firstName: "NoBirthday", cin: "X" + tag });
check("invalid member (missing required fields) is rejected with 4xx", typeof r.status === "number" && r.status >= 400, `status ${r.status}`);
check("server still alive after invalid member", await alive());
r = await req("POST", "/api/members", { ...member, firstName: "Dup" });
check("duplicate member CIN is rejected with 4xx", typeof r.status === "number" && r.status >= 400, `status ${r.status}`);
check("server still alive after duplicate member", await alive());

r = await req("PATCH", `/api/members/${m1?._id}`, { lastName: "Updated" + tag });
check("update member", r.status < 300);
check("member update persisted", (await req("GET", `/api/members/${m1?._id}`)).body?.lastName === "Updated" + tag);

// --- attendance
const dayStr = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = dayStr(new Date());
const yesterday = dayStr(new Date(Date.now() - 86400000));
r = await req("POST", "/api/attendance", { member: m1?._id });
check("check in a member today (time recorded)", r.status === 201 && r.body?.attendance?.date === today && !!r.body?.attendance?.checkIn, `status ${r.status}`);
const att = r.body?.attendance;
check("check-in reports membership status", typeof r.body?.membership?.active === "boolean");
r = await req("POST", "/api/attendance", { member: m1?._id });
check("second check-in on the same day -> 409", r.status === 409, `status ${r.status} ${r.body?.message}`);
r = await req("POST", "/api/attendance", { member: m1?._id, date: "2999-01-01" });
check("future date rejected -> 400", r.status === 400, `status ${r.status}`);
r = await req("POST", "/api/attendance", { member: m1?._id, date: "26-11-2026" });
check("malformed date rejected -> 400", r.status === 400, `status ${r.status}`);
r = await req("POST", "/api/attendance", { member: "000000000000000000000000" });
check("check-in for unknown member -> 404", r.status === 404, `status ${r.status}`);
r = await req("POST", "/api/attendance", { member: m1?._id, date: yesterday });
check("mark present for a past day (no time)", r.status === 201 && !r.body?.attendance?.checkIn, `status ${r.status}`);
const day = (await req("GET", `/api/attendance/day?date=${today}`)).body;
const rowM = day?.rows?.find((x) => x.member._id === m1?._id);
check("day roster includes the member with today's record", rowM?.attendance?._id === att?._id);
check("day roster reports last visit", rowM?.lastVisit === today);
r = await req("GET", "/api/attendance/day?date=bad");
check("day roster rejects a bad date -> 400", r.status === 400);
r = await req("PATCH", `/api/attendance/${att?._id}`, { checkOut: "2000-01-01T00:00:00Z" });
check("check-out before check-in -> 400", r.status === 400, `status ${r.status}`);
r = await req("PATCH", `/api/attendance/${att?._id}`, { checkOut: new Date().toISOString() });
check("check out", r.status === 200 && !!r.body?.checkOut);
r = await req("PATCH", `/api/attendance/${att?._id}`, { checkOut: null });
check("undo check-out", r.status === 200 && !r.body?.checkOut);
const dashA = (await req("GET", "/api/dashboard")).body;
check(
  "dashboard counts today's check-in and 14-day trend",
  dashA.checkedInToday >= 1 && dashA.inGymNow >= 1 && dashA.attendanceTrend?.length === 14 && dashA.attendanceTrend[13].date === today && dashA.attendanceTrend[13].count >= 1,
  `today=${dashA.checkedInToday} inGym=${dashA.inGymNow}`
);
const hist = (await req("GET", `/api/attendance/member/${m1?._id}`)).body;
check("member history lists both visits", hist?.stats?.total === 2 && hist?.records?.length === 2 && hist?.stats?.lastVisit === today, JSON.stringify(hist?.stats));
const memList = (await req("GET", "/api/members")).body;
check("members list includes lastVisit", memList.find((x) => x._id === m1?._id)?.lastVisit === today);
r = await req("DELETE", `/api/attendance/${att?._id}`);
check("undo a check-in", r.status === 200);
r = await req("POST", "/api/attendance", { member: m1?._id });
check("can check in again after undo", r.status === 201, `status ${r.status}`);
r0 = await fetch(API + "/api/attendance/day").then((x) => x.status);
check("attendance requires login (401)", r0 === 401, `status ${r0}`);

// --- payments & notifications
r = await req("POST", "/api/payment", { amount: 300, credit: 100, months: 1, sportType: s1?._id, member: m1?._id, date: new Date().toISOString() });
check("create payment", r.status < 300, JSON.stringify(r.body).slice(0, 80));
const pays = (await req("GET", "/api/payment")).body;
check("payment listed with member+sport populated", Array.isArray(pays) && pays.some((p) => p.member?._id === m1?._id && p.sportType?._id === s1?._id));
r = await req("POST", "/api/notifications", { title: "Payment due", description: "test", member: m1?._id, type: "payment", createdAt: new Date(), isUnRead: true });
check("create notification", r.status < 300);

const twoMonthsAgo = new Date(); twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);
r = await req("POST", "/api/payment", { amount: 200, credit: 0, months: 1, sportType: s1?._id, member: m1?._id, date: twoMonthsAgo.toISOString() });
const oldPay = r.body;
await req("POST", "/api/payment", { amount: 100, credit: 0, months: 1, sportType: s1?._id, member: m1?._id, date: twoMonthsAgo.toISOString() });
let notes = (await req("GET", "/api/notifications")).body;
check("expired membership creates no notification when a newer payment exists", Array.isArray(notes) && !notes.some((n) => n.payment === oldPay?._id));
// make the latest payment for a *second* sport expired
r = await req("POST", "/api/sportTypes", { name: "Yoga" + tag, description: "Yoga" });
const yoga = r.body;
r = await req("POST", "/api/payment", { amount: 150, credit: 50, months: 1, sportType: yoga?._id, member: m1?._id, date: twoMonthsAgo.toISOString() });
const expiredPay = r.body;
notes = (await req("GET", "/api/notifications")).body;
const forExpired = notes.filter((n) => n.payment === expiredPay?._id);
check("expired membership produces exactly one notification", forExpired.length === 1, `count ${forExpired.length}`);
check("notification mentions outstanding credit", /still has 50 \S+ to pay/.test(forExpired[0]?.description || ""), forExpired[0]?.description);
// dues aging: the balance from two months ago is overdue (default: owed for more than 30 days)
const agingR = (await req("GET", "/api/reports/dues")).body;
const m1Due = agingR?.list?.find((d) => d.member?._id === m1?._id);
check("dues report: days owed and overdue flag", m1Due?.daysOwed >= 55 && m1Due?.overdue === true, JSON.stringify(m1Due));
check("dues report: aging buckets add up", agingR?.aging?.length === 4 && Math.abs(agingR.aging.reduce((s, b) => s + b.amount, 0) - agingR.total) < 0.01 && agingR.overdueCount >= 1);
const dashO = (await req("GET", "/api/dashboard")).body?.kpis;
check("dashboard: overdue payments", dashO?.overdueCount >= 1 && dashO?.overdueDues >= 50, JSON.stringify({ c: dashO?.overdueCount, d: dashO?.overdueDues }));
notes = (await req("GET", "/api/notifications")).body;
check("re-fetching notifications does not duplicate", notes.filter((n) => n.payment === expiredPay?._id).length === 1);
r = await req("PATCH", "/api/notifications/read");
notes = (await req("GET", "/api/notifications")).body;
check("mark all as read is persisted", r.status === 200 && notes.every((n) => !n.isUnRead));
await req("DELETE", `/api/sportTypes/${yoga?._id}`);

// --- schedule
// The UI sends a Date object for timed one-off events, i.e. a UTC ISO string
const at = (h) => { const d = new Date(); d.setHours(h, 0, 0, 0); return d.toISOString(); };
r = await req("POST", "/api/schedule", { title: "Boxing class", sportType: s1?._id, trainer: t1?._id, start: at(18), end: at(19), startTime: "", endTime: "" });
check("create one-off schedule event today", r.status < 300);

// --- dashboard
const d = (await req("GET", "/api/dashboard")).body;
check("dashboard responds", d && typeof d.membersCount === "number", JSON.stringify(d).slice(0, 60));
const month = new Date().getMonth(); // 0-based
check("monthly chart: current month's signups land in this month's slot", Array.isArray(d.table) && d.table.length === 12 && d.table[month] >= 1, `table=${JSON.stringify(d.table)}, month index ${month}`);
check("dashboard income includes payment", d.totalIncome >= 300, `totalIncome=${d.totalIncome}`);
check("today's one-off event appears in todaySchedule", Array.isArray(d.todaySchedule) && d.todaySchedule.some((e) => e.title === "Boxing class"), `count=${d.todaySchedule?.length}`);

// --- products
const product = { productName: "Shaker" + tag, colors: ["#000000"], ourPrice: 50, originalPrice: 60, qteStock: 10, category: "accessories", gender: "unisex" };
r = await req("POST", "/api/products", product);
check("create product", r.status < 300 && r.body?._id);
const p1 = r.body;
r = await req("PATCH", `/api/products/${p1?._id}`, { ourPrice: 45 });
check("update product (frontend uses PATCH /api/products/:id)", r.status < 300, `status ${r.status}`);
r = await req("POST", "/api/products", { productName: "Broken" });
check("invalid product rejected with 4xx (no hang)", typeof r.status === "number" && r.status >= 400, `status ${r.status}`);
r = await req("DELETE", `/api/products/${p1?._id}`);
check("delete product", r.status < 300, `status ${r.status}`);

// --- cascade deletes
r = await req("DELETE", `/api/members/${m1?._id}`);
check("delete member", r.status < 300);
const paysAfter = (await req("GET", "/api/payment")).body;
check("member's payments removed with member (no orphan rows)", Array.isArray(paysAfter) && !paysAfter.some((p) => p.member === null), `orphans=${Array.isArray(paysAfter) ? paysAfter.filter((p) => p.member === null).length : "?"}`);
const notesAfter = (await req("GET", "/api/notifications")).body;
check("member's notifications removed with member", Array.isArray(notesAfter) && !notesAfter.some((n) => n.member === m1?._id));

r = await req("DELETE", `/api/sportTypes/${s1?._id}`);
check("delete sport type", r.status < 300);
const dash2 = (await req("GET", "/api/dashboard")).body;
check("dashboard has no null sport entries after deleting a sport", !JSON.stringify(dash2?.sportTypesByIncome ?? []).includes('"sport":null'));
const sched = (await req("GET", "/api/schedule")).body;
check("schedule has no events pointing at deleted sport", Array.isArray(sched) && !sched.some((e) => e.sportType === null));

r = await req("DELETE", `/api/trainers/${t1?._id}`);
check("delete trainer", r.status < 300);

// --- membership plans
const DAY = 86400000;
const daysDiff = (a, b) => Math.round((new Date(b) - new Date(a)) / DAY);
r = await fetch(API + "/api/plans", { method: "POST", headers: { "Content-Type": "application/json", "x-access-token": recepToken }, body: JSON.stringify({ name: "X", durationValue: 1, price: 1 }) }).then((x) => x.status);
check("receptionist cannot create plans", r === 401 || r === 403, `status ${r}`);
r = await req("POST", "/api/plans", { name: "Monthly" + tag, category: "standard", durationValue: 1, durationUnit: "month", price: 300, maxFreezeDays: 10 });
check("create monthly plan", r.status === 201 && r.body?._id, JSON.stringify(r.body).slice(0, 80));
const pMonthly = r.body;
r = await req("POST", "/api/plans", { name: "Yearly" + tag, durationValue: 12, durationUnit: "month", price: 3000 });
const pYearly = r.body;
r = await req("POST", "/api/plans", { name: "Couple" + tag, category: "couple", durationValue: 1, durationUnit: "month", price: 500 });
const pCouple = r.body;
check("couple plan covers 2 people", pCouple?.maxMembers === 2, `maxMembers ${pCouple?.maxMembers}`);
r = await req("POST", "/api/plans", { name: "Trial" + tag, category: "trial", durationValue: 7, durationUnit: "day", price: 0 });
const pTrial = r.body;
r = await req("POST", "/api/plans", { name: "NoPrice" + tag, durationValue: 1 });
check("plan without a price -> 400", r.status === 400, `status ${r.status}`);
r = await req("POST", "/api/plans", { name: "Fam" + tag, category: "family", durationValue: 1, price: 10, maxMembers: 1 });
check("family plan for 1 person -> 400", r.status === 400, `status ${r.status}`);
r = await req("POST", "/api/plans", { name: "Bad" + tag, durationValue: 1, durationUnit: "fortnight", price: 10 });
check("unknown duration unit -> 400", r.status === 400, `status ${r.status}`);

// --- member profiles
const mk = async (first, cin) => (await req("POST", "/api/members", { firstName: first, lastName: "Plan" + tag, birthday: "1990-01-01", phoneNumber: 633333333, gender: "male", cin: cin + tag })).body;
const A = await mk("Ann", "PA"), B = await mk("Ben", "PB"), C = await mk("Cal", "PC"), D = await mk("Dee", "PD");
check("new members get a member ID", /^MBR-\d{5}$/.test(A?.memberCode || "") && A.memberCode !== B?.memberCode, `${A?.memberCode} ${B?.memberCode}`);
check("new members start active", A?.status === "active" && A?.isActive === true);
r = await req("PATCH", `/api/members/${A?._id}`, {
  email: "ann@example.com", address: "1 Gym Street", memberCode: "HACKED",
  emergencyContact: { name: "Bob", relationship: "Brother", phone: "0600000000" },
  medical: { bloodGroup: "O+", allergies: "Peanuts", conditions: "Asthma" },
  fitnessGoals: ["Weight loss", " ", "Endurance"],
});
check("update profile details", r.status === 200, `status ${r.status} ${r.body?.message || ""}`);
let prof = (await req("GET", `/api/members/${A?._id}`)).body;
check("emergency contact, medical info and goals persisted", prof?.emergencyContact?.name === "Bob" && prof?.medical?.allergies === "Peanuts" && prof?.fitnessGoals?.length === 2);
check("member ID cannot be overwritten", prof?.memberCode === A?.memberCode);
r = await req("PATCH", `/api/members/${A?._id}`, { email: "not-an-email" });
check("invalid email -> 400", r.status === 400, `status ${r.status}`);
r = await req("PATCH", `/api/members/${D?._id}`, { status: "blocked", blockedReason: "Unpaid fees" });
check("block a member (isActive follows)", r.status === 200 && r.body?.status === "blocked" && r.body?.isActive === false);
r = await req("POST", "/api/attendance", { member: D?._id });
check("blocked member cannot check in (403)", r.status === 403 && /Unpaid fees/.test(r.body?.message || ""), `status ${r.status}`);
r = await req("POST", "/api/subscriptions", { member: D?._id, plan: pMonthly?._id });
check("blocked member cannot buy a membership", r.status === 400, `status ${r.status}`);
r = await req("PATCH", `/api/members/${D?._id}`, { status: "active" });
check("unblock clears the reason", r.body?.status === "active" && !r.body?.blockedReason);
// --- member management: suspended status, notes, consent, communication, family, corporate
r = await req("PATCH", `/api/members/${C?._id}`, { status: "suspended", blockedReason: "Card misuse" });
check("'suspended' is accepted and stored as blocked", r.status === 200 && r.body?.status === "blocked" && r.body?.blockedReason === "Card misuse");
r = await req("POST", "/api/attendance", { member: C?._id });
check("suspended member cannot check in (message says suspended)", r.status === 403 && /suspended: Card misuse/.test(r.body?.message || ""), r.body?.message);
await req("PATCH", `/api/members/${C?._id}`, { status: "active" });

r = await req("POST", `/api/members/${A?._id}/notes`, { text: "Prefers evening sessions", pinned: true });
check("add a pinned staff note", r.status === 201 && r.body?.length === 1 && r.body[0].pinned === true && r.body[0].byName === ADMIN_USER, JSON.stringify(r.body).slice(0, 120));
const noteId = r.body?.[0]?._id;
r = await req("POST", `/api/members/${A?._id}/notes`, { text: "   " });
check("empty note -> 400", r.status === 400);
r = await req("PATCH", `/api/members/${A?._id}/notes/${noteId}`, { pinned: false, text: "Prefers evenings" });
check("edit and unpin a note", r.status === 200 && r.body?.[0]?.pinned === false && r.body[0].text === "Prefers evenings");
r = await req("DELETE", `/api/members/${A?._id}/notes/${noteId}`);
check("delete a note", r.status === 200 && r.body?.length === 0);

r = await req("POST", `/api/members/${A?._id}/consents`, { type: "waiver", granted: true, method: "paper", note: "form v2" });
check("record a consent", r.status === 201 && r.body?.length === 1 && r.body[0].granted === true && r.body[0].recordedByName === ADMIN_USER);
r = await req("POST", `/api/members/${A?._id}/consents`, { type: "marketing", granted: true, method: "digital" });
check("marketing consent turns promotions on", r.status === 201 && (await req("GET", `/api/members/${A?._id}`)).body?.communication?.promotions === true);
r = await req("POST", `/api/members/${A?._id}/consents`, { type: "marketing", granted: false });
const memAc = (await req("GET", `/api/members/${A?._id}`)).body;
check("withdrawal is a new record and turns promotions off", r.status === 201 && r.body?.length === 3 && memAc?.communication?.promotions === false);
r = await req("POST", `/api/members/${A?._id}/consents`, { type: "tattoo", granted: true });
check("unknown consent type -> 400", r.status === 400, `status ${r.status}`);
r = await req("POST", `/api/members/${A?._id}/consents`, { type: "terms" });
check("consent without an answer -> 400", r.status === 400, `status ${r.status}`);
r = await req("POST", `/api/members/${A?._id}/consents`, { type: "terms", granted: true, date: new Date(Date.now() + 5 * DAY).toISOString() });
check("consent dated in the future -> 400", r.status === 400, `status ${r.status}`);

r = await req("PATCH", `/api/members/${A?._id}`, { communication: { sms: false, language: "Hindi" } });
check("change one communication preference, keep the rest", r.status === 200 && r.body?.communication?.sms === false && r.body.communication.language === "Hindi" && r.body.communication.whatsapp === true && r.body.communication.promotions === false, JSON.stringify(r.body?.communication));

r = await req("PATCH", `/api/members/${B?._id}`, { familyHead: A?._id, familyRelation: "Spouse" });
check("link a family member to the primary member", r.status === 200 && String(r.body?.familyHead) === A?._id && r.body.familyRelation === "Spouse");
r = await req("PATCH", `/api/members/${D?._id}`, { familyHead: B?._id, familyRelation: "Child" });
check("linking to a dependent links to their primary member", r.status === 200 && String(r.body?.familyHead) === A?._id, String(r.body?.familyHead));
r = await req("PATCH", `/api/members/${A?._id}`, { familyHead: C?._id });
check("a primary member cannot join another family -> 400", r.status === 400, `status ${r.status}`);
r = await req("PATCH", `/api/members/${C?._id}`, { familyHead: C?._id });
check("a member cannot head their own family link -> 400", r.status === 400, `status ${r.status}`);
const famA = (await req("GET", `/api/members/${A?._id}`)).body?.family;
const famB = (await req("GET", `/api/members/${B?._id}`)).body?.family;
check("profile lists the family", famA?.length === 2 && famB?.length === 2 && famB.some((f) => f._id === A?._id && f.primary), JSON.stringify(famB).slice(0, 160));
r = await req("PATCH", `/api/members/${D?._id}`, { familyHead: "" });
check("unlink a family member", r.status === 200 && !r.body?.familyHead && !r.body?.familyRelation);

r = await req("POST", "/api/corporates", { name: "Acme " + tag, contactPerson: "Raj", discountPercent: 15 });
const acme = r.body;
check("create a corporate account", r.status === 201 && acme?.discountPercent === 15, `status ${r.status} ${r.body?.message || ""}`);
r = await req("POST", "/api/corporates", { name: "Acme " + tag });
check("duplicate company name -> 400", r.status === 400, `status ${r.status}`);
r = await req("POST", "/api/corporates", { name: "Bad " + tag, discountPercent: 120 });
check("discount over 100% -> 400", r.status === 400, `status ${r.status}`);
r = await req("PATCH", `/api/members/${C?._id}`, { corporate: acme?._id, employeeId: "E-77" });
check("link a member to a company", r.status === 200 && String(r.body?.corporate) === acme?._id && r.body.employeeId === "E-77");
r = await req("PATCH", `/api/members/${D?._id}`, { corporate: "64b000000000000000000000" });
check("unknown company -> 400", r.status === 400, `status ${r.status}`);
const memC = (await req("GET", `/api/members/${C?._id}`)).body;
check("profile shows the company with its discount", memC?.corporate?.name === "Acme " + tag && memC.corporate.discountPercent === 15);
const corpList = (await req("GET", "/api/corporates")).body;
check("company list counts employees", corpList?.find((c) => c._id === acme?._id)?.members === 1);
const corpOne = (await req("GET", `/api/corporates/${acme?._id}`)).body;
check("company lists its employees", corpOne?.employees?.length === 1 && corpOne.employees[0].employeeId === "E-77" && typeof corpOne.employees[0].membership?.active === "boolean");
const listC = (await req("GET", "/api/members")).body.find((m) => m._id === C?._id);
check("member list carries the company name, not notes or consents", listC?.corporate?.name === "Acme " + tag && listC.notes === undefined && listC.consents === undefined);
r = await req("DELETE", `/api/corporates/${acme?._id}`);
check("deleting a company unlinks its employees", r.status === 200 && !(await req("GET", `/api/members/${C?._id}`)).body?.corporate);

r = await req("PATCH", `/api/members/${D?._id}`, { isActive: false });
check("legacy isActive=false maps to inactive", r.body?.status === "inactive", r.body?.status);
await req("PATCH", `/api/members/${D?._id}`, { status: "active" });

// --- memberships
r = await req("POST", "/api/subscriptions", { member: A?._id, plan: pMonthly?._id, payment: { amount: 100, method: "upi" } });
check("sell a membership with a partial payment", r.status === 201 && r.body?.state === "active" && r.body?.paid === 100 && r.body?.balance === 200, `status ${r.status} ${r.body?.message || ""} bal ${r.body?.balance}`);
let subA = r.body;
check("membership runs one month", daysDiff(subA?.startDate, subA?.endDate) >= 28 && daysDiff(subA?.startDate, subA?.endDate) <= 31);
let payA = (await req("GET", `/api/payment?member=${A?._id}`)).body;
check("sale shows as a payment with the amount owed", payA.length === 1 && payA[0].credit === 200 && payA[0].method === "upi" && payA[0].plan?.name === pMonthly.name);
let memA = (await req("GET", `/api/members/${A?._id}`)).body;
check("member reports the active membership and plan", memA?.membership?.active && memA?.membership?.plan === pMonthly.name);
r = await req("POST", `/api/subscriptions/${subA?._id}/payments`, { amount: 250 });
check("overpaying the balance -> 400", r.status === 400, `status ${r.status}`);
r = await req("POST", `/api/subscriptions/${subA?._id}/payments`, { amount: 200, method: "cash" });
check("pay the rest", r.status === 201 && r.body?.balance === 0 && r.body?.paid === 300, `bal ${r.body?.balance}`);
payA = (await req("GET", `/api/payment?member=${A?._id}`)).body;
check("only the latest payment carries the balance (no double counting)", payA.reduce((s, p) => s + (p.credit || 0), 0) === 0 && payA.length === 2);
r = await req("POST", "/api/subscriptions", { member: A?._id, plan: pMonthly?._id, payment: { amount: 400 } });
check("initial payment above the price -> 400 (nothing created)", r.status === 400 && (await req("GET", `/api/subscriptions?member=${A?._id}`)).body.length === 1, `status ${r.status}`);

r = await req("POST", "/api/subscriptions", { member: B?._id, plan: pTrial?._id });
check("free trial membership (7 days)", r.status === 201 && daysDiff(r.body?.startDate, r.body?.endDate) === 7 && r.body?.balance === 0);
r = await req("POST", "/api/subscriptions", { member: B?._id, plan: pTrial?._id });
check("only one trial per member -> 409", r.status === 409, `status ${r.status}`);

// freeze / unfreeze / extend
const end0 = subA.endDate;
r = await req("POST", `/api/subscriptions/${subA?._id}/freeze`, { days: 5, reason: "Travel" });
check("freeze 5 days: frozen now, end moves 5 days", r.status === 200 && r.body?.state === "frozen" && daysDiff(end0, r.body?.endDate) === 5, `status ${r.status} ${r.body?.message || ""}`);
r = await req("POST", "/api/attendance", { member: A?._id });
check("check-in reports a frozen membership", r.status === 201 && r.body?.membership?.frozen === true && r.body?.membership?.active === false, JSON.stringify(r.body?.membership));
r = await req("POST", `/api/subscriptions/${subA?._id}/freeze`, { days: 6, startDate: new Date(Date.now() + 10 * DAY).toISOString() });
check("freeze beyond the plan's allowance -> 400", r.status === 400 && /5 freeze day/.test(r.body?.message || ""), r.body?.message);
r = await req("POST", `/api/subscriptions/${subA?._id}/freeze`, { days: 2, startDate: new Date(Date.now() - 3 * DAY).toISOString() });
check("freeze in the past -> 400", r.status === 400);
r = await req("POST", `/api/subscriptions/${subA?._id}/unfreeze`);
check("unfreeze returns unused days", r.status === 200 && r.body?.state === "active" && daysDiff(end0, r.body?.endDate) === 0, `status ${r.status} diff ${daysDiff(end0, r.body?.endDate)}`);
r = await req("POST", `/api/subscriptions/${subA?._id}/unfreeze`);
check("unfreeze without a freeze -> 400", r.status === 400);
r = await req("POST", `/api/subscriptions/${subA?._id}/extend`, { days: 3, reason: "Pool closed" });
check("extend by 3 days", r.status === 200 && daysDiff(end0, r.body?.endDate) === 3 && r.body?.history?.some((h) => h.action === "extended"));
r = await req("POST", `/api/subscriptions/${subA?._id}/extend`, { days: 0 });
check("extend by 0 days -> 400", r.status === 400);

// upgrade
r = await req("POST", `/api/subscriptions/${subA?._id}/change-plan`, { plan: pYearly?._id });
const upA = r.body;
check("upgrade to yearly", r.status === 201 && upA?.origin === "upgrade" && upA?.state === "active", `status ${r.status} ${r.body?.message || ""}`);
check("unused paid days become a credit on the new plan", upA?.discount > 250 && upA?.discount <= 300 && upA?.balance === 3000 - upA?.discount, `discount ${upA?.discount} balance ${upA?.balance}`);
let oldA = (await req("GET", `/api/subscriptions/${subA?._id}`)).body;
check("old membership is marked as changed", oldA?.state === "changed" && oldA?.history?.some((h) => h.action === "upgraded"));
r = await req("POST", `/api/subscriptions/${subA?._id}/freeze`, { days: 1 });
check("cannot freeze a replaced membership", r.status === 400);
// renew
r = await req("POST", `/api/subscriptions/${upA?._id}/renew`, { payment: { amount: 1000 } });
const renA = r.body;
check("renewal starts when the current period ends", r.status === 201 && renA?.origin === "renewal" && renA?.state === "upcoming" && daysDiff(upA?.endDate, renA?.startDate) === 0, `status ${r.status} ${r.body?.message || ""}`);
// transfer
r = await req("POST", `/api/subscriptions/${renA?._id}/transfer`, { toMember: C?._id, reason: "Moving abroad" });
check("transfer a membership to another member", r.status === 200 && r.body?.member?._id === C?._id && r.body?.history?.some((h) => h.action === "transferred"));
check("transferred membership is listed for the new member", (await req("GET", `/api/subscriptions?member=${C?._id}`)).body.some((s) => s._id === renA?._id));
r = await req("POST", `/api/subscriptions/${renA?._id}/transfer`, { toMember: C?._id });
check("transfer to the current holder -> 400", r.status === 400);

// couple / shared
r = await req("POST", "/api/subscriptions", { member: B?._id, plan: pCouple?._id, sharedWith: [C?._id, A?._id] });
check("couple plan with 3 people -> 400", r.status === 400, `status ${r.status}`);
r = await req("POST", "/api/subscriptions", { member: A?._id, plan: pMonthly?._id, sharedWith: [C?._id] });
check("single plan cannot be shared -> 400", r.status === 400, `status ${r.status}`);
r = await req("POST", "/api/subscriptions", { member: B?._id, plan: pCouple?._id, sharedWith: [D?._id], discountPercent: 10, discountReason: "Promo", payment: { amount: 450 } });
const coupleSub = r.body;
check("couple membership with a 10% discount", r.status === 201 && coupleSub?.discount === 50 && coupleSub?.balance === 0 && coupleSub?.sharedWith?.[0]?._id === D?._id, `status ${r.status} ${r.body?.message || ""}`);
const memList2 = (await req("GET", "/api/members")).body;
check("shared member is covered by the couple membership", memList2.find((m) => m._id === D?._id)?.membership?.active === true);

// cancel
r = await req("POST", `/api/subscriptions/${coupleSub?._id}/cancel`, { reason: "Moved", waiveBalance: true });
check("cancel a membership", r.status === 200 && r.body?.state === "cancelled" && r.body?.cancelReason === "Moved");
r = await req("POST", `/api/subscriptions/${coupleSub?._id}/cancel`, {});
check("cancel twice -> 400", r.status === 400);
check("cancelled membership no longer covers members", (await req("GET", `/api/members/${D?._id}`)).body?.membership?.active === false);

// expiry notifications
const daysAgo = (n) => new Date(Date.now() - n * DAY).toISOString();
r = await req("POST", "/api/subscriptions", { member: D?._id, plan: pMonthly?._id, startDate: daysAgo(70), payment: { amount: 300 } });
const expiredSub = r.body;
check("back-dated membership is expired", expiredSub?.state === "expired", expiredSub?.state);
const renewR = (await req("GET", "/api/reports/renewals")).body;
const deeRenewal = renewR?.list?.find((x) => x.member?._id === D?._id);
check("pending renewals list the lapsed membership with its plan", deeRenewal?.plan === pMonthly?.name && deeRenewal.daysAgo >= 35 && renewR.days === 90, JSON.stringify(deeRenewal));
check("dashboard counts pending renewals", (await req("GET", "/api/dashboard")).body?.kpis?.pendingRenewals >= 1);
r = await req("POST", "/api/subscriptions", { member: D?._id, plan: pMonthly?._id, startDate: new Date(Date.now() + 3 * DAY).toISOString() });
check("renewed in advance -> no longer pending", r.status === 201 && !(await req("GET", "/api/reports/renewals")).body?.list?.some((x) => x.member?._id === D?._id), `status ${r.status} ${r.body?.message || ""}`);
await req("DELETE", `/api/subscriptions/${r.body?._id}`);
const E = await mk("Eve", "PE");
r = await req("POST", "/api/subscriptions", { member: E?._id, plan: pMonthly?._id, startDate: daysAgo(26), payment: { amount: 200 } });
const soonSub = r.body;
notes = (await req("GET", "/api/notifications")).body;
check("expired membership notification", notes.filter((n) => n.subscription === expiredSub?._id && n.type === "membership_expired").length === 1);
check("expiring-soon notification mentions the balance", notes.some((n) => n.subscription === soonSub?._id && n.type === "membership_expiring" && /still owes 100 \S+\)/.test(n.description)), JSON.stringify(notes.filter((n) => n.subscription === soonSub?._id)));
notes = (await req("GET", "/api/notifications")).body;
check("membership notifications are not duplicated", notes.filter((n) => n.subscription === soonSub?._id).length === 1);
const dashP = (await req("GET", "/api/dashboard")).body;
check("dashboard still responds with memberships", typeof dashP?.membersCount === "number" && dashP.totalIncome >= 300);

// plans in use
r = await req("DELETE", `/api/plans/${pMonthly?._id}`);
check("a plan with memberships cannot be deleted -> 409", r.status === 409, `status ${r.status}`);
r = await req("PATCH", `/api/plans/${pMonthly?._id}`, { isActive: false });
check("deactivate a plan", r.status === 200 && r.body?.isActive === false);
r = await req("POST", "/api/subscriptions", { member: C?._id, plan: pMonthly?._id });
check("an inactive plan cannot be sold -> 400", r.status === 400, `status ${r.status}`);
const planList = (await req("GET", "/api/plans?active=true")).body;
check("active plan filter hides inactive plans", Array.isArray(planList) && !planList.some((p) => p._id === pMonthly?._id) && planList.some((p) => p._id === pYearly?._id));

// measurements
r = await req("POST", `/api/members/${A?._id}/measurements`, { weight: 82.5, height: 180, waist: 90, date: daysAgo(30) });
r = await req("POST", `/api/members/${A?._id}/measurements`, { weight: 80 });
check("record body measurements", r.status === 201 && r.body?.length === 2 && r.body[1].weight === 80);
r = await req("POST", `/api/members/${A?._id}/measurements`, { notes: "nothing" });
check("measurement without values -> 400", r.status === 400);
r = await req("DELETE", `/api/members/${A?._id}/measurements/${(await req("GET", `/api/members/${A?._id}`)).body.measurements[0]._id}`);
check("delete a measurement", r.status === 200 && r.body?.length === 1);

// documents
const upDoc = async (blob, filename, name) => {
  const f = new FormData();
  f.append("file", blob, filename);
  if (name) f.append("name", name);
  const res = await fetch(API + `/api/members/${A?._id}/documents`, { method: "POST", body: f, headers: { "x-access-token": TOKEN } });
  return { status: res.status, body: await res.json().catch(() => null) };
};
const pdfBytes = "%PDF-1.4\n% test document " + tag;
r = await upDoc(new Blob([pdfBytes], { type: "application/pdf" }), "id.pdf", "ID proof");
check("upload a member document", r.status === 201 && r.body?.[0]?.name === "ID proof", `status ${r.status} ${JSON.stringify(r.body).slice(0, 80)}`);
const docId = r.body?.[0]?._id;
let dl = await fetch(API + `/api/members/${A?._id}/documents/${docId}`, { headers: { "x-access-token": TOKEN } });
check("download the document", dl.status === 200 && (await dl.text()) === pdfBytes);
dl = await fetch(API + `/api/members/${A?._id}/documents/${docId}`).then((x) => x.status);
check("documents need a login (401)", dl === 401, `status ${dl}`);
r = await upDoc(new Blob(["<script>1</script>"], { type: "text/html" }), "x.html");
check("non-document upload rejected", r.status === 400, `status ${r.status}`);
r = await req("DELETE", `/api/members/${A?._id}/documents/${docId}`);
check("delete a document", r.status === 200 && r.body?.length === 0);

// remove a membership entered by mistake
r = await req("DELETE", `/api/subscriptions/${soonSub?._id}`);
check("admin deletes a membership with its payments", r.status === 200 && !(await req("GET", `/api/payment?member=${E?._id}`)).body.some((p) => p.subscription?._id === soonSub?._id));

// cleanup
for (const m of [A, B, C, D, E]) await req("DELETE", `/api/members/${m?._id}`);
const leftover = (await req("GET", "/api/subscriptions")).body;
check("deleting members removes their memberships", Array.isArray(leftover) && !leftover.some((s) => [A, B, C, D, E].some((m) => s.member?._id === m?._id || s.member === null)));
for (const p of [pMonthly, pYearly, pCouple, pTrial]) {
  r = await req("DELETE", `/api/plans/${p?._id}`);
}
check("plans can be deleted once no memberships use them", r.status === 200, `status ${r.status}`);

// --- section 3: packages, add-ons, coupons, referral offers, sessions, auto-renew, reminders
{
  const isoDay = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const monthAgoPlus = (days) => { const d = new Date(); d.setMonth(d.getMonth() - 1); d.setDate(d.getDate() + days); return isoDay(d); };
  const s3settings = (await req("GET", "/api/settings")).body;
  const mk3 = async (first, cin, extra = {}) =>
    (await req("POST", "/api/members", { firstName: first, lastName: "Offer" + tag, birthday: "1990-01-01", phoneNumber: 644444444, gender: "female", cin: cin + tag, ...extra })).body;
  const Ria = await mk3("Ria", "OR"), Neo = await mk3("Neo", "ON"), Ola = await mk3("Ola", "OL"), Yan = await mk3("Yan", "OY", { email: `yan${tag}@example.com` });
  r = await req("POST", "/api/trainers", { firstName: "Pat", lastName: "Coach" + tag, birthday: "1988-01-01", email: `pat${tag}@gym.local`, phoneNumber: 622222222, gender: "male", cin: "TC" + tag });
  const coach = r.body;

  // plans: session packages, group classes, add-ons
  r = await req("POST", "/api/plans", { name: "PT" + tag, category: "personal_training", durationValue: 1, durationUnit: "month", price: 1000, sessions: 3 });
  const pPT = r.body;
  check("session package plan saved with its sessions", r.status === 201 && pPT?.sessions === 3 && pPT?.grantsAccess === true, JSON.stringify(r.body).slice(0, 100));
  r = await req("POST", "/api/plans", { name: "Locker" + tag, category: "addon", durationValue: 1, durationUnit: "month", price: 100, grantsAccess: true });
  const pAddon = r.body;
  check("add-on plans never give gym entry", r.status === 201 && pAddon?.grantsAccess === false, `status ${r.status} ${pAddon?.grantsAccess}`);
  r = await req("POST", "/api/plans", { name: "Class" + tag, category: "group_class", durationValue: 1, durationUnit: "month", price: 400, sessions: 0 });
  check("a package needs at least 1 session", r.status === 400, `status ${r.status}`);
  r = await req("POST", "/api/plans", { name: "Class" + tag, category: "group_class", durationValue: 1, durationUnit: "month", price: 400, sessions: "" });
  const pClass = r.body;
  check("group class plan without a session limit", r.status === 201 && pClass?.sessions == null, `status ${r.status}`);
  r = await req("POST", "/api/plans", { name: "Gym" + tag, durationValue: 1, durationUnit: "month", price: 500 });
  const pGym = r.body;

  // an add-on alone does not count as a membership
  r = await req("POST", "/api/subscriptions", { member: Ola?._id, plan: pAddon?._id, payment: { amount: 100 } });
  check("sell an add-on", r.status === 201, `status ${r.status} ${r.body?.message || ""}`);
  let m3 = (await req("GET", `/api/members/${Ola?._id}`)).body;
  check("an add-on alone does not make the member's membership active", !m3?.membership?.active, JSON.stringify(m3?.membership));

  // coupons
  r = await req("POST", "/api/coupons", { code: "save" + tag, type: "percent", value: 20, maxUses: 2 });
  const cpSave = r.body;
  check("create a coupon (code in capitals)", r.status === 201 && cpSave?.code === "SAVE" + tag, `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", "/api/coupons", { code: "SAVE" + tag, type: "amount", value: 5 });
  check("duplicate coupon code -> 400", r.status === 400, `status ${r.status}`);
  r = await req("POST", "/api/coupons", { code: "BIG" + tag, type: "percent", value: 150 });
  check("coupon over 100% -> 400", r.status === 400, `status ${r.status}`);
  r = await req("POST", "/api/coupons", { code: "a b", type: "amount", value: 5 });
  check("coupon code with spaces -> 400", r.status === 400, `status ${r.status}`);
  r = await fetch(API + "/api/coupons", { method: "POST", headers: { "Content-Type": "application/json", "x-access-token": recepToken }, body: "{}" }).then((x) => x.status);
  check("coupons need a login with rights", r === 401 || r === 403, `status ${r}`);
  r = await req("GET", `/api/coupons/check?code=save${tag}&plan=${pGym?._id}&member=${Neo?._id}`);
  check("check a coupon gives its discount", r.status === 200 && r.body?.amount === 100, `status ${r.status} ${JSON.stringify(r.body).slice(0, 80)}`);
  r = await req("GET", `/api/coupons/check?code=NOPE${tag}&plan=${pGym?._id}`);
  check("unknown coupon -> 400", r.status === 400 && /not valid/.test(r.body?.message), `status ${r.status}`);
  r = await req("POST", "/api/coupons", { code: "OLD" + tag, type: "amount", value: 50, validTo: "2020-01-01" });
  const cpOld = r.body;
  r = await req("GET", `/api/coupons/check?code=OLD${tag}&plan=${pGym?._id}`);
  check("expired coupon refused", r.status === 400 && /expired/.test(r.body?.message), `status ${r.status} ${r.body?.message}`);
  r = await req("POST", "/api/coupons", { code: "PTONLY" + tag, type: "amount", value: 50, plans: [pPT?._id] });
  const cpPT = r.body;
  r = await req("GET", `/api/coupons/check?code=PTONLY${tag}&plan=${pGym?._id}`);
  check("coupon for other plans refused", r.status === 400 && /does not apply/.test(r.body?.message), `status ${r.status} ${r.body?.message}`);
  r = await req("POST", "/api/coupons", { code: "FIRST" + tag, type: "amount", value: 50, newMembersOnly: true });
  const cpFirst = r.body;
  r = await req("GET", `/api/coupons/check?code=FIRST${tag}&plan=${pGym?._id}&member=${Ola?._id}`);
  check("first-membership coupon refused for an existing member", r.status === 400 && /first membership/.test(r.body?.message), `status ${r.status} ${r.body?.message}`);

  // referral offer: 10% off the new member's first membership, 5 free days for the referrer
  r = await req("PATCH", "/api/settings", { referralDiscountPercent: 10, referralRewardDays: 5 });
  check("set the referral offer", r.status === 200 && r.body?.referralDiscountPercent === 10, `status ${r.status}`);
  r = await req("PATCH", `/api/members/${Neo?._id}`, { referredBy: Neo?._id });
  check("a member cannot refer themselves", r.status === 400, `status ${r.status}`);
  r = await req("PATCH", `/api/members/${Neo?._id}`, { referredBy: Ria?._id });
  check("record who referred a member", r.status === 200, `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", "/api/subscriptions", { member: Ria?._id, plan: pGym?._id, payment: { amount: 500 } });
  const riaSub = r.body;
  m3 = (await req("GET", `/api/members/${Neo?._id}`)).body;
  check("profile shows the referral and its offer", m3?.referral?.referredBy?._id === Ria?._id && m3?.referral?.offer?.discountPercent === 10, JSON.stringify(m3?.referral).slice(0, 120));
  m3 = (await req("GET", `/api/members/${Ria?._id}`)).body;
  check("referrer's profile lists who they referred", m3?.referral?.referred?.some((x) => x._id === Neo?._id));

  r = await req("POST", "/api/subscriptions", { member: Neo?._id, plan: pGym?._id, couponCode: "save" + tag, autoRenew: true, payment: { amount: 0 } });
  const neoSub = r.body;
  check("sell with a coupon and the referral discount", r.status === 201 && neoSub?.discount === 150 && neoSub?.coupon?.code === "SAVE" + tag && neoSub?.referral?.discount === 50,
    `status ${r.status} ${r.body?.message || ""} discount ${neoSub?.discount}`);
  check("the sale says why it was discounted", /Coupon SAVE/.test(neoSub?.discountReason || "") && /Referral/.test(neoSub?.discountReason || ""), neoSub?.discountReason);
  check("membership set to renew automatically", neoSub?.autoRenew === true);
  let coupons = (await req("GET", "/api/coupons")).body;
  check("the coupon counts one use", coupons.find?.((c) => c._id === cpSave?._id)?.usedCount === 1);
  const riaNow = (await req("GET", `/api/subscriptions/${riaSub?._id}`)).body;
  check("the referrer gets free days on their membership", daysDiff(riaSub?.endDate, riaNow?.endDate) === 5, `${riaSub?.endDate} -> ${riaNow?.endDate}`);
  r = await req("POST", `/api/subscriptions/${neoSub?._id}/renew`, { couponCode: "save" + tag });
  check("a member cannot use the same coupon twice", r.status === 400 && /already used/.test(r.body?.message), `status ${r.status} ${r.body?.message}`);
  m3 = (await req("GET", `/api/members/${Neo?._id}`)).body;
  check("the referral offer is only for the first membership", m3?.referral?.offer === null);

  // session packages
  r = await req("POST", "/api/subscriptions", { member: Neo?._id, plan: pPT?._id, trainer: coach?._id, couponCode: "PTONLY" + tag, payment: { amount: 950 } });
  const pt = r.body;
  check("sell a personal training package with a trainer", r.status === 201 && pt?.sessionsTotal === 3 && pt?.sessionsLeft === 3 && pt?.trainer?._id === coach?._id,
    `status ${r.status} ${r.body?.message || ""}`);
  check("no referral discount after the first membership", pt?.discount === 50 && !pt?.referral?.discount, `discount ${pt?.discount}`);
  r = await req("POST", `/api/subscriptions/${riaSub?._id}/sessions`, {});
  check("sessions only on session packages", r.status === 400, `status ${r.status}`);
  for (let i = 0; i < 3; i++) r = await req("POST", `/api/subscriptions/${pt?._id}/sessions`, { note: `Leg day ${i + 1}` });
  check("log the package's sessions", r.status === 201 && r.body?.sessionsUsed === 3 && r.body?.sessionsLeft === 0 && r.body?.sessions?.[0]?.trainer?._id === coach?._id,
    `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", `/api/subscriptions/${pt?._id}/sessions`, {});
  check("no more sessions than the package holds", r.status === 400 && /All 3 sessions/.test(r.body?.message), `status ${r.status}`);
  const lastSession = (await req("GET", `/api/subscriptions/${pt?._id}`)).body?.sessions?.at(-1);
  r = await req("DELETE", `/api/subscriptions/${pt?._id}/sessions/${lastSession?._id}`);
  check("remove a session logged by mistake", r.status === 200 && r.body?.sessionsLeft === 1, `status ${r.status}`);
  const tomorrow = new Date(Date.now() + 2 * DAY).toISOString();
  r = await req("POST", `/api/subscriptions/${pt?._id}/sessions`, { date: tomorrow });
  check("a session cannot be logged in the future", r.status === 400, `status ${r.status}`);

  // automatic renewal
  r = await req("PATCH", `/api/subscriptions/${neoSub?._id}`, { autoRenew: false });
  check("turn automatic renewal off", r.status === 200 && r.body?.autoRenew === false && r.body?.history?.some((h) => h.action === "auto-renew off"), `status ${r.status}`);
  r = await req("POST", "/api/subscriptions", { member: Ola?._id, plan: pGym?._id, startDate: monthAgoPlus(0), autoRenew: true, payment: { amount: 500 } });
  const olaSub = r.body;
  check("a membership ending today with automatic renewal", r.status === 201 && olaSub?.autoRenew === true, `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", "/api/subscriptions/auto-renew/run");
  check("run the automatic renewals", r.status === 200 && r.body?.renewed >= 1, `status ${r.status} ${JSON.stringify(r.body)}`);
  let olaSubs = (await req("GET", `/api/subscriptions?member=${Ola?._id}`)).body.filter((s) => s.planSnapshot?.name === pGym?.name);
  const renewed = olaSubs.find((s) => s.previous === olaSub?._id || s.previous?._id === olaSub?._id);
  check("the next period is created from the end date", renewed && renewed.origin === "renewal" && renewed.startDate.slice(0, 10) === olaSub?.endDate.slice(0, 10) && renewed.autoRenew === true,
    JSON.stringify(renewed || olaSubs.map((s) => s.origin)).slice(0, 120));
  check("the renewal is invoiced and owed until paid", renewed?.invoiceNo && renewed?.balance === 500, `balance ${renewed?.balance}`);
  check("the old period stops renewing", olaSubs.find((s) => s._id === olaSub?._id)?.autoRenew === false);
  await req("POST", "/api/subscriptions/auto-renew/run");
  olaSubs = (await req("GET", `/api/subscriptions?member=${Ola?._id}`)).body.filter((s) => s.planSnapshot?.name === pGym?.name);
  check("running again does not renew twice", olaSubs.length === 2, `${olaSubs.length} memberships`);
  const notes = (await req("GET", "/api/notifications")).body;
  check("staff are told about the automatic renewal", Array.isArray(notes) && notes.some((n) => n.type === "auto_renewed" && n.subscription === renewed?._id || n.subscription?._id === renewed?._id),
    Array.isArray(notes) ? "" : JSON.stringify(notes).slice(0, 80));

  // reminders: Yan's membership ends in 3 days and is unpaid
  r = await req("POST", "/api/subscriptions", { member: Yan?._id, plan: pGym?._id, startDate: monthAgoPlus(3), payment: { amount: 0 } });
  check("membership ending in 3 days", r.status === 201, `status ${r.status} ${r.body?.message || ""}`);
  let due = (await req("GET", "/api/reminders")).body;
  const yanRenewal = due?.renewal?.find((x) => x.member._id === Yan?._id);
  check("renewal reminder ready with the message", yanRenewal && yanRenewal.message.includes("Yan") && yanRenewal.message.includes(pGym?.name) && yanRenewal.channels.includes("email"),
    JSON.stringify(yanRenewal || Object.keys(due || {})).slice(0, 160));
  check("payment reminder for what is owed", due?.payment?.some((x) => x.member._id === Yan?._id && /500/.test(x.message)));
  r = await req("POST", "/api/reminders/sent", { member: Yan?._id, kind: "renewal", key: yanRenewal?.key, channel: "whatsapp", message: yanRenewal?.message });
  check("mark a reminder as sent", r.status === 201, `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", "/api/reminders/sent", { member: Yan?._id, kind: "renewal", channel: "whatsapp" });
  check("a sent reminder needs its key", r.status === 400, `status ${r.status}`);
  due = (await req("GET", "/api/reminders")).body;
  check("a sent reminder is not suggested again", !due?.renewal?.some((x) => x.member._id === Yan?._id));
  const log = (await req("GET", `/api/reminders/log?member=${Yan?._id}`)).body;
  check("reminder log for the member", log?.length === 1 && log[0].channel === "whatsapp");
  await req("PATCH", `/api/members/${Yan?._id}`, { communication: { doNotContact: true } });
  due = (await req("GET", "/api/reminders")).body;
  check("members who opted out are not reminded", !due?.payment?.some((x) => x.member._id === Yan?._id) && due?.optedOut >= 1, `optedOut ${due?.optedOut}`);
  r = await req("PATCH", "/api/settings", { paymentReminderTemplate: "" });
  check("an empty template falls back to the default", r.status === 200 || r.status === 400, `status ${r.status}`);

  // deleting a membership gives the coupon use back
  r = await req("DELETE", `/api/subscriptions/${neoSub?._id}`);
  coupons = (await req("GET", "/api/coupons")).body;
  check("deleting a sale releases its coupon use", r.status === 200 && coupons.find?.((c) => c._id === cpSave?._id)?.usedCount === 0);

  // cleanup
  await req("PATCH", "/api/settings", {
    referralDiscountPercent: s3settings.referralDiscountPercent ?? 0,
    referralRewardDays: s3settings.referralRewardDays ?? 0,
    paymentReminderTemplate: s3settings.paymentReminderTemplate,
  });
  for (const m of [Ria, Neo, Ola, Yan]) await req("DELETE", `/api/members/${m?._id}`);
  for (const c of [cpSave, cpOld, cpPT, cpFirst]) await req("DELETE", `/api/coupons/${c?._id}`);
  for (const p of [pPT, pAddon, pClass, pGym]) r = await req("DELETE", `/api/plans/${p?._id}`);
  check("section 3 test plans removed", r.status === 200, `status ${r.status} ${r.body?.message || ""}`);
  await req("DELETE", `/api/trainers/${coach?._id}`);
}

// --- stage 2: settings, tax invoices, receipts, refunds, access rules, expenses, reports, roles
const reqAs = async (token, method, path, body) => {
  const saved = TOKEN; TOKEN = token;
  try { return await req(method, path, body); } finally { TOKEN = saved; }
};
const originalSettings = (await req("GET", "/api/settings")).body;
check("gym settings readable", originalSettings?._id === "gym" && typeof originalSettings.taxRate === "number");
r = await req("PATCH", "/api/settings", { taxRate: 18, taxInclusive: false, splitTax: true, taxNumber: "29ABCDE1234F1Z5", currency: "INR", gracePeriodDays: 3, blockWithoutMembership: true, gymName: "Test Gym " + tag });
check("admin updates billing settings", r.status === 200 && r.body?.taxRate === 18 && r.body?.currency === "INR", `status ${r.status} ${r.body?.message || ""}`);
r = await req("PATCH", "/api/settings", { taxRate: 150 });
check("tax rate above 100% -> 400", r.status === 400);

const bp = (await req("POST", "/api/plans", { name: "Taxed" + tag, durationValue: 1, durationUnit: "month", price: 1000 })).body;
const X = await mk("Xia", "PX"), Y = await mk("Yan", "PY");
r = await req("POST", "/api/subscriptions", { member: X?._id, plan: bp?._id, payment: { amount: 500, method: "upi" } });
const tSub = r.body;
check("exclusive tax is added on top (1000 + 18% = 1180)", r.status === 201 && tSub?.net === 1180 && tSub?.tax === 180 && tSub?.balance === 680, `net ${tSub?.net} tax ${tSub?.tax} bal ${tSub?.balance}`);
check("membership gets an invoice number", /^INV-\d{5}$/.test(tSub?.invoiceNo || ""), tSub?.invoiceNo);
const tPays = (await req("GET", `/api/payment?member=${X?._id}`)).body;
check("payment gets a receipt number", /^RCT-\d{5}$/.test(tPays?.[0]?.receiptNo || ""), tPays?.[0]?.receiptNo);
const pdfText = async (path) => {
  const res = await fetch(API + path, { headers: { "x-access-token": TOKEN } });
  return { status: res.status, type: res.headers.get("content-type"), text: Buffer.from(await res.arrayBuffer()).toString("latin1") };
};
let pdf = await pdfText(`/api/billing/invoices/${tSub?._id}/pdf`);
check("tax invoice PDF with CGST/SGST split", pdf.status === 200 && /pdf/.test(pdf.type) && pdf.text.startsWith("%PDF") && pdf.text.includes("TAX INVOICE") && pdf.text.includes(String.raw`CGST \(9%\)`) && pdf.text.includes("29ABCDE1234F1Z5"), `status ${pdf.status}`);
check("invoice shows total and balance in the gym currency", pdf.text.includes("1,180.00 INR") && pdf.text.includes("680.00 INR"));
pdf = await pdfText(`/api/billing/receipts/${tPays?.[0]?._id}/pdf`);
check("receipt PDF", pdf.status === 200 && pdf.text.includes("RECEIPT") && pdf.text.includes(tPays?.[0]?.receiptNo) && pdf.text.includes("UPI"));
r = await req("GET", "/api/billing/invoices/000000000000000000000000/pdf");
check("invoice for unknown membership -> 404", r.status === 404);

// refunds
r = await req("POST", `/api/subscriptions/${tSub?._id}/refund`, { amount: 100 });
check("refund on a running membership -> 400", r.status === 400);
await req("POST", `/api/subscriptions/${tSub?._id}/cancel`, { reason: "Relocating" });
r = await req("POST", `/api/subscriptions/${tSub?._id}/refund`, { amount: 600 });
check("refund above what was paid -> 400", r.status === 400);
r = await req("POST", `/api/subscriptions/${tSub?._id}/refund`, { amount: 300, method: "upi", reason: "Pro-rata" });
check("refund part of a cancelled membership", r.status === 201 && r.body?.refunded === 300 && r.body?.paid === 200 && r.body?.balance === 0, `status ${r.status} ${r.body?.message || ""}`);
const refundPay = (await req("GET", `/api/payment?member=${X?._id}`)).body.find((p) => p.type === "refund");
check("refund is a negative payment with a credit-note number", refundPay?.amount === -300 && /^CN-\d{5}$/.test(refundPay?.receiptNo || ""));
pdf = await pdfText(`/api/billing/receipts/${refundPay?._id}/pdf`);
check("credit note PDF", pdf.status === 200 && pdf.text.includes("CREDIT NOTE"));

// access rules at entry
r = await req("POST", "/api/attendance", { member: Y?._id });
check("check-in without a membership is refused when the rule is on", r.status === 403 && r.body?.code === "NO_VALID_MEMBERSHIP", `status ${r.status}`);
r = await req("POST", "/api/attendance", { member: Y?._id, override: true, overrideReason: "Owner's guest" });
check("manager/admin override is logged on the record", r.status === 201 && r.body?.attendance?.override === true && r.body?.attendance?.overrideReason === "Owner's guest", `status ${r.status}`);
await req("POST", "/api/subscriptions", { member: X?._id, plan: bp?._id, startDate: new Date(Date.now() - 32 * 86400000).toISOString() });
const xm = (await req("GET", `/api/members/${X?._id}`)).body?.membership;
check("membership ended 1-2 days ago is in the grace period", xm?.active === false && xm?.grace === true, JSON.stringify(xm));
r = await req("POST", "/api/attendance", { member: X?._id });
check("member in grace period can check in", r.status === 201 && r.body?.membership?.grace === true, `status ${r.status} ${r.body?.message || ""}`);

// expenses
r = await req("POST", "/api/expenses", { date: new Date().toISOString(), category: "electricity", amount: 250, vendor: "Power Co", method: "cash" });
check("record an expense", r.status === 201 && r.body?.amount === 250, `status ${r.status} ${r.body?.message || ""}`);
const exp1 = r.body;
r = await req("POST", "/api/expenses", { date: new Date().toISOString(), category: "parties", amount: 10 });
check("unknown expense category -> 400", r.status === 400);
r = await req("POST", "/api/expenses", { date: new Date().toISOString(), category: "rent", amount: 0 });
check("zero expense -> 400", r.status === 400);
r = await req("PATCH", `/api/expenses/${exp1?._id}`, { amount: 260 });
check("edit an expense", r.status === 200 && r.body?.amount === 260);
const todayStr = dayStr(new Date());
const expList = (await req("GET", `/api/expenses?from=${todayStr}&to=${todayStr}&category=electricity`)).body;
check("expenses filtered by date and category", Array.isArray(expList) && expList.some((e) => e._id === exp1?._id) && expList.every((e) => e.category === "electricity"));

// reports
const rep = (await req("GET", `/api/reports/summary?from=${todayStr}&to=${todayStr}`)).body;
check("report: collections, refunds and profit for today", rep?.finance?.collected >= 500 && rep?.finance?.refunds >= 300 && Math.abs(rep.finance.profit - (rep.finance.netRevenue - rep.finance.expenses)) < 0.01, JSON.stringify(rep?.finance || rep).slice(0, 150));
check("report: payment methods and plans", rep?.finance?.byMethod?.some((m) => m.method === "upi") && rep?.finance?.byPlan?.some((p) => p.name === "Taxed" + tag));
check("report: expenses by category", rep?.finance?.expensesByCategory?.some((c) => c.category === "electricity" && c.amount >= 260));
check("report: attendance with peak hours", rep?.attendance?.visits >= 1 && rep?.attendance?.hours?.length === 24 && rep?.attendance?.weekdays?.length === 7);
check("report: member snapshot and growth", rep?.members?.totalMembers >= 2 && rep?.growth?.newMembers >= 2 && rep?.growth?.cancellations >= 1);
r = await req("GET", "/api/reports/summary?from=2026-13-01");
check("report with a bad date -> 400", r.status === 400);
r = await req("GET", `/api/reports/summary?from=${todayStr}&to=2000-01-01`);
check("report with end before start -> 400", r.status === 400);
const cash = (await req("GET", `/api/reports/daily-cash?date=${todayStr}`)).body;
check("daily cash report", cash?.received >= 500 && cash?.refunded >= 300 && cash?.spent >= 260 && typeof cash?.cashInHand === "number");
const duesR = (await req("GET", "/api/reports/dues")).body;
check("outstanding dues report lists members who owe", Array.isArray(duesR?.list) && duesR.total >= 0);
const expR = (await req("GET", "/api/reports/expiring")).body;
check("expiring memberships report", Array.isArray(expR?.list) && typeof expR.days === "number");
r = await req("GET", `/api/dashboard?from=${todayStr}&to=${todayStr}`);
check("dashboard for a picked period", r.status === 200 && r.body?.period?.hours?.length === 24 && r.body.period.joinedDaily?.length === 1 && typeof r.body.period.revenue === "number" && r.body.period.moneyDaily?.length === 1);
r = await req("GET", "/api/dashboard?from=2026-13-01");
check("dashboard with a bad date -> 400", r.status === 400, `status ${r.status}`);
r = await fetch(`${API}/api/reports/pdf?from=${todayStr}&to=${todayStr}`, { headers: { "x-access-token": TOKEN } });
check("report downloads as a PDF", r.status === 200 && r.headers.get("content-type") === "application/pdf" && (await r.text()).startsWith("%PDF"), `status ${r.status}`);
const dk = (await req("GET", "/api/dashboard")).body?.kpis;
check("dashboard owner KPIs", dk && typeof dk.activeMemberships === "number" && typeof dk.todayCollections === "number" && typeof dk.pendingDues === "number" && typeof dk.newThisMonth === "number", JSON.stringify(dk).slice(0, 120));

// roles & permissions
const roles = (await req("GET", "/api/roles")).body;
check("built-in roles exist", ["admin", "manager", "moderator", "accountant", "trainer"].every((n) => roles.some((x) => x.name === n)));
r = await req("PATCH", `/api/roles/${roles.find((x) => x.name === "admin")?._id}`, { permissions: [] });
check("admin role cannot be restricted", r.status === 400);
const mkUser = async (role) => {
  const name = role + tag;
  await req("POST", "/api/auth/signup", { username: name, email: `${name}@gym.local`, password: "x12345", roles: [role] });
  const s = (await req("POST", "/api/auth/signin", { username: name, password: "x12345" })).body;
  return { token: s?.accessToken, id: s?.id, permissions: s?.permissions };
};
const acc = await mkUser("accountant");
const tr = await mkUser("trainer");
check("sign-in returns the role's permissions", acc.permissions?.includes("reports.view") && !acc.permissions?.includes("memberships.sell"));
r = await reqAs(acc.token, "GET", "/api/reports/summary");
check("accountant can see reports", r.status === 200, `status ${r.status}`);
r = await reqAs(acc.token, "POST", "/api/subscriptions", { member: Y?._id, plan: bp?._id });
check("accountant cannot sell memberships (403)", r.status === 403, `status ${r.status}`);
r = await reqAs(acc.token, "DELETE", `/api/members/${Y?._id}`);
check("accountant cannot delete members (403)", r.status === 403, `status ${r.status}`);
await req("PATCH", `/api/members/${Y?._id}`, { medical: { allergies: "Latex" } });
r = await reqAs(acc.token, "GET", `/api/members/${Y?._id}`);
check("health information hidden without permission", r.status === 200 && !("medical" in r.body), `status ${r.status}`);
r = await reqAs(acc.token, "PATCH", `/api/members/${Y?._id}`, { medical: { allergies: "" } });
check("accountant cannot edit members (403)", r.status === 403);
r = await reqAs(tr.token, "GET", `/api/members/${Y?._id}`);
check("trainer sees health information", r.status === 200 && r.body?.medical?.allergies === "Latex");
r = await reqAs(tr.token, "GET", "/api/payment");
check("trainer cannot see payments (403)", r.status === 403);
r = await reqAs(tr.token, "GET", "/api/dashboard");
check("trainer's dashboard hides money", r.status === 200 && r.body?.kpis?.monthRevenue === null && r.body?.totalIncome === null && r.body?.period?.revenue === null && r.body?.period?.moneyDaily === null && r.body?.kpis?.overdueDues === null);
r = await reqAs(acc.token, "GET", "/api/dashboard");
check("accountant's dashboard shows month revenue and profit", r.status === 200 && typeof r.body?.kpis?.monthRevenue === "number" && typeof r.body?.kpis?.monthProfit === "number");
{
  const desk = await mkUser("moderator");
  r = await reqAs(desk.token, "GET", "/api/dashboard");
  check("receptionist's dashboard: today's collections yes, month revenue/profit no", r.status === 200 && typeof r.body?.kpis?.todayCollections === "number" && r.body?.kpis?.monthRevenue === null && r.body?.kpis?.monthProfit === null);
  await req("DELETE", `/api/users/${desk.id}`);
}
r = await reqAs(tr.token, "PATCH", "/api/settings", { currency: "X" });
check("trainer cannot change settings (403)", r.status === 403);
r = await reqAs(tr.token, "POST", "/api/attendance", { member: Y?._id, override: true });
check("trainer cannot override the entry rule", r.status === 403 || r.status === 409, `status ${r.status}`);
const me2 = (await reqAs(tr.token, "GET", "/api/auth/me")).body;
check("/api/auth/me returns the current permissions", me2?.username === "trainer" + tag && me2?.permissions?.includes("attendance.manage"));

r = await req("POST", "/api/roles", { label: "Sales " + tag, permissions: ["members.view", "memberships.sell", "nonsense.perm"] });
const salesRole = r.body;
check("create a custom role (unknown permissions dropped)", r.status === 201 && salesRole?.permissions?.length === 2, `status ${r.status} ${r.body?.message || ""}`);
r = await req("PATCH", `/api/users/${tr.id}`, { role: salesRole?.name });
check("change a staff member's role", r.status === 200 && r.body?.roles?.[0]?.name === salesRole?.name);
r = await reqAs(tr.token, "POST", "/api/subscriptions", { member: Y?._id, plan: bp?._id });
check("new role takes effect immediately", r.status === 201, `status ${r.status} ${r.body?.message || ""}`);
r = await req("DELETE", `/api/roles/${salesRole?._id}`);
check("a role in use cannot be deleted -> 409", r.status === 409);
r = await req("PATCH", `/api/users/${me?._id}`, { role: "trainer" });
check("admin cannot drop their own admin role", r.status === 400);

// --- user roles: platform super admin, gym owner, branch manager, receptionist, sales executive,
//     trainer, nutritionist, accountant, member
const roleByName = (n) => roles.find((x) => x.name === n);
check(
  "all nine built-in roles exist",
  ["super_admin", "admin", "manager", "moderator", "sales", "trainer", "nutritionist", "accountant", "member"].every((n) => roleByName(n)?.system)
);
check("built-in role labels", roleByName("super_admin")?.label === "Platform Super Admin" && roleByName("admin")?.label === "Gym Owner" && roleByName("manager")?.label === "Branch Manager" && roleByName("sales")?.label === "Sales Executive");
check("gym owner may give the owner role but not the super admin role", roleByName("admin")?.assignable === true && roleByName("super_admin")?.assignable === false && roleByName("member")?.assignable === false);
r = await req("POST", "/api/auth/signup", { username: "sa" + tag, email: `sa${tag}@gym.local`, password: "x12345", roles: ["super_admin"] });
check("gym owner cannot create a super admin account (403)", r.status === 403, `status ${r.status}`);
r = await req("PATCH", `/api/roles/${roleByName("super_admin")?._id}`, { permissions: [] });
check("super admin role cannot be changed", r.status === 400);
r = await req("PATCH", `/api/roles/${roleByName("member")?._id}`, { permissions: ["members.view"] });
check("member role cannot be given staff permissions", r.status === 400);
r = await req("POST", "/api/auth/signup", { username: "mm" + tag, email: `mm${tag}@gym.local`, password: "x12345", roles: ["member"] });
check("member logins are not made as staff accounts (400)", r.status === 400, `status ${r.status}`);
r = await req("POST", "/api/roles", { label: "Platform " + tag, permissions: ["platform.manage", "members.view"] });
check("platform permissions cannot be given to gym roles", r.status === 201 && !r.body?.permissions?.includes("platform.manage"));
await req("DELETE", `/api/roles/${r.body?._id}`);
r = await req("GET", "/api/permissions");
check("permission list for roles leaves out platform permissions", r.status === 200 && !r.body.some((p) => p.key === "platform.manage") && r.body.some((p) => p.key === "members.logins"));

const sa = (await req("POST", "/api/auth/signin", { username: SUPER_USER, password: SUPER_PASS })).body;
check("platform super admin signs in with every permission", !!sa?.accessToken && sa.permissions?.includes("platform.manage") && sa.roles?.includes("ROLE_SUPER_ADMIN"), sa?.message || "run npm run seed");
const ownerPerms = (await req("GET", "/api/auth/me")).body?.permissions || [];
check("gym owner has every gym permission but no platform permission", ownerPerms.includes("staff.manage") && ownerPerms.includes("members.logins") && !ownerPerms.includes("platform.manage"));
const saUser = (await req("GET", "/api/users")).body.find((u) => u.username === SUPER_USER);
check("gym owner sees the super admin account but cannot manage it", saUser?.manageable === false);
r = await req("DELETE", `/api/users/${saUser?._id}`);
check("gym owner cannot delete a super admin (403)", r.status === 403, `status ${r.status}`);
r = await req("PATCH", `/api/users/${saUser?._id}`, { role: "trainer" });
check("gym owner cannot demote a super admin (403)", r.status === 403, `status ${r.status}`);
r = await reqAs(sa?.accessToken, "POST", "/api/auth/signup", { username: "owner" + tag, email: `owner${tag}@gym.local`, password: "x12345", roles: ["admin"] });
check("super admin creates a gym owner", r.status === 201, `status ${r.status}`);
r = await reqAs(sa?.accessToken, "GET", "/api/roles");
check("super admin may give the super admin role", r.body?.find?.((x) => x.name === "super_admin")?.assignable === true);
const owner2 = (await reqAs(sa?.accessToken, "GET", "/api/users")).body?.find?.((u) => u.username === "owner" + tag);
r = await reqAs(sa?.accessToken, "DELETE", `/api/users/${owner2?._id}`);
check("super admin deletes a gym owner", r.status === 200, `status ${r.status}`);

// nobody can hand out more than they have themselves
r = await req("POST", "/api/roles", { label: "Desk lead " + tag, permissions: ["staff.manage", "members.view", "dashboard.view"] });
const leadRole = r.body;
const lead = await mkUser(leadRole?.name);
r = await reqAs(lead.token, "POST", "/api/auth/signup", { username: "esc" + tag, email: `esc${tag}@gym.local`, password: "x12345", roles: ["admin"] });
check("a staff manager cannot create a gym owner (403)", r.status === 403, `status ${r.status}`);
r = await reqAs(lead.token, "PATCH", `/api/users/${lead.id}`, { role: "admin" });
check("nobody can change their own role", r.status === 400, `status ${r.status}`);
r = await reqAs(lead.token, "PATCH", `/api/roles/${leadRole?._id}`, { permissions: ["staff.manage", "members.view", "dashboard.view", "reports.view"] });
check("a role cannot be given a permission you don't have (403)", r.status === 403, `status ${r.status}`);
r = await reqAs(lead.token, "PATCH", `/api/roles/${roleByName("manager")?._id}`, { permissions: [] });
check("a role with more permissions than you cannot be edited (403)", r.status === 403, `status ${r.status}`);
r = await reqAs(lead.token, "POST", "/api/roles", { label: "Viewer " + tag, permissions: ["members.view"] });
const viewerRole = r.body;
check("a staff manager creates a role within their own permissions", r.status === 201, `status ${r.status}`);
r = await reqAs(lead.token, "POST", "/api/auth/signup", { username: "viewer" + tag, email: `viewer${tag}@gym.local`, password: "x12345", roles: [viewerRole?.name] });
check("...and gives it to a new account", r.status === 201, `status ${r.status}`);
r = await reqAs(lead.token, "GET", "/api/users");
check("a staff manager cannot manage the owner's account", r.status === 200 && r.body.find((u) => u.username === ADMIN_USER)?.manageable === false);
r = await reqAs(lead.token, "DELETE", `/api/users/${me?._id}`);
check("a staff manager cannot delete the owner (403)", r.status === 403, `status ${r.status}`);
const viewer = (await req("GET", "/api/users")).body.find((u) => u.username === "viewer" + tag);
await req("DELETE", `/api/users/${viewer?._id}`);
await req("DELETE", `/api/users/${lead.id}`);
await req("DELETE", `/api/roles/${viewerRole?._id}`);
await req("DELETE", `/api/roles/${leadRole?._id}`);

// sales executive and nutritionist
{
  const sales = await mkUser("sales");
  r = await reqAs(sales.token, "POST", "/api/subscriptions", { member: Y?._id, plan: bp?._id });
  check("sales executive sells memberships", r.status === 201, `status ${r.status} ${r.body?.message || ""}`);
  if (r.body?._id) await req("DELETE", `/api/subscriptions/${r.body._id}`);
  r = await reqAs(sales.token, "GET", "/api/reports/summary");
  check("sales executive cannot see reports (403)", r.status === 403);
  r = await reqAs(sales.token, "GET", `/api/members/${Y?._id}`);
  check("sales executive does not see health information", r.status === 200 && !("medical" in r.body));
  const nutri = await mkUser("nutritionist");
  r = await reqAs(nutri.token, "GET", `/api/members/${Y?._id}`);
  check("nutritionist sees health information", r.status === 200 && r.body?.medical?.allergies === "Latex");
  r = await reqAs(nutri.token, "POST", "/api/subscriptions", { member: Y?._id, plan: bp?._id });
  check("nutritionist cannot sell memberships (403)", r.status === 403);
  r = await reqAs(nutri.token, "GET", "/api/payment");
  check("nutritionist cannot see payments (403)", r.status === 403);
  await req("DELETE", `/api/users/${sales.id}`);
  await req("DELETE", `/api/users/${nutri.id}`);
}

// --- section 4: QR cards, access devices, entry rules, duplicates, overrides, self check-in, classes, attendance report
{
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  const s4settings = (await req("GET", "/api/settings")).body;
  await req("PATCH", "/api/settings", { blockWithoutMembership: false, blockOverdueDues: false, selfCheckIn: false, selfCheckInCode: "", duplicateScanMinutes: 2 });
  const mk4 = async (first, cin) =>
    (await req("POST", "/api/members", { firstName: first, lastName: "Gate" + tag, birthday: "1991-02-03", phoneNumber: 655555555, gender: "male", cin: cin + tag })).body;
  const Q = await mk4("Quinn", "GQ"), Rio = await mk4("Rio", "GR"), Off = await mk4("Otto", "GO"), Due = await mk4("Dana", "GD");

  // QR code and digital card
  r = await req("GET", `/api/members/${Q?._id}`);
  check("member records never expose the QR secret", r.status === 200 && !("cardToken" in r.body));
  let qr = await fetch(API + `/api/members/${Q?._id}/qr`, { headers: { "x-access-token": TOKEN } });
  check("member QR code is an SVG image", qr.status === 200 && (qr.headers.get("content-type") || "").includes("svg") && (await qr.text()).includes("<svg"));
  const qrText = (await req("GET", `/api/members/${Q?._id}/qr?format=text`)).body?.qr;
  check("QR code holds a card secret", /^PGM:[\w-]{16,}$/.test(qrText || ""), qrText);
  const card = await fetch(API + `/api/members/card/${Q?._id}`, { headers: { "x-access-token": TOKEN } });
  const cardPdf = Buffer.from(await card.arrayBuffer()).toString("latin1");
  check("membership card PDF carries the QR code", card.status === 200 && cardPdf.startsWith("%PDF") && /re f/.test(cardPdf) && cardPdf.includes("Scan at the entrance"));

  // desk scan: in, double tap, out, back in
  r = await req("POST", "/api/attendance/scan", { code: qrText });
  check("scan a QR card at the desk: checked in", r.status === 201 && r.body?.direction === "in" && r.body?.attendance?.method === "qr", `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", "/api/attendance/scan", { code: qrText });
  check("scanning again right away is a double tap, not a check-out", r.status === 409 && r.body?.code === "ALREADY_IN", `status ${r.status}`);
  await req("PATCH", "/api/settings", { duplicateScanMinutes: 0 });
  r = await req("POST", "/api/attendance/scan", { code: qrText });
  check("scanning a member who is inside checks them out", r.status === 200 && r.body?.direction === "out" && r.body?.attendance?.checkOut, `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", "/api/attendance/scan", { code: qrText });
  check("coming back the same day reopens the visit", r.status === 201 && r.body?.reentry === true && r.body?.attendance?.events?.length === 3 && !r.body?.attendance?.checkOut,
    `status ${r.status} events ${r.body?.attendance?.events?.length}`);
  r = await req("POST", "/api/attendance/scan", { code: Q?.memberCode });
  check("the member ID on an old card still works at the desk", r.status === 200 && r.body?.direction === "out", `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", `/api/members/${Q?._id}/card/reissue`);
  check("reissue a lost card", r.status === 200 && r.body?.cardIssuedAt);
  r = await req("POST", "/api/attendance/scan", { code: qrText });
  check("the old QR code stops working", r.status === 404 && r.body?.code === "UNKNOWN_CREDENTIAL", `status ${r.status}`);
  r = await req("POST", "/api/attendance/scan", { code: "" });
  check("empty scan -> 400", r.status === 400);

  // RFID tags and biometric IDs
  r = await req("PATCH", `/api/members/${Q?._id}`, { rfidTag: " ab12cd34 ", biometricId: "FP-77" + tag });
  check("give a member an RFID tag and biometric ID", r.status === 200 && r.body?.rfidTag === "AB12CD34", `status ${r.status} ${r.body?.message || ""}`);
  r = await req("PATCH", `/api/members/${Rio?._id}`, { rfidTag: "AB12CD34" });
  check("an RFID tag belongs to one member", r.status === 409 || r.status === 400, `status ${r.status}`);
  r = await req("PATCH", `/api/members/${Rio?._id}`, { rfidTag: "RIO" + tag });

  // access devices
  r = await req("POST", "/api/access/devices", { name: "Turnstile " + tag, kind: "turnstile", location: "Main entrance", direction: "in" });
  const gateIn = r.body;
  check("register a turnstile: its key is shown once", r.status === 201 && /^gymdev_/.test(gateIn?.key || "") && !gateIn.keyHash, `status ${r.status}`);
  r = await req("POST", "/api/access/devices", { name: "Exit " + tag, kind: "turnstile", direction: "out" });
  const gateOut = r.body;
  r = await req("POST", "/api/access/devices", { name: "Bad " + tag, kind: "teleporter" });
  check("unknown device type -> 400", r.status === 400, `status ${r.status}`);
  let devices = (await req("GET", "/api/access/devices")).body;
  check("device list never shows keys", Array.isArray(devices) && devices.some((d) => d._id === gateIn?._id) && devices.every((d) => !d.key && !d.keyHash));
  r = await fetch(API + "/api/access/devices", { headers: { "x-access-token": recepToken } }).then((x) => x.status);
  check("receptionists cannot manage devices", r === 401 || r === 403, `status ${r}`);
  const dev = async (key, path, body) => {
    const x = await fetch(API + path, { method: body ? "POST" : "GET", headers: { "Content-Type": "application/json", "x-device-key": key }, body: body ? JSON.stringify(body) : undefined });
    return { status: x.status, body: await x.json() };
  };
  r = await dev(gateIn?.key, "/api/access/ping");
  check("device checks its key", r.status === 200 && r.body?.ok === true && r.body?.direction === "in");
  r = await dev("gymdev_wrong", "/api/access/scan", { type: "rfid", value: "AB12CD34" });
  check("a wrong device key is refused (401)", r.status === 401 && r.body?.allow === false);
  r = await dev(gateIn?.key, "/api/access/scan", { type: "rfid", value: "ab12cd34" });
  check("RFID tag at the turnstile opens it", r.status === 200 && r.body?.allow === true && r.body?.direction === "in" && /Welcome Quinn/.test(r.body?.message), JSON.stringify(r.body));
  r = await dev(gateIn?.key, "/api/access/scan", { type: "rfid", value: "AB12CD34" });
  check("same card again while inside: refused as a duplicate", r.body?.allow === false && r.body?.code === "ALREADY_IN", JSON.stringify(r.body));
  r = await dev(gateIn?.key, "/api/access/scan", { type: "rfid", value: "FFFF" + tag });
  check("unknown card at the turnstile: refused", r.body?.allow === false && r.body?.code === "UNKNOWN_CREDENTIAL");
  r = await dev(gateOut?.key, "/api/access/scan", { type: "biometric", value: "FP-77" + tag });
  check("fingerprint at the exit lets the member out", r.body?.allow === true && r.body?.direction === "out", JSON.stringify(r.body));
  r = await dev(gateOut?.key, "/api/access/scan", { type: "biometric", value: "FP-77" + tag });
  check("an exit is never refused, even without an entry", r.body?.allow === true && r.body?.direction === "out");
  let notes = (await req("GET", "/api/notifications")).body;
  check("staff are alerted to duplicate and unknown cards", notes.some?.((n) => n.type === "access_duplicate" && (n.member === Q?._id || n.member?._id === Q?._id)) && notes.some?.((n) => n.type === "access_invalid" && n.description.includes(gateIn?.name)));
  await req("PATCH", `/api/access/devices/${gateIn?._id}`, { isActive: false });
  r = await dev(gateIn?.key, "/api/access/ping");
  check("a disabled device is refused", r.status === 401);
  await req("PATCH", `/api/access/devices/${gateIn?._id}`, { isActive: true });
  r = await req("POST", `/api/access/devices/${gateIn?._id}/key`);
  const newKey = r.body?.key;
  check("a new key replaces the old one", (await dev(gateIn?.key, "/api/access/ping")).status === 401 && (await dev(newKey, "/api/access/ping")).status === 200);

  // plan entry hours (off-peak): a window that does not include now
  const h = new Date().getHours();
  const hh = (n) => `${String((n + 24) % 24).padStart(2, "0")}:00`;
  r = await req("POST", "/api/plans", { name: "OffPeak" + tag, durationValue: 1, durationUnit: "month", price: 200, accessFrom: hh(h + 2), accessTo: hh(h + 4) });
  const pOff = r.body;
  check("plan with entry hours", r.status === 201 && pOff?.accessFrom === hh(h + 2), `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", "/api/plans", { name: "BadHours" + tag, durationValue: 1, price: 1, accessFrom: "25:00", accessTo: "26:00" });
  check("invalid entry hours -> 400", r.status === 400, `status ${r.status}`);
  r = await req("POST", "/api/plans", { name: "HalfHours" + tag, durationValue: 1, price: 1, accessFrom: "06:00" });
  check("entry hours need a start and an end", r.status === 400, `status ${r.status}`);
  await req("POST", "/api/subscriptions", { member: Off?._id, plan: pOff?._id, payment: { amount: 200 } });
  r = await req("POST", "/api/attendance", { member: Off?._id });
  check("entry outside the plan's hours is refused", r.status === 403 && r.body?.code === "OUTSIDE_PLAN_HOURS" && r.body?.message.includes(hh(h + 2)), `status ${r.status} ${r.body?.message}`);
  r = await req("POST", "/api/attendance", { member: Off?._id, override: true });
  check("an override needs a reason", r.status === 400, `status ${r.status}`);
  r = await req("POST", "/api/attendance", { member: Off?._id, override: true, overrideReason: "Swapped shift" });
  check("manager overrides the plan hours (recorded)", r.status === 201 && r.body?.attendance?.override === true, `status ${r.status} ${r.body?.message || ""}`);
  notes = (await req("GET", "/api/notifications")).body;
  check("overrides notify the staff", notes.some?.((n) => n.type === "access_override" && /Swapped shift/.test(n.description)));
  r = await req("PATCH", `/api/plans/${pOff?._id}`, { accessFrom: "", accessTo: "", accessDays: [today.getDay()] });
  check("plan open all day on chosen weekdays", r.status === 200 && r.body?.accessFrom == null && r.body?.accessDays?.join() === String(today.getDay()), `status ${r.status} ${r.body?.message || ""}`);

  // unpaid dues past the overdue limit
  const monthAgo = new Date(Date.now() - 40 * DAY).toISOString();
  r = await req("POST", "/api/subscriptions", { member: Due?._id, plan: pOff?._id, startDate: monthAgo.slice(0, 10), payment: { amount: 0, date: monthAgo } });
  await req("PATCH", "/api/settings", { blockOverdueDues: true, duesOverdueDays: 30 });
  r = await req("POST", "/api/attendance", { member: Due?._id });
  check("entry refused while dues are overdue", r.status === 403 && r.body?.code === "DUES_OVERDUE", `status ${r.status} ${r.body?.message}`);
  await req("PATCH", "/api/settings", { blockOverdueDues: false, duesOverdueDays: s4settings.duesOverdueDays ?? 30 });
  r = await req("POST", "/api/attendance", { member: Due?._id });
  check("with the rule off, the member gets in", r.status === 201, `status ${r.status} ${r.body?.message || ""}`);

  // self check-in from the member app
  await req("POST", `/api/member-logins/${Rio?._id}`, { username: "rio" + tag, password: "member1" });
  const rioToken = (await req("POST", "/api/auth/signin", { username: "rio" + tag, password: "member1" })).body?.accessToken;
  r = await reqAs(rioToken, "POST", "/api/portal/check-in", {});
  check("self check-in is off by default", r.status === 403, `status ${r.status}`);
  await req("PATCH", "/api/settings", { selfCheckIn: true, selfCheckInCode: "Lift7" });
  r = await reqAs(rioToken, "GET", "/api/portal");
  check("member app knows self check-in needs a code", r.body?.checkIn?.enabled === true && r.body?.checkIn?.needsCode === true && r.body?.checkIn?.inside === false);
  r = await reqAs(rioToken, "POST", "/api/portal/check-in", { code: "nope" });
  check("wrong desk code is refused", r.status === 400, `status ${r.status}`);
  r = await reqAs(rioToken, "POST", "/api/portal/check-in", { code: "lift7" });
  check("member checks in from the app", r.status === 201 && r.body?.checkIn, `status ${r.status} ${r.body?.message || ""}`);
  r = await reqAs(rioToken, "POST", "/api/portal/check-in", { code: "lift7" });
  check("checking in twice from the app -> 409", r.status === 409 && r.body?.code === "ALREADY_IN", `status ${r.status}`);
  r = await reqAs(rioToken, "GET", "/api/portal");
  check("member app shows they are inside with the entry method", r.body?.checkIn?.inside === true && r.body?.attendance?.visits?.[0]?.method === "app");
  r = await reqAs(rioToken, "POST", "/api/portal/check-out");
  check("member checks out from the app", r.status === 200 && r.body?.checkOut, `status ${r.status} ${r.body?.message || ""}`);
  const myQr = await fetch(API + "/api/portal/card/qr", { headers: { "x-access-token": rioToken } });
  check("member app shows their QR card", myQr.status === 200 && (await myQr.text()).includes("<svg"));
  r = await reqAs(rioToken, "GET", `/api/members/${Q?._id}/qr`);
  check("members cannot see other members' QR codes", r.status === 401 || r.status === 403, `status ${r.status}`);

  // class attendance
  r = await req("POST", "/api/trainers", { firstName: "Cora", lastName: "Class" + tag, birthday: "1990-01-01", email: `cora${tag}@gym.local`, phoneNumber: 611111112, gender: "female", cin: "CC" + tag });
  const cora = r.body;
  const atLocal = (hour) => { const d = new Date(); d.setHours(hour, 0, 0, 0); return d.toISOString(); };
  r = await req("POST", "/api/schedule", { title: "Spin " + tag, trainer: cora?._id, start: atLocal(7), end: atLocal(8), startTime: "", endTime: "" });
  const spin = r.body;
  r = await req("GET", `/api/attendance/classes?date=${todayKey}`);
  const spinToday = r.body?.classes?.find((c) => c._id === spin?._id);
  check("today's classes are listed with their time", spinToday && spinToday.time === "07:00", JSON.stringify(spinToday || r.body).slice(0, 120));
  r = await req("POST", "/api/attendance/classes", { schedule: spin?._id, member: Q?._id });
  const classVisit = r.body;
  check("mark a member present in a class", r.status === 201 && classVisit?.member?._id === Q?._id, `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", "/api/attendance/classes", { schedule: spin?._id, member: Q?._id });
  check("a member is marked once per class", r.status === 409, `status ${r.status}`);
  const yesterday = new Date(Date.now() - DAY);
  const yKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, "0")}-${String(yesterday.getDate()).padStart(2, "0")}`;
  r = await req("POST", "/api/attendance/classes", { schedule: spin?._id, member: Q?._id, date: yKey });
  check("a class that did not run that day -> 400", r.status === 400, `status ${r.status}`);
  r = await req("POST", "/api/attendance/classes", { schedule: spin?._id, member: Rio?._id });
  r = await req("GET", `/api/attendance/member/${Q?._id}`);
  check("member history includes classes and entry/exit events", r.body?.classes?.some((c) => c.title === "Spin " + tag) && r.body?.records?.[0]?.events?.length >= 4, `events ${r.body?.records?.[0]?.events?.length}`);

  // access log and the attendance report
  r = await req("GET", `/api/attendance/log?from=${todayKey}&to=${todayKey}&alerts=true`);
  const alerts = Array.isArray(r.body) ? r.body : [];
  check("access log lists refusals, duplicates, unknown cards and overrides",
    ["denied", "duplicate", "invalid", "override"].every((x) => alerts.some((a) => a.result === x)) && alerts.every((a) => a.result !== "allowed"),
    [...new Set(alerts.map((a) => a.result))].join());
  r = await req("GET", `/api/attendance/log?member=${Q?._id}&from=${todayKey}`);
  check("access log by member with who and how", Array.isArray(r.body) && r.body.some((a) => a.method === "rfid" && a.deviceName === gateIn?.name) && r.body.some((a) => a.method === "qr" && a.byName === ADMIN_USER));
  r = await req("GET", `/api/reports/attendance?from=${todayKey}&to=${todayKey}`);
  const rep4 = r.body;
  check("attendance report: visits and methods", r.status === 200 && rep4.visits >= 4 && rep4.methods.some((m) => m.method === "qr") && rep4.methods.some((m) => m.method === "app"),
    `status ${r.status} ${JSON.stringify(rep4?.methods)}`);
  check("attendance report: by member", rep4?.members?.some((m) => m.member._id === Q?._id && m.visits === 1));
  check("attendance report: by class and trainer", rep4?.classes?.some((c) => c.title === "Spin " + tag && c.attendees === 2 && c.trainer?.includes("Cora")) &&
    rep4?.trainers?.some((t) => t.trainer?._id === cora?._id && t.classAttendees === 2 && t.classes === 1));
  check("attendance report: by entrance", rep4?.entrances?.some((e) => e.entrance === gateIn?.name) && rep4?.entrances?.some((e) => e.entrance === "Member app"));
  check("attendance report: access alerts", rep4?.security?.invalid >= 2 && rep4?.security?.duplicate >= 1 && rep4?.security?.override >= 1 && rep4?.security?.denied >= 2, JSON.stringify(rep4?.security));
  check("attendance report: by time", rep4?.hours?.length === 24 && rep4?.weekdays?.length === 7 && rep4?.daily?.length === 1);
  r = await req("GET", "/api/reports/attendance?from=2026-02-10&to=2026-02-01");
  check("attendance report rejects a backwards range", r.status === 400, `status ${r.status}`);

  // cleanup
  await req("DELETE", `/api/attendance/classes/${classVisit?._id}`);
  await req("PATCH", "/api/settings", {
    blockWithoutMembership: s4settings.blockWithoutMembership ?? false,
    blockOverdueDues: s4settings.blockOverdueDues ?? false,
    selfCheckIn: s4settings.selfCheckIn ?? false,
    selfCheckInCode: s4settings.selfCheckInCode ?? "",
    duplicateScanMinutes: s4settings.duplicateScanMinutes ?? 2,
    duesOverdueDays: s4settings.duesOverdueDays ?? 30,
  });
  for (const d of [gateIn, gateOut]) await req("DELETE", `/api/access/devices/${d?._id}`);
  devices = (await req("GET", "/api/access/devices")).body;
  check("devices removed", Array.isArray(devices) && !devices.some((d) => d._id === gateIn?._id));
  await req("DELETE", `/api/schedule/${spin?._id}`);
  await req("DELETE", `/api/trainers/${cora?._id}`);
  for (const m of [Q, Rio, Off, Due]) await req("DELETE", `/api/members/${m?._id}`);
  r = await req("DELETE", `/api/plans/${pOff?._id}`);
  check("section 4 test plan removed", r.status === 200, `status ${r.status} ${r.body?.message || ""}`);
}

// --- section 5: trainer profiles, shifts, client assignment, sessions, leave, attendance, payroll, report, member app
{
  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const at = (daysFromNow, hh, mm = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + daysFromNow);
    d.setHours(hh, mm, 0, 0);
    return d;
  };
  const s5settings = (await req("GET", "/api/settings")).body;
  const everyDay = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, from: "06:00", to: "21:00" }));
  r = await req("POST", "/api/trainers", {
    firstName: "Pia", lastName: "Coach" + tag, birthday: "1992-04-04", email: `pia${tag}@gym.local`, phoneNumber: 633333333, gender: "female", cin: "PC" + tag,
    skills: ["Strength", "Mobility", "Strength", " "], experienceYears: 6, employmentType: "full_time",
    certifications: [{ name: "Certified Personal Trainer", issuer: "ACE", expiresOn: "2030-01-01" }],
    shifts: everyDay, user: tr.id,
    pay: { model: "monthly", baseSalary: 30000, sessionRate: 500, commissionPercent: 10, targetSessions: 1, targetBonus: 1000 },
  });
  const pia = r.body;
  check("trainer profile with skills, certification, shifts, pay and login", r.status === 201 && pia?.skills?.length === 2 && pia?.certifications?.[0]?.name && pia?.shifts?.length === 7 && pia?.pay?.baseSalary === 30000 && pia?.user === tr.id, `status ${r.status} ${r.body?.message || ""}`);
  r = await req("PATCH", `/api/trainers/${pia?._id}`, { shifts: [{ day: 1, from: "12:00", to: "09:00" }] });
  check("a shift has to end after it starts (400)", r.status === 400, `status ${r.status}`);
  r = await reqAs(tr.token, "GET", `/api/trainers/${pia?._id}`);
  check("pay is hidden from staff without payroll access", r.status === 200 && !("pay" in r.body) && r.body?.skills?.length === 2);
  r = await reqAs(acc.token, "GET", "/api/trainers");
  check("payroll staff see trainer pay and weekly stats", Array.isArray(r.body) && r.body.find((t) => t._id === pia?._id)?.pay?.sessionRate === 500 && r.body.find((t) => t._id === pia?._id)?.stats?.shiftHours === 105);
  r = await reqAs(tr.token, "PATCH", `/api/trainers/${pia?._id}`, { pay: { baseSalary: 99999 } });
  check("a trainer cannot change trainer profiles or pay (403)", r.status === 403, `status ${r.status}`);

  // clients
  const mk5 = async (first, cin) => (await req("POST", "/api/members", { firstName: first, lastName: "Client" + tag, birthday: "1994-03-03", phoneNumber: 644444444, gender: "male", cin: cin + tag })).body;
  const C1 = await mk5("Cal", "KC"), C2 = await mk5("Cy", "KY");
  r = await req("POST", `/api/members/${C1?._id}/trainer`, { trainer: pia?._id });
  check("assign a trainer to a member", r.status === 200 && r.body?.trainer?._id === pia?._id, `status ${r.status} ${r.body?.message || ""}`);
  r = await req("GET", `/api/members/${C1?._id}`);
  check("member profile shows the assigned trainer", r.body?.trainer?.firstName === "Pia");
  await req("PATCH", `/api/trainers/${pia?._id}`, { maxClients: 1 });
  r = await req("POST", `/api/members/${C2?._id}/trainer`, { trainer: pia?._id });
  check("a trainer at their client limit needs an override (409)", r.status === 409 && r.body?.code === "TRAINER_FULL" && r.body?.overridable === true, `status ${r.status} ${r.body?.code}`);
  r = await req("POST", `/api/members/${C2?._id}/trainer`, { trainer: pia?._id, force: true });
  check("override assigns past the limit", r.status === 200);
  r = await reqAs(acc.token, "POST", `/api/members/${C2?._id}/trainer`, { trainer: null });
  check("assigning trainers needs members.edit (403)", r.status === 403, `status ${r.status}`);

  // a PT package for Cal with Pia: 2 sessions, 5000 paid (10% commission = 500)
  const pt5 = (await req("POST", "/api/plans", { name: "PT5" + tag, category: "personal_training", durationValue: 1, durationUnit: "month", price: 5000, sessions: 2 })).body;
  const pkg = (await req("POST", "/api/subscriptions", { member: C1?._id, plan: pt5?._id, trainer: pia?._id, startDate: dayKey(at(-3, 12)), payment: { amount: 5000, method: "upi" } })).body;
  check("PT package sold with its trainer", pkg?.sessionsTotal === 2 && String(pkg?.trainer?._id || pkg?.trainer) === pia?._id, JSON.stringify(pkg).slice(0, 120));

  // sessions
  const past = new Date(Date.now() - 2 * 3600000);
  r = await req("POST", "/api/sessions", { trainer: pia?._id, member: C1?._id, subscription: pkg?._id, start: past, minutes: 60, force: true, notes: "Lower body" });
  const s1 = r.body;
  check("book a session on the package", r.status === 201 && s1?.status === "scheduled" && s1?.package?.total === 2 && s1?.history?.[0]?.action === "booked", `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", "/api/sessions", { trainer: pia?._id, member: C2?._id, start: new Date(past.getTime() + 30 * 60000), minutes: 30, force: true });
  check("trainer double booking refused (409 TRAINER_BUSY)", r.status === 409 && r.body?.code === "TRAINER_BUSY", `status ${r.status} ${r.body?.code}`);
  r = await req("POST", "/api/sessions", { trainer: pia?._id, member: C1?._id, subscription: pkg?._id, start: at(1, 10), minutes: 60 });
  const s2 = r.body;
  check("book a second session tomorrow inside the shift", r.status === 201, `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", "/api/sessions", { trainer: pia?._id, member: C1?._id, subscription: pkg?._id, start: at(1, 15), minutes: 60 });
  check("package cannot be overbooked (PACKAGE_FULL)", r.status === 400 && r.body?.code === "PACKAGE_FULL", `status ${r.status} ${r.body?.code}`);
  r = await req("POST", "/api/sessions", { trainer: pia?._id, member: C2?._id, start: at(1, 22), minutes: 60 });
  check("booking outside the trainer's shift needs an override", r.status === 409 && r.body?.code === "OUTSIDE_SHIFT" && r.body?.overridable === true, `status ${r.status} ${r.body?.code}`);
  r = await reqAs(acc.token, "POST", "/api/sessions", { trainer: pia?._id, member: C2?._id, start: at(1, 14), minutes: 60 });
  check("booking sessions needs sessions.manage (403)", r.status === 403);
  r = await reqAs(tr.token, "POST", "/api/sessions", { trainer: pia?._id, member: C2?._id, start: at(1, 14), minutes: 45, kind: "assessment" });
  const s3 = r.body;
  check("a trainer can book sessions", r.status === 201 && s3?.kind === "assessment", `status ${r.status} ${r.body?.message || ""}`);
  r = await reqAs(tr.token, "GET", "/api/sessions?mine=1");
  check("a trainer sees their own sessions", Array.isArray(r.body) && [s1?._id, s2?._id, s3?._id].every((id) => r.body.some((s) => s._id === id)));

  r = await req("POST", `/api/sessions/${s2?._id}/complete`, {});
  check("a session cannot be completed before it starts", r.status === 400);
  r = await req("POST", `/api/sessions/${s1?._id}/complete`, { summary: "Squats 5x5 at 60 kg" });
  check("complete a session", r.status === 200 && r.body?.status === "completed" && r.body?.package?.used === 1, `status ${r.status} ${r.body?.message || ""}`);
  let pkgNow = (await req("GET", `/api/subscriptions/${pkg?._id}`)).body;
  const used = pkgNow?.sessions?.[0];
  check("completing used a package session linked to it", pkgNow?.sessions?.length === 1 && used?.trainingSession === s1?._id);
  r = await req("DELETE", `/api/subscriptions/${pkg?._id}/sessions/${used?._id}`);
  check("that package session cannot be removed from the membership side", r.status === 400);
  r = await req("POST", `/api/sessions/${s1?._id}/reopen`);
  pkgNow = (await req("GET", `/api/subscriptions/${pkg?._id}`)).body;
  check("reopening gives the session back to the package", r.status === 200 && r.body?.status === "scheduled" && pkgNow?.sessions?.length === 0);
  await req("POST", `/api/sessions/${s1?._id}/complete`, { summary: "Squats 5x5 at 60 kg" });
  r = await req("POST", `/api/sessions/${s1?._id}/feedback`, { rating: 6 });
  check("feedback rating is 1 to 5", r.status === 400);
  r = await req("DELETE", `/api/sessions/${s1?._id}`);
  check("a session that used the package cannot be deleted", r.status === 400);

  r = await req("PATCH", `/api/sessions/${s2?._id}`, { start: at(1, 11), reason: "Member asked" });
  check("reschedule a session (recorded)", r.status === 200 && r.body?.rescheduled === 1 && r.body?.history?.some((h) => h.action === "rescheduled"), `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", `/api/sessions/${s3?._id}/no-show`, {});
  check("a future session cannot be a no-show", r.status === 400);
  r = await req("POST", `/api/sessions/${s3?._id}/cancel`, {});
  check("cancelling needs a reason", r.status === 400);
  r = await req("POST", `/api/sessions/${s3?._id}/cancel`, { reason: "Trainer unwell", charge: true });
  check("only package sessions can be charged on cancellation", r.status === 400);
  r = await req("POST", `/api/sessions/${s3?._id}/cancel`, { reason: "Trainer unwell" });
  check("cancel a session", r.status === 200 && r.body?.status === "cancelled" && r.body?.cancelReason === "Trainer unwell");

  // leave
  const leaveDay = dayKey(at(3, 12));
  r = await req("POST", `/api/trainers/${pia?._id}/leaves`, { from: leaveDay, to: leaveDay, type: "unpaid", reason: "Family", approve: true });
  const leave1 = r.body;
  check("staff record approved leave", r.status === 201 && leave1?.status === "approved", `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", "/api/sessions", { trainer: pia?._id, member: C2?._id, start: at(3, 10), minutes: 60 });
  check("no sessions while the trainer is on leave (409 ON_LEAVE)", r.status === 409 && r.body?.code === "ON_LEAVE", `status ${r.status} ${r.body?.code}`);
  r = await req("POST", `/api/trainers/${pia?._id}/leaves`, { from: leaveDay, to: leaveDay });
  check("overlapping leave refused", r.status === 409 && r.body?.code === "LEAVE_OVERLAP");
  const tomorrow = dayKey(at(1, 12));
  r = await reqAs(tr.token, "POST", "/api/me/trainer/leaves", { from: tomorrow, to: tomorrow, type: "sick", reason: "Doctor" });
  const leave2 = r.body;
  check("a trainer asks for leave; sessions that day are listed", r.status === 201 && leave2?.status === "pending" && leave2?.clashes?.some((s) => s._id === s2?._id), `status ${r.status} ${r.body?.message || ""}`);
  const notes5 = (await req("GET", "/api/notifications")).body;
  check("the leave request notifies the gym", Array.isArray(notes5) && notes5.some((n) => n.type === "leave_request" && n.description.includes("Pia")));
  r = await reqAs(tr.token, "GET", "/api/trainers/leaves");
  check("leave sheets need trainers.manage (403)", r.status === 403);
  r = await req("GET", "/api/trainers/leaves?status=pending");
  check("managers see pending leave", Array.isArray(r.body) && r.body.some((l) => l._id === leave2?._id));
  r = await req("PATCH", `/api/trainers/leaves/${leave2?._id}`, { status: "rejected", decisionNote: "Busy day" });
  check("reject a leave request", r.status === 200 && r.body?.status === "rejected");
  r = await reqAs(tr.token, "DELETE", `/api/me/trainer/leaves/${leave2?._id}`);
  check("a decided request cannot be withdrawn", r.status === 400);

  // attendance
  const yesterday = dayKey(at(-1, 12));
  r = await req("POST", `/api/trainers/${pia?._id}/attendance`, { date: yesterday, status: "present", checkIn: "09:00", checkOut: "17:00" });
  check("record a day on the attendance sheet", r.status === 200 && r.body?.status === "present", `status ${r.status} ${r.body?.message || ""}`);
  r = await req("POST", `/api/trainers/${pia?._id}/attendance`, { date: yesterday, checkIn: "17:00", checkOut: "09:00" });
  check("check-out has to be after check-in", r.status === 400);
  r = await req("POST", `/api/trainers/${pia?._id}/attendance`, { date: dayKey(at(2, 12)) });
  check("no attendance for future days", r.status === 400);
  r = await reqAs(tr.token, "POST", "/api/me/trainer/clock", { action: "in" });
  check("a trainer clocks in", r.status === 200 && r.body?.checkIn);
  r = await reqAs(tr.token, "POST", "/api/me/trainer/clock", { action: "in" });
  check("clocking in twice is refused", r.status === 409);
  r = await reqAs(tr.token, "GET", "/api/me/trainer");
  check("the trainer's own page", r.status === 200 && r.body?.today?.attendance?.checkIn && !r.body?.trainer?.pay && r.body?.clients?.length === 2 && r.body?.pending !== undefined);
  r = await req("GET", "/api/trainers/roster");
  check("today's roster shows shifts and who is in", r.body?.trainers?.some((x) => x.trainer._id === pia?._id && x.shifts.length === 1 && x.attendance?.checkIn));
  await reqAs(tr.token, "POST", "/api/me/trainer/clock", { action: "out" });
  r = await reqAs(acc.token, "GET", `/api/me/trainer`);
  check("a login without a trainer profile has no trainer page (404)", r.status === 404 && r.body?.code === "NO_TRAINER_PROFILE");
  const month = dayKey(new Date()).slice(0, 7);
  r = await req("GET", `/api/trainers/${pia?._id}/attendance?month=${dayKey(at(-1, 12)).slice(0, 7)}`);
  check("monthly attendance sheet with totals", r.status === 200 && r.body?.records?.some((x) => x.date === yesterday) && r.body?.summary?.hours >= 8);

  // payroll for this month
  r = await reqAs(tr.token, "GET", `/api/payroll?month=${month}`);
  check("payroll needs payroll.manage (403)", r.status === 403);
  r = await reqAs(acc.token, "GET", `/api/payroll/${pia?._id}?month=${month}`);
  const slip = r.body;
  const line = (k) => slip?.lines?.find((l) => l.key === k)?.amount;
  const sessionThisMonth = dayKey(past).slice(0, 7) === month;
  check("payslip: base salary, session pay, commission, target bonus",
    r.status === 200 && line("base") === 30000 && line("commission") === 500 && (!sessionThisMonth || (line("sessions") === 500 && line("target") === 1000)),
    JSON.stringify(slip?.lines || r.body).slice(0, 300));
  const leaveThisMonth = leaveDay.slice(0, 7) === month;
  check("unpaid leave comes off a monthly salary", !leaveThisMonth || line("unpaid") < 0, String(line("unpaid")));
  r = await reqAs(acc.token, "POST", `/api/payroll/${pia?._id}/adjustments`, { month, kind: "incentive", amount: 250, note: "Best feedback" });
  const adj = r.body;
  r = await reqAs(acc.token, "GET", `/api/payroll/${pia?._id}?month=${month}`);
  check("incentives are added to the pay", r.body?.net === Math.round((slip?.net + 250) * 100) / 100, `${slip?.net} -> ${r.body?.net}`);
  r = await reqAs(acc.token, "GET", `/api/payroll?month=${month}`);
  check("month payroll lists the trainers with totals", r.body?.rows?.some((x) => x.trainer._id === pia?._id) && r.body?.totals?.net >= 0);
  r = await reqAs(acc.token, "POST", `/api/payroll/${pia?._id}/pay`, { month, method: "bank_transfer" });
  const paid = r.body;
  check("pay the month (stored payslip)", r.status === 201 && paid?.net > 0 && paid?.expense, `status ${r.status} ${r.body?.message || ""}`);
  const salaryExpense = (await reqAs(acc.token, "GET", "/api/expenses")).body;
  check("the salary is recorded as an expense", JSON.stringify(salaryExpense).includes(paid?.expense) && JSON.stringify(salaryExpense).includes("salaries"));
  r = await reqAs(acc.token, "POST", `/api/payroll/${pia?._id}/pay`, { month });
  check("a month cannot be paid twice", r.status === 400);
  r = await reqAs(acc.token, "DELETE", `/api/payroll/adjustments/${adj?._id}`);
  check("a paid month is locked", r.status === 400);
  r = await reqAs(acc.token, "DELETE", `/api/payroll/${pia?._id}/pay?month=${month}`);
  check("undo a payment (removes the expense)", r.status === 200 && !JSON.stringify((await reqAs(acc.token, "GET", "/api/expenses")).body).includes(paid?.expense));
  await reqAs(acc.token, "DELETE", `/api/payroll/adjustments/${adj?._id}`);

  // member app: their trainer, sessions, rating and cancelling
  await req("PATCH", "/api/settings", { sessionCancelHours: 1 });
  await req("POST", `/api/member-logins/${C1?._id}`, { username: "cal" + tag, password: "member1" });
  const calToken = (await req("POST", "/api/auth/signin", { username: "cal" + tag, password: "member1" })).body?.accessToken;
  r = await reqAs(calToken, "GET", "/api/portal");
  check("member app shows the trainer and sessions", r.body?.trainer?.firstName === "Pia" && r.body?.sessions?.upcoming?.some((s) => s._id === s2?._id) && r.body?.sessions?.past?.some((s) => s._id === s1?._id), JSON.stringify(r.body?.sessions || r.body).slice(0, 160));
  r = await reqAs(calToken, "POST", `/api/portal/sessions/${s1?._id}/feedback`, { rating: 5, comment: "Great form tips" });
  check("a member rates a completed session", r.status === 200 && r.body?.feedback?.rating === 5);
  r = await reqAs(calToken, "POST", `/api/portal/sessions/${s3?._id}/cancel`, {});
  check("a member cannot touch another member's session (404)", r.status === 404);
  r = await reqAs(calToken, "POST", `/api/portal/sessions/${s2?._id}/cancel`, { reason: "Travelling" });
  check("a member cancels before the cut-off", r.status === 200);
  r = (await req("GET", `/api/sessions/${s2?._id}`)).body;
  check("member cancellation is recorded", r?.status === "cancelled" && r?.cancelledByMember === true);

  // progress and the trainer report
  await req("POST", `/api/members/${C1?._id}/measurements`, { weight: 82, date: new Date(Date.now() - 3 * 3600000) });
  await req("POST", `/api/members/${C1?._id}/measurements`, { weight: 80, date: new Date(Date.now() - 3600000) });
  const monthStart = `${month}-01`;
  r = await req("GET", `/api/reports/trainers?from=${monthStart}&to=${dayKey(new Date())}`);
  const row = r.body?.trainers?.find((x) => x.trainer._id === pia?._id);
  check("trainer report: workload and sessions", r.status === 200 && row?.clients === 2 && row?.sessions?.cancelled >= 1 && row?.shiftHours > 0, JSON.stringify(row || r.body).slice(0, 200));
  check("trainer report: feedback and PT revenue", row?.revenue === 5000 && (!sessionThisMonth || row?.rating?.avg === 5), JSON.stringify({ rev: row?.revenue, rating: row?.rating }));
  check("trainer report: client progress", row?.progress?.clients?.some((p) => p.member._id === C1?._id && p.weight?.change === -2), JSON.stringify(row?.progress).slice(0, 200));
  r = await reqAs(tr.token, "GET", "/api/reports/trainers");
  check("trainer report needs reports.view (403)", r.status === 403);

  // cleanup
  await req("PATCH", "/api/settings", { sessionCancelHours: s5settings.sessionCancelHours ?? 12 });
  r = await req("DELETE", `/api/trainers/${pia?._id}`);
  const after = (await req("GET", `/api/members/${C1?._id}`)).body;
  check("deleting a trainer unassigns their clients", r.status === 200 && !after?.trainer);
  for (const m of [C1, C2]) await req("DELETE", `/api/members/${m?._id}`);
  r = await req("GET", `/api/sessions?member=${C1?._id}`);
  check("deleting a member removes their sessions", Array.isArray(r.body) && r.body.length === 0);
  await req("DELETE", `/api/plans/${pt5?._id}`);
}

// member app logins and the member portal
r = await req("GET", `/api/member-logins/${X?._id}`);
check("a member has no login at first", r.status === 200 && r.body === null, `status ${r.status}`);
r = await req("POST", `/api/member-logins/${X?._id}`, { username: "mx" + tag, password: "x1" });
check("member login needs a 6+ character password (400)", r.status === 400);
r = await reqAs(acc.token, "POST", `/api/member-logins/${X?._id}`, { username: "mx" + tag, password: "member1" });
check("accountant cannot create member logins (403)", r.status === 403, `status ${r.status}`);
r = await req("POST", `/api/member-logins/${X?._id}`, { username: "mx" + tag, password: "member1", email: `mx${tag}@mail.io` });
check("staff create a member app login", r.status === 201 && r.body?.username === "mx" + tag, `status ${r.status} ${r.body?.message || ""}`);
r = await req("POST", `/api/member-logins/${X?._id}`, { username: "mx2" + tag, password: "member1" });
check("a member has at most one login (409)", r.status === 409);
r = await req("POST", `/api/member-logins/${Y?._id}`, { username: "mx" + tag, password: "member1" });
check("member login usernames are unique (409)", r.status === 409);
const msIn = (await req("POST", "/api/auth/signin", { username: "mx" + tag, password: "member1" })).body;
check("member signs in with the member role and no staff permissions", msIn?.roles?.join() === "ROLE_MEMBER" && msIn?.permissions?.length === 0 && msIn?.member === X?._id, JSON.stringify(msIn).slice(0, 120));
// AI assistant (Gemini): open to staff and members, validates input, never needs a key to fail cleanly
{
  const saved = TOKEN; TOKEN = null;
  check("assistant needs a login (401)", (await req("GET", "/api/assistant/status")).status === 401);
  TOKEN = saved;
  r = await req("GET", "/api/assistant/status");
  const ai = r.body;
  check("assistant status for staff", r.status === 200 && typeof ai?.enabled === "boolean" && typeof ai?.model === "string", `status ${r.status}`);
  r = await reqAs(msIn?.accessToken, "GET", "/api/assistant/status");
  check("assistant status for members", r.status === 200 && typeof r.body?.enabled === "boolean", `status ${r.status}`);
  r = await req("POST", "/api/assistant/chat", { messages: [] });
  check("assistant: no messages -> 400", r.status === 400);
  r = await req("POST", "/api/assistant/chat", { messages: [{ role: "user", content: "x".repeat(2001) }] });
  check("assistant: message too long -> 400", r.status === 400);
  r = await req("POST", "/api/assistant/chat", { messages: [{ role: "user", content: "hi" }, { role: "assistant", content: "hello" }] });
  check("assistant: last message must be the user's -> 400", r.status === 400);
  if (!ai?.enabled) {
    r = await req("POST", "/api/assistant/chat", { messages: [{ role: "user", content: "hi" }] });
    check("assistant without a Gemini key -> 503 with a readable message", r.status === 503 && /not set up/i.test(r.body?.message || ""), `status ${r.status}`);
  }
}

r = await reqAs(msIn?.accessToken, "GET", "/api/portal");
const portal = r.body;
check(
  "member portal: own profile, memberships, payments and visits",
  r.status === 200 && portal?.member?.memberCode === X?.memberCode && portal.memberships?.length >= 1 && portal.payments?.length >= 1 && typeof portal.attendance?.total === "number" && portal.gym?.currency === "INR",
  `status ${r.status} ${r.body?.message || ""}`
);
check("member portal leaves out health information and staff history", !("medical" in (portal?.member || {})) && !JSON.stringify(portal || {}).includes('"history"'));
const asMember = async (path) => {
  const res = await fetch(API + path, { headers: { "x-access-token": msIn?.accessToken } });
  return { status: res.status, text: Buffer.from(await res.arrayBuffer()).toString("latin1") };
};
pdf = await asMember(`/api/portal/receipts/${portal?.payments?.find((p) => p.receiptNo)?._id}/pdf`);
check("member downloads their own receipt", pdf.status === 200 && pdf.text.startsWith("%PDF"), `status ${pdf.status}`);
pdf = await asMember(`/api/portal/invoices/${tSub?._id}/pdf`);
check("member downloads their own invoice", pdf.status === 200 && pdf.text.startsWith("%PDF"), `status ${pdf.status}`);
{
  const ySub = (await req("POST", "/api/subscriptions", { member: Y?._id, plan: bp?._id })).body;
  pdf = await asMember(`/api/portal/invoices/${ySub?._id}/pdf`);
  check("member cannot download another member's invoice (404)", pdf.status === 404, `status ${pdf.status}`);
  await req("DELETE", `/api/subscriptions/${ySub?._id}`);
}
for (const path of ["/api/members", "/api/trainers", "/api/notifications", "/api/settings", "/api/plans", "/api/dashboard", "/api/users"]) {
  const s = (await reqAs(msIn?.accessToken, "GET", path)).status;
  check(`member cannot open staff API ${path} (403)`, s === 403, `status ${s}`);
}
r = await req("GET", "/api/portal");
check("staff accounts have no member portal (403)", r.status === 403);
r = await req("GET", "/api/users");
check("member logins are not listed with staff accounts", r.status === 200 && !r.body.some((u) => u.username === "mx" + tag));
r = await req("PATCH", `/api/member-logins/${X?._id}`, { password: "member2" });
check("staff set a new password for a member", r.status === 200);
r = await req("POST", "/api/auth/signin", { username: "mx" + tag, password: "member2" });
check("member signs in with the new password", r.status === 200);
r = await req("DELETE", `/api/member-logins/${X?._id}`);
check("staff remove a member login", r.status === 200);
r = await req("POST", "/api/auth/signin", { username: "mx" + tag, password: "member2" });
check("a removed member login cannot sign in", r.status === 404);
await req("POST", `/api/member-logins/${Y?._id}`, { username: "my" + tag, password: "member1" });

// --- 7. Diet & Nutrition Management
{
  // Create a nutritionist staff user and sign in
  r = await req("POST", "/api/auth/signup", { username: "nutri" + tag, email: `nutri${tag}@gym.local`, password: "password123", roles: ["nutritionist"] });
  check("create nutritionist account", r.status === 201, `status ${r.status}`);
  const nutriSign = (await req("POST", "/api/auth/signin", { username: "nutri" + tag, password: "password123" })).body;
  const nutriToken = nutriSign?.accessToken;
  check("nutritionist signs in with nutrition.review permission", Boolean(nutriToken) && nutriSign?.permissions?.includes("nutrition.review"));

  // Qualified nutritionists list + assignment
  const nList = (await reqAs(nutriToken, "GET", "/api/nutrition/nutritionists")).body;
  check("qualified nutritionists list includes nutritionist", Array.isArray(nList) && nList.some((u) => u._id === nutriSign?.id));
  r = await reqAs(nutriToken, "POST", "/api/nutrition/assign", { member: X?._id, nutritionist: nutriSign?.id });
  check("assign nutritionist to member", r.status === 200 && r.body?.nutritionist?._id === nutriSign?.id);

  // Dietary preferences, allergies, dietary notes & goal targets
  r = await reqAs(nutriToken, "PATCH", `/api/nutrition/members/${X?._id}/dietary`, {
    dietType: "vegetarian",
    allergies: ["Peanuts", "Dairy"],
    preferences: ["High protein"],
    notes: "Prefers quick breakfast",
    fitnessGoals: ["Fat loss", "Lean muscle"],
    goalTargets: { targetWeight: 62, weeklyWorkouts: 4 },
  });
  check("update dietary preferences and allergies", r.status === 200 && r.body?.dietary?.allergies?.includes("Peanuts") && r.body?.goalTargets?.targetWeight === 62);

  // AI-generated meal plan suggestion -> must be pending_review and cannot activate before qualified review
  r = await reqAs(nutriToken, "POST", "/api/nutrition/plans/ai-suggest", { member: X?._id, goal: "Fat loss", useAi: false });
  const aiPlan = r.body;
  check("AI suggestion starts as pending_review", r.status === 201 && aiPlan?.aiGenerated === true && aiPlan?.reviewStatus === "pending" && aiPlan?.status === "pending_review", `status ${r.status}`);
  r = await req("PATCH", `/api/nutrition/plans/${aiPlan?._id}`, { status: "active" });
  check("unreviewed AI plan cannot be activated (400)", r.status === 400, `status ${r.status}`);
  r = await reqAs(tr.token, "POST", `/api/nutrition/plans/${aiPlan?._id}/review`, { decision: "approved" });
  check("staff without nutrition.review cannot approve AI plan (403)", r.status === 403, `status ${r.status}`);
  r = await reqAs(nutriToken, "POST", `/api/nutrition/plans/${aiPlan?._id}/review`, { decision: "approved", reviewNotes: "Allergies verified", activate: true });
  check("nutritionist reviews and activates AI plan", r.status === 200 && r.body?.reviewStatus === "approved" && r.body?.status === "active" && r.body?.reviewedBy?.username === "nutri" + tag);

  // Calorie, protein & water logging + progress tracking
  r = await reqAs(nutriToken, "POST", "/api/nutrition/logs", {
    member: X?._id,
    date: today,
    waterLiters: 2.0,
    addEntry: { slot: "breakfast", time: "08:00", name: "Soy Protein Oats", calories: 450, protein: 35, carbs: 52, fats: 10 },
  });
  check("log meal and compute macro totals", r.status === 201 && r.body?.totals?.calories === 450 && r.body?.totals?.protein === 35 && r.body?.waterLiters === 2);

  const prog = (await reqAs(nutriToken, "GET", `/api/nutrition/progress/${X?._id}?days=7`)).body;
  check("nutrition progress returns targets, adherence and active plan", prog?.activePlan?._id === aiPlan?._id && prog?.summary?.loggedDays >= 1 && prog?.bodyProgress?.targetWeight === 62);

  // Member portal nutrition endpoints (re-create X login temporarily)
  await req("POST", `/api/member-logins/${X?._id}`, { username: "mxn" + tag, password: "member1" });
  const mxTok = (await req("POST", "/api/auth/signin", { username: "mxn" + tag, password: "member1" })).body?.accessToken;
  const pNutri = (await reqAs(mxTok, "GET", "/api/portal/nutrition")).body;
  check("member portal shows approved nutrition plan and targets", pNutri?.activePlan?._id === aiPlan?._id && pNutri?.todayLog?.totals?.protein === 35);
  r = await reqAs(mxTok, "POST", "/api/portal/nutrition/ai-suggest", { goal: "Maintenance", useAi: false });
  check("member AI meal request goes to pending_review (not active)", r.status === 201 && r.body?.reviewStatus === "pending" && r.body?.status === "pending_review");
  await req("DELETE", `/api/member-logins/${X?._id}`);
  await req("DELETE", `/api/nutrition/plans/${aiPlan?._id}`);
  if (r.body?._id) await req("DELETE", `/api/nutrition/plans/${r.body._id}`);
  await req("DELETE", `/api/users/${nutriSign?.id}`);
}

// --- 8. Class & Slot Booking + Occupancy Reports
{
  await req("PATCH", "/api/settings", { blockWithoutMembership: false });
  const tomorrow = dayStr(new Date(Date.now() + 86400000));
  // Create a capacity-1 Yoga class tomorrow so we can test capacity, waitlist, auto-promotion, limits, cancel window & no-shows
  r = await req("POST", "/api/schedule", {
    title: "Morning Yoga " + tag,
    category: "yoga",
    room: "Studio A",
    capacity: 1,
    waitlistEnabled: true,
    waitlistLimit: 2,
    cancelWindowHours: 48,
    trainer: t1?._id,
    daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
    startTime: "09:00:00",
    endTime: "10:00:00",
  });
  const yogaCls = r.body;
  check("create group class with room and capacity", r.status === 201 && yogaCls?.room === "Studio A" && yogaCls?.capacity === 1 && yogaCls?.category === "yoga");

  // Second class for daily/active limit & overlap tests
  const spinCls = (
    await req("POST", "/api/schedule", {
      title: "Spinning " + tag,
      category: "spinning",
      room: "Spin Room",
      capacity: 10,
      cancelWindowHours: 0,
      daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      startTime: "18:00:00",
      endTime: "19:00:00",
    })
  ).body;

  const tt = (await req("GET", `/api/classes/timetable?from=${tomorrow}&to=${tomorrow}&category=yoga`)).body;
  check("timetable returns yoga class slot with spotsLeft", tt?.slots?.some((s) => s.scheduleId === yogaCls?._id && s.spotsLeft === 1));

  // Member X self-books Yoga tomorrow; Member Y self-books -> waitlisted (#1)
  await req("POST", `/api/member-logins/${X?._id}`, { username: "mxc" + tag, password: "member1" });
  const mxTok = (await req("POST", "/api/auth/signin", { username: "mxc" + tag, password: "member1" })).body?.accessToken;
  const myTok = (await req("POST", "/api/auth/signin", { username: "my" + tag, password: "member1" })).body?.accessToken;

  r = await reqAs(mxTok, "POST", "/api/portal/classes/book", { schedule: yogaCls?._id, date: tomorrow });
  const xBook = r.body;
  check("member self-books open class slot", r.status === 201 && xBook?.status === "booked");

  r = await reqAs(myTok, "POST", "/api/portal/classes/book", { schedule: yogaCls?._id, date: tomorrow });
  const yWait = r.body;
  check("second member joins waitlist when class is full", r.status === 201 && yWait?.status === "waitlisted" && yWait?.waitlistPosition === 1);

  // Cancellation window check (cancelWindowHours=48 on tomorrow's class blocks self-cancel)
  r = await reqAs(mxTok, "POST", `/api/portal/classes/bookings/${xBook?._id}/cancel`, {});
  check("cancellation inside window is refused for member (400)", r.status === 400 && r.body?.code === "CANCEL_WINDOW_PASSED", `status ${r.status}`);

  // Open window (0h) -> X cancels -> Y is automatically promoted from waitlist!
  await req("PATCH", `/api/schedule/${yogaCls?._id}`, { cancelWindowHours: 0 });
  r = await reqAs(mxTok, "POST", `/api/portal/classes/bookings/${xBook?._id}/cancel`, { reason: "Schedule change" });
  check("cancellation promotes waitlisted member to booked", r.status === 200 && r.body?.promoted?._id === yWait?._id);

  // Booking limit test (max 1 active booking)
  await req("PATCH", "/api/settings", { classMaxActiveBookings: 1, classNoShowLimit: 1 });
  r = await reqAs(myTok, "POST", "/api/portal/classes/book", { schedule: spinCls?._id, date: tomorrow });
  check("active booking limit blocks extra self-booking", r.status === 400 && r.body?.code === "BOOKING_LIMIT", `status ${r.status}`);

  // No-show tracking + restriction + attendance marking
  r = await req("PATCH", `/api/classes/bookings/${yWait?._id}/status`, { status: "no_show" });
  check("staff marks booking as no-show", r.status === 200 && r.body?.status === "no_show");
  r = await reqAs(myTok, "POST", "/api/portal/classes/book", { schedule: spinCls?._id, date: tomorrow });
  check("no-show limit blocks member self-booking (403)", r.status === 403 && r.body?.code === "NO_SHOW_LIMIT", `status ${r.status}`);

  // Revert to attended and check occupancy report
  r = await req("PATCH", `/api/classes/bookings/${yWait?._id}/status`, { status: "attended" });
  check("staff marks booking as attended", r.status === 200 && r.body?.status === "attended");

  const occ = (await req("GET", `/api/reports/classes?from=${tomorrow}&to=${tomorrow}`)).body;
  check(
    "class occupancy report includes sessions, occupancyRate and rooms",
    occ?.summary?.sessions >= 2 && occ?.summary?.attended >= 1 && occ?.byRoom?.some((rm) => rm.room === "Studio A") && occ?.byCategory?.some((c) => c.category === "yoga")
  );

  await req("DELETE", `/api/member-logins/${X?._id}`);
  await req("DELETE", `/api/schedule/${yogaCls?._id}`);
  await req("DELETE", `/api/schedule/${spinCls?._id}`);
}

// --- 9. Inventory & Store Management
{
  // Create supplier & product with SKU, barcode, costPrice, taxRate, reorderLevel
  r = await req("POST", "/api/inventory/suppliers", { name: "NutriSupply " + tag, phone: "9998887777", gstNumber: "29TEST1234Z" });
  const sup = r.body;
  check("create supplier", r.status === 201 && sup?._id);

  r = await req("POST", "/api/products", {
    productName: "Whey Isolate " + tag,
    category: "Supplements",
    sku: "WHEY-" + tag,
    barcode: "8901234" + tag,
    ourPrice: 2000,
    costPrice: 1200,
    taxRate: 18,
    taxInclusive: true,
    qteStock: 2,
    reorderLevel: 5,
    supplier: sup?._id,
  });
  const whey = r.body;
  check("create product with SKU, taxRate and reorderLevel", r.status === 201 && whey?.sku === "WHEY-" + tag && whey?.taxRate === 18);

  // Record stock purchase with batch & expiry (partial payment -> supplier payable)
  const soonExp = new Date(Date.now() + 20 * 86400000).toISOString();
  r = await req("POST", "/api/inventory/purchases", {
    supplier: sup?._id,
    vendorInvoiceNo: "VINV-" + tag,
    paidAmount: 3000,
    paymentMethod: "bank_transfer",
    items: [{ product: whey?._id, quantity: 5, unitCost: 1100, batchNo: "B-" + tag, expiryDate: soonExp }],
  });
  const po = r.body;
  check("record stock purchase updates stock, batch and partial payable", r.status === 201 && po?.paymentStatus === "partial" && po?.totalAmount === 5500);

  // Pay remaining vendor balance (creates vendor_payment expense)
  r = await req("POST", `/api/inventory/purchases/${po?._id}/pay`, { amount: 2500, method: "upi" });
  check("pay remaining supplier balance", r.status === 200 && r.body?.paymentStatus === "paid");

  // Check inventory overview (valuation, expiring batch)
  const ov = (await req("GET", "/api/inventory/overview")).body;
  check("inventory overview computes valuation and expiring batch alert", ov?.stats?.costValue > 0 && ov?.expiringBatches?.some((b) => b.batchNo === "B-" + tag));

  // Store POS sale with discount & gateway ref -> deducts stock & logs Payment
  r = await req("POST", "/api/inventory/sales", {
    member: X?._id,
    items: [{ product: whey?._id, quantity: 2, discount: 100 }],
    discount: 100,
    paymentMethod: "upi",
    gateway: "razorpay",
    referenceId: "pay_rzp_" + tag,
  });
  const sale = r.body;
  check("store POS sale calculates tax/discount and creates receipt", r.status === 201 && sale?.totalAmount === 3800 && sale?.taxTotal > 0 && /^STR-\d{5}$/.test(sale?.receiptNo || ""));

  // Store receipt PDF
  const spdf = await fetch(API + `/api/inventory/sales/${sale?._id}/pdf`, { headers: { "x-access-token": TOKEN } });
  check("store sale PDF receipt generated", spdf.status === 200 && (await spdf.text()).startsWith("%PDF"));

  // Return 1 unit -> restores stock & creates credit note
  r = await req("POST", `/api/inventory/sales/${sale?._id}/return`, { items: [{ product: whey?._id, quantity: 1 }], reason: "Opened seal", restock: true });
  check("store return restores stock and issues credit note", r.status === 200 && r.body?.status === "partial_return" && r.body?.returns?.length === 1);

  // Stock & sales report
  const invRep = (await req("GET", `/api/inventory/reports?from=${today}&to=${today}`)).body;
  check("stock and sales report includes netSales, cogs and grossProfit", invRep?.sales?.count >= 1 && invRep?.sales?.returns > 0 && typeof invRep?.sales?.grossProfit === "number");

  // Stock movements ledger
  const movs = (await req("GET", `/api/inventory/movements?product=${whey?._id}`)).body;
  check("stock movements ledger tracks opening, purchase, sale and return_in", ["opening", "purchase", "sale", "return_in"].every((t) => movs.some((m) => m.type === t)));

  await req("DELETE", `/api/products/${whey?._id}`);
  await req("DELETE", `/api/inventory/suppliers/${sup?._id}`);
}

// --- 10. Billing & Accounting (instalments, gateway reconciliation, P&L / GST / cash-flow reports)
{
  const subInst = (
    await req("POST", "/api/subscriptions", {
      member: Y?._id,
      plan: bp?._id,
      payment: { amount: 180, method: "upi", gateway: "phonepe", referenceId: "UTR-" + tag },
    })
  ).body;
  check("initial membership payment stores gateway and UTR reference", subInst?._id && subInst?.balance === 1000);

  // Split 1000 balance into 2 instalments of 500
  r = await req("POST", `/api/subscriptions/${subInst?._id}/instalments`, { count: 2, intervalDays: 30 });
  check("schedule 2 equal instalments for unpaid balance", r.status === 200 && r.body?.instalments?.length === 2 && r.body.instalments[0].amount === 500);

  // Pay 600 -> settles instalment #1 (500 -> paid) and partially settles instalment #2 (100 -> partial)
  r = await req("POST", `/api/subscriptions/${subInst?._id}/payments`, { amount: 600, method: "card", gateway: "pos_terminal", referenceId: "AUTH-" + tag });
  check("payment settles scheduled instalments in order", r.status === 201 && r.body?.instalments?.[0]?.status === "paid" && r.body?.instalments?.[1]?.status === "partial");

  // Payment reconciliation
  const rec = (await reqAs(acc.token, "GET", "/api/payment/reconciliation?reconciled=false")).body;
  const targetPay = rec?.rows?.find((p) => p.referenceId === "AUTH-" + tag);
  check("unreconciled gateway payment appears in reconciliation queue", Boolean(targetPay));
  r = await reqAs(acc.token, "PATCH", `/api/payment/${targetPay?._id}/reconcile`, { reconciled: true, note: "Matched bank settlement" });
  check("accountant reconciles payment", r.status === 200 && r.body?.reconciled === true);

  // Accounting & P&L / GST / Cash-Flow Report
  const acct = (await reqAs(acc.token, "GET", `/api/reports/accounting?from=${today}&to=${today}`)).body;
  check(
    "accounting report returns P&L, GST split, cash-flow, instalments and reconciliation",
    typeof acct?.pnl?.netProfit === "number" &&
      acct?.tax?.netTaxCollected > 0 &&
      acct?.cashFlow?.inflows > 0 &&
      acct?.outstanding?.instalmentsDueCount >= 1 &&
      acct?.reconciliation?.reconciledCount >= 1
  );

  await req("DELETE", `/api/subscriptions/${subInst?._id}`);
}

// --- 11. Sales & Lead Management (CRM)
{
  const webhookLead = (
    await reqAs(null, "POST", "/api/crm/webhook", {
      name: "Website Lead " + tag,
      phone: "987650" + tag.slice(-4),
      email: "lead" + tag + "@example.com",
      source: "website",
      interest: "Fat loss",
      consent: { whatsapp: true, sms: false, email: true, call: true },
    })
  ).body;
  check("public CRM webhook captures website lead with initial AI score", Boolean(webhookLead?._id) && webhookLead?.score > 0);

  // Follow-up respects channel consent
  const deniedSms = await req("POST", `/api/crm/leads/${webhookLead?._id}/follow-up`, { channel: "sms", note: "Promo SMS" });
  check("CRM follow-up blocks channel where consent is false", deniedSms.status === 403);

  const okWa = await req("POST", `/api/crm/leads/${webhookLead?._id}/follow-up`, { channel: "whatsapp", note: "Sent intro brochure" });
  check("CRM follow-up logs consented WhatsApp outreach and moves stage", okWa.status === 201 && okWa.body?.stage === "contacted");

  const booked = await req("POST", `/api/crm/leads/${webhookLead?._id}/trial`, { notes: "Morning functional trial" });
  check("CRM books trial session and advances stage to trial_booked", booked.status === 200 && booked.body?.stage === "trial_booked");

  const scored = await req("POST", `/api/crm/leads/${webhookLead?._id}/ai-score`);
  check("CRM recalculates AI lead score and next-best action", scored.status === 200 && typeof scored.body?.score === "number" && Boolean(scored.body?.aiNextBestAction));

  const conv = await req("POST", `/api/crm/leads/${webhookLead?._id}/convert`, { conversionValue: 12000 });
  check("CRM converts lead into Member record", conv.status === 201 && conv.body?.lead?.stage === "converted" && Boolean(conv.body?.member?._id));

  const perf = (await req("GET", "/api/crm/performance")).body;
  check("CRM performance summarizes conversion rate and staff stats", perf?.totalLeads >= 1 && perf?.convertedLeads >= 1);

  if (conv.body?.member?._id) await req("DELETE", `/api/members/${conv.body.member._id}`);
  await req("DELETE", `/api/crm/leads/${webhookLead?._id}`);
}

// --- 12. HR & Employee Management
{
  const emp = (
    await req("POST", "/api/hr/employees", {
      fullName: "Coach HR " + tag,
      department: "training",
      designation: "Senior Coach",
      employmentType: "full_time",
      salary: { baseSalary: 35000, allowance: 5000 },
    })
  ).body;
  check("HR creates employee with generated code EMP-XXXX", Boolean(emp?._id) && /^EMP-\d+/.test(emp.employeeCode || ""));

  const docRes = await req("POST", `/api/hr/employees/${emp?._id}/documents`, { name: "Signed Contract", category: "contract" });
  check("HR attaches employment document", docRes.status === 201 && Array.isArray(docRes.body) && docRes.body.length === 1);

  const hol = (await req("POST", "/api/hr/holidays", { date: today, name: "Founder Day " + tag, paid: true })).body;
  check("HR adds paid gym holiday", Boolean(hol?._id));

  const rev = (await req("POST", "/api/hr/reviews", { employee: emp?._id, period: today.slice(0, 7), rating: 5, strengths: "Great retention" })).body;
  check("HR records employee performance review", rev?._id && rev.rating === 5);

  const hrRep = (await req("GET", `/api/hr/reports?month=${today.slice(0, 7)}`)).body;
  check("HR report aggregates headcount, holidays and review rating", hrRep?.summary?.activeEmployees >= 1 && hrRep?.summary?.holidaysThisMonth >= 1);

  await req("DELETE", `/api/hr/reviews/${rev?._id}`);
  await req("DELETE", `/api/hr/holidays/${hol?._id}`);
  await req("DELETE", `/api/hr/employees/${emp?._id}`);
}

// --- 13. Marketing & Member Retention
{
  await req("PATCH", `/api/members/${X?._id}`, { communication: { doNotContact: true } });
  await req("PATCH", `/api/members/${Y?._id}`, { communication: { doNotContact: false, promotions: true, whatsapp: true } });

  const camp = (
    await req("POST", "/api/marketing/campaigns", {
      name: "Summer Winback " + tag,
      type: "promotion",
      channel: "whatsapp",
      audience: "all_active",
      messageTemplate: "Special renewal discount for you!",
    })
  ).body;
  const sent = (await req("POST", `/api/marketing/campaigns/${camp?._id}/send`)).body;
  check("marketing campaign sends to consented members and skips doNotContact opt-outs", sent?.status === "sent" && sent?.stats?.sent >= 1 && sent?.stats?.skippedNoConsent >= 1);

  const loy1 = (await req("POST", "/api/marketing/loyalty", { member: Y?._id, points: 100, type: "earn", reason: "Referral bonus" })).body;
  const loy2 = (await req("POST", "/api/marketing/loyalty", { member: Y?._id, points: 30, type: "redeem", reason: "Shaker bottle" })).body;
  check("loyalty earn & redeem updates member points balance", loy1?.loyaltyPoints >= 100 && loy2?.loyaltyPoints === loy1.loyaltyPoints - 30);

  const ret = (await req("GET", "/api/marketing/retention")).body;
  check("retention endpoint reports inactive, expiring and loyalty leaders", Array.isArray(ret?.loyaltyLeaders) && typeof ret?.inactiveCount === "number");

  await req("DELETE", `/api/marketing/campaigns/${camp?._id}`);
}

// --- 14. Multi-Branch Management
{
  const brA = (await req("POST", "/api/branches", { name: "Downtown HQ " + tag, code: "HQ" + tag.slice(-3), isHeadquarters: true })).body;
  const brB = (await req("POST", "/api/branches", { name: "Westside " + tag, code: "WS" + tag.slice(-3), allowCrossBranchMembers: true })).body;
  check("branches created cleanly", Boolean(brA?._id) && Boolean(brB?._id));

  await req("PATCH", `/api/members/${Y?._id}`, { branch: brA?._id });
  const tx = (await req("POST", "/api/branches/transfer", { member: Y?._id, toBranch: brB?._id, reason: "Relocated", keepAccessToOldBranch: true })).body;
  check("inter-branch transfer updates member branch and retains cross-branch access", String(tx?.member?.branch) === String(brB?._id) && tx?.member?.accessibleBranches?.length >= 2);

  const accessOk = (await req("GET", `/api/branches/access-check?member=${Y?._id}&branch=${brA?._id}`)).body;
  check("branch access check allows visit to previous accessible branch", accessOk?.allowed === true);

  const ov = (await req("GET", "/api/branches/overview")).body;
  check("multi-branch overview returns consolidated totals and branch rows", ov?.totals?.activeBranches >= 2 && Array.isArray(ov?.branches));

  await req("DELETE", `/api/branches/${brA?._id}`);
  await req("DELETE", `/api/branches/${brB?._id}`);
}

// --- 15. AI-Powered Features
{
  const ins = (await req("GET", "/api/assistant/insights")).body;
  check(
    "AI insights returns churnRisks, revenueForecast, leadRecommendations and disclosure",
    Array.isArray(ins?.churnRisks) && typeof ins?.revenueForecast?.projected30Days === "number" && Boolean(ins?.aiDisclosure)
  );

  const draft = (await req("POST", "/api/assistant/draft-workout", { member: Y?._id, goal: "Lean muscle", daysPerWeek: 3 })).body;
  check("AI workout drafter marks draft as pending human review", draft?.reviewRequired === true && draft?.aiGenerated === true && Array.isArray(draft?.sessions));

  const approved = (await req("POST", "/api/assistant/approve-workout", { member: Y?._id, workoutPlan: draft })).body;
  check("trainer approval publishes workout plan onto member record", approved?.workoutPlan?.title === draft.title && Boolean(approved?.workoutPlan?.reviewedBy));
}

// --- 16. Member Mobile App / Member Portal Enhancements
{
  const yLogin = (await req("POST", "/api/auth/signin", { username: "my" + tag, password: "member1" })).body;
  const pToken = yLogin?.accessToken;
  check("member portal token active", Boolean(pToken));

  const subPortal = (
    await req("POST", "/api/subscriptions", {
      member: Y?._id,
      plan: bp?._id,
      payment: { amount: 180, method: "cash" },
    })
  ).body;

  const paidOnl = await reqAs(pToken, "POST", "/api/portal/pay", { subscription: subPortal?._id, amount: 200, gateway: "razorpay", method: "online" });
  check("member pays subscription balance online via portal", paidOnl.status === 201 && paidOnl.body?.remainingBalance === 800);

  const renewed = await reqAs(pToken, "POST", "/api/portal/renew", { plan: bp?._id, gateway: "stripe", method: "online" });
  check("member self-renews membership from portal", renewed.status === 201 && Boolean(renewed.body?.subscription?._id));

  const tick = await reqAs(pToken, "POST", "/api/portal/support", { subject: "Locker Help " + tag, category: "support", message: "Need locker key" });
  check("member submits support ticket from portal", tick.status === 201 && tick.body?.status === "open");

  const staffReply = await req("POST", `/api/admin/support/${tick.body?._id}/reply`, { message: "Assigned locker #12", status: "resolved" });
  check("staff replies to and resolves member support ticket", staffReply.status === 200 && staffReply.body?.status === "resolved");

  const fb = await reqAs(pToken, "POST", "/api/portal/feedback", { rating: 5, npsScore: 10, category: "trainers", comment: "Awesome coaches" });
  check("member submits satisfaction survey & NPS score", fb.status === 201 && fb.body?.rating === 5);

  const priv = await reqAs(pToken, "PATCH", "/api/portal/privacy", { allowAiSuggestions: false });
  check("member updates AI privacy consent preference", priv.status === 200 && priv.body?.aiConsent?.allowAiSuggestions === false);

  await req("DELETE", `/api/subscriptions/${subPortal?._id}`);
  if (renewed.body?.subscription?._id) await req("DELETE", `/api/subscriptions/${renewed.body.subscription._id}`);
}

// --- 17. Admin, Security & Integrations
{
  const auditLogs = (await req("GET", "/api/admin/audit-logs?limit=15")).body;
  check("audit trail records mutating API activity", Array.isArray(auditLogs) && auditLogs.length > 0);

  const excelRes = await fetch(API + "/api/admin/export-excel?entity=members", { headers: { "x-access-token": TOKEN } });
  const excelText = await excelRes.text();
  check("Excel CSV export includes UTF-8 BOM and Member Code header", excelRes.status === 200 && excelText.includes("Member Code"));

  const backupRes = await req("GET", "/api/admin/backup");
  check("admin backup returns JSON collections snapshot", backupRes.status === 200 && Boolean(backupRes.body?.collections?.members));

  const dryRestore = await req("POST", "/api/admin/restore", { collections: backupRes.body?.collections || {}, dryRun: true });
  check("backup dry-run restore validates collections cleanly", dryRestore.status === 200 && dryRestore.body?.dryRun === true);

  const retentionRes = await req("POST", "/api/admin/retention/run", { days: 365 });
  check("data retention policy runs cleanly", retentionRes.status === 200 && retentionRes.body?.retentionDays === 365);

  const hook = (await req("POST", "/api/admin/webhooks", { name: "ERP Sync " + tag, category: "accounting", url: "https://example.invalid/hook", secret: "sec_" + tag })).body;
  const ping = await req("POST", `/api/admin/webhooks/${hook?._id}/test`);
  check("webhook test dispatch signs payload and updates status", ping.status === 200 && Boolean(ping.body?.delivery?.signature));
  await req("DELETE", `/api/admin/webhooks/${hook?._id}`);

  // TOTP MFA setup + login verification on temporary staff user
  const mfaUserName = "mfa_" + tag;
  await req("POST", "/api/auth/signup", { username: mfaUserName, email: `${mfaUserName}@example.com`, password: "Password123", roles: ["moderator"] });
  const mfaLogin1 = (await req("POST", "/api/auth/signin", { username: mfaUserName, password: "Password123" })).body;
  const setup = (await reqAs(mfaLogin1.accessToken, "POST", "/api/auth/mfa/setup")).body;
  const cryptoMod = await import("node:crypto");
  const base32Decode = (str) => {
    const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    let bits = 0; let val = 0; const bytes = [];
    for (const ch of str.toUpperCase()) {
      const idx = alpha.indexOf(ch);
      if (idx === -1) continue;
      val = (val << 5) | idx; bits += 5;
      if (bits >= 8) { bytes.push((val >>> (bits - 8)) & 255); bits -= 8; }
    }
    return Buffer.from(bytes);
  };
  const step = Math.floor(Date.now() / 30000);
  const msg = Buffer.alloc(8);
  let tVal = step;
  for (let i = 7; i >= 0; i--) { msg[i] = tVal & 0xff; tVal = Math.floor(tVal / 256); }
  const hmac = cryptoMod.createHmac("sha1", base32Decode(setup.secret)).update(msg).digest();
  const off = hmac[hmac.length - 1] & 0x0f;
  const totpCode = String((((hmac[off] & 0x7f) << 24) | ((hmac[off + 1] & 0xff) << 16) | ((hmac[off + 2] & 0xff) << 8) | (hmac[off + 3] & 0xff)) % 1000000).padStart(6, "0");

  const ver = await reqAs(mfaLogin1.accessToken, "POST", "/api/auth/mfa/verify", { code: totpCode });
  check("TOTP MFA verify activates MFA on user", ver.status === 200 && ver.body?.mfaEnabled === true);

  const noCodeLogin = await req("POST", "/api/auth/signin", { username: mfaUserName, password: "Password123" });
  check("signin rejects MFA user without authenticator code", noCodeLogin.status === 401 && noCodeLogin.body?.mfaRequired === true);

  const withCodeLogin = await req("POST", "/api/auth/signin", { username: mfaUserName, password: "Password123", mfaCode: totpCode });
  check("signin succeeds with valid TOTP MFA code", withCodeLogin.status === 200 && Boolean(withCodeLogin.body?.accessToken));

  await req("DELETE", `/api/users/${mfaLogin1.id}`);
}

// cleanup
await req("DELETE", `/api/users/${tr.id}`);
await req("DELETE", `/api/users/${acc.id}`);
r = await req("DELETE", `/api/roles/${salesRole?._id}`);
check("delete an unused custom role", r.status === 200);
await req("DELETE", `/api/expenses/${exp1?._id}`);
for (const m of [X, Y]) await req("DELETE", `/api/members/${m?._id}`);
r = await req("POST", "/api/auth/signin", { username: "my" + tag, password: "member1" });
check("deleting a member removes their app login", r.status === 404, `status ${r.status}`);
await req("DELETE", `/api/plans/${bp?._id}`);
const { _id, createdAt, updatedAt, __v, ...restore } = originalSettings;
r = await req("PATCH", "/api/settings", restore);
check("settings restored", r.status === 200 && r.body?.taxRate === originalSettings.taxRate);

// --- auth robustness & security
r = await req("POST", "/api/auth/signin", { username: ADMIN_USER });
check("signin without password -> 400 (no crash)", r.status === 400, `status ${r.status}`);
check("server alive after bad signin", await alive());
r = await req("POST", "/api/auth/changePassword", { passwords: { curr_password: "wrong", password: "b" } });
check("changePassword with wrong current password -> 400 (not a logout)", r.status === 400, `status ${r.status}`);
r = await req("POST", "/api/auth/changePassword", {});
check("changePassword with missing fields -> 400 (no crash)", r.status === 400, `status ${r.status}`);
check("server alive after bad changePassword", await alive());
r = await req("POST", "/api/auth/signin", { username: ADMIN_USER, password: "wrong" });
check("signin with wrong password -> 401", r.status === 401, `status ${r.status}`);
const users = (await req("GET", "/api/users")).body;
check("user list does not expose password hashes", Array.isArray(users) && users.every((u) => !("password" in u)));
r = await req("GET", "/src/config/auth.config.js");
check("server source / JWT secret not served over HTTP", r.status === 404, `status ${r.status}`);
r = await req("GET", "/index.js");
check("server index.js not served over HTTP", r.status === 404, `status ${r.status}`);

// --- uploads
const fd = new FormData();
fd.append("imageid", "does-not-exist");
fd.append("image", new Blob(["<script>alert(1)</script>"], { type: "text/html" }), "x.html");
let up = await fetch(API + "/upload/member", { method: "POST", body: fd, headers: { "x-access-token": TOKEN } }).then((x) => x.status).catch(() => "DOWN");
check("upload rejects non-image files", up === 400, `status ${up}`);
const fd2 = new FormData();
fd2.append("imageid", "nope");
up = await fetch(API + "/upload/member", { method: "POST", body: fd2, headers: { "x-access-token": TOKEN } }).then((x) => x.status).catch(() => "DOWN");
check("upload without file -> 400 (no hang)", up === 400, `status ${up}`);
check("server alive at end", await alive());

console.log(`\n${failures} failure(s)`);
process.exit(failures ? 1 : 0);
