// POST /api/pix — cria a cobrança Pix na Cakto e devolve o copia e cola.
const { cakto, send } = require("./_cakto");
const { readOrder } = require("./_pedido");

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "Método não permitido" });

  const { error, payload, idempotencyKey } = readOrder(req);
  if (error) return send(res, 400, { error });
  payload.paymentMethod = "pix";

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
