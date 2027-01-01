const { sendEmailFallback } = require("./sendEmailFallback");

const sendWhatsappTemplatePdf = async (
  phoneNumber,
  pdfUrl,
  filename,
  recipientName,
  languageCode = "en",
  templateName = "contract_message",
  bodyText,
  email = null
) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, templatePayload, ...);
  */

  const text = bodyText || `Dear ${recipientName || "Customer"}, please find your attached MaajaisiCare PDF document.`;
  return await sendEmailFallback({
    to: email,
    subject: `MaajaisiCare Document — ${filename || templateName}`,
    heading: `Hello ${recipientName || "Valued Customer"}`,
    metaLabel: templateName.replace(/_/g, " "),
    phone: phoneNumber,
    bodyLines: [text],
    attachmentUrl: pdfUrl,
    attachmentFilename: filename || "document.pdf",
    linkUrl: pdfUrl,
    linkLabel: "View / Download PDF",
  });
};

module.exports = {
  sendWhatsappTemplatePdf,
};
