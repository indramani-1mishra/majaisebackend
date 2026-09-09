const Joi = require("joi");

// 🔥 CREATE WORKER VALIDATION
const createWorkerSchema = Joi.object({
    name: Joi.string().trim().min(2).max(50).required(),

    email: Joi.string()
        .email()
        .lowercase()
        .allow("")
        .optional(),

    adminId: Joi.string().optional(),

    phone: Joi.string()
        .pattern(/^[0-9]{10}$/)
        .required(),

    dob: Joi.date().iso().allow(null, "").optional(),
    height: Joi.number().min(0).optional(),
    weight: Joi.number().min(0).optional(),
    hightcapitity: Joi.number().valid(150, 160, 170, 180, 190, 200).optional(),
    weightcapacity: Joi.number().valid(60, 70, 80, 90, 100, 110, 120).optional(),

    gender: Joi.string()
        .valid("male", "female", "other")
        .optional(),

    city: Joi.string().allow("").optional(),
    address: Joi.string().allow("").optional(),
    pincode: Joi.string().allow("").optional(),
    landmark: Joi.string().allow("").optional(),
    state: Joi.string().allow("").optional(),
    prefer_city: Joi.array().items(Joi.string()).min(1).required(),
    Religion: Joi.string().allow("").optional(),

    services: Joi.array().items(Joi.string()).optional(),
    documents: Joi.array().items(
        Joi.alternatives().try(
            Joi.string(),
            Joi.object({
                url: Joi.string().required(),
                name: Joi.string().required()
            }).unknown(true)
        )
    ).optional(),
    documentNames: Joi.alternatives().try(
        Joi.array().items(Joi.string()),
        Joi.string()
    ).optional(),
    photo: Joi.string().optional(),
    workerId: Joi.string().optional(),

    // 💳 Bank Details
    bankName: Joi.string().allow("").optional(),
    accountNumber: Joi.string().allow("").optional(),
    ifscCode: Joi.string().allow("").optional(),
    accountHolderName: Joi.string().allow("").optional(),
    upiId: Joi.string().allow("").optional(),
    scanner: Joi.string().allow("").optional(),

    // Onboarding Upgrades
    alternativeNumber: Joi.string().allow("").optional(),
    experience: Joi.number().min(0).optional(),
    skills: Joi.array().items(Joi.string()).optional(),
    applyingFor: Joi.string().valid("GDA", "GDA BASIC", "GDA ADVANCE", "NURSE", "OTHERS").optional(),

    // 🎯 Tracking Status
    test: Joi.boolean().optional(),
    testMark: Joi.number().optional(),
    testResult: Joi.string().valid("pass", "fail", "").optional(),
    vcallVerification: Joi.boolean().optional(),
    documentsUpload: Joi.boolean().optional(),
    bankDetails: Joi.boolean().optional(),
    fullWorkerApproved: Joi.boolean().optional()
});


