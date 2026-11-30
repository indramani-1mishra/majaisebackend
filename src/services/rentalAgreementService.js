const RentalOrder = require("../modals/rentalOrder");
const { generateRentalAgreementTemplate } = require("../utils/rentalAgreementTemplate");
const { generatePdf } = require("../utils/pdfGenerator");
const { uploadPdfToS3 } = require("../utils/s3Upload");
const { sendRentalAgreementWhatsapp } = require("../utils/sendRentalAgreementWhatsapp");
const { DEFAULT_ADMIN_PHONE } = require("../config/serverConfig");

/**
 * Generates the Rental Agreement PDF, uploads it to S3 under "agreement/",
 * updates the RentalOrder schema, and dispatches to Client & Admin WhatsApp.
 * 
 * @param {string|ObjectId} orderId - The RentalOrder MongoDB ID
 * @returns {Promise<{success: boolean, agreementPdfUrl: string}>}
 */
const generateAndSendRentalAgreement = async (orderId) => {
    try {
        if (!orderId) {
            throw new Error("Order ID is required to generate rental agreement");
        }

        const order = await RentalOrder.findById(orderId)
            .populate("items.equipmentId", "name gstpercentage hsnnumber rentPricePerMonth finalRentalPricePerMonth")
            .lean();
        if (!order) {
            throw new Error(`Rental order not found with ID: ${orderId}`);
        }

        // 1. Render HTML Agreement from template
        const html = generateRentalAgreementTemplate(order);

        // 2. Generate PDF Buffer via Puppeteer
        const pdfBuffer = await generatePdf(html);

        // 3. Upload to S3 in the "agreement" folder
        const fileName = `Agreement_${order.rentalOrderNumber || order._id}.pdf`;
        const agreementUrl = await uploadPdfToS3(pdfBuffer, fileName, "agreement");
        console.log(`[Rental Agreement] PDF uploaded to S3: ${agreementUrl}`);

        // 4. Save agreement PDF URL into RentalOrder schema
        await RentalOrder.findByIdAndUpdate(order._id, {
            $set: { agreementPdf: agreementUrl }
        });

        const clientPhone = order.clientdetails?.phone;
        const clientName = order.clientdetails?.name || "Customer";

        // 5. Send PDF to Client WhatsApp
        if (clientPhone) {
            try {
                await sendRentalAgreementWhatsapp(
                    clientPhone,
                    agreementUrl,
                    fileName,
                    clientName,
                    order.rentalOrderNumber
                );
                console.log(`[Rental Agreement] Sent to client WhatsApp (${clientPhone}) successfully`);
            } catch (clientErr) {
                console.error(`[Rental Agreement] Failed to send to client WhatsApp (${clientPhone}):`, clientErr.message);
            }
        }

        // 6. Send PDF to Admin WhatsApp (using DEFAULT_ADMIN_PHONE from env)
        if (DEFAULT_ADMIN_PHONE) {
            try {
                await sendRentalAgreementWhatsapp(
                    DEFAULT_ADMIN_PHONE,
                    agreementUrl,
                    fileName,
                    "Admin",
                    order.rentalOrderNumber
                );
                console.log(`[Rental Agreement] Sent to Admin WhatsApp (${DEFAULT_ADMIN_PHONE}) successfully`);
            } catch (adminErr) {
                console.error(`[Rental Agreement] Failed to send to Admin WhatsApp (${DEFAULT_ADMIN_PHONE}):`, adminErr.message);
            }
        } else {
            console.warn("[Rental Agreement] DEFAULT_ADMIN_PHONE not set in serverConfig. Skipping Admin WhatsApp dispatch.");
        }

        return {
            success: true,
            agreementPdfUrl: agreementUrl
        };
    } catch (error) {
        console.error("[Rental Agreement] Error in generateAndSendRentalAgreement:", error.message);
        throw error;
    }
};


module.exports = {
    generateAndSendRentalAgreement
};

