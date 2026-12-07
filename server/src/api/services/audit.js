const crypto = require("crypto");
const { AuditLog, WebhookConfig } = require("../models/auditLogs");

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const base32Encode = (buf) => {
  let bits = 0;
  let value = 0;
  let output = "";
  for (let i = 0; i < buf.length; i += 1) {
    value = (value << 8) | buf[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return output;
};

const base32Decode = (str) => {
  const clean = String(str || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes = [];
  for (let i = 0; i < clean.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
};

exports.generateTotpSecret = () => base32Encode(crypto.randomBytes(20));

exports.totpAt = (secret, counter) => {
  const key = base32Decode(secret);
  const msg = Buffer.alloc(8);
  let tmp = counter;
  for (let i = 7; i >= 0; i -= 1) {
    msg[i] = tmp & 0xff;
    tmp = Math.floor(tmp / 256);
  }
  const hmac = crypto.createHmac("sha1", key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, "0");
};

exports.verifyTotp = (secret, token, windowSteps = 1) => {
  const code = String(token || "").trim();
  if (!secret || !/^\d{6}$/.test(code)) return false;
  const step = Math.floor(Date.now() / 30000);
  for (let offset = -windowSteps; offset <= windowSteps; offset += 1) {
    if (exports.totpAt(secret, step + offset) === code) return true;
  }
  return false;
};

exports.otpAuthUri = (secret, username, issuer = "GymCRM") =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(username || "user")}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;

exports.recordAudit = async (entry) => {
  try {
    await AuditLog.create(entry);
  } catch (_) {
    // Audit logging should never crash user requests
  }
};

exports.auditMiddleware = (req, res, next) => {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") {
    return next();
  }
  res.on("finish", () => {
    const cleanPath = (req.originalUrl || req.url || "").split("?")[0];
    if (!cleanPath.startsWith("/api/")) return;
    const parts = cleanPath.replace(/^\/api\//, "").split("/");
    const resource = parts[0] || "system";
    const resourceId = parts[1] && parts[1].length >= 12 ? parts[1] : undefined;
    exports.recordAudit({
      actor: req.userId || undefined,
      actorName: req.user?.username || req.body?.username || (req.originalUrl.includes("webhook") ? "webhook" : "anonymous"),
      action: `${req.method} ${cleanPath}`,
      resource,
      resourceId,
      branch: req.user?.branch || req.body?.branch || undefined,
      method: req.method,
      path: cleanPath,
      statusCode: res.statusCode,
      ip: req.ip,
    });
  });
  return next();
};

exports.signPayload = (secret, payloadString) =>
  crypto.createHmac("sha256", String(secret || "")).update(payloadString).digest("hex");

exports.deliverWebhook = async (hook, event, payload) => {
  const body = JSON.stringify({ event, timestamp: new Date().toISOString(), payload });
  const signature = hook.secret ? exports.signPayload(hook.secret, body) : undefined;
  let statusText = "dispatched";
  try {
    if (typeof fetch === "function") {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      const resp = await fetch(hook.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Gym-Event": event,
          ...(signature ? { "X-Gym-Signature": signature } : {}),
        },
        body,
        signal: ctrl.signal,
      });
      clearTimeout(timer);
      statusText = `HTTP ${resp.status}`;
    } else {
      statusText = "signed_ready";
    }
  } catch (err) {
    statusText = `delivery_error: ${err.message || "unreachable"}`.slice(0, 120);
  }
  hook.lastTriggeredAt = new Date();
  hook.lastStatus = statusText;
  await hook.save().catch(() => {});
  return { status: statusText, signature };
};

exports.dispatchWebhooks = async (event, payload) => {
  try {
    const hooks = await WebhookConfig.find({
      isActive: true,
      $or: [{ events: { $size: 0 } }, { events: event }],
    });
    for (const hook of hooks) {
      await exports.deliverWebhook(hook, event, payload);
    }
  } catch (_) {
    // Non-blocking dispatch
  }
};
