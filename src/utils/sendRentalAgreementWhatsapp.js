const { sendEmailFallback } = require("./sendEmailFallback");

const sendRentalAgreementWhatsapp = async (
  phone,
  pdfUrl,
  filename,
  recipientName,
  rentalOrderNumber,
  languageCode = "en",
  email = null
) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, payload, ...);
  */

  const safeName = String(recipientName || "Customer").replace(/\n|\t/g, " ").trim();
  const safeOrderNumber = String(rentalOrderNumber || "Order").replace(/\n|\t/g, " ").trim();
  const safeFilename = filename || `Agreement_${safeOrderNumber}.pdf`;

  return await sendEmailFallback({
    to: email,
    subject: `MaajaisiCare Rental Agreement — Order #${safeOrderNumber}`,
    heading: `Hello ${safeName}`,
    metaLabel: "Rental Agreement",
    phone,
    bodyLines: [
      `Thank you for choosing <strong>MaajaisiCare</strong>.`,
      `Please find attached your official Medical Equipment Rental Agreement for Order <strong>#${safeOrderNumber}</strong>.`,
    ],
    attachmentUrl: pdfUrl,
    attachmentFilename: safeFilename,
    linkUrl: pdfUrl,
    linkLabel: "Download Agreement PDF",
  });
};

module.exports = {
  sendRentalAgreementWhatsapp,
};
