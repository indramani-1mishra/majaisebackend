const axios = require("axios");
const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = require("../config/serverConfig");
const sendClientRefundmessage = async (phonenumber, name, amount, reason) => {
    const cleanNumber = `91${phonenumber.replace(/\D/g, '')}`
    try {
        const response = await axios.post(
            `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`,
            {
                messaging_product: "whatsapp",
                to: cleanNumber,
                type: "template",
                template: {
                    name: "clientpayementrefund",
                    language: {
                        code: "en"
                    },
                    components: [
                        {
                            type: "body",
                            parameters: [
                                {
                                    type: "text",
                                    parameter_name: "name",
                                    text: String(name)
                                },
                                {
                                    type: "text",
                                    parameter_name: "amount",
                                    text: String(amount)
                                },
                                {
                                    type: "text",
                                    parameter_name: "reason",
                                    text: String(reason)
                                }
                            ]
                        }
                    ]
                }
            },
            {
                headers: {
                    Authorization: `Bearer ${WHATSAPP_TOKEN}`,
                    "Content-Type": "application/json",
                },
            }
        );
        console.log("WhatsApp message sent successfully:", response.data);
        return response.data;
    } catch (error) {
        console.error("Failed to send WhatsApp message:", error.response?.data || error.message);
        throw error;
    }
}

module.exports = {
    sendClientRefundmessage
}