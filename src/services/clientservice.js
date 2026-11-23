const jwt = require("jsonwebtoken");
const ClientRepository = require("../repository/ClientRepository1");
const { JWT_SECRET, REFRESH_SECRET } = require("../config/serverConfig");
const cartRepository = require("../repository/cartrepository");
const { generateSecureOtp, hashOtp, verifyOtp } = require("../utils/jenratesixdigitOtp");
const sendOtpThroughWhatsapp = require("../utils/sendOtpThroughWhatsapp");
const { convertAddressToCordinate } = require("../utils/convertAdresstoCordinate");

const generateTokens = (client) => {
    const accessToken = jwt.sign(
        { id: client._id, role: "client" },
        JWT_SECRET,
        { expiresIn: "15m" }
    );

    const refreshToken = jwt.sign(
        { id: client._id },
        REFRESH_SECRET,
        { expiresIn: "7d" }
    );

    return { accessToken, refreshToken };
};

/**
 * 🔥 UNIVERSAL AUTH FLOW (Login/Register)
 * If user doesn't exist, it creates one.
 * Sends OTP to phone number.
 */
const sendOtpService = async (phone) => {
    try {
        let client = await ClientRepository.findClientByPhoneRepository(phone);
        if (!client) {
            client = await ClientRepository.createClientRepository({ phone });
        }

        const otp = generateSecureOtp();
        await sendOtpThroughWhatsapp(phone, otp);
        const hashedOtp = await hashOtp(otp);
        await ClientRepository.updateClientRepository(client._id, {
            otp: hashedOtp,
            otpExpires: Date.now() + 5 * 60 * 1000 // 5 minutes
        });
        return { message: "OTP sent successfully" };
    } catch (error) {
        throw error;
    }
}

/**
 * 🔥 VERIFY OTP (Universal)
 * Verifies OTP and returns Tokens.
 */
const verifyOtpService = async (phone, otp) => {
    try {
        const client = await ClientRepository.findClientByPhoneRepository(phone);
        if (!client) {
            throw new Error("Client not found");
        }

        // Master OTP for testing
        if (client.phone === "0000000000" && otp === "123456") {
            await ClientRepository.updateClientRepository(client._id, {
                otp: null,
                otpExpires: null,
                isPhoneVerified: true
            });
            const { accessToken, refreshToken } = generateTokens(client);
            await ClientRepository.saveRefreshToken(client._id, refreshToken);
            return { client, accessToken, refreshToken };
        }

        if (client.otpExpires < Date.now()) {
            throw new Error("OTP expired");
        }

        const isOtpValid = await verifyOtp(otp, client.otp);
        if (!isOtpValid) {
            throw new Error("Invalid OTP");
        }

        await ClientRepository.updateClientRepository(client._id, {
            otp: null,
            otpExpires: null,
            isPhoneVerified: true
        });

        const { accessToken, refreshToken } = generateTokens(client);
        await ClientRepository.saveRefreshToken(client._id, refreshToken);

        return { client, accessToken, refreshToken };
    } catch (error) {
        throw error;
    }
}

/**
 * 🔥 COMPLETE PROFILE (Registration Step 2)
 * After verification, user provides name/email.
 */
const completeRegistrationService = async (clientId, data) => {
    const { email, name, image } = data;
    if (!email || !name) {
        throw new Error("email and name are required");
    }

    const client = await ClientRepository.getClientByIdRepository(clientId);
    if (!client) {
        throw new Error("Client record not found.");
    }

    if (!client.isPhoneVerified) {
        throw new Error("Phone not verified. Please verify phone first.");
    }

    const existingEmailClient = await ClientRepository.findClientByEmailRepository(email);
    if (existingEmailClient && existingEmailClient._id.toString() !== client._id.toString()) {
        throw new Error("Account already exists with this email");
    }

    const updatedClient = await ClientRepository.updateClientRepository(client._id, {
        email,
        name,
        image: image || client.image
    });

    await cartRepository.createCart({ userId: updatedClient._id });

    return updatedClient;
}

const resendOtpService = async (phone) => {
    try {
        return await sendOtpService(phone);
    } catch (error) {
        throw error;
    }
}

const logoutService = async (id) => {
    try {
        await ClientRepository.removeRefreshToken(id);
    } catch (error) {
        throw error;
    }
}

const refreshTokenService = async (oldRefreshToken) => {
    try {
        const decoded = jwt.verify(oldRefreshToken, REFRESH_SECRET);
        const client = await ClientRepository.findClientByRefreshToken(oldRefreshToken);

        if (!client || client._id.toString() !== decoded.id) {
            throw new Error("Invalid refresh token");
        }

        const tokens = generateTokens(client);
        await ClientRepository.saveRefreshToken(client._id, tokens.refreshToken);
        return tokens;
    } catch (error) {
        throw new Error("Refresh token expired or invalid");
    }
}

const getAllClients = async (search) => {
    return await ClientRepository.getAllClientsRepository(search);
}

const getAllActiveClients = async () => {
    return await ClientRepository.getAllActiveClientsRepository();
}

const getAllInactiveClients = async () => {
    return await ClientRepository.getAllInactiveClientsRepository();
}

const getClientById = async (id) => {
    return await ClientRepository.getClientByIdRepository(id);
}

