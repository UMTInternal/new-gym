const { Branch, BranchTransfer } = require("../models/branches");
const Member = require("../models/members");
const Payment = require("../models/payments");
const Expense = require("../models/expenses");
const Subscription = require("../models/subscriptions");
const Attendance = require("../models/attendance");
const Plan = require("../models/plans");
const { Employee } = require("../models/employees");
const sendError = require("../utils/sendError");

const todayDay = () => new Date().toISOString().slice(0, 10);

const defaultHours = () =>
  [0, 1, 2, 3, 4, 5, 6].map((day) => ({
    day,
    open: day === 0 ? "08:00" : "06:00",
    close: day === 0 ? "18:00" : "22:00",
    closed: false,
  }));

exports.listBranches = async (req, res) => {
  try {
    const branches = await Branch.find()
      .populate("manager", "username firstName lastName email role")
      .sort({ isHeadquarters: -1, name: 1 })
      .lean();
    res.json(branches);
  } catch (err) {
    sendError(res, err, "Could not load branches");
  }
};

exports.createBranch = async (req, res) => {
  try {
    const body = req.body || {};
    const branch = await Branch.create({
      name: body.name,
      code: body.code,
      address: body.address,
      phone: body.phone,
      email: body.email,
      taxNumber: body.taxNumber,
      manager: body.manager || undefined,
      operatingHours: body.operatingHours?.length ? body.operatingHours : defaultHours(),
      allowCrossBranchMembers: body.allowCrossBranchMembers !== false,
      isHeadquarters: Boolean(body.isHeadquarters),
      isActive: body.isActive !== false,
    });
    const populated = await Branch.findById(branch._id).populate("manager", "username firstName lastName email role");
    res.status(201).json(populated);
  } catch (err) {
    sendError(res, err, "Could not create branch");
  }
};

exports.updateBranch = async (req, res) => {
  try {
    const branch = await Branch.findById(req.params.id);
    if (!branch) return res.status(404).json({ message: "Branch not found" });

    const fields = [
      "name",
      "code",
      "address",
      "phone",
      "email",
      "taxNumber",
      "manager",
      "operatingHours",
      "allowCrossBranchMembers",
      "isHeadquarters",
      "isActive",
    ];
    for (const f of fields) {
      if (req.body[f] !== undefined) branch[f] = req.body[f] === "" ? undefined : req.body[f];
    }
    await branch.save();
    const populated = await Branch.findById(branch._id).populate("manager", "username firstName lastName email role");
    res.json(populated);
  } catch (err) {
    sendError(res, err, "Could not update branch");
  }
};

exports.deleteBranch = async (req, res) => {
  try {
    const branch = await Branch.findByIdAndDelete(req.params.id);
    if (!branch) return res.status(404).json({ message: "Branch not found" });
    res.json({ deleted: true });
  } catch (err) {
    sendError(res, err, "Could not delete branch");
  }
};

exports.overview = async (req, res) => {
  try {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const today = todayDay();

    const [branches, members, payments, expenses, activeSubs, todayVisits, plans, staffCount, transfers] = await Promise.all([
      Branch.find().populate("manager", "username firstName lastName").sort({ isHeadquarters: -1, name: 1 }).lean(),
      Member.find({ isActive: { $ne: false } }).select("branch").lean(),
      Payment.find({ date: { $gte: monthStart }, status: "paid" }).select("amount branch subscription").lean(),
      Expense.find({ date: { $gte: monthStart } }).select("amount branch").lean(),
      Subscription.find({ status: "active", endDate: { $gt: now } }).select("member branch").lean(),
      Attendance.find({ date: today }).select("member").lean(),
      Plan.find({ isActive: { $ne: false } }).select("name price branch branchPricing").lean(),
      Employee.countDocuments({ status: "active" }),
      BranchTransfer.find()
        .populate("member", "firstName lastName memberCode")
        .populate("fromBranch", "name code")
        .populate("toBranch", "name code")
        .sort({ date: -1 })
        .limit(30)
        .lean(),
    ]);

    const memberBranchMap = new Map(members.map((m) => [String(m._id), m.branch ? String(m.branch) : "unassigned"]));

    const byBranch = {};
    for (const b of branches) {
      byBranch[String(b._id)] = {
        _id: b._id,
        name: b.name,
        code: b.code,
        isHeadquarters: b.isHeadquarters,
        isActive: b.isActive,
        allowCrossBranchMembers: b.allowCrossBranchMembers,
        manager: b.manager || null,
        members: 0,
        activeSubscriptions: 0,
        revenueMonth: 0,
        expensesMonth: 0,
        netMonth: 0,
        checkInsToday: 0,
        plansCount: 0,
      };
    }

    const unassigned = { members: 0, revenueMonth: 0, expensesMonth: 0, activeSubscriptions: 0, checkInsToday: 0 };

    for (const m of members) {
      const k = m.branch ? String(m.branch) : null;
      if (k && byBranch[k]) byBranch[k].members += 1;
      else unassigned.members += 1;
    }

    for (const s of activeSubs) {
      const k = (s.branch && String(s.branch)) || memberBranchMap.get(String(s.member));
      if (k && byBranch[k]) byBranch[k].activeSubscriptions += 1;
      else unassigned.activeSubscriptions += 1;
    }

    for (const p of payments) {
      const k = p.branch ? String(p.branch) : null;
      if (k && byBranch[k]) byBranch[k].revenueMonth += p.amount || 0;
      else unassigned.revenueMonth += p.amount || 0;
    }

    for (const e of expenses) {
      const k = e.branch ? String(e.branch) : null;
      if (k && byBranch[k]) byBranch[k].expensesMonth += e.amount || 0;
      else unassigned.expensesMonth += e.amount || 0;
    }

    for (const v of todayVisits) {
      const k = memberBranchMap.get(String(v.member));
      if (k && byBranch[k]) byBranch[k].checkInsToday += 1;
      else unassigned.checkInsToday += 1;
    }

    for (const pl of plans) {
      if (pl.branch && byBranch[String(pl.branch)]) {
        byBranch[String(pl.branch)].plansCount += 1;
      } else {
        // Global plan available across branches
        for (const k of Object.keys(byBranch)) byBranch[k].plansCount += 1;
      }
    }

    const branchRows = Object.values(byBranch).map((row) => ({
      ...row,
      revenueMonth: Math.round(row.revenueMonth * 100) / 100,
      expensesMonth: Math.round(row.expensesMonth * 100) / 100,
      netMonth: Math.round((row.revenueMonth - row.expensesMonth) * 100) / 100,
    }));

    const totalRevenueMonth =
      Math.round((branchRows.reduce((s, r) => s + r.revenueMonth, 0) + unassigned.revenueMonth) * 100) / 100;
    const totalExpensesMonth =
      Math.round((branchRows.reduce((s, r) => s + r.expensesMonth, 0) + unassigned.expensesMonth) * 100) / 100;

    res.json({
      totals: {
        branches: branches.length,
        activeBranches: branches.filter((b) => b.isActive).length,
        totalMembers: members.length,
        activeSubscriptions: activeSubs.length,
        revenueMonth: totalRevenueMonth,
        expensesMonth: totalExpensesMonth,
        netMonth: Math.round((totalRevenueMonth - totalExpensesMonth) * 100) / 100,
        checkInsToday: todayVisits.length,
        employeesActive: staffCount,
      },
      unassigned,
      branches: branchRows,
      transfers,
    });
  } catch (err) {
    sendError(res, err, "Could not compute multi-branch overview");
  }
};

