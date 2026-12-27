// Funções compartilhadas com a API da Cakto.
// O arquivo começa com "_" para a Vercel não transformá-lo em rota.
// Chaves ficam nas variáveis de ambiente da Vercel: CAKTO_CLIENT_ID, CAKTO_CLIENT_SECRET e CAKTO_OFFER_ID.

const BASE = "https://api.cakto.com.br/public_api";

let cachedToken = null;
let tokenExpiresAt = 0;

async function getToken() {
  if (cachedToken && Date.now() < tokenExpiresAt) return cachedToken;

  const clientId = process.env.CAKTO_CLIENT_ID;
  const clientSecret = process.env.CAKTO_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error("Variáveis CAKTO_CLIENT_ID e CAKTO_CLIENT_SECRET não configuradas");

  const res = await fetch(BASE + "/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret }).toString(),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) throw new Error("Falha ao obter token da Cakto: " + res.status + " " + JSON.stringify(data));

  cachedToken = data.access_token;
  // renova 5 minutos antes de expirar
  tokenExpiresAt = Date.now() + Math.max(60, (data.expires_in || 3600) - 300) * 1000;
  return cachedToken;
}

async function cakto(path, options = {}) {
  const token = await getToken();
  const res = await fetch(BASE + path, {
    ...options,
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", ...(options.headers || {}) },
  });
  if (res.status === 401) cachedToken = null;
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function send(res, status, body) {
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json(body);
}

module.exports = { cakto, send };
