// GET  /api/cartao — configuração do cartão (chave pública do SDK e juros por parcela).
// POST /api/cartao — cobra no cartão. Recebe só o token: número e CVV nunca passam por este servidor.
const { cakto, send } = require("./_cakto");
const { readOrder } = require("./_pedido");

const RECUSADO = "Pagamento não aprovado pelo banco. Confira os dados, tente outro cartão ou pague com Pix.";
const INCERTO = "Não conseguimos confirmar o pagamento. Antes de tentar de novo, veja se a compra apareceu no app do seu banco ou no seu e-mail.";

const MAX_PARCELAS = 5;

let cachedConfig = null;
let configExpiresAt = 0;

async function getConfig() {
  if (cachedConfig && Date.now() < configExpiresAt) return cachedConfig;
  const r = await cakto("/fees/", { method: "GET" });
  if (!r.ok || !Array.isArray(r.data.creditCardInstallments)) throw new Error("Falha ao ler taxas: " + r.status);
  const juros = { 1: 0 }; // à vista o comprador não paga juros
  r.data.creditCardInstallments.forEach((x) => {
    if (x.installments >= 2 && x.installments <= MAX_PARCELAS) juros[x.installments] = x.interestPercentage;
  });
  const taxa = (r.data.customerFees || [])
    .filter((f) => !f.paymentMethod || f.paymentMethod === "credit_card")
    .reduce((s, f) => s + Number(f.amount || 0), 0);
  cachedConfig = { clientId: process.env.CAKTO_CLIENT_ID, juros, taxa };
  configExpiresAt = Date.now() + 10 * 60 * 1000;
  return cachedConfig;
}

module.exports = async (req, res) => {
  if (req.method === "GET") {
    try {
      return send(res, 200, await getConfig());
    } catch (e) {
      console.error("Cakto config cartao erro", e);
      return send(res, 502, { error: "Cartão indisponível agora. Use o Pix." });
    }
  }
  if (req.method !== "POST") return send(res, 405, { error: "Método não permitido" });

  const { error, body, payload, idempotencyKey } = readOrder(req);
  if (error) return send(res, 400, { error });

  const token = String(body.cardToken || "");
  const reference = String(body.antifraudReference || "");
  const installments = Number(body.installments || 1);
  if (!payload.customer.docNumber) return send(res, 400, { error: "Digite seu CPF." });
  if (!token || token.length > 300 || !reference || reference.length > 200) return send(res, 400, { error: "Confira os dados do cartão e tente de novo." });
  if (!Number.isInteger(installments) || installments < 1 || installments > MAX_PARCELAS) return send(res, 400, { error: "Número de parcelas inválido." });

  payload.paymentMethod = "credit_card";
  payload.installments = installments;
  payload.card = { token };
  payload.antifraud_profiling_attempt_reference = reference;

  try {
    const r = await cakto("/payments/", {
      method: "POST",
      headers: { "X-Idempotency-Key": idempotencyKey },
      body: JSON.stringify(payload),
    });
    const status = r.data && r.data.status;
    if (r.data && r.data.id && typeof status === "string") {
      return send(res, 200, { id: r.data.id, amount: r.data.amount, status });
    }
    console.error("Cakto create-card", r.status, JSON.stringify(r.data));
    // 5xx e 409: a cobrança pode ter acontecido, então não convida a pagar de novo sem conferir
    if (r.status >= 500 || r.status === 409) return send(res, 502, { error: INCERTO });
    return send(res, 402, { error: RECUSADO });
  } catch (e) {
    console.error("Cakto create-card erro", e);
    return send(res, 502, { error: INCERTO });
  }
};
