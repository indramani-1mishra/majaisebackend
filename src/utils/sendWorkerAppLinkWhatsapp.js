const axios = require("axios");
const { PHONE_NUMBER_ID, WHATSAPP_TOKEN } = require("../config/serverConfig");

/**
 * Send WhatsApp notification with the app download link when worker lead is marked READY_TO_WORK
 * @param {string} phone - Worker's phone number
 * @param {string} workerName - Worker's name
 * @param {string} appLink - App download URL
 */
const sendWorkerAppLinkWhatsapp = async (
    phone,
    workerName = "Partner",
    appLink = "https://play.google.com/store/apps/details?id=com.safehandlifecare.partner",
    templateName = "worker_ready_to_work"
) => {
    try {
        if (!phone) {
            const error = "Phone number is required to send worker app link";
            console.error(`[WhatsApp] ${error}`);
            return { sent: false, mode: "skipped", error };
        }

        // Clean phone number to E.164 format without '+'
        let cleanPhone = phone.toString().replace(/\D/g, "");
        if (cleanPhone.length === 10) {
            cleanPhone = `91${cleanPhone}`;
        }
        if (cleanPhone.length < 10) {
            const error = `Invalid phone number for WhatsApp: ${phone}`;
            console.error(`[WhatsApp] ${error}`);
            return { sent: false, mode: "skipped", error };
        }

        const name = workerName || "Partner";
        const link = appLink || "https://play.google.com/store/apps/details?id=com.safehandlifecare.partner";

        if (!PHONE_NUMBER_ID || !WHATSAPP_TOKEN) {
            const error = "WhatsApp credentials missing in server config";
            console.warn(`[WhatsApp] ${error}.`);
            return { sent: false, mode: "skipped", error };
        }

        // 1. Attempt to send via Meta WhatsApp Template (single variable {{1}} for name)
        let templateReason = "";
        try {
            const templatePayload = {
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
                                }
                            ],
                        },
                    ],
                },
            };

            const response = await axios.post(
                `https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`,
                templatePayload,
                {
                    headers: {
                        Authorization: `Bearer ${WHATSAPP_TOKEN}`,
                        "Content-Type": "application/json",
                    },
                    timeout: 10000,
                }
            );

            const messageId = response.data?.messages?.[0]?.id || null;
            console.log(`[WhatsApp] Worker Ready-To-Work template (${templateName}) sent to ${cleanPhone}:`, response.data);
            return {
                sent: true,
                mode: "template",
                messageId,
                data: response.data,
            };
        } catch (templateError) {
            templateReason = templateError.response?.data?.error?.message || templateError.message;
            console.warn(
                `[WhatsApp] Template '${templateName}' failed, falling back to direct text message:`,
                templateReason
            );
        }

        // 2. Fallback to direct interactive text message with link matching the template
        const textMessage = `Hello ${name} 🎉,\nCongratulations! Your application has been reviewed and you are selected\n📱 Please download the Safehand Partner App using the link below to get assigned to healthcare shifts and start working:\n${link}\nIf you have any questions, our HR support team is here to assist you.\nBest regards,\nSafehand Lifecare Team`;

        const textPayload = {
            messaging_product: "whatsapp",
            to: cleanPhone,
            type: "text",
            text: {
                preview_url: true,
                body: textMessage,
            },
        };

        const textResponse = await axios.post(
            `https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`,
            textPayload,
            {
                headers: {
                    Authorization: `Bearer ${WHATSAPP_TOKEN}`,
                    "Content-Type": "application/json",
                },
                timeout: 10000,
            }
        );

        const messageId = textResponse.data?.messages?.[0]?.id || null;
        console.log(`[WhatsApp] Worker Ready-To-Work text message sent to ${cleanPhone}:`, textResponse.data);
        return {
            sent: true,
            mode: "text",
            messageId,
            data: textResponse.data,
        };
    } catch (error) {
        const reason = error.response?.data?.error?.message || error.message || "Unknown WhatsApp delivery error";
        console.error(
            "[WhatsApp] Error sending Worker Ready-To-Work WhatsApp message:",
            error.response ? error.response.data : error.message
        );
        return {
            sent: false,
            mode: "failed",
            error: reason,
        };
    }
};

module.exports = { sendWorkerAppLinkWhatsapp };