// 🔥 UPDATE WORKER VALIDATION
const updateWorkerSchema = Joi.object({
    name: Joi.string().trim().min(2).max(50),

    email: Joi.string().email().lowercase().allow("").optional(),
    adminId: Joi.string().optional(),

    phone: Joi.string().pattern(/^[0-9]{10}$/),

    dob: Joi.date().iso().allow(null, "").optional(),
    height: Joi.number().min(0).optional(),
    weight: Joi.number().min(0).optional(),
    hightcapitity: Joi.number().valid(150, 160, 170, 180, 190, 200).optional(),
    weightcapacity: Joi.number().valid(60, 70, 80, 90, 100, 110, 120).optional(),

    gender: Joi.string().valid("male", "female", "other"),

    city: Joi.string().allow("").optional(),
    address: Joi.string().allow("").optional(),
    pincode: Joi.string().allow("").optional(),
    landmark: Joi.string().allow("").optional(),
    state: Joi.string().allow("").optional(),
    prefer_city: Joi.array().items(Joi.string()).min(1).optional(),
    Religion: Joi.string().allow("").optional(),

    isActive: Joi.boolean(),
    isOnline: Joi.boolean(),
    isBusy: Joi.boolean(),
    services: Joi.array().items(Joi.string()).optional(),
    documents: Joi.array().items(
        Joi.alternatives().try(
            Joi.string(),
            Joi.object({
                url: Joi.string().required(),
                name: Joi.string().required()
            }).unknown(true)
        )
    ).optional(),
    documentNames: Joi.alternatives().try(
        Joi.array().items(Joi.string()),
        Joi.string()
    ).optional(),
    photo: Joi.string().optional(),
    workerId: Joi.string().optional(),

    // 💳 Bank Details
    bankName: Joi.string().allow("").optional(),
    accountNumber: Joi.string().allow("").optional(),
    ifscCode: Joi.string().allow("").optional(),
    accountHolderName: Joi.string().allow("").optional(),
    upiId: Joi.string().allow("").optional(),
    scanner: Joi.string().allow("").optional(),

    // Onboarding Upgrades
    alternativeNumber: Joi.string().allow("").optional(),
    experience: Joi.number().min(0).optional(),
    skills: Joi.array().items(Joi.string()).optional(),
    applyingFor: Joi.string().valid("GDA", "GDA BASIC", "GDA ADVANCE", "NURSE", "OTHERS").optional(),
    highestQualification: Joi.string().allow("").optional(),
    collegeName: Joi.string().allow("").optional(),
    registrationNumber: Joi.string().allow("").optional(),
    passingYear: Joi.number().optional(),
    experienceRange: Joi.string().allow("").optional(),
    employmentStatus: Joi.string().allow("").optional(),
    currentOrgName: Joi.string().allow("", null).optional(),
    handledCases: Joi.array().items(Joi.string()).optional(),
    preferredWorkArea: Joi.array().items(Joi.string()).optional(),
    nearbyAreas: Joi.string().allow("").optional(),
    timeSlots: Joi.array().items(Joi.string()).optional(),
    emergencyVisits: Joi.string().allow("").optional(),
    ownVehicle: Joi.string().allow("").optional(),
    maxTravelDistance: Joi.string().allow("").optional(),

    // 🎯 Tracking Status
    test: Joi.boolean().optional(),
    testMark: Joi.number().optional(),
    testResult: Joi.string().valid("pass", "fail", "").optional(),
    vcallVerification: Joi.boolean().optional(),
    documentsUpload: Joi.boolean().optional(),
    bankDetails: Joi.boolean().optional(),
    fullWorkerApproved: Joi.boolean().optional()
});

// 🔥 COMPLETE WORKER SELF-REGISTRATION VALIDATION
const completeWorkerSelfRegistrationSchema = Joi.object({
    name: Joi.string().trim().min(2).max(50).required(),
    email: Joi.string().email().lowercase().allow("").optional(),
    dob: Joi.date().iso().allow(null, "").optional(),
    height: Joi.number().min(0).optional(),
    weight: Joi.number().min(0).optional(),
    hightcapitity: Joi.number().valid(150, 160, 170, 180, 190, 200).optional(),
    weightcapacity: Joi.number().valid(60, 70, 80, 90, 100, 110, 120).optional(),
    gender: Joi.string().valid("male", "female", "other").optional(),
    city: Joi.string().allow("").optional(),
    address: Joi.string().allow("").optional(),
    pincode: Joi.string().allow("").optional(),
    landmark: Joi.string().allow("").optional(),
    state: Joi.string().allow("").optional(),
    prefer_city: Joi.array().items(Joi.string()).min(1).required(),
    Religion: Joi.string().allow("").optional(),
    services: Joi.array().items(Joi.string()).optional(),
    alternativeNumber: Joi.string().allow("").optional(),
    experience: Joi.number().min(0).optional(),
    skills: Joi.array().items(Joi.string()).optional(),
    applyingFor: Joi.string().valid("GDA", "GDA BASIC", "GDA ADVANCE", "NURSE", "OTHERS").optional(),
    highestQualification: Joi.string().allow("").optional(),
    collegeName: Joi.string().allow("").optional(),
    registrationNumber: Joi.string().allow("").optional(),
    passingYear: Joi.number().optional(),
    experienceRange: Joi.string().allow("").optional(),
    employmentStatus: Joi.string().allow("").optional(),
    currentOrgName: Joi.string().allow("", null).optional(),
    handledCases: Joi.array().items(Joi.string()).optional(),
    preferredWorkArea: Joi.array().items(Joi.string()).optional(),
    nearbyAreas: Joi.string().allow("").optional(),
    timeSlots: Joi.array().items(Joi.string()).optional(),
    emergencyVisits: Joi.string().allow("").optional(),
    ownVehicle: Joi.string().allow("").optional(),
    maxTravelDistance: Joi.string().allow("").optional()
});

module.exports = {
    createWorkerSchema,
    updateWorkerSchema,
    completeWorkerSelfRegistrationSchema
};