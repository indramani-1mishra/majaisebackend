// Global environment configuration for Jest test runner
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret_key_12345';
process.env.REFRESH_SECRET = process.env.REFRESH_SECRET || 'test_refresh_secret_key_12345';
process.env.PORT = process.env.PORT || '5000';
process.env.PHONE_NUMBER_ID = process.env.PHONE_NUMBER_ID || 'test_phone_id';
process.env.WHATSAPP_TOKEN = process.env.WHATSAPP_TOKEN || 'test_whatsapp_token';
