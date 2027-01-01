const { sendEmailFallback } = require("./sendEmailFallback");

const sendOtpThroughWhatsapp = async (phone, otp, email = null) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = require("../config/serverConfig");
  let cleanPhone = phone.toString().replace(/\D/g, "");
  if (cleanPhone.length === 10) cleanPhone = `91${cleanPhone}`;
  const url = `https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`;
  ...
  */

  return await sendEmailFallback({
    to: email,
    subject: "MaajaisiCare — Your Verification OTP",
    heading: "Your One-Time Password (OTP)",
    metaLabel: "OTP Verification",
    phone,
    otp,
    bodyLines: [
      "Use the OTP below to verify your MaajaisiCare account.",
      "Do not share this code with anyone. It expires shortly.",
    ],
  });
};

module.exports = sendOtpThroughWhatsapp;
