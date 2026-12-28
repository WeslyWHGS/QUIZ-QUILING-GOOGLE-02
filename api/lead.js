// POST /api/lead — checkout começado: envia nome, e-mail e WhatsApp ao n8n para a recuperação.
// O endereço do n8n fica na variável de ambiente N8N_LEAD_URL. CPF e cartão nunca são enviados.
const { send } = require("./_cakto");
const { readOrder } = require("./_pedido");

module.exports = async (req, res) => {
  if (req.method !== "POST") return send(res, 405, { error: "Método não permitido" });
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "");
  let origem = "";
  try { origem = new URL(req.headers.origin).host; } catch (e) { /* sem origem */ }
  if (!host || origem !== host) return send(res, 403, { error: "Origem não permitida" });

  const url = process.env.N8N_LEAD_URL;
  if (!url) return send(res, 503, { ok: false });

  const { error, payload } = readOrder(req);
  if (error) return send(res, 400, { error });
  const { name, email, phone } = payload.customer;

  const link = new URL("https://" + host + "/");
  link.searchParams.set("checkout", "1");
  Object.entries(payload.metadata || {}).forEach(([k, v]) => link.searchParams.set(k, v));

  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nome: name, email, numero: phone, link: link.toString(), oferta: payload.items[0].offerId }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) throw new Error("n8n " + r.status);
    return send(res, 200, { ok: true });
  } catch (e) {
    console.error("Lead n8n erro", e);
    return send(res, 502, { ok: false });
  }
};
