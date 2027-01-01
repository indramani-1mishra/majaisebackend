const { sendEmailFallback } = require("./sendEmailFallback");

const sendJobCompleteMessage = async (clientNumber, clientName, reason, email = null) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { PHONE_NUMBER_ID, WHATSAPP_TOKEN } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, body, ...);
  */

  const cleanClientName = clientName && clientName.toString().trim() ? clientName.toString().trim() : "Client";
  const cleanReason = reason && reason.toString().trim() ? reason.toString().trim() : "Job Completed";

  return await sendEmailFallback({
    to: email,
    subject: `MaajaisiCare Service Update — ${cleanReason}`,
    heading: `Hello ${cleanClientName}`,
    metaLabel: "Service Completed",
    phone: clientNumber,
    bodyLines: [
      `Your care service has been marked as completed (<strong>${cleanReason}</strong>).`,
      "Thank you for trusting MaajaisiCare. Reach us anytime at +91 93104 47686.",
    ],
  });
};

module.exports = sendJobCompleteMessage;
