const axios = require("axios");
const { createHash, randomUUID } = require("node:crypto");
const { isIP } = require("node:net");

const writer = randomUUID().replace(/-/g, "");
const limaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima" });
const pending = new Map();
const identities = new WeakMap();
let retryBatch;
let sequence = 0;
let inFlight;
let timer;

function identity(client) {
  let value = identities.get(client);
  if (!value) {
    const configuredId = client.tokenId;
    value = {
      tokenId: typeof configuredId === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(configuredId) ? configuredId : createHash("sha256").update(client.token).digest("hex"),
      tokenName:
        String(client.name ?? "")
          .trim()
          .slice(0, 100) || "Token sin nombre",
    };
    identities.set(client, value);
  }
  return value;
}

function request(method, path, data) {
  return axios
    .request({
      method,
      baseURL: process.env.API_URL,
      url: path,
      data,
      timeout: 5000,
    })
    .then((response) => response.data);
}

function record(client, ip, service) {
  if (!process.env.API_URL || typeof client?.token !== "string") return;
  const token = identity(client);
  const now = new Date();
  const [year, month, day] = limaDate.format(now).split("-");
  const period = year + "-" + month;
  const bucket = token.tokenId + ":" + period;
  if (!pending.has(bucket)) {
    if (pending.size >= 1000) return;
    pending.set(bucket, { ...token, month: period, startedAt: now.getTime(), days: {}, origins: {}, services: {} });
  }
  const batch = pending.get(bucket);
  const source = String(ip || "").replace(/^::ffff:(?=\d)/i, "");
  const key = isIP(source) ? Buffer.from(source.toLowerCase()).toString("hex") : "unknown";
  const origin = batch.origins[key] !== undefined || Object.keys(batch.origins).length < 500 ? key : "unknown";
  batch.days[day] = (batch.days[day] || 0) + 1;
  batch.origins[origin] = (batch.origins[origin] || 0) + 1;
  batch.services[service] = (batch.services[service] || 0) + 1;
}

async function sendBatch() {
  try {
    if (!retryBatch) {
      retryBatch = { entries: [...pending.values()], writer, sequence: ++sequence };
      pending.clear();
    }
    await request("POST", "/token-usage", retryBatch);
    retryBatch = undefined;
  } catch (error) {
    console.warn("[Auditoría API] Lote pendiente:", error.response?.status || error.code || "error");
  }
}

function flush() {
  if (inFlight) return inFlight;
  if (!retryBatch && !pending.size) return;
  inFlight = sendBatch().finally(() => {
    inFlight = undefined;
  });
  return inFlight;
}

function startUsageAudit() {
  if (process.env.API_URL && !timer) timer = setInterval(flush, 60000).unref();
}

async function stopUsageAudit() {
  clearInterval(timer);
  timer = undefined;
  await inFlight;
  if (retryBatch) await flush();
  if (!retryBatch && pending.size) await flush();
  return !retryBatch && !pending.size;
}

function registerUsageAuditShutdown() {
  let shuttingDown = false;
  async function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    const timeout = setTimeout(() => {
      console.warn("[Auditoría API] Se agotó el tiempo de cierre.");
      process.exit(0);
    }, 16000);
    try {
      if (!(await stopUsageAudit())) console.warn("[Auditoría API] Quedaron incrementos sin confirmar.");
    } finally {
      clearTimeout(timeout);
      process.exit(0);
    }
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  return () => shuttingDown;
}

module.exports = { record, startUsageAudit, registerUsageAuditShutdown };
