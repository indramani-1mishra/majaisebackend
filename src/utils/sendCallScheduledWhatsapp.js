const { sendEmailFallback } = require("./sendEmailFallback");

const sendCallScheduledWhatsapp = async (
  phone,
  workerName,
  scheduleTimeFormatted,
  hrName,
  hrContact,
  templateName = "worker_callback_scheduled",
  email = null
) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { PHONE_NUMBER_ID, WHATSAPP_TOKEN } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, payload, ...);
  */

  const name = workerName || "Applicant";
  const hr = hrName || "HR Team";
  const contact = hrContact || "+91 93104 47686";

  return await sendEmailFallback({
    to: email,
    subject: `MaajaisiCare Interview Call Scheduled — ${scheduleTimeFormatted}`,
    heading: `Hello ${name}`,
    metaLabel: "Call Scheduled",
    phone,
    bodyLines: [
      `Your interview/callback with MaajaisiCare has been scheduled for <strong>${scheduleTimeFormatted}</strong>.`,
      `<strong>Assigned Coordinator:</strong> ${hr} (${contact})`,
    ],
  });
};

module.exports = sendCallScheduledWhatsapp;
