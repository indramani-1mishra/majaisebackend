const SHOW_ROLE_PERMISSIONS = {
    hr: [
        "NOT_RELEVANT",
        "SCHEDULED"
    ],

    staff: [

        "APPLIED",
        "call_attempt",
        "stafflabel",
        "READY_TO_WORK",
        "verified",
        "SCHEDULED"
    ],

    jrstaff: [
        "jrLabel",
        "call_attempt",
        "SCHEDULED",
        "NOT_RELEVANT"
    ]
};


const typeOfAdmin = [
    "admin", "hr", "staff", "jrstaff"
]

const workerLeadControlByRole = {
    hr: "assignedHr",
    staff: "assignedStaff",
    jrstaff: "assignedJrStaff"
}

const workerLeaControlDate = {
    staff: "assignedStaffAt",
    hr: "assignedHrAt",
    jrstaff: "assignedJrStaffAt"
}

const UPDATE_ROLE_PERMISSIONS = {
    hr: [
        "verified",
        "NOT_RELEVANT",
        "SCHEDULED",
        "stafflabel",
    ],

    staff: [
        "call_attempt",
        "NOT_RELEVANT",
        "SCHEDULED",
        "jrLabel",
        "READY_TO_WORK",
        "verified",
    ],

    jrstaff: [
        "call_attempt",
        "SCHEDULED",
        "NOT_RELEVANT",
        "stafflabel",
    ]
};


const SHOW_LEAD_ROLE_PERMISSIONS = {
    hr: [
        "verified",
        "NOT_RELEVANT",
        "SCHEDULED",
        "stafflabel",
        "READY_TO_WORK",
    ],

    staff: [
        "call_attempt",
        "NOT_RELEVANT",
        "SCHEDULED",
        "jrLabel",
        "READY_TO_WORK",
        "verified",
    ],

    jrstaff: [
        "call_attempt",
        "SCHEDULED",
        "NOT_RELEVANT",
        "stafflabel",
    ]
};
module.exports = {
    SHOW_ROLE_PERMISSIONS,
    typeOfAdmin,
    workerLeadControlByRole,
    UPDATE_ROLE_PERMISSIONS,
    workerLeaControlDate,
    SHOW_LEAD_ROLE_PERMISSIONS
};