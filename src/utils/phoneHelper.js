/**
 * Normalizes a phone input by stripping non-digits and taking the last 10 digits.
 */
const normalizePhoneLast10 = (phone) => {
    if (!phone) return "";
    const digits = String(phone).replace(/\D/g, "");
    return digits.length >= 10 ? digits.slice(-10) : digits;
};

/**
 * Returns candidate phone representations (10-digit, +91, 91) to match legacy and normalized DB rows.
 */
const getPhoneLookupCandidates = (phone) => {
    const clean = normalizePhoneLast10(phone);
    if (clean.length === 10) {
        return [clean, `+91${clean}`, `91${clean}`];
    }
    const raw = String(phone || "").trim();
    return raw ? [raw] : [];
};

module.exports = {
    normalizePhoneLast10,
    getPhoneLookupCandidates,
};
