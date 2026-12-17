const { createBrowserPool } = require("../access/browser");
const { readResource } = require("../access/resources");
const { escapeHtml } = require("../../utils/functions");

// ─── Constantes estáticas ─────────────────────────────────────────────────────
const TEMPLATE_HTML = readResource(__dirname, "template.html");
const FONT_BASE64 = readResource(__dirname, "../access/fonts/Roboto.woff2");
const BACKGROUND = readResource(__dirname, "resources/bim.jpg");
const VIEWPORT = { width: 690, height: 1334, deviceScaleFactor: 2 };
const ARTWORK_WIDTH = 1320;
const ARTWORK_HEIGHT = 3181;
const PHONE_HEIGHT = 99;
const COMMENT_HEIGHT = 188;
const SCALE = VIEWPORT.width / ARTWORK_WIDTH;
const SHORTEST_HEIGHT = VIEWPORT.height / SCALE;
// Fit the shortest variant. Additional rows extend below the fixed capture.
const CUT_UNIT = (ARTWORK_HEIGHT - PHONE_HEIGHT - COMMENT_HEIGHT - SHORTEST_HEIGHT) / 630;
const LAYOUT = {
  SCALE,
  PHONE_HEIGHT,
  COMMENT_HEIGHT,
  TOP_CUT: 130 * CUT_UNIT,
  ACTIONS_CUT: 65 * CUT_UNIT,
  LOGO_CUT: 190 * CUT_UNIT,
  FOOTER_CUT: 90 * CUT_UNIT,
};

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const pool = createBrowserPool();

// ─── Helpers ──────────────────────────────────────────────────────────────────
function randomOperacion() {
  const r = (min, max) => Math.floor(min + Math.random() * max).toString();
  return `${r(10000000, 90000000)}${r(10000000, 90000000)}${r(100000, 900000)}`;
}

function formatFechaHora() {
  const now = new Date();
  const horas = now.getHours();
  const hora = String(horas % 12 || 12).padStart(2, "0");
  const minutos = String(now.getMinutes()).padStart(2, "0");
  return {
    FECHA: `${now.getDate()} ${MESES[now.getMonth()]}. ${now.getFullYear()}`,
    HORA: `${hora}:${minutos} ${horas >= 12 ? "p.m." : "a.m."}`,
  };
}

function formatMonto(monto) {
  return Number(monto).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ─── Builder HTML ─────────────────────────────────────────────────────────────
function buildHtml({ monto, nombre, digitos, mensaje = "", destino = "Bim" }) {
  const numero = String(digitos ?? "").trim();
  const celular = /^\d{3}$/.test(numero) ? "*** *** " + numero : "";
  const comentario = String(mensaje ?? "").trim();
  const values = {
    ...LAYOUT,
    ...formatFechaHora(),
    FONT_BASE64,
    BACKGROUND,
    MONTO: formatMonto(monto),
    NOMBRE: nombre,
    DESTINO: String(destino).toUpperCase(),
    CELULAR: celular,
    PHONE_CLASS: celular ? "" : "no-phone",
    COMENTARIO: comentario,
    COMMENT_CLASS: comentario ? "" : "no-comment",
    RECEIPT_HEIGHT: SHORTEST_HEIGHT + (celular ? PHONE_HEIGHT : 0) + (comentario ? COMMENT_HEIGHT : 0),
    OPERACION: randomOperacion(),
  };
  return TEMPLATE_HTML.replace(/\{\{([A-Z_]+)\}\}/g, (_, key) => escapeHtml(values[key]));
}

// ─── Generador ────────────────────────────────────────────────────────────────
async function generateVoucher(data) {
  return pool.withPage(async (page) => {
    await page.setViewport(VIEWPORT);
    await page.setContent(buildHtml(data), { waitUntil: "networkidle2" });
    await page.evaluate(() => document.fonts.ready);
    const buffer = await page.screenshot({ type: "jpeg", quality: 85, fullPage: false });
    return buffer.toString("base64");
  });
}

module.exports = { generateVoucher };
