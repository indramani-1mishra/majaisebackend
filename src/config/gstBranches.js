const GST_STATE_NAMES = {
    "01": "Jammu & Kashmir",
    "02": "Himachal Pradesh",
    "03": "Punjab",
    "04": "Chandigarh",
    "05": "Uttarakhand",
    "06": "Haryana",
    "07": "Delhi",
    "08": "Rajasthan",
    "09": "Uttar Pradesh",
    "10": "Bihar",
    "11": "Sikkim",
    "12": "Arunachal Pradesh",
    "13": "Nagaland",
    "14": "Manipur",
    "15": "Mizoram",
    "16": "Tripura",
    "17": "Meghalaya",
    "18": "Assam",
    "19": "West Bengal",
    "20": "Jharkhand",
    "21": "Odisha",
    "22": "Chhattisgarh",
    "23": "Madhya Pradesh",
    "24": "Gujarat",
    "26": "Dadra & Nagar Haveli and Daman & Diu",
    "27": "Maharashtra",
    "29": "Karnataka",
    "30": "Goa",
    "31": "Lakshadweep",
    "32": "Kerala",
    "33": "Tamil Nadu",
    "34": "Puducherry",
    "35": "Andaman & Nicobar Islands",
    "36": "Telangana",
    "37": "Andhra Pradesh",
    "38": "Ladakh",
};

const DEFAULT_COMPANY_GSTIN = (process.env.COMPANY_GSTIN || "09ABTCS3294F1ZP").trim().toUpperCase();
const DEFAULT_BRANCH_CODE = (process.env.COMPANY_BRANCH_CODE || "NOIDA_UP").trim().toUpperCase();

const GST_BRANCHES = {
    NOIDA_UP: {
        branchCode: "NOIDA_UP",
        branchName: "Greater Noida West (UP)",
        gstin: DEFAULT_COMPANY_GSTIN,
        stateCode: DEFAULT_COMPANY_GSTIN.slice(0, 2),
        stateName: GST_STATE_NAMES[DEFAULT_COMPANY_GSTIN.slice(0, 2)] || "Uttar Pradesh",
        address: "A-1609 Tower 4, NX One, Greater Noida West, UP 201318",
    },
};

/**
 * Resolve active company GST branch details from branchCode or explicit GSTIN.
 */
function resolveCompanyGstBranch({ branchCode, companyGstin } = {}) {
    const normalizedCode = branchCode ? String(branchCode).trim().toUpperCase() : DEFAULT_BRANCH_CODE;
    const baseBranch = GST_BRANCHES[normalizedCode] || GST_BRANCHES.NOIDA_UP;

    const cleanGstin = companyGstin ? String(companyGstin).trim().toUpperCase() : baseBranch.gstin;
    const stateCode = cleanGstin.length >= 2 ? cleanGstin.slice(0, 2) : baseBranch.stateCode;

    return {
        branchCode: baseBranch.branchCode,
        branchName: baseBranch.branchName,
        gstin: cleanGstin,
        stateCode,
        stateName: GST_STATE_NAMES[stateCode] || baseBranch.stateName,
        address: baseBranch.address,
    };
}

module.exports = {
    GST_STATE_NAMES,
    DEFAULT_COMPANY_GSTIN,
    DEFAULT_BRANCH_CODE,
    GST_BRANCHES,
    resolveCompanyGstBranch,
};
