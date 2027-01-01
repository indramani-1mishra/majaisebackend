const { sendEmailFallback } = require("./sendEmailFallback");

const sendInvoiceOnWhatsapp = async (
  phone,
  url,
  filename,
  recipientName,
  service,
  templatename = "purchase_receipt_1",
  email = null
) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { PHONE_NUMBER_ID, WHATSAPP_TOKEN } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`, payload, ...);
  */

  return await sendEmailFallback({
    to: email,
    subject: `MaajaisiCare Invoice — ${service || "Healthcare Service"}`,
    heading: `Thank you, ${recipientName || "Customer"}!`,
    metaLabel: "Invoice / Receipt",
    phone,
    bodyLines: [
      `Please find your MaajaisiCare invoice for <strong>${service || "Healthcare Service"}</strong> attached below.`,
    ],
    attachmentUrl: url,
    attachmentFilename: filename || "invoice.pdf",
    linkUrl: url,
    linkLabel: "Download Invoice PDF",
  });
};

module.exports = {
  sendInvoiceOnWhatsapp,
};
