const { sendEmailFallback } = require("./sendEmailFallback");

const sendWhatsappMessage = async (phoneNumber, message, name, email = null) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`, ...);
  */

  return await sendEmailFallback({
    to: email,
    subject: `MaajaisiCare Payment Reminder — ${name || "Customer"}`,
    heading: `Hello ${name || "Valued Customer"}`,
    metaLabel: "Payment Reminder",
    phone: phoneNumber,
    bodyLines: [String(message || "This is a friendly payment reminder from MaajaisiCare.")],
  });
};

module.exports = {
  sendWhatsappMessage,
};
