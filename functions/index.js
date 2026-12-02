const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {defineSecret, defineString} = require("firebase-functions/params");
const {initializeApp} = require("firebase-admin/app");

initializeApp();

const ENTRA_CLIENT_SECRET = defineSecret("ENTRA_CLIENT_SECRET");
const ENTRA_TENANT_ID = defineString("ENTRA_TENANT_ID");
const ENTRA_CLIENT_ID = defineString("ENTRA_CLIENT_ID");
const TEST_MAILBOX = defineString("HAKEDIS_TEST_MAILBOX");
const APP_HOST = "demircanerayy-hue.github.io";
const APP_PATH = "/ddh-takip/";

function safeText(value, maxLength = 160) {
  return String(value == null ? "" : value).trim().slice(0, maxLength);
}

function safeNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function escapeHtml(value) {
  return safeText(value, 500)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
}

function validatedAppUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new HttpsError("invalid-argument", "The app link is invalid.");
  }
  if (url.protocol !== "https:" || url.hostname !== APP_HOST ||
      !url.pathname.startsWith(APP_PATH)) {
    throw new HttpsError("invalid-argument", "The app link is not allowed.");
  }
  return url.toString();
}

exports.sendHakedisApprovalEmail = onCall(
    {region: "europe-west1", secrets: [ENTRA_CLIENT_SECRET]},
    async (request) => {
      if (!request.auth || !request.auth.token.email) {
        throw new HttpsError("unauthenticated", "Sign in to send this notification.");
      }
      const sender = String(request.auth.token.email).trim().toLowerCase();
      const mailbox = TEST_MAILBOX.value().trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mailbox) || sender !== mailbox) {
        throw new HttpsError("permission-denied", "This account cannot submit hakediş for review.");
      }
      const tenantId = ENTRA_TENANT_ID.value().trim();
      const clientId = ENTRA_CLIENT_ID.value().trim();
      if (!tenantId || !clientId) {
        throw new HttpsError("failed-precondition", "Microsoft Entra application settings are missing.");
      }

      const items = request.data && request.data.items;
      if (!Array.isArray(items) || items.length < 1 || items.length > 40) {
        throw new HttpsError("invalid-argument", "Provide between 1 and 40 hakediş items.");
      }
      const appUrl = validatedAppUrl(request.data.appUrl);
      const rows = items.map((item) => ({
        kuyu: safeText(item && item.kuyu, 40),
        makine: safeText(item && item.makine, 80),
        lokasyon: safeText(item && item.lokasyon, 80),
        metraj: safeNumber(item && item.metraj),
        brutUsd: safeNumber(item && item.brutUsd),
        netUsd: safeNumber(item && item.netUsd),
      }));
      if (rows.some((item) => !item.kuyu)) {
        throw new HttpsError("invalid-argument", "Each item must include a kuyu number.");
      }

      const tableRows = rows.map((item) => `
        <tr>
          <td>${escapeHtml(item.kuyu)}</td>
          <td>${escapeHtml(item.makine)}</td>
          <td>${escapeHtml(item.lokasyon)}</td>
          <td style="text-align:right">${item.metraj.toFixed(2)} m</td>
          <td style="text-align:right">$${item.brutUsd.toFixed(2)}</td>
          <td style="text-align:right">$${item.netUsd.toFixed(2)}</td>
        </tr>`).join("");
      const date = new Date().toLocaleString("tr-TR", {timeZone: "Europe/Istanbul"});
      const subject = `Hakediş kontrol bekliyor · ${rows.length} kuyu`;
      const html = `
        <div style="font-family:Arial,sans-serif;color:#231f20;max-width:900px">
          <h2 style="margin-bottom:6px">Hakediş kontrol bekliyor</h2>
          <p>${rows.length} kuyu için hakediş kontrolünüz bekleniyor.</p>
          <p><b>Gönderen:</b> ${escapeHtml(sender)}<br><b>Tarih:</b> ${escapeHtml(date)}</p>
          <table style="border-collapse:collapse;width:100%;font-size:13px">
            <thead><tr style="background:#231f20;color:#fff">
              <th style="padding:8px;text-align:left">Kuyu</th>
              <th style="padding:8px;text-align:left">Makine</th>
              <th style="padding:8px;text-align:left">Lokasyon</th>
              <th style="padding:8px;text-align:right">Metraj</th>
              <th style="padding:8px;text-align:right">Brüt USD</th>
              <th style="padding:8px;text-align:right">Net USD</th>
            </tr></thead>
            <tbody>${tableRows}</tbody>
          </table>
          <p style="margin-top:22px">
            <a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#e9cd53;color:#231f20;padding:12px 18px;text-decoration:none;font-weight:bold;border-radius:6px">
              Uygulamada kontrol et
            </a>
          </p>
          <p style="font-size:12px;color:#606363">Bağlantı sizi DDH Takip uygulamasındaki “Kontrol Bekliyor” listesine yönlendirir. Onay veya revizyon için uygulamaya giriş yapın.</p>
        </div>`;
      const text = [
        "Hakediş kontrol bekliyor",
        `${rows.length} kuyu için hakediş kontrolünüz bekleniyor.`,
        `Gönderen: ${sender}`,
        `Tarih: ${date}`,
        ...rows.map((item) => `${item.kuyu} | ${item.makine} | ${item.lokasyon} | ${item.metraj.toFixed(2)} m | Brüt $${item.brutUsd.toFixed(2)} | Net $${item.netUsd.toFixed(2)}`),
        `Uygulamada kontrol et: ${appUrl}`,
      ].join("\n");

      try {
        const tokenResponse = await fetch(
            `https://login.microsoftonline.com/${encodeURIComponent(tenantId)}/oauth2/v2.0/token`,
            {
              method: "POST",
              headers: {"Content-Type": "application/x-www-form-urlencoded"},
              body: new URLSearchParams({
                client_id: clientId,
                client_secret: ENTRA_CLIENT_SECRET.value(),
                scope: "https://graph.microsoft.com/.default",
                grant_type: "client_credentials",
              }),
            },
        );
        if (!tokenResponse.ok) {
          console.error("Microsoft Graph token request failed:", tokenResponse.status);
          throw new Error("Microsoft Graph authentication failed.");
        }
        const token = await tokenResponse.json();
        if (!token.access_token) {
          throw new Error("Microsoft Graph did not return an access token.");
        }
        const mailResponse = await fetch(
            `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailbox)}/sendMail`,
            {
              method: "POST",
              headers: {
                "Authorization": `Bearer ${token.access_token}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                message: {
                  subject,
                  body: {contentType: "HTML", content: html},
                  toRecipients: [{emailAddress: {address: mailbox}}],
                  replyTo: [{emailAddress: {address: mailbox}}],
                },
                saveToSentItems: true,
              }),
            },
        );
        if (!mailResponse.ok) {
          console.error("Microsoft Graph sendMail request failed:", mailResponse.status);
          throw new Error("Microsoft Graph could not send the approval email.");
        }
      } catch (error) {
        console.error("Hakediş Graph bildirimi gönderilemedi:", error.message);
        throw new HttpsError(
            "internal",
            "Microsoft Graph e-postası gönderilemedi. Entra izinlerini ve yapılandırmayı kontrol edin.",
        );
      }
      return {sent: true, count: rows.length};
    },
);
