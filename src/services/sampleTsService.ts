/**
 * Sample TypeScript Service demonstrating TS types, interfaces, and function exports.
 * Existing .js files can require or import this without any special configuration.
 */

export interface SampleItem {
  id: string;
  name: string;
  amount: number;
}

export const calculateTotalWithTax = (items: SampleItem[], taxRate: number = 0.18): number => {
  const subtotal = items.reduce((acc, item) => acc + item.amount, 0);
  const tax = subtotal * taxRate;
  return Math.round((subtotal + tax) * 100) / 100;
};

export const formatCustomerGreeting = (name?: string): string => {
  const trimmed = (name || '').trim();
  return trimmed ? `Hello, ${trimmed}!` : 'Hello, Customer!';
};
