const { sendEmailFallback } = require("./sendEmailFallback");

const sendPdfonwhatsapp = async (
  phone,
  pdfurl,
  name,
  servicename,
  filename = "job_assignment.pdf",
  templatename,
  email = null
) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { PHONE_NUMBER_ID, WHATSAPP_TOKEN } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`, payload, ...);
  */

  const safeName = String(name || "User").replace(/\n|\t/g, " ").trim();
  const safeServiceName = String(servicename || "Service").replace(/\n|\t/g, " ").trim();

  return await sendEmailFallback({
    to: email,
    subject: `MaajaisiCare Job Assignment — ${safeServiceName}`,
    heading: `Hello ${safeName}`,
    metaLabel: templatename || "Job Assignment",
    phone,
    bodyLines: [
      `Your job assignment document for <strong>${safeServiceName}</strong> is ready.`,
      "Please review the attached PDF for full details.",
    ],
    attachmentUrl: pdfurl,
    attachmentFilename: filename,
    linkUrl: pdfurl,
    linkLabel: "View Job Assignment PDF",
  });
};

module.exports = {
  sendPdfonwhatsapp,
};