const updateClient = async (id, data) => {
    if (data.pincode || data.zip) {
        const finalPincode = data.pincode || data.zip;
        data.pincode = finalPincode;
        data.zip = finalPincode;
    }
    if (data.email !== undefined) {
        data.email = data.email && typeof data.email === 'string' && data.email.trim() !== ""
            ? data.email.toLowerCase().trim()
            : undefined;
    }

    // If address info is modified and coordinates not explicitly supplied, geocode
    if ((data.address || data.city || data.pincode || data.zip) && (!data.latitude || !data.longitude)) {
        try {
            const existingClient = await ClientRepository.getClientByIdRepository(id);
            const activeAddress = data.address || existingClient?.address;
            const activeCity = data.city || existingClient?.city;
            const activePincode = data.pincode || data.zip || existingClient?.pincode || existingClient?.zip;

            if (activeAddress && activeCity && activePincode) {
                const completeAddress = activeAddress + ", " + activeCity + ", " + activePincode;
                const coords = await convertAddressToCordinate(completeAddress);
                data.latitude = String(coords.latitude);
                data.longitude = String(coords.longitude);
            }
        } catch (geoErr) {
            console.error("Geocoding failed during updateClient:", geoErr.message);
        }
    }

    return await ClientRepository.updateClientRepository(id, data);
}

const deleteClient = async (id) => {
    return await ClientRepository.deleteClientRepository(id);
}

const getClientByPhone = async (phone) => {
    return await ClientRepository.findClientByPhoneRepository(phone);
}

/**
 *  Admin / Automatic Client Account Creation (without OTP authorization)
 * If the client already exists by phone, updates their details and returns tokens.
 * If the client doesn't exist, creates a new one with isPhoneVerified: true.
 */
const autoCreateClientAccountService = async (data) => {
    const { phone, name, email, address, city, state, zip, pincode, gender, age, landmark } = data;
    const finalPincode = pincode || zip;

    if (!phone) {
        throw new Error("Phone number is required");
    }

    // Find if client exists by phone
    let client = await ClientRepository.findClientByPhoneRepository(phone);

    const cleanedEmail = email && typeof email === 'string' ? email.toLowerCase().trim() : null;

    if (client) {
        // Update client details if provided
        const updateData = {};
        if (name) updateData.name = name;
        if (cleanedEmail) {
            // Check if email is already in use by another client
            const existingEmailClient = await ClientRepository.findClientByEmailRepository(cleanedEmail);

            if (existingEmailClient && existingEmailClient._id.toString() !== client._id.toString()) {
                throw new Error("A client already exists with this email address");
            }
            updateData.email = cleanedEmail;
        }
        if (address) updateData.address = address;
        if (city) updateData.city = city;
        if (state) updateData.state = state;
        if (finalPincode) {
            updateData.zip = finalPincode;
            updateData.pincode = finalPincode;
        }
        if (gender) updateData.gender = gender;
        if (age) updateData.age = age;
        if (landmark) updateData.landmark = landmark;

        const activeAddress = address || client.address;
        const activeCity = city || client.city;
        const activePincode = finalPincode || client.pincode || client.zip;

        if (activeAddress && activeCity && activePincode && (address || city || finalPincode)) {
            const completeAddress = activeAddress + "," + activeCity + "," + activePincode;
            try {
                const { latitude, longitude } = await convertAddressToCordinate(completeAddress);
                updateData.latitude = latitude;
                updateData.longitude = longitude;
            } catch (err) {
                console.error("Geocoding failed during client auto-update:", err.message);
            }
        }

        // Pre-verified since it's created/verified by admin or direct flow
        updateData.isPhoneVerified = true;

        client = await ClientRepository.updateClientRepository(client._id, updateData);
    } else {
        // If email is provided, verify it's not already in use by another client
        if (cleanedEmail) {
            const existingEmailClient = await ClientRepository.findClientByEmailRepository(cleanedEmail);
            if (existingEmailClient) {
                throw new Error("A client already exists with this email address");
            }
        }

        // Geocode address if provided
        let latitude = "";
        let longitude = "";
        if (address && city && finalPincode) {
            const completeAddress = address + "," + city + "," + finalPincode;
            try {
                const coords = await convertAddressToCordinate(completeAddress);
                latitude = coords.latitude;
                longitude = coords.longitude;
            } catch (err) {
                console.error("Geocoding failed during client auto-creation:", err.message);
            }
        }

        // Create new client
        client = await ClientRepository.createClientRepository({
            phone,
            name,
            email: cleanedEmail || undefined,
            address,
            city,
            state,
            zip: finalPincode,
            pincode: finalPincode,
            gender,
            age,
            landmark,
            latitude,
            longitude,
            isPhoneVerified: true
        });

        // Initialize cart repository for the new client
        await cartRepository.createCart({ userId: client._id });
    }

    // Generate tokens
    const { accessToken, refreshToken } = generateTokens(client);
    await ClientRepository.saveRefreshToken(client._id, refreshToken);

    return { client, accessToken, refreshToken };
};

module.exports = {
    sendOtpService,
    verifyOtpService,
    completeRegistrationService,
    resendOtpService,
    logoutService,
    refreshTokenService,
    getAllClients,
    getAllActiveClients,
    getAllInactiveClients,
    getClientById,
    updateClient,
    deleteClient,
    getClientByPhone,
    autoCreateClientAccountService
};
