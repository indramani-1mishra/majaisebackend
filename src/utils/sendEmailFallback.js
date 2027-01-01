const nodemailer = require("nodemailer");
const { EMAIL_USER_ID, EMAIL_PASSWORD_ID, DEFAULT_ADMIN_EMAIL } = require("../config/serverConfig");

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: EMAIL_USER_ID,
    pass: EMAIL_PASSWORD_ID,
  },
});

const isValidEmail = (val) =>
  typeof val === "string" && /^\S+@\S+\.\S+$/.test(val.trim());

/**
 * Shared MaajaisiCare email sender used while WhatsApp sending is commented out.
 * Falls back to DEFAULT_ADMIN_EMAIL / EMAIL_USER_ID when no recipient email is available.
 */
const sendEmailFallback = async ({
  to,
  subject = "MaajaisiCare Notification",
  heading = "MaajaisiCare Notification",
  bodyLines = [],
  linkUrl = "",
  linkLabel = "Open Link",
  attachmentUrl = "",
  attachmentFilename = "document.pdf",
  phone = "",
  otp = "",
  metaLabel = "System Notification",
} = {}) => {
  const recipient = isValidEmail(to)
    ? to.trim()
    : DEFAULT_ADMIN_EMAIL || EMAIL_USER_ID;

  if (!EMAIL_USER_ID || !EMAIL_PASSWORD_ID) {
    console.warn("[EMAIL FALLBACK] EMAIL_USER_ID/EMAIL_PASSWORD_ID not configured; skipping send:", subject);
    return { success: false, channel: "email", skipped: true, message: "Email credentials not configured" };
  }

  if (!recipient) {
    console.warn("[EMAIL FALLBACK] No recipient email available; skipping send:", subject);
    return { success: false, channel: "email", skipped: true, message: "No recipient email available" };
  }

  const linesHtml = (Array.isArray(bodyLines) ? bodyLines : [bodyLines])
    .filter(Boolean)
    .map((line) => `<p style="margin:0 0 10px;color:#334155;font-size:14px;line-height:1.6;">${line}</p>`)
    .join("");

  const otpHtml = otp
    ? `<div style="margin:18px 0;padding:16px;background:#FAF8F5;border:1px solid #E7E3EC;border-radius:12px;text-align:center;">
         <p style="margin:0 0 6px;font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#88849E;">One-Time Password</p>
         <p style="margin:0;font-size:28px;font-weight:800;letter-spacing:6px;color:#1E1B3A;">${otp}</p>
       </div>`
    : "";

  const phoneHtml = phone
    ? `<p style="margin:0 0 12px;color:#5B5873;font-size:13px;"><strong>Phone Reference:</strong> ${phone}</p>`
    : "";

  const actionUrl = linkUrl || attachmentUrl || "";
  const actionText = linkUrl ? linkLabel : "Download / View PDF";
  const ctaHtml = actionUrl
    ? `<div style="margin-top:20px;text-align:center;">
         <a href="${actionUrl}" style="display:inline-block;background:#E45745;color:#ffffff;padding:12px 26px;border-radius:999px;text-decoration:none;font-weight:700;font-size:14px;">${actionText}</a>
       </div>`
    : "";

  const attachments = attachmentUrl
    ? [{ filename: attachmentFilename, path: attachmentUrl }]
    : [];

  try {
    const info = await transporter.sendMail({
      from: `"MaajaisiCare" <${EMAIL_USER_ID}>`,
      to: recipient,
      subject,
      attachments,
      html: `<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#FAF8F5;font-family:'Segoe UI',Tahoma,Geneva,Verdana,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;background:#FAF8F5;">
    <tr>
      <td align="center">
        <table role="presentation" width="580" cellpadding="0" cellspacing="0" style="max-width:100%;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #E7E3EC;">
          <tr>
            <td style="background:#1E1B3A;padding:28px 28px;text-align:center;">
              <h1 style="margin:0;color:#FFFFFF;font-size:24px;font-weight:800;">MaajaisiCare</h1>
              <p style="margin:6px 0 0;color:#F59A8E;font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;">${metaLabel}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h2 style="margin:0 0 14px;color:#1E1B3A;font-size:18px;font-weight:800;">${heading}</h2>
              ${phoneHtml}
              ${linesHtml}
              ${otpHtml}
              ${ctaHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background:#FAF8F5;border-top:1px solid #E7E3EC;text-align:center;">
              <p style="margin:0;color:#5B5873;font-size:12px;">MaajaisiCare &copy; ${new Date().getFullYear()} &middot; B-26 Satyawati Colony, Ashok Vihar Phase 3, New Delhi &ndash; 110052</p>
              <p style="margin:4px 0 0;color:#88849E;font-size:11px;">WhatsApp delivery is temporarily paused; this message was sent via email.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`,
    });

    console.log(`[EMAIL FALLBACK] Sent "${subject}" to ${recipient} (messageId: ${info.messageId})`);
    return { success: true, channel: "email", to: recipient, messageId: info.messageId };
  } catch (error) {
    console.error(`[EMAIL FALLBACK] Failed to send "${subject}":`, error.message);
    return { success: false, channel: "email", error: error.message };
  }
};

module.exports = { sendEmailFallback, transporter };
