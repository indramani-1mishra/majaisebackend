const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
require("dotenv").config();


const PORT = process.env.PORT || 3000;
const LOCAL_MONGO_URL = process.env.LOCAL_MONGO_URL;
const MONGO_URL = process.env.MONGO_URL;
const COMPASS_URL = process.env.COMPASS_URL;
const AWS_S3_ACCESS_KEY = process.env.AWS_S3_ACCESS_KEY;
const AWS_S3_SECRET_KEY = process.env.AWS_S3_SECRET_KEY;
const AWS_REGION = process.env.AWS_REGION;
const AWS_BUCKET_NAME = process.env.AWS_BUCKET_NAME;
const JWT_SECRET = process.env.JWT_SECRET_KEY || process.env.JWT_SECRET;
const NODE_ENV = process.env.NODE_ENV;
const DEFAULT_ADMIN_EMAIL = process.env.DEFAULT_ADMIN_EMAIL;
const DEFAULT_ADMIN_PASSWORD = process.env.DEFAULT_ADMIN_PASSWORD;
const DEFAULT_ADMIN_PHONE = process.env.DEFAULT_ADMIN_PHONE;
const REFRESH_SECRET = process.env.REFRESH_SECRET;
const TWILIO_SID = process.env.TWILIO_SID;
const TWILIO_AUTHTOKEN = process.env.TWILIO_AUTHTOKEN;
const TWILIO_SIRVICEID = process.env.TWILIO_SIRVICEID;
const WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID;
const EMAIL_USER_ID = process.env.EMAIL_USER_ID;
const EMAIL_PASSWORD_ID = process.env.EMAIL_PASSWORD_ID;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const FIREBASE_KEY_PATH = process.env.FIREBASE_KEY_PATH;
const WHAT_MESSAGE_SECRET = process.env.WHAT_MESSAGE_SECRET;
const TURN_URLS = process.env.TURN_URLS;
const TURN_USERNAME = process.env.TURN_USERNAME;
const TURN_CREDENTIAL = process.env.TURN_CREDENTIAL;

const KOTAK_MERCHANT_ID = process.env.KOTAK_MERCHANT_ID;
const KOTAK_ACCESS_CODE = process.env.KOTAK_ACCESS_CODE;
const KOTAK_WORKING_KEY = process.env.KOTAK_WORKING_KEY;
const KOTAK_BASE_URL = process.env.KOTAK_BASE_URL || "https://test.ccavenue.com";
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY;
const FACEBOOK_VERIFY_TOKEN = process.env.FACEBOOK_VERIFY_TOKEN;
const FACEBOOK_ACCESS_TOKEN = process.env.FACEBOOK_ACCESS_TOKEN;

const cleanEnv = (val, fallback = "") => {
    if (!val) return fallback;
    return String(val).trim().replace(/^["']|["';]+$/g, '').trim();
};

const ICICI_MERCHANT_ID = cleanEnv(process.env.ICICI_MERCHANT_ID, "100000000007164");
const ICICI_AGGREGATOR_ID = cleanEnv(process.env.ICICI_AGGREGATOR_ID, "A100000000007164");
const ICICI_SECURE_KEY = cleanEnv(process.env.ICICI_SECURE_KEY, "");
const ICICI_INITIATE_URL = cleanEnv(process.env.ICICI_INITIATE_URL, "https://pgpayuat.icicibank.com/tsp/pg/api/v2/initiateSale");
const ICICI_STATUS_URL = cleanEnv(process.env.ICICI_STATUS_URL, "https://pgpayuat.icicibank.com/tsp/pg/api/command");
const ICICI_RETURN_URL = cleanEnv(process.env.ICICI_RETURN_URL, "https://safehandlifecare.com/api/payments/icici/callback");

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;


module.exports = {
    PORT,
    MONGO_URL,
    LOCAL_MONGO_URL,
    COMPASS_URL,
    AWS_S3_ACCESS_KEY,
    AWS_S3_SECRET_KEY,
    AWS_REGION,
    AWS_BUCKET_NAME,
    JWT_SECRET,
    NODE_ENV,
    DEFAULT_ADMIN_EMAIL,
    DEFAULT_ADMIN_PASSWORD,
    DEFAULT_ADMIN_PHONE,
    REFRESH_SECRET,
    TWILIO_SID,
    TWILIO_AUTHTOKEN,
    TWILIO_SIRVICEID,
    WHATSAPP_TOKEN,
    PHONE_NUMBER_ID,
    EMAIL_USER_ID,
    EMAIL_PASSWORD_ID,
    GEMINI_API_KEY,

    WHAT_MESSAGE_SECRET,
    FIREBASE_KEY_PATH,
    TURN_URLS,
    TURN_USERNAME,
    TURN_CREDENTIAL,

    KOTAK_MERCHANT_ID,
    KOTAK_ACCESS_CODE,
    KOTAK_WORKING_KEY,
    KOTAK_BASE_URL,
    GOOGLE_MAPS_API_KEY,

    ICICI_MERCHANT_ID,
    ICICI_AGGREGATOR_ID,
    ICICI_SECURE_KEY,
    ICICI_INITIATE_URL,
    ICICI_STATUS_URL,
    ICICI_RETURN_URL,
    FACEBOOK_VERIFY_TOKEN,
    FACEBOOK_ACCESS_TOKEN,
    OPENAI_API_KEY
}