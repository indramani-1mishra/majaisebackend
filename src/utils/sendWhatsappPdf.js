const { sendEmailFallback } = require("./sendEmailFallback");

const sendWhatsappPdf = async (phoneNumber, pdfUrl, filename = "job_card.pdf", caption = "", email = null) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, { type: "document", document: { link: pdfUrl, filename, caption } }, ...);
  */

  return await sendEmailFallback({
    to: email,
    subject: `MaajaisiCare Document — ${filename}`,
    heading: "Your Document Is Ready",
    metaLabel: "Document Delivery",
    phone: phoneNumber,
    bodyLines: [caption || "Please find your MaajaisiCare PDF document attached or available via the link below."],
    attachmentUrl: pdfUrl,
    attachmentFilename: filename,
    linkUrl: pdfUrl,
    linkLabel: "View / Download PDF",
  });
};

const sendJobPostNotification = async (phoneNumber, data = {}, email = null) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, payload, ...);
  */

  const { caption, workername, imageurl } = data || {};
  return await sendEmailFallback({
    to: email,
    subject: `MaajaisiCare New Job Alert — ${workername || "Staff"}`,
    heading: `Hello ${workername || "Care Partner"}`,
    metaLabel: "Job Notification",
    phone: phoneNumber,
    bodyLines: [caption || "A new care job opportunity is available on MaajaisiCare."],
    linkUrl: imageurl || "",
    linkLabel: "View Job Poster",
  });
};

module.exports = {
  sendWhatsappPdf,
  sendJobPostNotification,
};
