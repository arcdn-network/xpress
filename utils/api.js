const axios = require("axios");
const { createBackendReader } = require("./backend-reads");
const { mySupplierId } = require("./data");

// Clientes HTTP
const API = axios.create({
  timeout: 30000,
  baseURL: process.env.API_URL,
  headers: { "x-api-key": "MELEYS" },
});

// Utilidades de solicitudes
const readAPI = createBackendReader(API);
const readIntegrationAPI = createBackendReader(axios, { attemptTimeout: 5000 });

function integrationRequest(method, path, params, data, headers = {}) {
  const token = process.env.YPFK_INTEGRATION_TOKEN?.trim() ?? "";
  if (!/^ypfk_[A-Za-z0-9_-]{43}$/.test(token)) {
    throw new Error("Configura YPFK_INTEGRATION_TOKEN con un token de integración válido.");
  }
  const base = process.env.API_URL.replace(/\/+$/, "");
  const url = new URL(`../${path}`, base + "/");
  const requestHeaders = { ...headers, Authorization: `Bearer ${token}` };
  if (method === "GET") {
    return readIntegrationAPI(url.href, { headers: requestHeaders, params });
  }

  return axios.request({
    method,
    url: url.href,
    headers: requestHeaders,
    timeout: 5000,
    params,
    data,
  });
}

// API de integración
async function getYapeClient(email, supplierId = mySupplierId) {
  try {
    const { data } = await integrationRequest("GET", "integration/users", { email, supplier: String(supplierId) });
    return data;
  } catch (error) {
    if (error.response?.status === 404) return null;
    throw error;
  }
}

async function createToken({ days }) {
  const { data } = await integrationRequest("POST", "integration/autocomplete/tokens", undefined, { days });
  return data;
}

async function activateWithCredits(body) {
  const headers = { "x-api-key": API.defaults.headers["x-api-key"] };
  const { data } = await integrationRequest("POST", "xpress/credit-activations", undefined, body, headers);
  return data;
}

async function updateYapeClient(email, supplierId, licenses, resellerId) {
  const body = { email, ...licenses, ...(resellerId ? { resellerId } : {}) };
  const headers = { "x-api-key": API.defaults.headers["x-api-key"] };
  const { data } = await integrationRequest("POST", "xpress/unlimited-activations", { supplier: String(supplierId) }, body, headers);
  return data;
}

// API de Xpress: usuarios e historial
const getUser = (id) =>
  readAPI(`/read_telegram_user/${id}`)
    .then((r) => r.data)
    .catch((e) => {
      if (e.response?.status === 404) return null;
      throw e;
    });

const createUser = (body) => API.post(`/create_telegram_user`, body).then((r) => r.data);
const updateUser = (id, body) => API.put(`/update_telegram_user_by_telegramId/${id}`, body).then((r) => r.data);
const getHistory = (id, page = 1) => readAPI(`/get_historial_page/${id}?page=${page}`).then((r) => r.data);
const getBroadcastUsers = () => readAPI(`/get_broadcast_users`).then((r) => r.data);

// API de Xpress: activaciones y créditos
const searchReseller = (id) => readAPI(`/searchReseller/${id}`).then((r) => r.data);
const getActivationSuppliers = () => readAPI("/activation-suppliers").then((r) => r.data);
const getActivationAdmins = (supplier) => readAPI(`/activation-suppliers/${encodeURIComponent(supplier)}/admins`).then((r) => r.data);
const createCreditLog = (body) => API.post(`/create_credit_logs`, body).then((r) => r.data);
const createActivacionLog = (body) => API.post(`/create_activacion_logs`, body).then((r) => r.data);

async function redeemVoucherLink(code, telegramId, username) {
  const headers = { "x-api-key": API.defaults.headers["x-api-key"] };
  const { data } = await integrationRequest("POST", "xpress/voucher-links/redeem", undefined, { code, telegramId, username }, headers);
  return data;
}

module.exports = {
  redeemVoucherLink,
  getUser,
  getHistory,
  createUser,
  updateUser,
  createCreditLog,
  createActivacionLog,
  getYapeClient,
  updateYapeClient,
  activateWithCredits,
  searchReseller,
  getActivationSuppliers,
  getActivationAdmins,
  getBroadcastUsers,
  createToken,
};
