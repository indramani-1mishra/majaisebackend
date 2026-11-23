
const validateField = (data = {}) => {
    const {
        name,
        phone,
        email,
        pincode,
        landmark,
        flatnumber,
        societyname,
        billingAddress,
        city,
        documentType,
        documentNumber,
        documentImages
    } = data;

    const errors = {};

    // Helper: check empty values
    const isEmpty = (value) =>
        value === undefined ||
        value === null ||
        (typeof value === "string" && value.trim() === "");

    // 1. Name validation
    if (isEmpty(name)) {
        errors.name = "Please provide name";
    } else if (typeof name !== "string" || name.trim().length < 3) {
        errors.name = "Name must contain at least 3 characters";
    } else if (name.trim().length > 50) {
        errors.name = "Name cannot exceed 50 characters";
    }

    // 2. Phone validation
    if (isEmpty(phone)) {
        errors.phone = "Please provide phone number";
    } else if (!/^[0-9]{10}$/.test(String(phone).trim())) {
        errors.phone = "Phone number must contain exactly 10 digits";
    }

    // 3. Email validation (optional)
    if (!isEmpty(email)) {
        if (
            typeof email !== "string" ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
        ) {
            errors.email = "Please provide a valid email address";
        }
    }

    // 4. Pincode validation
    if (isEmpty(pincode)) {
        errors.pincode = "Please provide pincode";
    } else if (!/^[0-9]{6}$/.test(String(pincode).trim())) {
        errors.pincode = "Pincode must contain exactly 6 digits";
    }

    // 5. Landmark (optional)
    if (!isEmpty(landmark)) {
        if (typeof landmark !== "string" || landmark.trim().length > 150) {
            errors.landmark = "Landmark cannot exceed 150 characters";
        }
    }




    // 7. Society name (optional)
    if (!isEmpty(societyname)) {
        if (typeof societyname !== "string" || societyname.trim().length > 100) {
            errors.societyname = "Society name cannot exceed 100 characters";
        }
    }

    // 8. Billing address
    if (isEmpty(billingAddress)) {
        errors.billingAddress = "Please provide billing address";
    }

    // 9. City
    if (isEmpty(city)) {
        errors.city = "Please provide city";
    } else if (typeof city !== "string" || city.trim().length < 2) {
        errors.city = "Please provide a valid city";
    }

    // 10. Document validation
    const hasDocumentType = !isEmpty(documentType);
    const hasDocumentNumber = !isEmpty(documentNumber);
    const hasDocumentImages =
        (typeof documentImages === "string" && documentImages.trim() !== "") ||
        (Array.isArray(documentImages) && documentImages.length > 0);
    // If any document information is provided, require all three fields
    if (hasDocumentType || hasDocumentNumber || hasDocumentImages) {
        if (!hasDocumentType) {
            errors.documentType = "Please select document type";
        }
        if (!hasDocumentNumber) {
            errors.documentNumber = "Please provide document number";
        } else if (String(documentNumber).trim().length > 30) {
            errors.documentNumber = "Document number cannot exceed 30 characters";
        }
        if (!hasDocumentImages) {
            errors.documentImages = "Please upload document images";
        }
    }
    return {
        isValid: Object.keys(errors).length === 0,
        errors
    };
};

module.exports = validateField;