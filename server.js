// server.js (ESM) - API CAPI
import express from "express";
import cors from "cors";
import fetch from "node-fetch";
import crypto from "crypto";

const app = express();
app.use(cors());
app.use(express.json());

// === VARIÁVEIS DE AMBIENTE ===
// Configure no Render (Dashboard → Environment → Add Environment Variable)
const PIXEL_ID = process.env.PIXEL_ID; // Ex: 1912860145946560
const ACCESS_TOKEN = process.env.ACCESS_TOKEN; // Token do Meta CAPI
const BACKUP_PIXEL_ID = process.env.BACKUP_PIXEL_ID || "";
const BACKUP_ACCESS_TOKEN = process.env.BACKUP_ACCESS_TOKEN || "";
const API_VERSION = process.env.API_VERSION || "v19.0";
const TEST_EVENT_CODE = process.env.TEST_EVENT_CODE || null;

// === FUNÇÕES ===
function sha256(value = "") {
  return crypto.createHash("sha256").update(value).digest("hex");
}

async function sendToPixel(pixelId, token, payload) {
  if (!pixelId || !token) return { skipped: true, reason: "missing_pixel_or_token" };
  const url = `https://graph.facebook.com/${API_VERSION}/${pixelId}/events?access_token=${token}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const json = await resp.json();
  return json;
}

// === ENDPOINT PRINCIPAL ===
app.post("/event", async (req, res) => {
  try {
    const {
      event_name = "CustomEvent",
      event_id,
      event_source_url = "",
      user = {},
      custom_data = {},
    } = req.body;

    if (event_name.toLowerCase() === "pageview") {
      return res.json({ ok: true, skipped: "server_pageview_skipped" });
    }

    // === Prepara user_data conforme Meta spec ===
    const user_data = {};
    if (user.email) user_data.em = sha256(String(user.email).trim().toLowerCase());
    if (user.phone) user_data.ph = sha256(String(user.phone).replace(/\D/g, ""));
    if (user.name) user_data.fn = sha256(String(user.name).trim().toLowerCase());
    if (user.fbp) user_data.fbp = user.fbp;
    if (user.fbc) user_data.fbc = user.fbc;

    user_data.client_user_agent = req.headers["user-agent"] || "";
    user_data.client_ip_address = req.headers["x-forwarded-for"]
      ? req.headers["x-forwarded-for"].split(",")[0].trim()
      : req.socket.remoteAddress;

    const payload = {
      data: [
        {
          event_name,
          event_time: Math.floor(Date.now() / 1000),
          event_id: event_id || `srv_${Date.now()}`,
          event_source_url,
          action_source: "website",
          user_data,
          custom_data,
        },
      ],
    };

    if (TEST_EVENT_CODE) payload.test_event_code = TEST_EVENT_CODE;

    // === Envia para pixel principal ===
    const primaryResp = await sendToPixel(PIXEL_ID, ACCESS_TOKEN, payload);

    // === Envia para pixel backup (opcional) ===
    let backupResp = null;
    if (BACKUP_PIXEL_ID && BACKUP_ACCESS_TOKEN) {
      backupResp = await sendToPixel(BACKUP_PIXEL_ID, BACKUP_ACCESS_TOKEN, payload);
    }

    return res.json({ ok: true, primary: primaryResp, backup: backupResp });
  } catch (err) {
    console.error("Erro CAPI:", err);
    return res.status(500).json({ error: "Erro ao enviar evento", details: String(err) });
  }
});

app.get("/", (req, res) => res.send("✅ CAPI Online - Thifany Sá Estética"));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Servidor CAPI rodando na porta ${PORT}`));
