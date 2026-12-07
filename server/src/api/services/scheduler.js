// Background jobs, every hour (and once at start-up): expiry notifications and automatic renewals.
// They also run when someone opens the dashboard, so nothing depends on the server staying up.
const { syncExpiredMemberships } = require("./membershipNotifications");

const HOUR = 60 * 60 * 1000;
let running = false;

const runJobs = async () => {
  if (running) return; // the previous run is still busy
  running = true;
  try {
    // required lazily: the controller loads models that need the database connection
    const { runAutoRenewals } = require("../controllers/subscriptions.controller"); // eslint-disable-line global-require
    const renewals = await runAutoRenewals();
    await syncExpiredMemberships();
    if (renewals.renewed || renewals.stopped) {
      console.log(`automatic renewals: ${renewals.renewed} renewed, ${renewals.stopped} stopped`);
    }
  } catch (err) {
    console.error("scheduled jobs failed:", err.message);
  } finally {
    running = false;
  }
};

exports.start = () => {
  runJobs();
  setInterval(runJobs, HOUR).unref();
};

exports.runJobs = runJobs;
