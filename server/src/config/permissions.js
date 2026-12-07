// Everything a role can be allowed to do.
// "platform" permissions belong to the Platform Super Admin only and can't be given to other roles.
const PERMISSIONS = [
  { key: "dashboard.view", group: "General", label: "See the dashboard" },
  { key: "members.view", group: "Members", label: "View members and their memberships" },
  { key: "members.edit", group: "Members", label: "Add and edit members, measurements and documents" },
  { key: "members.health", group: "Members", label: "See and edit health information (sensitive)" },
  { key: "members.delete", group: "Members", label: "Delete members" },
  { key: "members.logins", group: "Members", label: "Create and remove member app logins" },
  { key: "memberships.sell", group: "Memberships", label: "Sell, renew, change, freeze, extend, transfer and cancel memberships" },
  { key: "memberships.delete", group: "Memberships", label: "Delete memberships entered by mistake" },
  { key: "plans.manage", group: "Memberships", label: "Create and edit membership plans" },
  { key: "attendance.manage", group: "Attendance", label: "Check members in and out" },
  { key: "attendance.override", group: "Attendance", label: "Let a member in past an entry rule (no valid membership, plan hours, unpaid dues; logged)" },
  { key: "payments.view", group: "Billing", label: "View payments, invoices and receipts" },
  { key: "payments.record", group: "Billing", label: "Record payments" },
  { key: "payments.refund", group: "Billing", label: "Issue refunds and credit notes" },
  { key: "payments.reconcile", group: "Billing", label: "Reconcile gateway, UPI, card and bank payments" },
  { key: "expenses.view", group: "Billing", label: "View expenses" },
  { key: "expenses.manage", group: "Billing", label: "Record and edit expenses" },
  { key: "reports.view", group: "Reports", label: "View reports and export data" },
  { key: "trainers.manage", group: "Trainers", label: "Manage trainers: profiles, shifts, attendance, leave and client assignments" },
  { key: "sessions.manage", group: "Trainers", label: "Book, complete, cancel and reschedule training sessions" },
  { key: "payroll.manage", group: "Trainers", label: "See and pay trainer salaries, incentives and commissions" },
  { key: "classes.manage", group: "Gym", label: "Manage group classes, rooms, bookings and waitlists" },
  { key: "sports.manage", group: "Gym", label: "Manage sport types" },
  { key: "products.manage", group: "Gym", label: "Manage products and inventory catalogue" },
  { key: "inventory.manage", group: "Gym", label: "Record purchases, suppliers, stock movements, store sales and returns" },
  { key: "nutrition.view", group: "Nutrition", label: "View meal plans, dietary notes and nutrition logs" },
  { key: "nutrition.manage", group: "Nutrition", label: "Create meal plans, log nutrition and assign nutritionists" },
  { key: "nutrition.review", group: "Nutrition", label: "Review and approve AI-generated or draft nutrition plans (qualified professional)" },
  { key: "crm.view", group: "CRM & Marketing", label: "View leads, follow-ups and sales pipeline" },
  { key: "crm.manage", group: "CRM & Marketing", label: "Create, assign, convert leads and manage sales targets" },
  { key: "marketing.manage", group: "CRM & Marketing", label: "Run retention campaigns, loyalty and satisfaction surveys" },
  { key: "hr.view", group: "HR", label: "View employee profiles, shifts, attendance and holidays" },
  { key: "hr.manage", group: "HR", label: "Manage employees, holidays and performance reviews" },
  { key: "branches.manage", group: "Administration", label: "Manage branches, branch pricing and inter-branch transfers" },
  { key: "security.manage", group: "Administration", label: "View audit logs, manage backups, webhooks and security policy" },
  { key: "settings.manage", group: "Administration", label: "Change gym and billing settings" },
  { key: "staff.manage", group: "Administration", label: "Manage staff accounts, roles and permissions" },
  { key: "platform.manage", group: "Platform", label: "Manage the platform and its super admin accounts", platform: true },
];

