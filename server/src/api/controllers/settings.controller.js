const Settings = require("./../models/settings");
const sendError = require("./../utils/sendError");

const FIELDS = [
  "gymName",
  "address",
  "phone",
  "email",
  "phoneCountryCode",
  "currency",
  "taxName",
  "taxNumber",
  "taxRate",
  "taxInclusive",
  "splitTax",
  "invoicePrefix",
  "receiptPrefix",
  "creditNotePrefix",
  "storeReceiptPrefix",
  "supportedGateways",
  "invoiceFooter",
  "expiryWarningDays",
  "gracePeriodDays",
  "duesOverdueDays",
  "renewalWindowDays",
  "referralDiscountPercent",
  "referralRewardDays",
  "renewalReminderTemplate",
  "expiredReminderTemplate",
  "paymentReminderTemplate",
  "blockWithoutMembership",
  "blockOverdueDues",
  "selfCheckIn",
  "selfCheckInCode",
  "duplicateScanMinutes",
  "sessionCancelHours",
  "sessionMinutes",
  "classRooms",
  "classBookingWindowDays",
  "classCancelHours",
  "classMaxActiveBookings",
  "classMaxDailyBookings",
  "classNoShowLimit",
  "classNoShowWindowDays",
  "security",
];

exports.get = async (req, res) => {
  try {
    res.send(await Settings.get());
  } catch (err) {
    sendError(res, err);
  }
};

exports.update = async (req, res) => {
  try {
    await Settings.get(); // make sure the document exists
    const doc = await Settings.findById("gym");
    FIELDS.forEach((f) => {
      if (f in req.body) doc[f] = req.body[f];
    });
    await doc.save();
    Settings.clearCache();
    res.send(doc);
  } catch (err) {
    sendError(res, err);
  }
};
