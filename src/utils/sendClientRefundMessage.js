const { sendEmailFallback } = require("./sendEmailFallback");

const sendClientRefundmessage = async (phonenumber, name, amount, reason, email = null) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, ...);
  */

  return await sendEmailFallback({
    to: email,
    subject: `MaajaisiCare Refund Update — ₹${amount}`,
    heading: `Hello ${name || "Valued Client"}`,
    metaLabel: "Refund Notification",
    phone: phonenumber,
    bodyLines: [
      `Your refund of <strong>₹${amount}</strong> has been processed/updated by MaajaisiCare.`,
      `<strong>Reason:</strong> ${reason || "Service refund"}`,
    ],
  });
};

module.exports = {
  sendClientRefundmessage,
};
