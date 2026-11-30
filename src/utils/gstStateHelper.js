const { GST_STATE_NAMES, resolveCompanyGstBranch } = require("../config/gstBranches");

const round2 = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

/**
 * Specific 3-digit PIN prefix rules evaluated before general state ranges
 * so boundary/shared postal prefixes map accurately (e.g. UP vs Uttarakhand).
 */
const PIN_PREFIX_RANGES = [
    // Union Territories & Special Enclaves (specific 3-digit prefixes first)
    { min: 110, max: 110, stateCode: "07" }, // Delhi
    { min: 160, max: 160, stateCode: "04" }, // Chandigarh
    { min: 194, max: 194, stateCode: "38" }, // Ladakh
    { min: 403, max: 403, stateCode: "30" }, // Goa
    { min: 605, max: 605, stateCode: "34" }, // Puducherry
    { min: 682, max: 682, stateCode: "31" }, // Lakshadweep
    { min: 744, max: 744, stateCode: "35" }, // Andaman & Nicobar Islands
    { min: 737, max: 737, stateCode: "11" }, // Sikkim

    // North India
    { min: 121, max: 136, stateCode: "06" }, // Haryana (Gurugram, Faridabad, etc.)
    { min: 140, max: 159, stateCode: "03" }, // Punjab
    { min: 171, max: 177, stateCode: "02" }, // Himachal Pradesh
    { min: 180, max: 193, stateCode: "01" }, // Jammu & Kashmir

    // Uttarakhand vs Uttar Pradesh (24x / 26x split cleanly)
    { min: 246, max: 246, stateCode: "05" }, // Uttarakhand (Pauri / Chamoli / Rudraprayag)
    { min: 248, max: 249, stateCode: "05" }, // Uttarakhand (Dehradun / Haridwar / Rishikesh)
    { min: 263, max: 263, stateCode: "05" }, // Uttarakhand (Nainital / Almora / Haldwani)
    { min: 200, max: 245, stateCode: "09" }, // Uttar Pradesh (Noida, Greater Noida, Ghaziabad, Agra, Kanpur, Lucknow, Moradabad...)
    { min: 247, max: 247, stateCode: "09" }, // Uttar Pradesh (Saharanpur / Muzaffarnagar / Shamli)
    { min: 250, max: 262, stateCode: "09" }, // Uttar Pradesh (Meerut, Bareilly, Pilibhit, Shahjahanpur...)
    { min: 271, max: 285, stateCode: "09" }, // Uttar Pradesh (Gorakhpur, Varanasi, Prayagraj, Ayodhya, Jhansi...)

    // West & Central India
    { min: 301, max: 345, stateCode: "08" }, // Rajasthan
    { min: 360, max: 396, stateCode: "24" }, // Gujarat
    { min: 400, max: 445, stateCode: "27" }, // Maharashtra
    { min: 450, max: 488, stateCode: "23" }, // Madhya Pradesh
    { min: 490, max: 497, stateCode: "22" }, // Chhattisgarh

    // South India
    { min: 500, max: 509, stateCode: "36" }, // Telangana
    { min: 515, max: 535, stateCode: "37" }, // Andhra Pradesh
    { min: 560, max: 591, stateCode: "29" }, // Karnataka
    { min: 600, max: 643, stateCode: "33" }, // Tamil Nadu
    { min: 670, max: 695, stateCode: "32" }, // Kerala

    // East & North-East India
    { min: 700, max: 743, stateCode: "19" }, // West Bengal
    { min: 751, max: 770, stateCode: "21" }, // Odisha
    { min: 781, max: 788, stateCode: "18" }, // Assam
    { min: 790, max: 792, stateCode: "12" }, // Arunachal Pradesh
    { min: 793, max: 794, stateCode: "17" }, // Meghalaya
    { min: 795, max: 795, stateCode: "14" }, // Manipur
    { min: 796, max: 796, stateCode: "15" }, // Mizoram
    { min: 797, max: 798, stateCode: "13" }, // Nagaland
    { min: 799, max: 799, stateCode: "16" }, // Tripura
    { min: 800, max: 813, stateCode: "10" }, // Bihar (Patna, Gaya, Bhagalpur...)
    { min: 814, max: 835, stateCode: "20" }, // Jharkhand (Ranchi, Jamshedpur, Dhanbad...)
    { min: 841, max: 855, stateCode: "10" }, // Bihar (Muzaffarpur, Darbhanga, Purnia...)
];

