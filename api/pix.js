// POST /api/pix — cria a cobrança Pix na Cakto e devolve o copia e cola.
const crypto = require("crypto");
const { cakto, send } = require("./_cakto");

// Ofertas do produto "Universo do Quilling" na Cakto (short_id).
// O servidor escolhe a oferta pelos extras marcados: a página não manda preço nem id.
const OFFERS = {
  base: "qz9di2k",     // Curso — R$ 46,84 (+ R$ 0,99 de taxa = R$ 47,83)
  moldes: "pinxzuq",   // + 200 Moldes — R$ 56,74 (cliente paga R$ 57,73)
  ideias: "tfahue6",   // + 50 Ideias — R$ 56,74 (cliente paga R$ 57,73)
  paletas: "3h5gkt5",  // + Paletas — R$ 56,74 (cliente paga R$ 57,73)
  combo: "4musgyb",    // + os 3 extras — R$ 70,70 (cliente paga R$ 71,69)
};
const EXTRAS = ["moldes", "ideias", "paletas"];

function pickOffer(bumps) {
  const chosen = EXTRAS.filter((k) => Array.isArray(bumps) && bumps.includes(k));
  if (chosen.length === 0) return OFFERS.base;
  if (chosen.length === 1) return OFFERS[chosen[0]];
  return OFFERS.combo; // 2 ou mais extras viram o combo
}

const UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "sck"];

function onlyDigits(v) {
  return String(v || "").replace(/\D/g, "");
}

function validCpf(cpf) {
  if (!/^\d{11}$/.test(cpf) || /^(\d)\1{10}$/.test(cpf)) return false;
  for (let t = 9; t < 11; t++) {
    let sum = 0;
    for (let i = 0; i < t; i++) sum += Number(cpf[i]) * (t + 1 - i);
    if (((sum * 10) % 11) % 10 !== Number(cpf[t])) return false;
  }
  return true;
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "Método não permitido" });

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  const offerId = pickOffer(body.bumps);

  const name = String(body.name || "").trim().slice(0, 120);
  const email = String(body.email || "").trim().toLowerCase().slice(0, 160);
  let phone = onlyDigits(body.phone);
  if (phone.length === 10 || phone.length === 11) phone = "55" + phone;
  const cpf = onlyDigits(body.cpf);
  const fingerprint = String(body.fingerprint || "").slice(0, 100) || "fp_" + crypto.randomUUID();
  const idempotencyKey = /^[\w-]{8,100}$/.test(body.idempotencyKey || "") ? body.idempotencyKey : crypto.randomUUID();

  if (name.split(/\s+/).length < 2) return send(res, 400, { error: "Digite seu nome completo." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return send(res, 400, { error: "Digite um e-mail válido." });
  if (!/^55\d{10,11}$/.test(phone)) return send(res, 400, { error: "Digite um WhatsApp válido com DDD." });
  if (cpf && !validCpf(cpf)) return send(res, 400, { error: "CPF inválido." });

  const customer = { name, email, phone, fingerprint };
  if (cpf) { customer.docType = "cpf"; customer.docNumber = cpf; }
  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  if (ip) customer.ip = ip;

  const metadata = {};
  const utms = body.utms || {};
  UTM_KEYS.forEach((k) => { if (utms[k]) metadata[k] = String(utms[k]).slice(0, 250); });

  const payload = { paymentMethod: "pix", customer, items: [{ offerId, quantity: 1 }] };
  if (Object.keys(metadata).length) payload.metadata = metadata;

  try {
    const r = await cakto("/payments/", {
      method: "POST",
      headers: { "X-Idempotency-Key": idempotencyKey },
      body: JSON.stringify(payload),
    });
    if (!r.ok || !r.data.pix || !r.data.pix.qrCode) {
      console.error("Cakto create-pix", r.status, JSON.stringify(r.data));
      return send(res, 502, { error: "Não foi possível gerar o Pix agora. Tente de novo em instantes." });
    }
    return send(res, 200, {
      id: r.data.id,
      amount: r.data.amount,
      qrCode: r.data.pix.qrCode,
      expirationDate: r.data.pix.expirationDate,
      checkoutUrl: r.data.checkoutUrl,
    });
  } catch (e) {
    console.error("Cakto create-pix erro", e);
    return send(res, 502, { error: "Não foi possível gerar o Pix agora. Tente de novo em instantes." });
  }
};
