const axios = require("axios");
const { PHONE_NUMBER_ID, WHATSAPP_TOKEN } = require("../config/serverConfig");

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
        timeZone: "UTC"
    });
};

/**
 * Notifies client via WhatsApp when a backup caregiver is assigned for a 12-hour JobCard day.
 * Tries configurable Meta WhatsApp template first, then falls back to direct text message.
 */
const sendBackupStaffWhatsapp = async ({ clientPhone, clientName, backupStaffName, date }) => {
    const cleanPhone = normalizeIndianWhatsappPhone(clientPhone);
    if (!cleanPhone) {
        return { sent: false, mode: "skipped", error: "Missing or invalid client phone number" };
    }
    if (!WHATSAPP_TOKEN || !PHONE_NUMBER_ID) {
        return { sent: false, mode: "skipped", error: "WhatsApp API credentials not configured" };
    }

    const safeClient = String(clientName || "Valued Client").replace(/\n|\t/g, " ").trim();
    const safeBackup = String(backupStaffName || "Backup Caregiver").replace(/\n|\t/g, " ").trim();
    const formattedDate = formatDisplayDate(date);
    const templateName = process.env.BACKUP_STAFF_WHATSAPP_TEMPLATE || "backup_staff_assigned";
    const apiUrl = `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`;
    const headers = {
        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
        "Content-Type": "application/json"
    };

    try {
        await axios.post(
            apiUrl,
            {
                messaging_product: "whatsapp",
                to: cleanPhone,
                type: "template",
                template: {
                    name: templateName,
                    language: { code: "en" },
                    components: [
                        {
                            type: "body",
                            parameters: [
                                { type: "text", text: safeClient },

                                { type: "text", text: formattedDate },
                                { type: "text", text: safeBackup }
                            ]
                        }
                    ]
                }
            },
            { headers }
        );
        return { sent: true, mode: "template" };
    } catch (templateErr) {
        const templateReason = templateErr.response?.data?.error?.message || templateErr.message;
        console.warn(`[Backup WhatsApp] Template '${templateName}' failed, falling back to text:`, templateReason);

        try {
            const textBody = `Hello ${safeClient}, for your 12-hour care shift on ${formattedDate}, backup caregiver ${safeBackup} has been assigned. For support please contact SafeHand Lifecare.`;
            await axios.post(
                apiUrl,
                {
                    messaging_product: "whatsapp",
                    to: cleanPhone,
                    type: "text",
                    text: { body: textBody }
                },
                { headers }
            );
            return { sent: true, mode: "text" };
        } catch (textErr) {
            const textReason = textErr.response?.data?.error?.message || textErr.message;
            console.error("[Backup WhatsApp] Fallback text message failed:", textReason);
            return { sent: false, mode: "failed", error: textReason };
        }
    }
};

module.exports = {
    sendBackupStaffWhatsapp,
    normalizeIndianWhatsappPhone
};
