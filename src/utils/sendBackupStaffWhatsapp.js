const { sendEmailFallback } = require("./sendEmailFallback");

const normalizeIndianWhatsappPhone = (rawPhone) => {
  if (!rawPhone) return null;
  const digits = String(rawPhone).replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return digits;
  if (digits.length > 10) return `91${digits.slice(-10)}`;
  return null;
};

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return "";
  const parts = String(dateStr).split("-").map(Number);
  if (parts.length !== 3) return dateStr;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
};

const sendBackupStaffWhatsapp = async ({ clientPhone, clientName, backupStaffName, date, clientEmail = null }) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { PHONE_NUMBER_ID, WHATSAPP_TOKEN } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, ...);
  */

  const safeClient = String(clientName || "Valued Client").replace(/\n|\t/g, " ").trim();
  const safeBackup = String(backupStaffName || "Backup Caregiver").replace(/\n|\t/g, " ").trim();
  const formattedDate = formatDisplayDate(date);

  const res = await sendEmailFallback({
    to: clientEmail,
    subject: `MaajaisiCare Backup Caregiver Assigned — ${formattedDate}`,
    heading: `Hello ${safeClient}`,
    metaLabel: "Backup Staff Alert",
    phone: clientPhone,
    bodyLines: [
      `For your 12-hour care shift on <strong>${formattedDate}</strong>, backup caregiver <strong>${safeBackup}</strong> has been assigned.`,
      "For support please contact MaajaisiCare (+91 93104 47686).",
    ],
  });
  return { sent: Boolean(res?.success), mode: "email", ...res };
};

module.exports = {
  sendBackupStaffWhatsapp,
  normalizeIndianWhatsappPhone,
};
