// GET /api/status?id=<id do pedido> — diz se o Pix já foi pago.
const { cakto, send } = require("./_cakto");

module.exports = async (req, res) => {
  const id = String((req.query && req.query.id) || "");
  if (!/^[0-9a-fA-F-]{32,36}$/.test(id)) return send(res, 400, { error: "Pedido inválido" });

  try {
    const r = await cakto("/orders/" + id + "/", { method: "GET" });
    if (!r.ok) return send(res, r.status === 404 ? 404 : 502, { status: "unknown" });
    return send(res, 200, { status: r.data.status });
  } catch (e) {
    console.error("Cakto status erro", e);
    return send(res, 502, { status: "unknown" });
  }
};
