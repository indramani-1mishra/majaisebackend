// Verifies that an existing JavaScript file (.js) can require a TypeScript (.ts) service directly
const { formatCustomerGreeting } = require('../src/services/sampleTsService');

describe('JavaScript & TypeScript Interoperability', () => {
  it('allows CommonJS .js files to require and execute a .ts module seamlessly', () => {
    const greeting = formatCustomerGreeting('SafeHand User');
    expect(greeting).toBe('Hello, SafeHand User!');
  });
});
