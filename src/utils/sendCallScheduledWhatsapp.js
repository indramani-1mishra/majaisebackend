const axios = require("axios");
const { PHONE_NUMBER_ID, WHATSAPP_TOKEN } = require("../config/serverConfig");

/**
 * Send WhatsApp Call Scheduled notification message using Meta Template
 * @param {string} phone - Worker's phone number
 * @param {string} workerName - Worker's name
 * @param {string} scheduleTimeFormatted - Formatted date & time (e.g. "10 Sep 2026, 2:30 PM")
 * @param {string} hrName - Assigned HR name
 * @param {string} hrContact - Assigned HR contact number
 * @param {string} templateName - Meta WhatsApp template name (default: "worker_call_scheduled")
 */
const sendCallScheduledWhatsapp = async (
    phone,
    workerName,
    scheduleTimeFormatted,
    hrName,
    hrContact,
    templateName = "worker_callback_scheduled"
) => {
    try {
        if (!phone) {
            console.error("[WhatsApp] Phone number is required to send call schedule message");
            return;
        }

        // Clean phone number to E.164 format without '+'
        let cleanPhone = phone.toString().replace(/\D/g, "");
        if (cleanPhone.length === 10) {
            cleanPhone = `91${cleanPhone}`;
        }

        const name = workerName || "Applicant";
        const hr = hrName || "HR Team";
        const contact = hrContact || "our helpline";

        const payload = {
            messaging_product: "whatsapp",
            to: cleanPhone,
            type: "template",
            template: {
                name: templateName,
                language: {
                    code: "en",
                },
                components: [
                    {
                        type: "body",
                        parameters: [
                            {
                                type: "text",
                                text: name,
                            },
                            {
                                type: "text",
                                text: scheduleTimeFormatted,
                            },
                            {
                                type: "text",
                                text: hr,
                            },
                            {
                                type: "text",
                                text: contact,
                            },
                        ],
                    },
                ],
            },
        };

        const response = await axios.post(
            `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`,
            payload,
            {
                headers: {
                    Authorization: `Bearer ${WHATSAPP_TOKEN}`,
                    "Content-Type": "application/json",
                },
            }
        );

        console.log("[WhatsApp] Call Schedule message sent successfully:", response.data);
        return response.data;
    } catch (error) {
        const errDetails = error.response ? error.response.data : error.message;
        console.error("[WhatsApp] Error sending Call Schedule message:", JSON.stringify(errDetails, null, 2));
    }
};

module.exports = sendCallScheduledWhatsapp;
