const crypto = require("crypto");

/**
 * Encrypts a plain text string using CCAvenue / Kotak AES-128-CBC standard.
 * @param {string} plainText - The query string containing order parameters.
 * @param {string} workingKey - The 32-character working key from the portal.
 * @returns {string} Encrypted hexadecimal string (encRequest).
 */
function encrypt(plainText, workingKey) {
    if (!plainText || !workingKey) {
        throw new Error("Plaintext and Working Key are required for encryption.");
    }
    const md5 = crypto.createHash("md5").update(workingKey).digest();
    const iv = Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f]);
    
    const cipher = crypto.createCipheriv("aes-128-cbc", md5, iv);
    let encoded = cipher.update(plainText, "utf8", "hex");
    encoded += cipher.final("hex");
    return encoded;
}

/**
 * Decrypts an encrypted hex string returned by CCAvenue / Kotak.
 * @param {string} encText - The encrypted hex string (encResp).
 * @param {string} workingKey - The 32-character working key from the portal.
 * @returns {string} Decrypted plain text query string.
 */
function decrypt(encText, workingKey) {
    if (!encText || !workingKey) {
        throw new Error("Ciphertext and Working Key are required for decryption.");
    }
    const md5 = crypto.createHash("md5").update(workingKey).digest();
    const iv = Buffer.from([0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x0e, 0x0f]);
    
    const decipher = crypto.createDecipheriv("aes-128-cbc", md5, iv);
    let decoded = decipher.update(encText, "hex", "utf8");
    decoded += decipher.final("utf8");
    return decoded;
}

/**
 * Helper to parse a decrypted query string (e.g. key1=val1&key2=val2) into a JSON object.
 * @param {string} queryString - Decrypted query string.
 * @returns {object} Parsed parameters.
 */
function parseDecryptedString(queryString) {
    if (!queryString) return {};
    const params = {};
    const pairs = queryString.split("&");
    for (const pair of pairs) {
        const parts = pair.split("=");
        if (parts.length >= 2) {
            const key = decodeURIComponent(parts[0]);
            const val = decodeURIComponent(parts.slice(1).join("="));
            params[key] = val;
        }
    }
    return params;
}

module.exports = {
    encrypt,
    decrypt,
    parseDecryptedString
};
