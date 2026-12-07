// One-page A4 business report (the Reports overview) built with the minimal PDF writer
const PdfDoc = require("./pdf");

const GREEN = [21, 122, 72];
const RED = [183, 28, 28];
const AMBER = [180, 83, 9];
const GREY = [110, 110, 110];
const DARK = [33, 33, 33];
const PANEL = [244, 246, 248];
const RULE = [225, 228, 232];

const METHODS = { cash: "Cash", upi: "UPI", card: "Card", bank_transfer: "Bank transfer", online: "Online", other: "Other" };
const label = (key) => String(key || "other").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const fDay = (d) => new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
const hour = (h) => (h === null || h === undefined ? "-" : `${String(h).padStart(2, "0")}:00`);
const moneyOf = (cur) => (n) =>
  `${(Math.round((n || 0) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`.trim();
const fullName = (m) => [m?.firstName, m?.lastName].filter(Boolean).join(" ") || "-";

// Cut text so it fits a width
const fit = (text, width, size, bold) => {
  let s = String(text ?? "");
  if (PdfDoc.textWidth(s, size, bold) <= width) return s;
  while (s.length > 1 && PdfDoc.textWidth(`${s}...`, size, bold) > width) s = s.slice(0, -1);
  return `${s}...`;
};

module.exports = function reportPdf(summary, settings) {
  const doc = new PdfDoc();
  const money = moneyOf(settings.currency || "");
  const { finance: f, growth: g, attendance: a, members: m, dues } = summary;
  const L = 40;
  const W = doc.width - 2 * L;

  // header
  doc.rect(0, 0, doc.width, 6, { fill: GREEN });
  doc.text(L, 46, settings.gymName || "Gym", { size: 18, bold: true, color: GREEN });
  doc.text(L, 64, "Business report", { size: 11, color: DARK });
  doc.text(L + W, 46, `${fDay(summary.from)} - ${fDay(summary.to)}`, { size: 11, bold: true, align: "right", color: DARK });
  doc.text(L + W, 64, `Generated ${new Date().toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`, {
    size: 8,
    align: "right",
    color: GREY,
  });
  doc.line(L, 78, L + W, 78, { color: RULE });

  // KPI tiles, four per row
  const tiles = (y, items) => {
    const gap = 10;
    const tw = (W - gap * 3) / 4;
    items.forEach((t, i) => {
      const x = L + i * (tw + gap);
      doc.rect(x, y, tw, 54, { fill: PANEL });
      doc.text(x + 10, y + 15, t.label, { size: 8, color: GREY });
      doc.text(x + 10, y + 33, fit(t.value, tw - 20, 13, true), { size: 13, bold: true, color: t.color || DARK });
      if (t.caption) doc.text(x + 10, y + 46, fit(t.caption, tw - 20, 7, false), { size: 7, color: GREY });
    });
    return y + 54;
  };
  let y = tiles(90, [
    { label: "Collected", value: money(f.collected), caption: `${f.payments} payments`, color: GREEN },
    { label: "Expenses", value: money(f.expenses), caption: f.refunds ? `+ ${money(f.refunds)} refunded` : "", color: RED },
    {
      label: f.profit >= 0 ? "Profit" : "Loss",
      value: money(Math.abs(f.profit)),
      caption: `Net revenue ${money(f.netRevenue)}`,
      color: f.profit >= 0 ? GREEN : RED,
    },
    { label: "Outstanding dues (today)", value: money(dues.total), caption: `${dues.overdueCount} overdue: ${money(dues.overdueTotal)}`, color: AMBER },
  ]);
  y = tiles(y + 10, [
    { label: "New members", value: String(g.newMembers), caption: `${g.newMemberships} new memberships` },
    { label: "Renewals", value: String(g.renewals), caption: `${g.upgrades} upgrades, ${g.cancellations} cancellations` },
    { label: "Visits", value: String(a.visits), caption: `${a.uniqueMembers} different members` },
    { label: "Peak hour", value: hour(a.peakHour), caption: "Most check-ins" },
  ]);

  // members right now
  y += 26;
  doc.text(L, y, "Members today", { size: 11, bold: true, color: DARK });
  y += 8;
  const stats = [
    ["Total members", m.totalMembers],
    ["Active", m.activeMembers],
    ["Inactive", m.inactiveMembers],
    ["Blocked", m.blockedMembers],
    ["Active memberships", m.activeMemberships],
    ["Frozen", m.frozenMemberships],
    ["Expired", m.expiredMemberships],
    [`Expiring in ${m.warningDays} days`, m.expiringSoon],
    [`Pending renewals (${m.renewalWindowDays} days)`, m.pendingRenewals],
    ["Never had a membership", m.noMembership],
  ];
  const sw = W / 5;
  stats.forEach(([name, value], i) => {
    const x = L + (i % 5) * sw;
    const sy = y + Math.floor(i / 5) * 30;
    doc.text(x, sy + 12, fit(name, sw - 6, 7.5, false), { size: 7.5, color: GREY });
    doc.text(x, sy + 25, String(value ?? 0), { size: 12, bold: true, color: DARK });
  });
  y += 86;

  // a small table: rows of [left, right] in a column
  const table = (x, top, width, title, head, rows, empty, max = 8) => {
    doc.text(x, top, title, { size: 11, bold: true, color: DARK });
    let ty = top + 16;
    doc.text(x, ty, head[0], { size: 7.5, bold: true, color: GREY });
    doc.text(x + width, ty, head[1], { size: 7.5, bold: true, color: GREY, align: "right" });
    ty += 5;
    doc.line(x, ty, x + width, ty, { color: RULE });
    if (!rows.length) {
      doc.text(x, ty + 13, empty, { size: 8.5, color: GREY });
      return ty + 20;
    }
    rows.slice(0, max).forEach(([left, right]) => {
      ty += 13;
      doc.text(x, ty, fit(left, width - 110, 8.5, false), { size: 8.5, color: DARK });
      doc.text(x + width, ty, right, { size: 8.5, color: DARK, align: "right" });
    });
    if (rows.length > max) {
      ty += 12;
      doc.text(x, ty, `+ ${rows.length - max} more`, { size: 7.5, color: GREY });
    }
    return ty + 6;
  };
  const colW = (W - 24) / 2;
  const R = L + colW + 24;
  let yl = table(L, y, colW, "Revenue by plan", ["Plan / sport", "Amount"], f.byPlan.map((p) => [`${p.name} (${p.count})`, money(p.amount)]), "No revenue in this period");
  let yr = table(R, y, colW, "Expenses by category", ["Category", "Amount"], f.expensesByCategory.map((c) => [`${label(c.category)} (${c.count})`, money(c.amount)]), "No expenses in this period");
  y = Math.max(yl, yr) + 18;
  yl = table(L, y, colW, "Payment methods", ["Method", "Amount"], f.byMethod.map((p) => [`${METHODS[p.method] || label(p.method)} (${p.count})`, money(p.amount)]), "No payments in this period");
  yr = table(
    R,
    y,
    colW,
    "Dues by age (today)",
    ["Owed for", "Amount"],
    dues.aging.map((b) => [`${b.label} (${b.count})`, money(b.amount)]),
    "Nobody owes anything"
  );
  y = Math.max(yl, yr) + 18;

  // largest dues, full width
  if (y < 720) {
    doc.text(L, y, "Largest outstanding dues", { size: 11, bold: true, color: DARK });
    let ty = y + 16;
    const cols = [
      { x: L, head: "Member" },
      { x: L + 170, head: "Member ID" },
      { x: L + 260, head: "Phone" },
      { x: L + 360, head: "Owed since" },
    ];
    cols.forEach((c) => doc.text(c.x, ty, c.head, { size: 7.5, bold: true, color: GREY }));
    doc.text(L + W, ty, "Owed", { size: 7.5, bold: true, color: GREY, align: "right" });
    ty += 5;
    doc.line(L, ty, L + W, ty, { color: RULE });
    const rows = summary.topDues || [];
    if (!rows.length) doc.text(L, ty + 13, "Nobody owes anything", { size: 8.5, color: GREY });
    rows.forEach((r) => {
      if (ty > 790) return;
      ty += 13;
      const color = r.overdue ? AMBER : DARK;
      doc.text(L, ty, fit(fullName(r.member), 160, 8.5, false), { size: 8.5, color });
      doc.text(L + 170, ty, r.member.memberCode || "-", { size: 8.5, color: DARK });
      doc.text(L + 260, ty, r.member.phoneNumber ? String(r.member.phoneNumber) : "-", { size: 8.5, color: DARK });
      doc.text(L + 360, ty, r.since ? `${fDay(r.since)} (${r.daysOwed}d)` : "-", { size: 8.5, color });
      doc.text(L + W, ty, money(r.due), { size: 8.5, bold: true, color, align: "right" });
    });
  }

  doc.line(L, 812, L + W, 812, { color: RULE });
  doc.text(L, 824, `Overdue = owed for more than ${dues.overdueDays} days. Amounts in ${settings.currency || "the gym's currency"}.`, { size: 7, color: GREY });
  doc.text(L + W, 824, settings.gymName || "", { size: 7, color: GREY, align: "right" });
  return doc.toBuffer();
};