exports.transferMember = async (req, res) => {
  try {
    const { member: memberId, toBranch: toBranchId, reason, keepAccessToOldBranch = false } = req.body || {};
    if (!memberId || !toBranchId) {
      return res.status(400).json({ message: "Member and destination branch are required" });
    }
    const [member, toBranch] = await Promise.all([Member.findById(memberId), Branch.findById(toBranchId)]);
    if (!member) return res.status(404).json({ message: "Member not found" });
    if (!toBranch) return res.status(404).json({ message: "Destination branch not found" });

    const fromBranchId = member.branch || undefined;
    const transfer = await BranchTransfer.create({
      member: member._id,
      fromBranch: fromBranchId,
      toBranch: toBranch._id,
      reason: reason || "Member requested branch transfer",
      by: req.userId,
      byName: req.user?.username || "staff",
      date: new Date(),
    });

    member.branch = toBranch._id;
    const accessible = new Set((member.accessibleBranches || []).map((id) => String(id)));
    accessible.add(String(toBranch._id));
    if (keepAccessToOldBranch && fromBranchId) accessible.add(String(fromBranchId));
    member.accessibleBranches = [...accessible];
    await member.save();

    const populated = await BranchTransfer.findById(transfer._id)
      .populate("member", "firstName lastName memberCode")
      .populate("fromBranch", "name code")
      .populate("toBranch", "name code");
    res.status(201).json({ transfer: populated, member: { _id: member._id, branch: member.branch, accessibleBranches: member.accessibleBranches } });
  } catch (err) {
    sendError(res, err, "Could not transfer member");
  }
};

exports.checkAccess = async (req, res) => {
  try {
    const { member: memberId, branch: branchId } = req.query;
    if (!memberId || !branchId) return res.status(400).json({ message: "member and branch are required" });
    const [member, branch] = await Promise.all([
      Member.findById(memberId).select("firstName lastName branch accessibleBranches crossBranchAccess"),
      Branch.findById(branchId).select("name code isActive allowCrossBranchMembers"),
    ]);
    if (!member) return res.status(404).json({ message: "Member not found" });
    if (!branch) return res.status(404).json({ message: "Branch not found" });

    const isHome = member.branch && String(member.branch) === String(branch._id);
    const inAccessible = (member.accessibleBranches || []).some((id) => String(id) === String(branch._id));
    const roamingAllowed = Boolean(member.crossBranchAccess && branch.allowCrossBranchMembers);
    const allowed = Boolean(branch.isActive && (isHome || inAccessible || roamingAllowed || !member.branch));

    res.json({
      allowed,
      reason: allowed
        ? isHome
          ? "Home branch"
          : inAccessible
            ? "Assigned accessible branch"
            : roamingAllowed
              ? "Cross-branch roaming enabled"
              : "No home branch restriction"
        : !branch.isActive
          ? "Target branch is inactive"
          : "Member plan/profile restricts access to another branch",
      branch: { _id: branch._id, name: branch.name, code: branch.code },
    });
  } catch (err) {
    sendError(res, err, "Could not verify branch access");
  }
};
