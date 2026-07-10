const { PHONE_NUMBER_ID, WHATSAPP_TOKEN } = require("../config/serverConfig");
const axios = require("axios");


const sendJobCompleteMessage = async (clientNumber, clientName, reason) => {
    try {
        const url = `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`;

        let cleanNumber = clientNumber ? clientNumber.toString().replace(/\D/g, "") : "";
        if (cleanNumber.length === 10) {
            cleanNumber = `91${cleanNumber}`;
        }
        console.log("cleanNumber", cleanNumber);
        console.log("clientName", clientName);
        console.log("reason", reason);

        if (!cleanNumber || cleanNumber.length < 10) {
            console.warn(`[WhatsApp] Skipping sendJobCompleteMessage: clientNumber is missing or invalid (${clientNumber})`);
            return;
        }

        const cleanClientName = (clientName && clientName.toString().trim()) ? clientName.toString().trim() : "Client";
        const cleanReason = (reason && reason.toString().trim()) ? reason.toString().trim() : "Job Completed";

        const body = {
            messaging_product: "whatsapp",
            to: cleanNumber,
            type: "template",
            template: {
                name: "jobcartcomplete",
                language: {
                    code: "en"
                },
                components: [{
                    type: "body",
                    parameters: [
                        {
                            type: "text",
                            text: cleanClientName
                        },
                        {
                            type: "text",
                            text: cleanReason
                        }
                    ]
                }]
            }
        }

        await axios.post(url, body, {
            headers: {
                Authorization: `Bearer ${WHATSAPP_TOKEN}`,
                "Content-Type": "application/json",
            },
        });
        console.log("Job complete message sent successfully");
    } catch (error) {
        const errorData = error.response ? error.response.data : error.message;
        console.error("error in sendJobCompleteMessage", JSON.stringify(errorData, null, 2));
    }

}

module.exports = sendJobCompleteMessage;
