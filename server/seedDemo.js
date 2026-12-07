// Populate rich, realistic dummy data across all modules (1-17) for local demo & testing.
// Safe to run alongside an existing database: checks before inserting to avoid duplicates.
require("dotenv").config();
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const db = require("./src/api/models/auth");
const { ensureRoles } = require("./src/api/services/roleSetup");
const Member = require("./src/api/models/members");
const Plan = require("./src/api/models/plans");
const Subscription = require("./src/api/models/subscriptions");
const Payment = require("./src/api/models/payments");
const Attendance = require("./src/api/models/attendance");
const Expense = require("./src/api/models/expenses");
const Trainer = require("./src/api/models/trainers");
const SportType = require("./src/api/models/sportTypes");
const Schedule = require("./src/api/models/schedule");
const ClassBooking = require("./src/api/models/classBookings");
const DietPlan = require("./src/api/models/dietPlans");
const NutritionLog = require("./src/api/models/nutritionLogs");
const Product = require("./src/api/models/products");
const Supplier = require("./src/api/models/suppliers");
const Purchase = require("./src/api/models/purchases");
const StoreSale = require("./src/api/models/storeSales");
const StockMovement = require("./src/api/models/stockMovements");
const { Branch, BranchTransfer } = require("./src/api/models/branches");
const { Lead, SalesTarget } = require("./src/api/models/leads");
const { Employee, Holiday, PerformanceReview } = require("./src/api/models/employees");
const { Campaign, SurveyFeedback } = require("./src/api/models/campaigns");
const Coupon = require("./src/api/models/coupons");
const Corporate = require("./src/api/models/corporates");
const AccessDevice = require("./src/api/models/accessDevices");
const AccessLog = require("./src/api/models/accessLogs");
const accessService = require("./src/api/services/access");
const SupportTicket = require("./src/api/models/supportTickets");
const { WebhookConfig } = require("./src/api/models/auditLogs");
const Counter = require("./src/api/models/counters");
const { nextNumber } = require("./src/api/services/billing");
const S = require("./src/api/services/subscriptions");

const User = db.user;
const Role = db.role;

const dayStr = (offsetDays = 0) => {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
};

async function findOrCreate(Model, query, doc) {
  const existing = await Model.findOne(query);
  if (existing) return existing;
  return Model.create(doc);
}

