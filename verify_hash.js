const crypto = require('crypto');

const secureKey = 'db06cca0-838b-4e01-8b20-6ac446ffb6bd';
const keyWithoutDashes = secureKey.replace(/-/g, '');

// Example 1 request details
const reqData = {
  "merchantId": "100000000007164",
  "aggregatorID" :"A100000000007164",
  "merchantTxnNo": "1234ed1111",
  "amount": "2.00",
  "currencyCode": "356",
  "payType": "0",
  "customerEmailID": "abc@gmail.com",
  "transactionType": "SALE",
  "returnURL": "https://pgpayuat.icicibank.com/tsp/pg/api/merchant",
  "txnDate": "20260304195413",
  "customerMobileNo": "1234567898",
  "customerName": "Narayan",
  "addlParam1": "000",
  "addlParam2": "111"
};

const expectedHash = "8aa84abb3e10aa714611567be9e0acd45cb592bc091ddb783500a2f882466b8b";

// Generate HashText by sorting keys alphabetically
const sortedKeys = Object.keys(reqData).sort();
console.log('Sorted Keys:', sortedKeys);

const sortedValues = sortedKeys.map(k => reqData[k]);
const hashText = sortedValues.join('');
console.log('HashText 1:', hashText);

const keysToTest = [secureKey, keyWithoutDashes];
const separators = ['', '|', '&', '#', ':', ';'];

for (const key of keysToTest) {
  console.log(`\n--- Testing Key: ${key} ---`);
  
  // HMAC-SHA256
  const hmac = crypto.createHmac('sha256', key).update(hashText).digest('hex');
  console.log(`HMAC-SHA256: ${hmac}`);
  if (hmac === expectedHash) console.log(`SUCCESS: HMAC-SHA256 matched for key ${key}`);
  
  // HMAC-SHA256 hex buffer
  try {
    const hmacHex = crypto.createHmac('sha256', Buffer.from(key, 'hex')).update(hashText).digest('hex');
    if (hmacHex === expectedHash) console.log(`SUCCESS: HMAC-SHA256 hex buffer matched for key ${key}`);
  } catch(e) {}

  // SHA256 permutations
  for (const sep of separators) {
    const shaTextKey = crypto.createHash('sha256').update(hashText + sep + key).digest('hex');
    if (shaTextKey === expectedHash) console.log(`SUCCESS: SHA256(text + "${sep}" + key) matched!`);

    const shaKeyText = crypto.createHash('sha256').update(key + sep + hashText).digest('hex');
    if (shaKeyText === expectedHash) console.log(`SUCCESS: SHA256(key + "${sep}" + text) matched!`);
  }
}
