const axios = require("axios");
const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = require("../config/serverConfig");
const { sendWhatsappPdf } = require("./sendWhatsappPdf");

const cleanPhoneNumber = (phone) => {
    if (!phone) return "";

    let clean = phone.toString().replace(/\D/g, "");

    // Prepend 91 for Indian 10-digit mobile numbers
    if (clean.length === 10) {
        clean = `91${clean}`;
    }

    return clean;
};

/**
 * Send Rental Agreement PDF via Meta WhatsApp Template ('agreement_contract')
 * 
 * Template Details:
 * - Name: agreement_contract
 * - Language: en (auto-retries en_US if needed)
 * - Header: Document (PDF)
 * - Body: {{1}} = Customer Name, {{2}} = Rental Order Number
 * - Footer & Button: As configured in Meta
 * - Fallback: Direct WhatsApp Document dispatch if template call fails
 * 
 * @param {string} phone - Target phone number
 * @param {string} pdfUrl - S3 URL of the Agreement PDF
 * @param {string} filename - Attachment filename (e.g. Agreement_SH-RNT-123456.pdf)
 * @param {string} recipientName - Client or Admin name
 * @param {string} rentalOrderNumber - Human-readable order number (e.g. SH-RNT-123456-7890)
 * @param {string} [languageCode="en"] - Language code
 */
const sendRentalAgreementWhatsapp = async (
    phone,
    pdfUrl,
    filename,
    recipientName,
    rentalOrderNumber,
    languageCode = "en"
) => {
    const cleanPhone = cleanPhoneNumber(phone);

    if (!cleanPhone) {
        throw new Error("Invalid phone number provided for WhatsApp agreement send.");
    }

    const safeName = String(recipientName || "Customer").replace(/\n|\t/g, " ").trim();
    const safeOrderNumber = String(rentalOrderNumber || "Order").replace(/\n|\t/g, " ").trim();
    const safeFilename = filename || `Agreement_${safeOrderNumber}.pdf`;

    const fallbackCaption = `Dear ${safeName}, thank you for choosing Safehand Lifecare. Please find attached your official Medical Equipment Rental Agreement for Order #${safeOrderNumber} thank you.`;
    const templateName = recipientName === "Admin" ? "agreementfor_admin" : "agreement_contract";
    const buildPayload = (lang) => ({
        messaging_product: "whatsapp",
        to: cleanPhone,
        type: "template",
        template: {
            name: templateName,
            language: {
                code: "en"
            },
            components: [
                // 1. Header Document
                {
                    type: "header",
                    parameters: [
                        {
                            type: "document",
                            document: {
                                link: pdfUrl,
                                filename: safeFilename
                            }
                        }
                    ]
                },
                // 2. Body Variables ({{1}} = Name, {{2}} = Order Number)
                {
                    type: "body",
                    parameters: [
                        {
                            type: "text",
                            text: safeName
                        },
                        {
                            type: "text",
                            text: safeOrderNumber
                        }
                    ]
                }
            ]
        }
    });

    console.log(
        `[Rental Agreement WhatsApp] Sending template 'agreement_contract' (${languageCode}) to ${cleanPhone} [Name: "${safeName}", Order: "${safeOrderNumber}"]`
    );

    try {
        const payload = buildPayload(languageCode);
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

        console.log("[Rental Agreement WhatsApp] Template message sent successfully:", response.data);
        return response.data;

    } catch (error) {
        const errData = error.response?.data || error.message;
        console.error("[Rental Agreement WhatsApp] Template send failed:", errData);

        const errMsg = error.response?.data?.error?.message || "";
        const errDetails = error.response?.data?.error?.error_data?.details || "";

        // Auto-retry with alternate English code (en <-> en_US) if Meta reports language mismatch
        const altLang = languageCode === "en" ? "en_US" : (languageCode === "en_US" ? "en" : null);
        if (altLang && (errMsg.includes("translated language") || errMsg.includes("does not exist") || errDetails.includes("language"))) {
            try {
                console.log(`[Rental Agreement WhatsApp] Retrying with alternate language '${altLang}'...`);
                const altResponse = await axios.post(
                    `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`,
                    buildPayload(altLang),
                    {
                        headers: {
                            Authorization: `Bearer ${WHATSAPP_TOKEN}`,
                            "Content-Type": "application/json",
                        },
                    }
                );
                console.log(`[Rental Agreement WhatsApp] Sent successfully with language '${altLang}':`, altResponse.data);
                return altResponse.data;
            } catch (altErr) {
                console.warn(`[Rental Agreement WhatsApp] Retry with '${altLang}' failed:`, altErr.response?.data || altErr.message);
            }
        }

        // Fallback to direct WhatsApp document message
        console.log("[Rental Agreement WhatsApp] Attempting fallback to direct WhatsApp document send...");
        try {
            await sendWhatsappPdf(
                cleanPhone,
                pdfUrl,
                safeFilename,
                fallbackCaption
            );
            console.log("[Rental Agreement WhatsApp] Direct PDF fallback sent successfully");
            return {
                success: true,
                fallback: true
            };
        } catch (fallbackError) {
            console.error(
                "[Rental Agreement WhatsApp] Direct PDF fallback also failed:",
                fallbackError.response?.data || fallbackError.message || fallbackError
            );
            throw fallbackError;
        }
    }
};

module.exports = {
    sendRentalAgreementWhatsapp
};

