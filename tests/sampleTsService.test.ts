import { calculateTotalWithTax, formatCustomerGreeting, SampleItem } from '../src/services/sampleTsService';

describe('Sample TypeScript Service (ts-jest)', () => {
  it('should correctly calculate subtotal plus 18% GST', () => {
    const items: SampleItem[] = [
      { id: '1', name: 'Wheelchair Rental', amount: 2000 },
      { id: '2', name: 'Oxygen Concentrator', amount: 5000 },
    ];

    // Subtotal: 7000, 18% Tax: 1260 -> Total: 8260
    const total = calculateTotalWithTax(items, 0.18);
    expect(total).toBe(8260);
  });

  it('should format greeting with customer name or fallback', () => {
    expect(formatCustomerGreeting('Raj Mishra')).toBe('Hello, Raj Mishra!');
    expect(formatCustomerGreeting('')).toBe('Hello, Customer!');
    expect(formatCustomerGreeting(undefined)).toBe('Hello, Customer!');
  });
});
