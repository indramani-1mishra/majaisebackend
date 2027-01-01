const { sendEmailFallback } = require("./sendEmailFallback");

const sendWorkerAppLinkWhatsapp = async (
  phone,
  workerName = "Partner",
  appLink = process.env.PARTNER_APP_LINK || "",
  templateName = "worker_ready_to_work",
  email = null
) => {
  // [WHATSAPP DISABLED - using email for now]
  /*
  const axios = require("axios");
  const { PHONE_NUMBER_ID, WHATSAPP_TOKEN } = require("../config/serverConfig");
  await axios.post(`https://graph.facebook.com/v18.0/${PHONE_NUMBER_ID}/messages`, templatePayload, ...);
  */

  const name = workerName || "Partner";
  const res = await sendEmailFallback({
    to: email,
    subject: `Welcome to MaajaisiCare Care Team — ${name}`,
    heading: `Congratulations, ${name}!`,
    metaLabel: "Partner Onboarding",
    phone,
    bodyLines: [
      "Your application has been reviewed and you are selected to join the <strong>MaajaisiCare</strong> care team.",
      appLink
        ? "Use the button below to download the partner app and start receiving shifts."
        : "Our HR coordinator will reach out shortly with onboarding details and your first shift.",
    ],
    linkUrl: appLink || "",
    linkLabel: "Download Partner App",
  });

  return {
    sent: Boolean(res?.success),
    mode: "email",
    messageId: res?.messageId || null,
    data: res,
  };
};

module.exports = { sendWorkerAppLinkWhatsapp };
