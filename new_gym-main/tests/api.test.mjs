// API test suite: exercises every endpoint against a running server and prints PASS/FAIL.
// Creates and then deletes its own records. Needs the seeded admin account (npm run seed).
// Usage: node tests/api.test.mjs [baseUrl]     (default http://localhost:3002)
// Env:   ADMIN_USERNAME / ADMIN_PASSWORD        (default admin / admin123)
const API = process.argv[2] || "http://localhost:3002";
const ADMIN_USER = process.env.ADMIN_USERNAME || "admin";
const ADMIN_PASS = process.env.ADMIN_PASSWORD || "admin123";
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
check("notification mentions outstanding credit", /50 DHS/.test(forExpired[0]?.description || ""), forExpired[0]?.description);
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
