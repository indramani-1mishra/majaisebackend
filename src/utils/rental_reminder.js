const axios = require("axios");
const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = require("../config/serverConfig");

function formatPhoneNumber(phone) {
    if (!phone) return "";
    let clean = String(phone).replace(/\D/g, "");

    // If phone has 10 digits, prepend 91 (India)
    if (clean.length === 10) {
        clean = `91${clean}`;
    }

    return clean;
}

const sendRentalReminder = async (phone, nameOrStatus, statusOrName) => {
    if (!phone) {
        console.warn("[WhatsApp] Cannot send rental reminder: phone number is missing.");
        return;
    }

    // Support both signatures: (phone, name, status) and (phone, status, name)
    let customerName = "Customer";
    let reminderStatus = "expired";

    if (nameOrStatus === "expired" || nameOrStatus === "pending payment") {
        reminderStatus = nameOrStatus;
        customerName = statusOrName || "Customer";
    } else {
        customerName = nameOrStatus || "Customer";
        reminderStatus = statusOrName || "expired";
    }

    const newphone = formatPhoneNumber(phone);
    console.log(`[WhatsApp] Sending rental reminder to ${newphone} (${customerName}, status: ${reminderStatus})`);

    const payload = {
        messaging_product: "whatsapp",
        to: newphone,
        type: "template",
        template: {
            name: "rental_reminder",
            language: {
                code: "en"
            },
            components: [
                {
                    type: "body",
                    parameters: [
                        {
                            type: "text",
                            text: customerName
                        },
                        {
                            type: "text",
                            text: reminderStatus
                        }
                    ]
                }
            ]
        }
    };

    try {
        const response = await axios.post(
            `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`,
            payload,
            {
                headers: {
                    Authorization: `Bearer ${WHATSAPP_TOKEN}`,
                    "Content-Type": "application/json"
                }
            }
        );
        console.log(`[WhatsApp] Rental reminder sent successfully to ${newphone}:`, response.data);
        return response.data;
    } catch (error) {
        console.error(`[WhatsApp] Error sending rental reminder to ${customerName} (${newphone}):`, error.response?.data || error.message);
    }
};

module.exports = sendRentalReminder;
