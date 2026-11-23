const admin = require("firebase-admin");
const path = require("path");
const fs = require("fs");
const { FIREBASE_KEY_PATH } = require("./serverConfig");

if (FIREBASE_KEY_PATH) {
    let absolutePath = path.isAbsolute(FIREBASE_KEY_PATH)
        ? FIREBASE_KEY_PATH
        : path.resolve(__dirname, "../../", FIREBASE_KEY_PATH);

    if (!fs.existsSync(absolutePath)) {
        absolutePath = path.resolve(FIREBASE_KEY_PATH);
    }

    if (fs.existsSync(absolutePath)) {
        try {
            const serviceAccount = require(absolutePath);
            admin.initializeApp({
                credential: admin.credential.cert(serviceAccount),
            });
            console.log("Firebase initialized successfully with:", absolutePath);
        } catch (err) {
            console.warn("Failed to initialize Firebase:", err.message);
        }
    } else {
        console.warn(`Firebase key file not found at ${absolutePath}. Firebase disabled.`);
    }
} else {
    console.log("Firebase is disabled because FIREBASE_KEY_PATH is not set in .env");
}

module.exports = admin;