const STATE_NAME_ALIASES = new Map([
    ["delhi", "07"],
    ["new delhi", "07"],
    ["up", "09"],
    ["uttar pradesh", "09"],
    ["noida", "09"],
    ["greater noida", "09"],
    ["ghaziabad", "09"],
    ["lucknow", "09"],
    ["gorakhpur", "09"],
    ["kanpur", "09"],
    ["varanasi", "09"],
    ["haryana", "06"],
    ["gurugram", "06"],
    ["gurgaon", "06"],
    ["faridabad", "06"],
    ["uttarakhand", "05"],
    ["dehradun", "05"],
    ["rajasthan", "08"],
    ["bihar", "10"],
    ["jharkhand", "20"],
    ["madhya pradesh", "23"],
    ["gujarat", "24"],
    ["maharashtra", "27"],
    ["karnataka", "29"],
    ["kerala", "32"],
    ["tamil nadu", "33"],
    ["telangana", "36"],
    ["andhra pradesh", "37"],
    ["west bengal", "19"],
    ["odisha", "21"],
    ["punjab", "03"],
    ["chandigarh", "04"],
]);

/**
 * Extract state code & name from a 2-digit GSTIN prefix.
 */
function getStateFromGstin(gstin) {
    const normalized = String(gstin || "").trim().toUpperCase();
    if (normalized.length < 2) return null;
    const stateCode = normalized.slice(0, 2);
    if (!GST_STATE_NAMES[stateCode]) return null;
    return {
        stateCode,
        stateName: GST_STATE_NAMES[stateCode],
    };
}

/**
 * Resolve Indian State Code & Name from a 6-digit PIN code (or optional state/city hints).
 */
function getStateFromPincode(pincode, { stateHint, cityHint } = {}) {
    const cleanPin = String(pincode || "").replace(/\D/g, "");
    if (cleanPin.length >= 3) {
        const prefix3 = Number(cleanPin.slice(0, 3));
        for (const range of PIN_PREFIX_RANGES) {
            if (prefix3 >= range.min && prefix3 <= range.max) {
                return {
                    stateCode: range.stateCode,
                    stateName: GST_STATE_NAMES[range.stateCode] || "",
                    source: "pincode",
                };
            }
        }
    }

    for (const candidate of [stateHint, cityHint]) {
        if (!candidate) continue;
        const normalized = String(candidate).trim().toLowerCase();
        const code = STATE_NAME_ALIASES.get(normalized);
        if (code) {
            return {
                stateCode: code,
                stateName: GST_STATE_NAMES[code] || "",
                source: "hint",
            };
        }
    }

    return null;
}

/**
 * Resolve full GST context (CGST+SGST vs IGST) by comparing delivery pincode state
 * against the active company GST branch state.
 */
function resolveOrderGstContext({
    deliveryPincode,
    deliveryState,
    deliveryCity,
    branchCode,
    companyGstin,
    isSameStateOverride,
} = {}) {
    const branch = resolveCompanyGstBranch({ branchCode, companyGstin });
    const customerState = getStateFromPincode(deliveryPincode, {
        stateHint: deliveryState,
        cityHint: deliveryCity,
    });

    const hasExplicitOverride =
        typeof isSameStateOverride === "boolean" ||
        isSameStateOverride === "true" ||
        isSameStateOverride === "false";

    let isSameState;
    if (hasExplicitOverride) {
        isSameState = isSameStateOverride === true || isSameStateOverride === "true";
    } else if (customerState?.stateCode) {
        isSameState = customerState.stateCode === branch.stateCode;
    } else {
        // Safe fallback when pincode cannot be mapped to a state
        isSameState = true;
    }

    const gstType = isSameState ? "CGST_SGST" : "IGST";

    return {
        isSameState,
        gstType,
        companyGstin: branch.gstin,
        companyStateCode: branch.stateCode,
        companyStateName: branch.stateName,
        placeOfSupplyState: customerState?.stateName || (isSameState ? branch.stateName : ""),
        placeOfSupplyStateCode: customerState?.stateCode || (isSameState ? branch.stateCode : ""),
    };
}

/**
 * Split a GST percentage and GST amount into CGST + SGST (when same state) or IGST.
 * Uses complementary rounding for SGST so CGST + SGST === totalGstAmount to exact paisa.
 */
function splitGstAmount(totalGstAmount, gstPercentage, isSameState) {
    const pct = Number(gstPercentage || 0);
    const amt = round2(totalGstAmount || 0);

    if (isSameState) {
        const halfPct = round2(pct / 2);
        const secondHalfPct = round2(pct - halfPct);
        const cgstAmount = round2(amt / 2);
        const sgstAmount = round2(amt - cgstAmount);
        return {
            cgstPercentage: halfPct,
            sgstPercentage: secondHalfPct,
            igstPercentage: 0,
            cgstAmount,
            sgstAmount,
            igstAmount: 0,
        };
    }

    return {
        cgstPercentage: 0,
        sgstPercentage: 0,
        igstPercentage: pct,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: amt,
    };
}

module.exports = {
    getStateFromGstin,
    getStateFromPincode,
    resolveOrderGstContext,
    splitGstAmount,
};
