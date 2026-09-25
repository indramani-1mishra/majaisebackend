/**
 * Validates a scheduled call date and time against business rules:
 * 1. Must be a valid date/time.
 * 2. Converted to Indian Standard Time (IST, UTC+05:30).
 * 3. Day cannot be Sunday (0).
 * 4. Time must be between 09:00 AM (09:00) and 05:20 PM (17:20) IST.
 * 5. Cannot be in the past (with a 2-minute grace period).
 *
 * @param {Date|string|number} scheduleTime - The date and time to validate
 * @returns {Date} - Validated Date object
 * @throws {Error} - If any validation rule fails
 */
const validateScheduleTime = (scheduleTime) => {
    if (!scheduleTime) {
        throw new Error("Schedule time is required");
    }

    const dateObj = new Date(scheduleTime);
    if (isNaN(dateObj.getTime())) {
        throw new Error("Invalid date and time format for scheduled call");
    }

    // Check if in the past (allow 2-minute grace period for server latency)
    const now = new Date(Date.now() - 2 * 60 * 1000);
    if (dateObj < now) {
        throw new Error("Scheduled call time cannot be in the past");
    }

    // Format parts in Asia/Kolkata timezone
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Kolkata",
        weekday: "short",
        hour: "numeric",
        minute: "numeric",
        hour12: false,
    });

    const parts = formatter.formatToParts(dateObj);
    const partMap = {};
    for (const part of parts) {
        partMap[part.type] = part.value;
    }

    const weekday = partMap.weekday; // "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"
    if (weekday === "Sun") {
        throw new Error("Scheduled call cannot be on a Sunday. Working hours are Monday to Saturday.");
    }

    const hour = parseInt(partMap.hour, 10);
    const minute = parseInt(partMap.minute, 10);
    const totalMinutes = hour * 60 + minute;

    const startMinutes = 9 * 60; // 09:00 AM -> 540
    const endMinutes = 17 * 60 + 20; // 05:20 PM -> 1040

    if (totalMinutes < startMinutes || totalMinutes > endMinutes) {
        throw new Error(
            `Scheduled call time must be between 9:00 AM and 5:20 PM IST (Selected IST: ${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")})`
        );
    }

    return dateObj;
};

module.exports = validateScheduleTime;
