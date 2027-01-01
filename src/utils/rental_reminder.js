const { sendEmailFallback } = require("./sendEmailFallback");

const sendRentalReminder = async (phone, nameOrStatus, statusOrName, email = null) => {
  if (!phone && !email) {
    console.warn("[Rental Reminder] Cannot send reminder: phone/email missing.");
    return;
  }

  // Support both signatures: (phone, name, status) and (phone, status, name)
  let customerName = "Customer";
  let reminderStatus = "expired";

  if (nameOrStatus === "expired" || nameOrStatus === "pending payment") {
    reminderStatus = nameOrStatus;
    customerName = statusOrName || "Customer";
  } else {
    customerName = nameOrStatus || "Customer";
    reminderStatus = statusOrName || "expired";
  }

  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { WHATSAPP_TOKEN, PHONE_NUMBER_ID } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v21.0/${PHONE_NUMBER_ID}/messages`, payload, ...);
  */

  return await sendEmailFallback({
    to: email,
    subject: `MaajaisiCare Rental Reminder — ${reminderStatus}`,
    heading: `Hello ${customerName}`,
    metaLabel: "Rental Reminder",
    phone,
    bodyLines: [
      `This is a reminder from <strong>MaajaisiCare</strong> regarding your medical equipment rental.`,
      `<strong>Status:</strong> ${reminderStatus}`,
      "Please contact +91 93104 47686 if you need assistance or renewal support.",
    ],
  });
};

module.exports = sendRentalReminder;
