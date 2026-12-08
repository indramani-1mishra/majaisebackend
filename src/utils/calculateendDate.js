/**
 * Calculates the rental end date from a start date and duration object.
 * Handles calendar-month clamping (e.g., Jan 31 + 1 month -> Feb 28/29)
 * and supports both normalized (`durationType`, `durationCount`) and legacy typo keys.
 */
function calculateEndDate(rentStartDate, duration = {}) {
    const start = new Date(rentStartDate || Date.now());
    if (Number.isNaN(start.getTime())) {
        throw new Error("Invalid start date provided for end-date calculation");
    }

    const rawType = duration.durationType ?? duration.daurationType ?? "month";
    const durationType = String(rawType).toLowerCase() === "day" ? "day" : "month";

    const rawCount = duration.durationCount ?? duration.daurationCount ?? 1;
    const durationCount = Math.max(1, Number(rawCount) || 1);

    const end = new Date(start.getTime());
    if (durationType === "month") {
        const originalDay = end.getDate();
        end.setDate(1);
        end.setMonth(end.getMonth() + durationCount);
        const daysInTargetMonth = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
        end.setDate(Math.min(originalDay, daysInTargetMonth));
    } else {
        end.setDate(end.getDate() + durationCount);
    }

    return end;
}

module.exports = {
    calculateEndDate
};
