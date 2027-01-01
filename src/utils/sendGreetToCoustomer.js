const { sendEmailFallback } = require("./sendEmailFallback");

const sendGreetToCoustomer = async (phone, name, email = null) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { PHONE_NUMBER_ID, WHATSAPP_TOKEN } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`, ...);
  */

  return await sendEmailFallback({
    to: email,
    subject: `Welcome to MaajaisiCare, ${name || "Valued Family"}!`,
    heading: `Welcome to MaajaisiCare`,
    metaLabel: "Welcome Greeting",
    phone,
    bodyLines: [
      `Hello <strong>${name || "Valued Customer"}</strong>, thank you for reaching out to MaajaisiCare.`,
      "Our care coordinator will contact you shortly. Need urgent help? Call +91 93104 47686.",
    ],
  });
};

module.exports = {
  sendGreetToCoustomer,
};
