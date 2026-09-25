const sendCallScheduledWhatsapp = require("./sendCallScheduledWhatsapp");

/**
 * Formats schedule time and triggers the Call Scheduled WhatsApp notification.
 * @param {Object} lead - Updated lead or existing lead object (populated with assignedHr if available)
 * @param {Date|string} scheduleTime - Date / time of scheduled call
 */
const triggerScheduleCallNotification = async (lead, scheduleTime) => {
    try {
        if (!lead || !scheduleTime) return null;

        const targetPhone = lead.phone;
        const targetName = lead.name || "Partner";
        const hrContact = lead.assignedHr?.phone || "our helpline";
        const hrName = lead.assignedHr?.name || "HR Team";

        const formattedTime = new Date(scheduleTime).toLocaleString("en-IN", {
            timeZone: "Asia/Kolkata",
            dateStyle: "medium",
            timeStyle: "short",
        });

        console.log(
            `[WhatsApp] Triggering Scheduled Call notification for ${targetName} (${targetPhone}) at ${formattedTime} with ${hrName} (${hrContact})`
        );

        if (targetPhone) {
            return await sendCallScheduledWhatsapp(targetPhone, targetName, formattedTime, hrName, hrContact);
        }
    } catch (error) {
        console.error("[WhatsApp] Error in triggerScheduleCallNotification:", error.message);
    }
};

module.exports = triggerScheduleCallNotification;
