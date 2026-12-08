export interface RentalDurationInput {
    durationType?: string;
    durationCount?: number;
    daurationType?: string;
    daurationCount?: number;
}

export function calculateEndDate(rentStartDate: Date | string, duration: RentalDurationInput = {}): Date {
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