const ALL = PERMISSIONS.map((p) => p.key);
// what a gym can hand out to its own roles
const GYM = PERMISSIONS.filter((p) => !p.platform).map((p) => p.key);
const without = (...keys) => GYM.filter((p) => !keys.includes(p));

// Built-in roles, highest first. "admin" is the gym owner and "moderator" the receptionist
// (names kept for existing accounts). Roles with `fixed` permissions can't be edited:
// the super admin always has everything, the owner every gym permission, a member none
// (members only see their own membership in the member portal).
const DEFAULT_ROLES = [
  {
    name: "super_admin",
    label: "Platform Super Admin",
    description: "Runs the platform: everything a gym owner can do, plus managing other super admins.",
    fixed: ALL,
  },
  {
    name: "admin",
    label: "Gym Owner",
    oldLabels: ["Owner / Administrator"],
    description: "Everything in the gym, including staff, roles and settings.",
    fixed: GYM,
  },
  {
    name: "manager",
    label: "Branch Manager",
    oldLabels: ["Manager"],
    description: "Runs day-to-day operations: members, memberships, billing, reports and the gym.",
    permissions: without("staff.manage", "settings.manage"),
  },
  {
    name: "moderator",
    label: "Receptionist",
    description: "Front desk: members, check-in, selling memberships and taking payments.",
    permissions: [
      "dashboard.view",
      "members.view",
      "members.edit",
      "members.health",
      "members.logins",
      "memberships.sell",
      "attendance.manage",
      "payments.view",
      "payments.record",
      "sessions.manage",
      "inventory.manage",
      "crm.view",
      "crm.manage",
    ],
  },
  {
    name: "sales",
    label: "Sales Executive",
    description: "Signs up new members and sells and renews memberships.",
    permissions: [
      "dashboard.view",
      "members.view",
      "members.edit",
      "members.logins",
      "memberships.sell",
      "payments.view",
      "payments.record",
      "crm.view",
      "crm.manage",
      "marketing.manage",
    ],
  },
  {
    name: "trainer",
    label: "Trainer",
    description: "Sees members and their health information, checks members in and runs their training sessions.",
    permissions: ["dashboard.view", "members.view", "members.health", "attendance.manage", "sessions.manage", "nutrition.view"],
  },
  {
    name: "nutritionist",
    label: "Nutritionist",
    description: "Sees members, their health information and body measurements; creates, reviews and approves meal plans.",
    permissions: ["dashboard.view", "members.view", "members.health", "nutrition.view", "nutrition.manage", "nutrition.review"],
  },
  {
    name: "accountant",
    label: "Accountant",
    description: "Payments, refunds, expenses and reports.",
    permissions: [
      "dashboard.view",
      "members.view",
      "payments.view",
      "payments.record",
      "payments.refund",
      "payments.reconcile",
      "expenses.view",
      "expenses.manage",
      "reports.view",
      "payroll.manage",
    ],
  },
  {
    name: "member",
    label: "Member",
    description: "A gym member: sees only their own membership, payments and visits.",
    fixed: [],
    portal: true,
  },
];

const FIXED = new Map(DEFAULT_ROLES.filter((r) => r.fixed).map((r) => [r.name, r.fixed]));
const MEMBER_ROLE = "member";

// The permissions a role grants (fixed roles ignore what is stored; others only gym permissions)
const rolePermissions = (role) => {
  if (!role) return [];
  if (FIXED.has(role.name)) return FIXED.get(role.name);
  return (role.permissions || []).filter((p) => GYM.includes(p));
};

const isFixedRole = (name) => FIXED.has(name);

module.exports = {
  PERMISSIONS,
  ALL_PERMISSIONS: ALL,
  GYM_PERMISSIONS: GYM,
  DEFAULT_ROLES,
  MEMBER_ROLE,
  rolePermissions,
  isFixedRole,
};
