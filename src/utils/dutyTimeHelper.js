const Service = require("../modals/serviceModel");

const IST_TIMEZONE = "Asia/Kolkata";

/**
 * Extracts IST (Asia/Kolkata) calendar & clock components safely (hour 0-23 via h23).
 * @param {Date} date
 */
const getISTDateComponents = (date = new Date()) => {
    const formatter = new Intl.DateTimeFormat("en-US", {
        timeZone: IST_TIMEZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23"
    });
    const parts = formatter.formatToParts(date);
    const lookup = (type) => parseInt(parts.find(p => p.type === type)?.value || "0", 10);

    const year = lookup("year");
    const month = lookup("month");
    const day = lookup("day");
    const hours = lookup("hour") % 24;
    const minutes = lookup("minute");
    const seconds = lookup("second");

    const dateStr = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    return { year, month, day, hours, minutes, seconds, dateStr };
};

/**
 * Returns today's date string in Asia/Kolkata ("YYYY-MM-DD").
 * @param {Date} date
 */
const getISTDateString = (date = new Date()) => {
    return getISTDateComponents(date).dateStr;
};

/**
 * Builds an exact UTC Date corresponding to YYYY-MM-DD HH:MM:00 in IST (+05:30).
 * @param {string} dateStr "YYYY-MM-DD"
 * @param {number} hours 0-23
 * @param {number} minutes 0-59
 */
const buildISTDateTime = (dateStr, hours, minutes) => {
    const hh = String(hours).padStart(2, "0");
    const mm = String(minutes).padStart(2, "0");
    return new Date(`${dateStr}T${hh}:${mm}:00.000+05:30`);
};

/**
 * Formats a Date into a readable IST time string (e.g., "03:00 PM").
 * @param {Date} date
 */
const formatISTTime = (date) => {
    return new Intl.DateTimeFormat("en-IN", {
        timeZone: IST_TIMEZONE,
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
    }).format(date).toUpperCase();
};

/**
 * Extracts scheduled check-in hours & minutes (in IST) from a JobCard.
 * @param {Object} jobCard
 */
const getScheduledCheckInTime = (jobCard) => {
    if (jobCard?.checkInTime && typeof jobCard.checkInTime === "string" && jobCard.checkInTime.includes(":")) {
        const clean = jobCard.checkInTime.trim();
        if (clean.includes("T")) {
            const parsed = new Date(clean);
            if (!isNaN(parsed.getTime())) {
                const ist = getISTDateComponents(parsed);
                return { hours: ist.hours, minutes: ist.minutes };
            }
        }
        const isPM = clean.toLowerCase().includes("pm");
        const isAM = clean.toLowerCase().includes("am");
        const match = clean.match(/(\d+):(\d+)/);
        if (match) {
            let hours = parseInt(match[1], 10);
            const minutes = parseInt(match[2], 10);
            if (isPM && hours < 12) hours += 12;
            if (isAM && hours === 12) hours = 0;
            return { hours: hours % 24, minutes };
        }
    }

    if (jobCard?.checkInTime && jobCard.checkInTime instanceof Date && !isNaN(jobCard.checkInTime.getTime())) {
        const ist = getISTDateComponents(jobCard.checkInTime);
        return { hours: ist.hours, minutes: ist.minutes };
    }

    const slot = jobCard?.patientDetails?.confirmSlot || "";
    const match = slot.match(/(\d+)(?::(\d+))?\s*(AM|PM)?/i);
    if (match) {
        let hours = parseInt(match[1], 10);
        const minutes = match[2] ? parseInt(match[2], 10) : 0;
        const ampm = match[3] ? match[3].toUpperCase() : null;
        if (ampm === "PM" && hours < 12) hours += 12;
        if (ampm === "AM" && hours === 12) hours = 0;
        return { hours: hours % 24, minutes };
    }

    return { hours: 8, minutes: 0 };
};

/**
 * Resolves the target shift date & start DateTime in IST for a JobCard.
 * Optionally checks early-morning next-day shifts for scheduler calls near midnight.
 * Returns null if job's serviceStart is still in the future.
 */
const resolveTargetShiftWindow = (jobCard, now = new Date(), allowCrossMidnightLookahead = false) => {
    const { hours, minutes } = getScheduledCheckInTime(jobCard);
    const todayStr = getISTDateString(now);
    const todayStart = buildISTDateTime(todayStr, hours, minutes);

    let shiftDate = todayStr;
    let scheduledStartTime = todayStart;

    if (allowCrossMidnightLookahead && hours < 2) {
        const diffTodayMins = (todayStart.getTime() - now.getTime()) / 60000;
        if (diffTodayMins < -30) {
            const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
            const tomorrowStr = getISTDateString(tomorrow);
            const tomorrowStart = buildISTDateTime(tomorrowStr, hours, minutes);
            const diffTomorrowMins = (tomorrowStart.getTime() - now.getTime()) / 60000;
            if (diffTomorrowMins >= -30 && diffTomorrowMins <= 65) {
                shiftDate = tomorrowStr;
                scheduledStartTime = tomorrowStart;
            }
        }
    }

    if (jobCard?.serviceStart) {
        const startParsed = new Date(jobCard.serviceStart);
        if (!isNaN(startParsed.getTime())) {
            const serviceStartDateStr = getISTDateString(startParsed);
            if (serviceStartDateStr > shiftDate) {
                return null;
            }
        }
    }

    return {
        shiftDate,
        scheduledStartTime,
        scheduledTimeDisplay: formatISTTime(scheduledStartTime),
        hours,
        minutes
    };
};

/**
 * Fetches ObjectIds of all 12-hour services strictly by DB serviceType field (no character/string matching).
 */
const getTwelveHourServiceIds = async () => {
    return await Service.find({ serviceType: "12 hour" }).distinct("_id");
};

module.exports = {
    IST_TIMEZONE,
    getISTDateComponents,
    getISTDateString,
    buildISTDateTime,
    formatISTTime,
    getScheduledCheckInTime,
    resolveTargetShiftWindow,
    getTwelveHourServiceIds
};