async function seedDemo() {
  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Connected to "${mongoose.connection.name}"`);
  await ensureRoles();

  const roles = await Role.find().lean();
  const roleByName = (name) => roles.find((r) => r.name === name);
  const adminUser = await User.findOne({ username: "admin" });

  // Staff logins for Nutritionist & Sales
  const nutriUser = await findOrCreate(
    User,
    { username: "nutri_demo" },
    {
      username: "nutri_demo",
      email: "nutritionist@gym.local",
      password: bcrypt.hashSync("nutri123", 8),
      roles: [roleByName("nutritionist")._id],
    }
  );
  const salesUser = await findOrCreate(
    User,
    { username: "sales_demo" },
    {
      username: "sales_demo",
      email: "sales@gym.local",
      password: bcrypt.hashSync("sales123", 8),
      roles: [roleByName("sales")._id],
    }
  );

  // 1. Branches
  const hqHours = [0, 1, 2, 3, 4, 5, 6].map((day) => ({
    day,
    open: day === 0 ? "07:00" : "05:30",
    close: day === 0 ? "20:00" : "22:30",
    closed: false,
  }));
  const brHQ = await findOrCreate(
    Branch,
    { code: "HQ-DEMO" },
    {
      name: "Downtown Flagship HQ",
      code: "HQ-DEMO",
      address: "100 MG Road, Central Business District",
      phone: "+91 98000 11100",
      email: "hq@pocketgym.local",
      taxNumber: "29ABCDE1234F1Z5",
      manager: adminUser?._id,
      operatingHours: hqHours,
      allowCrossBranchMembers: true,
      isHeadquarters: true,
    }
  );
  const brWest = await findOrCreate(
    Branch,
    { code: "WS-DEMO" },
    {
      name: "Westside Fitness Hub",
      code: "WS-DEMO",
      address: "42 Indiranagar 100ft Rd",
      phone: "+91 98000 22200",
      email: "west@pocketgym.local",
      operatingHours: hqHours,
      allowCrossBranchMembers: true,
      isHeadquarters: false,
    }
  );

  // 2. Sport Types & Trainers
  const sStrength = await findOrCreate(SportType, { name: "Strength & Conditioning" }, { name: "Strength & Conditioning", description: "Barbell, dumbbell and hypertrophy coaching" });
  const sYoga = await findOrCreate(SportType, { name: "Yoga & Mobility" }, { name: "Yoga & Mobility", description: "Vinyasa flow, flexibility and breathwork" });
  const sZumba = await findOrCreate(SportType, { name: "Zumba & Cardio" }, { name: "Zumba & Cardio", description: "High-energy dance cardio workouts" });
  const sCrossfit = await findOrCreate(SportType, { name: "CrossFit & HIIT" }, { name: "CrossFit & HIIT", description: "Functional conditioning and metabolic circuits" });

  const tVikram = await findOrCreate(
    Trainer,
    { email: "vikram.demo@pocketgym.local" },
    {
      firstName: "Vikram",
      lastName: "Rao",
      email: "vikram.demo@pocketgym.local",
      phoneNumber: 9811112201,
      gender: "male",
      birthday: new Date("1991-04-14"),
      cin: "TRN-DEMO-01",
      sportTypes: [sStrength._id, sCrossfit._id],
      skills: ["Strength", "Olympics Lifts", "HIIT"],
      specialties: ["Strength", "Fat Loss"],
      bio: "NSCA-certified strength & conditioning specialist with 8 years of coaching experience.",
      pay: { model: "monthly", baseSalary: 32000, sessionRate: 450, classRate: 500, commissionPercent: 10 },
    }
  );
  const tAnanya = await findOrCreate(
    Trainer,
    { email: "ananya.demo@pocketgym.local" },
    {
      firstName: "Ananya",
      lastName: "Verma",
      email: "ananya.demo@pocketgym.local",
      phoneNumber: 9811112202,
      gender: "female",
      birthday: new Date("1993-08-22"),
      cin: "TRN-DEMO-02",
      sportTypes: [sYoga._id, sZumba._id],
      skills: ["Vinyasa Yoga", "Zumba", "Pilates"],
      specialties: ["Mobility", "Core Recovery"],
      bio: "RYT-500 yoga instructor & licensed Zumba coach focused on joint mobility and endurance.",
      pay: { model: "monthly", baseSalary: 28000, sessionRate: 400, classRate: 600, commissionPercent: 8 },
    }
  );

  // 3. Membership Plans
  const pMonthly = await findOrCreate(
    Plan,
    { name: "Monthly All-Access (Demo)" },
    { name: "Monthly All-Access (Demo)", category: "standard", durationValue: 1, durationUnit: "month", price: 2500, maxFreezeDays: 5, description: "Full gym floor + group classes" }
  );
  const pQuarter = await findOrCreate(
    Plan,
    { name: "Quarterly Transformation (Demo)" },
    { name: "Quarterly Transformation (Demo)", category: "standard", durationValue: 3, durationUnit: "month", price: 6500, maxFreezeDays: 15, description: "3-month transformation package with assessment" }
  );
  const pAnnual = await findOrCreate(
    Plan,
    { name: "Annual VIP Multi-Branch (Demo)" },
    { name: "Annual VIP Multi-Branch (Demo)", category: "standard", durationValue: 1, durationUnit: "year", price: 21000, maxFreezeDays: 30, description: "Unlimited access across all branches" }
  );

  // 4. Demo Members + Subscriptions + Payments + Attendance
  const today = new Date();
  const bdayToday = new Date(1995, today.getMonth(), today.getDate());
  const DEMO_MEMBERS = [
    { firstName: "Aarav", lastName: "Sharma", phoneNumber: 9820001001, email: "aarav.demo@pocketgym.local", gender: "male", cin: "DEMO-MBR-01", branch: brHQ._id, loyaltyPoints: 320, fitnessGoals: ["Muscle Gain", "Strength"], trainer: tVikram._id, nutritionist: nutriUser._id, birthday: new Date("1994-03-18") },
    { firstName: "Priya", lastName: "Nair", phoneNumber: 9820001002, email: "priya.demo@pocketgym.local", gender: "female", cin: "DEMO-MBR-02", branch: brHQ._id, loyaltyPoints: 210, fitnessGoals: ["Fat Loss", "Flexibility"], trainer: tAnanya._id, nutritionist: nutriUser._id, birthday: bdayToday },
    { firstName: "Rohan", lastName: "Kapoor", phoneNumber: 9820001003, email: "rohan.demo@pocketgym.local", gender: "male", cin: "DEMO-MBR-03", branch: brWest._id, loyaltyPoints: 140, fitnessGoals: ["Athletic Performance"], trainer: tVikram._id, birthday: new Date("1992-11-05") },
    { firstName: "Sneha", lastName: "Patel", phoneNumber: 9820001004, email: "sneha.demo@pocketgym.local", gender: "female", cin: "DEMO-MBR-04", branch: brWest._id, loyaltyPoints: 95, fitnessGoals: ["Cardio Endurance"], trainer: tAnanya._id, birthday: new Date("1997-06-12") },
    { firstName: "Dev", lastName: "Mehta", phoneNumber: 9820001005, email: "dev.demo@pocketgym.local", gender: "male", cin: "DEMO-MBR-05", branch: brHQ._id, loyaltyPoints: 50, fitnessGoals: ["General Fitness"], birthday: new Date("1990-09-29") },
  ];

  const createdMembers = [];
  for (const spec of DEMO_MEMBERS) {
    let m = await Member.findOne({ cin: spec.cin });
    if (!m) {
      m = await Member.create({
        ...spec,
        accessibleBranches: [brHQ._id, brWest._id],
        communication: { whatsapp: true, sms: true, email: true, call: true, promotions: true, reminders: true },
        dietary: { dietType: "High Protein Balanced", calorieTarget: 2200, proteinTarget: 140, carbsTarget: 210, fatsTarget: 65, waterTargetLiters: 3, mealsPerDay: 4 },
        measurements: [
          { date: new Date(Date.now() - 28 * 86400000), weight: 78, height: 175, bodyFat: 21 },
          { date: new Date(Date.now() - 2 * 86400000), weight: 76.2, height: 175, bodyFat: 19.2 },
        ],
        workoutPlan: spec.cin === "DEMO-MBR-01" ? {
          title: "4-Day Upper/Lower Strength",
          goal: "Lean Muscle & Strength",
          daysPerWeek: 4,
          sessions: [
            { day: "Day 1 - Upper Strength", focus: "Bench & Rows", exercises: ["Bench Press 4x8", "Barbell Row 4x10", "Overhead Press 3x10"] },
            { day: "Day 2 - Lower Strength", focus: "Squats & Hinge", exercises: ["Back Squat 4x8", "Romanian Deadlift 3x10", "Calf Raises 4x15"] },
          ],
          reviewedBy: adminUser?._id,
          reviewedByName: "Vikram Rao",
          reviewedAt: new Date(),
        } : undefined,
      });
    }
    createdMembers.push(m);
  }
  const [mAarav, mPriya, mRohan, mSneha, mDev] = createdMembers;

  // Demo Member Portal Login: demo_member / member123
  if (!(await User.exists({ username: "demo_member" }))) {
    await User.create({
      username: "demo_member",
      email: "aarav.demo@pocketgym.local",
      password: bcrypt.hashSync("member123", 8),
      roles: [roleByName("member")._id],
      member: mAarav._id,
    });
  }

  // Subscriptions & Payments for demo members
  const planChoices = [pAnnual, pQuarter, pMonthly, pQuarter, pMonthly];
  for (let i = 0; i < createdMembers.length; i += 1) {
    const m = createdMembers[i];
    const pl = planChoices[i];
    const hasSub = await Subscription.exists({ member: m._id });
    if (!hasSub) {
      const start = i === 3 ? S.addDays(new Date(), -25) : S.addDays(new Date(), -10);
      const end = i === 3 ? S.addDays(new Date(), 5) : S.addDuration(start, pl.durationValue, pl.durationUnit);
      const sub = await Subscription.create({
        taxRate: 18,
        taxInclusive: true,
        member: m._id,
        branch: m.branch,
        plan: pl._id,
        planSnapshot: { name: pl.name, category: pl.category, durationValue: pl.durationValue, durationUnit: pl.durationUnit, maxFreezeDays: pl.maxFreezeDays, grantsAccess: true },
        startDate: start,
        endDate: end,
        price: pl.price,
        invoiceNo: await nextNumber("invoice"),
        origin: "new",
        createdBy: adminUser?._id,
        ...(i === 2 ? {
          instalments: [
            { dueDate: new Date(Date.now() - 5 * 86400000), amount: 1500, paidAmount: 1500, status: "paid", paidAt: new Date() },
            { dueDate: new Date(Date.now() + 15 * 86400000), amount: 1000, paidAmount: 0, status: "pending" },
          ],
        } : {}),
      });
      const paidAmt = i === 2 ? 1500 : pl.price;
      await Payment.create({
        type: "payment",
        receiptNo: await nextNumber("receipt"),
        amount: paidAmt,
        member: m._id,
        branch: m.branch,
        subscription: sub._id,
        plan: pl._id,
        method: i % 2 === 0 ? "upi" : "card",
        gateway: i % 2 === 0 ? "razorpay" : "pos_terminal",
        referenceId: `DEMO-TXN-${1000 + i}`,
        reconciled: i !== 4,
        date: start,
        recordedBy: adminUser?._id,
      });
    }
  }

  // Attendance visits (including today + past days)
  for (let offset = 0; offset <= 10; offset += 2) {
    const d = dayStr(-offset);
    for (const m of [mAarav, mPriya, mRohan]) {
      if (!(await Attendance.exists({ member: m._id, date: d }))) {
        await Attendance.create({
          member: m._id,
          date: d,
          checkIn: new Date(Date.now() - offset * 86400000 - 3600000),
          checkOut: offset === 0 && m === mAarav ? undefined : new Date(Date.now() - offset * 86400000),
          method: "qr",
          recordedBy: adminUser?._id,
        });
      }
    }
  }

  // 5. Group Classes & Bookings
  const clsYoga = await findOrCreate(
    Schedule,
    { title: "Morning Power Yoga (Demo)" },
    {
      title: "Morning Power Yoga (Demo)",
      category: "yoga",
      sportType: sYoga._id,
      trainer: tAnanya._id,
      branch: brHQ._id,
      room: "Zen Studio A",
      capacity: 15,
      waitlistEnabled: true,
      daysOfWeek: [1, 3, 5],
      startTime: "07:00",
      endTime: "08:00",
      start: `${dayStr(0)}T07:00`,
      end: `${dayStr(0)}T08:00`,
      status: "active",
    }
  );
  const clsHiit = await findOrCreate(
    Schedule,
    { title: "Evening CrossFit HIIT (Demo)" },
    {
      title: "Evening CrossFit HIIT (Demo)",
      category: "crossfit",
      sportType: sCrossfit._id,
      trainer: tVikram._id,
      branch: brHQ._id,
      room: "Functional Turf",
      capacity: 18,
      waitlistEnabled: true,
      daysOfWeek: [2, 4, 6],
      startTime: "18:30",
      endTime: "19:30",
      start: `${dayStr(0)}T18:30`,
      end: `${dayStr(0)}T19:30`,
      status: "active",
    }
  );
  await findOrCreate(
    Schedule,
    { title: "Zumba Cardio Party (Demo)" },
    {
      title: "Zumba Cardio Party (Demo)",
      category: "zumba",
      sportType: sZumba._id,
      trainer: tAnanya._id,
      branch: brWest._id,
      room: "Dance Studio",
      capacity: 25,
      waitlistEnabled: true,
      daysOfWeek: [1, 2, 4, 5],
      startTime: "19:00",
      endTime: "20:00",
      start: `${dayStr(0)}T19:00`,
      end: `${dayStr(0)}T20:00`,
      status: "active",
    }
  );

  for (const [cls, mem] of [[clsYoga, mAarav], [clsYoga, mPriya], [clsHiit, mRohan]]) {
    const dt = dayStr(1);
    if (!(await ClassBooking.exists({ schedule: cls._id, date: dt, member: mem._id }))) {
      await ClassBooking.create({
        schedule: cls._id,
        date: dt,
        member: mem._id,
        status: "booked",
        bookedVia: "member_portal",
        title: cls.title,
        category: cls.category,
        room: cls.room,
        trainer: cls.trainer,
        startTime: cls.startTime,
        endTime: cls.endTime,
        capacity: cls.capacity,
      });
    }
  }

  // 6. Nutrition Plans & Logs
  await findOrCreate(
    DietPlan,
    { member: mAarav._id, title: "Lean Muscle 2200 kcal (Demo)" },
    {
      member: mAarav._id,
      nutritionist: nutriUser._id,
      title: "Lean Muscle 2200 kcal (Demo)",
      goal: "Muscle Gain",
      status: "active",
      source: "manual",
      reviewStatus: "approved",
      reviewedBy: nutriUser._id,
      reviewedByName: "Dr. Meera (Nutritionist)",
      reviewedAt: new Date(),
      targets: { calories: 2200, protein: 145, carbs: 215, fats: 65, fiber: 30, waterLiters: 3.5 },
      meals: [
        { slot: "breakfast", time: "08:00", name: "Oats, Whey Protein & Almonds", calories: 520, protein: 38, carbs: 58, fats: 14 },
        { slot: "lunch", time: "13:30", name: "Grilled Chicken / Paneer Bowl & Quinoa", calories: 680, protein: 48, carbs: 65, fats: 22 },
        { slot: "post_workout", time: "18:30", name: "Whey Isolate & Banana", calories: 280, protein: 30, carbs: 34, fats: 2 },
        { slot: "dinner", time: "20:30", name: "Salmon / Tofu Stir Fry with Veggies", calories: 620, protein: 35, carbs: 42, fats: 24 },
      ],
    }
  );
  await findOrCreate(
    DietPlan,
    { member: mPriya._id, title: "AI Fat-Loss 1650 kcal Draft (Demo)" },
    {
      member: mPriya._id,
      nutritionist: nutriUser._id,
      title: "AI Fat-Loss 1650 kcal Draft (Demo)",
      goal: "Fat Loss",
      status: "pending_review",
      source: "ai_assisted",
      aiGenerated: true,
      reviewStatus: "pending",
      targets: { calories: 1650, protein: 110, carbs: 150, fats: 52, fiber: 28, waterLiters: 3 },
      meals: [
        { slot: "breakfast", time: "08:30", name: "Moong Chilla & Mint Chutney", calories: 380, protein: 22, carbs: 45, fats: 10 },
        { slot: "lunch", time: "13:00", name: "Brown Rice, Dal & Cucumber Salad", calories: 540, protein: 28, carbs: 68, fats: 14 },
      ],
    }
  );
  if (!(await NutritionLog.exists({ member: mAarav._id, date: dayStr(0) }))) {
    await NutritionLog.create({
      member: mAarav._id,
      date: dayStr(0),
      waterLiters: 2.8,
      weightKg: 76.2,
      meals: [{ slot: "breakfast", time: "08:05", name: "Oats & Whey Shake", calories: 520, protein: 38, carbs: 58, fats: 14, completed: true }],
    });
  }

  // 7. Inventory & Store
  const supNutra = await findOrCreate(Supplier, { name: "NutraMax Wholesale (Demo)" }, { name: "NutraMax Wholesale (Demo)", contactPerson: "Rajesh Verma", phone: "9810098100", email: "orders@nutramax.local", gstNumber: "29AAACN1234F1Z2" });
  const prodWhey = await findOrCreate(
    Product,
    { sku: "SUP-WHEY-2KG" },
    {
      productName: "Whey Gold Isolate 2kg",
      sku: "SUP-WHEY-2KG",
      barcode: "890123456001",
      brand: "NutraMax",
      category: "Supplements",
      costPrice: 3400,
      ourPrice: 4600,
      taxRate: 18,
      taxInclusive: true,
      qteStock: 14,
      reorderLevel: 5,
      trackBatches: true,
      batches: [{ batchNo: "B-WHEY-26", quantity: 14, costPrice: 3400, expiryDate: new Date(Date.now() + 240 * 86400000), supplier: supNutra._id }],
    }
  );
  await findOrCreate(
    Product,
    { sku: "ACC-STRAPS-01" },
    {
      productName: "Heavy Duty Lifting Straps",
      sku: "ACC-STRAPS-01",
      barcode: "890123456002",
      brand: "FitGear",
      category: "Accessories",
      costPrice: 280,
      ourPrice: 550,
      taxRate: 12,
      taxInclusive: true,
      qteStock: 3, // intentional low-stock demo item
      reorderLevel: 6,
    }
  );
  await findOrCreate(
    Product,
    { sku: "DRK-ELEC-500" },
    {
      productName: "Electrolyte Recovery Drink",
      sku: "DRK-ELEC-500",
      barcode: "890123456003",
      brand: "HydroFit",
      category: "Drinks",
      costPrice: 60,
      ourPrice: 120,
      taxRate: 12,
      taxInclusive: true,
      qteStock: 32,
      reorderLevel: 10,
    }
  );

  // 8. Expenses (if none exist today)
  if ((await Expense.countDocuments()) < 3) {
    await Expense.insertMany([
      { date: new Date(), category: "rent", amount: 45000, vendor: "Metro Commercial Realty", method: "bank_transfer", branch: brHQ._id, description: "Monthly HQ lease", recordedBy: adminUser?._id },
      { date: new Date(), category: "electricity", amount: 9800, vendor: "BESCOM Power", method: "upi", branch: brHQ._id, description: "Monthly HVAC & lighting power bill", recordedBy: adminUser?._id },
      { date: new Date(), category: "marketing", amount: 6500, vendor: "Meta Ads India", method: "card", branch: brWest._id, description: "Lead generation social campaign", recordedBy: adminUser?._id },
    ]);
  }

  // 9. CRM Leads & Sales Targets
  const demoLeads = [
    { name: "Karan Malhotra", phone: "9900112201", email: "karan@example.com", source: "website", stage: "trial_booked", score: 82, interest: "Weight Training", budget: 6500, assignedTo: salesUser._id, branch: brHQ._id, aiNextBestAction: "Send trial reminder and prepare membership comparison options." },
    { name: "Ishita Gupta", phone: "9900112202", email: "ishita@example.com", source: "social", stage: "qualified", score: 74, interest: "Morning Yoga", budget: 2500, assignedTo: adminUser?._id, branch: brHQ._id, aiNextBestAction: "Book a complimentary Yoga trial slot." },
    { name: "Manish Tiwari", phone: "9900112203", email: "manish@example.com", source: "walk_in", stage: "new", score: 52, interest: "CrossFit HIIT", budget: 21000, assignedTo: salesUser._id, branch: brWest._id, aiNextBestAction: "Call within 24h and invite to gym tour." },
    { name: "Nidhi Kulkarni", phone: "9900112204", email: "nidhi@example.com", source: "call", stage: "lost", score: 25, lostReason: "timing", notes: "Prefers 5 AM batch", assignedTo: salesUser._id, branch: brWest._id },
  ];
  for (const l of demoLeads) {
    await findOrCreate(Lead, { phone: l.phone }, l);
  }
  await findOrCreate(
    SalesTarget,
    { user: salesUser._id, month: dayStr(0).slice(0, 7) },
    { user: salesUser._id, month: dayStr(0).slice(0, 7), branch: brHQ._id, targetLeads: 40, targetConversions: 15, targetRevenue: 90000 }
  );

  // 10. HR Employees, Holidays & Reviews
  const emp1 = await findOrCreate(
    Employee,
    { email: "vikram.demo@pocketgym.local" },
    {
      employeeCode: `EMP-${String(await Counter.next("employee")).padStart(4, "0")}`,
      trainer: tVikram._id,
      branch: brHQ._id,
      fullName: "Vikram Rao",
      email: "vikram.demo@pocketgym.local",
      phone: "9811112201",
      department: "training",
      designation: "Head Strength Coach",
      employmentType: "full_time",
      salary: { baseSalary: 32000, allowance: 4000, bankAccount: "HDFC-XXXX-4521" },
      documents: [{ name: "CSCS Certification & Contract", category: "certification" }],
    }
  );
  await findOrCreate(
    Employee,
    { email: "sales@gym.local" },
    {
      employeeCode: `EMP-${String(await Counter.next("employee")).padStart(4, "0")}`,
      user: salesUser._id,
      branch: brHQ._id,
      fullName: "Riya Deshmukh",
      email: "sales@gym.local",
      phone: "9811112299",
      department: "sales",
      designation: "Membership Advisor",
      employmentType: "full_time",
      salary: { baseSalary: 24000, allowance: 3500 },
    }
  );
  await findOrCreate(Holiday, { date: `${new Date().getFullYear()}-12-25` }, { date: `${new Date().getFullYear()}-12-25`, name: "Christmas Holiday", paid: true, branch: brHQ._id });
  await findOrCreate(PerformanceReview, { employee: emp1._id, period: `${new Date().getFullYear()}-Q4` }, { employee: emp1._id, period: `${new Date().getFullYear()}-Q4`, rating: 5, strengths: "High PT client retention & class NPS", goals: "Mentor 2 junior coaches", reviewer: adminUser?._id, reviewerName: "admin" });

  // 11. Marketing Campaigns & Surveys
  await findOrCreate(
    Campaign,
    { name: "Year-End Transformation Offer (Demo)" },
    {
      name: "Year-End Transformation Offer (Demo)",
      type: "promotion",
      channel: "whatsapp",
      audience: "all_active",
      messageTemplate: "Refer a friend & unlock 500 bonus loyalty points + complimentary PT assessment!",
      status: "sent",
      sentAt: new Date(),
      stats: { targeted: 5, consented: 5, sent: 5, skippedNoConsent: 0, responses: 2, conversions: 1 },
      createdBy: adminUser?._id,
    }
  );
  if ((await SurveyFeedback.countDocuments()) === 0) {
    await SurveyFeedback.insertMany([
      { member: mAarav._id, rating: 5, npsScore: 10, category: "trainers", comment: "Strength coaching with Vikram is top-notch!", status: "reviewed", staffReply: "Glad to hear, Aarav!" },
      { member: mPriya._id, rating: 4, npsScore: 8, category: "classes", comment: "Morning Power Yoga room temperature and vibe are great.", status: "submitted" },
    ]);
  }

  // 12. Support Tickets, Webhooks & Branch Transfer
  if ((await SupportTicket.countDocuments()) === 0) {
    await SupportTicket.create({
      member: mAarav._id,
      trainer: tVikram._id,
      category: "trainer_chat",
      subject: "Squat rack timing & knee warm-up question",
      status: "open",
      messages: [
        { senderType: "member", senderName: "Aarav Sharma", text: "Hi Coach, should I add banded terminal knee extensions before squat days?" },
      ],
    });
  }
  await findOrCreate(
    WebhookConfig,
    { name: "Payment Gateway Webhook (Demo)" },
    { name: "Payment Gateway Webhook (Demo)", category: "payment", url: "https://api.example.invalid/webhooks/razorpay", secret: "whsec_demo_123", events: ["payment.captured", "subscription.renewed"], isActive: true, lastStatus: "Ready" }
  );
  if ((await BranchTransfer.countDocuments()) === 0) {
    await BranchTransfer.create({ member: mRohan._id, fromBranch: brHQ._id, toBranch: brWest._id, reason: "Closer to workplace", by: adminUser?._id, byName: "admin" });
  }

  // 13. Coupons & Corporate Accounts
  const demoCoupons = [
    {
      code: "FITSTART20",
      description: "20% off first membership",
      type: "percent",
      value: 20,
      validFrom: new Date(Date.now() - 10 * 86400000),
      validTo: new Date(Date.now() + 60 * 86400000),
      maxUses: 100,
      usedCount: 14,
      perMemberLimit: 1,
      newMembersOnly: true,
      isActive: true,
    },
    {
      code: "WINTER500",
      description: "Flat 500 off Quarterly or Annual plans",
      type: "amount",
      value: 500,
      validFrom: new Date(Date.now() - 5 * 86400000),
      validTo: new Date(Date.now() + 45 * 86400000),
      maxUses: 50,
      usedCount: 9,
      perMemberLimit: 1,
      plans: [pQuarter._id, pAnnual._id],
      isActive: true,
    },
    {
      code: "VIPANNUAL15",
      description: "15% renewal bonus on Annual VIP",
      type: "percent",
      value: 15,
      validFrom: new Date(Date.now() - 3 * 86400000),
      validTo: new Date(Date.now() + 90 * 86400000),
      maxUses: 30,
      usedCount: 4,
      perMemberLimit: 1,
      plans: [pAnnual._id],
      isActive: true,
    },
    {
      code: "NEWYEAR25",
      description: "Scheduled New Year 25% promo",
      type: "percent",
      value: 25,
      validFrom: new Date(Date.now() + 14 * 86400000),
      validTo: new Date(Date.now() + 45 * 86400000),
      maxUses: 200,
      usedCount: 0,
      perMemberLimit: 1,
      isActive: true,
    },
    {
      code: "FLASH100",
      description: "Flash weekend deal (completed)",
      type: "amount",
      value: 100,
      validFrom: new Date(Date.now() - 30 * 86400000),
      validTo: new Date(Date.now() + 10 * 86400000),
      maxUses: 20,
      usedCount: 20,
      perMemberLimit: 1,
      isActive: true,
    },
  ];
  for (const c of demoCoupons) {
    await findOrCreate(Coupon, { code: c.code }, c);
  }

  await findOrCreate(
    Corporate,
    { name: "TechNova Corporate Wellness (Demo)" },
    {
      name: "TechNova Corporate Wellness (Demo)",
      contactPerson: "Ankita Rao",
      phone: "+91 98450 11223",
      email: "hr@technova.local",
      address: "Whitefield Tech Park, Bengaluru",
      discountPercent: 15,
      contractStart: new Date(Date.now() - 30 * 86400000),
      contractEnd: new Date(Date.now() + 335 * 86400000),
      isActive: true,
    }
  );

  // 14. Access Devices & Access Logs
  const demoDevices = [
    { name: "Main Entrance Turnstile", kind: "turnstile", location: "HQ Ground Lobby", direction: "both", isActive: true, lastSeenAt: new Date(Date.now() - 2 * 60000) },
    { name: "Reception QR Scanner", kind: "qr_reader", location: "HQ Front Desk", direction: "in", isActive: true, lastSeenAt: new Date(Date.now() - 5 * 60000) },
    { name: "Strength Zone RFID Door", kind: "rfid_reader", location: "HQ 2nd Floor", direction: "in", isActive: true, lastSeenAt: new Date(Date.now() - 18 * 60000) },
    { name: "Westside Biometric Gate", kind: "biometric", location: "Westside Entrance", direction: "both", isActive: true, lastSeenAt: new Date(Date.now() - 12 * 60000) },
  ];
  const savedDevices = [];
  for (const d of demoDevices) {
    let existing = await AccessDevice.findOne({ name: d.name });
    if (!existing) {
      const { keyHash, keyHint } = accessService.newDeviceKey();
      existing = await AccessDevice.create({ ...d, keyHash, keyHint });
    }
    savedDevices.push(existing);
  }
  if ((await AccessLog.countDocuments({ device: savedDevices[0]._id })) === 0) {
    await AccessLog.insertMany([
      { at: new Date(Date.now() - 45 * 60000), member: mAarav._id, memberName: `${mAarav.firstName} ${mAarav.lastName}`, result: "allowed", direction: "in", method: "qr", device: savedDevices[0]._id, deviceName: savedDevices[0].name },
      { at: new Date(Date.now() - 30 * 60000), member: mPriya._id, memberName: `${mPriya.firstName} ${mPriya.lastName}`, result: "allowed", direction: "in", method: "qr", device: savedDevices[1]._id, deviceName: savedDevices[1].name },
      { at: new Date(Date.now() - 15 * 60000), member: mPriya._id, memberName: `${mPriya.firstName} ${mPriya.lastName}`, result: "exit", direction: "out", method: "qr", device: savedDevices[0]._id, deviceName: savedDevices[0].name },
      { at: new Date(Date.now() - 10 * 60000), member: mRohan._id, memberName: `${mRohan.firstName} ${mRohan.lastName}`, result: "denied", direction: "in", method: "rfid", device: savedDevices[2]._id, deviceName: savedDevices[2].name, code: "NO_VALID_MEMBERSHIP", reason: "Outside off-peak plan window" },
      { at: new Date(Date.now() - 5 * 60000), member: mSneha._id, memberName: `${mSneha.firstName} ${mSneha.lastName}`, result: "allowed", direction: "in", method: "biometric", device: savedDevices[3]._id, deviceName: savedDevices[3].name },
    ]);
  }

  // Keep references used without unused warnings in lint/runtime
  await Purchase.exists({ supplier: supNutra._id });
  await StoreSale.exists({});
  await StockMovement.exists({ product: prodWhey._id });

  console.log("Demo data ready! Member portal login: demo_member / member123 | Nutritionist: nutri_demo / nutri123 | Sales: sales_demo / sales123");
  await mongoose.disconnect();
}

seedDemo().catch((err) => {
  console.error(err);
  process.exit(1);
});
