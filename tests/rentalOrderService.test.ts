import RentanEquipmentService from '../src/services/RentalEquipmentOrdar';
import { getEquipmentByIdService } from '../src/services/equipmentService';
import ClientRepo from '../src/repository/ClientRepository1';
import { autoCreateClientAccountService } from '../src/services/clientservice';
import { generateRentalInvoiceTemplate } from '../src/utils/rentalInvoiceTemplate';

jest.mock('../src/services/equipmentService', () => ({
  getEquipmentByIdService: jest.fn(),
}));

jest.mock('../src/repository/ClientRepository1', () => ({
  getClientByIdRepository: jest.fn(),
}));

jest.mock('../src/services/clientservice', () => ({
  autoCreateClientAccountService: jest.fn(),
}));

jest.mock('../src/modals/PaymentTransaction', () => ({
  create: jest.fn(),
}));

jest.mock('../src/services/rentalAgreementService', () => ({
  generateAndSendRentalAgreement: jest.fn().mockResolvedValue({ success: true }),
}));

jest.mock('../src/services/invoiceService', () => ({
  createRentalInvoiceService: jest.fn().mockResolvedValue({ success: true }),
}));

describe('RentalEquipmentOrdar Service - Offer Price, GST, Pro-rated Day & Photos', () => {
  const validUserId = '65f0a1b2c3d4e5f6a7b8c9d1';
  const validAdminId = '65f0a1b2c3d4e5f6a7b8c9d2';
  const validEquipmentId = '65f0a1b2c3d4e5f6a7b8c9d3';

  const mockEquipment = {
    _id: validEquipmentId,
    name: 'Oxygen Concentrator 5L',
    isRentable: true,
    rentPricePerMonth: 5000,
    gstpercentage: 5,
    finalRentalPricePerMonth: 5250,
    hsnnumber: '901920',
  };

  const baseClientDetails = {
    name: 'Raj Mishra',
    phone: '7236005136',
    email: 'raj@example.com',
    billingAddress: 'Sector 6, Noida',
    city: 'Noida',
    pincode: '201301',
  };

  let mockRepo: any;
  let service: any;

  beforeEach(() => {
    jest.clearAllMocks();
    (getEquipmentByIdService as jest.Mock).mockResolvedValue(mockEquipment);
    (autoCreateClientAccountService as jest.Mock).mockResolvedValue({
      client: { _id: validUserId, ...baseClientDetails },
    });
    (ClientRepo.getClientByIdRepository as jest.Mock).mockResolvedValue({
      _id: validUserId,
      ...baseClientDetails,
    });

    mockRepo = {
      createRentalOrder: jest.fn().mockImplementation(async (doc) => ({ _id: '65f0a1b2c3d4e5f6a7b8c9ff', ...doc })),
      addPaymentToOrder: jest.fn(),
      getRentalOrderById: jest.fn(),
    };
    service = new RentanEquipmentService(mockRepo);
  });

  it('uses DB equipment final price when admin omits offerPrice', async () => {
    const order = await service.createRenatlOrdar({
      orderedByRole: 'admin',
      adminId: validAdminId,
      clientdetails: baseClientDetails,
      equipmentItems: [{ equipmentId: validEquipmentId, quantity: 2 }],
      durationType: 'month',
      durationCount: 1,
      securityDepositAmount: 500,
    });

    expect(order.items[0].rentPrice).toBe(5250);
    expect(order.items[0].basePrice).toBe(5000);
    expect(order.items[0].gstPercentage).toBe(5);
    expect(order.items[0].gstAmount).toBe(250);
    expect(order.items[0].isOfferApplied).toBe(false);
    expect(order.grandTotal).toBe(5250 * 2 + 500);
  });

  it('adds equipment GST on top of offerPrice when admin sets includeGst = false', async () => {
    const order = await service.createRenatlOrdar({
      orderedByRole: 'admin',
      adminId: validAdminId,
      clientdetails: baseClientDetails,
      equipmentItems: [
        {
          equipmentId: validEquipmentId,
          quantity: 1,
          offerPrice: 6000,
          includeGst: false,
        },
      ],
      durationType: 'month',
      durationCount: 2,
      securityDepositAmount: 1000,
    });

    expect(order.items[0].isOfferApplied).toBe(true);
    expect(order.items[0].includeGst).toBe(false);
    expect(order.items[0].offerPrice).toBe(6000);
    expect(order.items[0].basePrice).toBe(6000);
    expect(order.items[0].gstPercentage).toBe(5);
    expect(order.items[0].gstAmount).toBe(300);
    expect(order.items[0].rentPrice).toBe(6300);
    expect(order.grandTotal).toBe(6300 * 2 + 1000);
  });

  it('treats offerPrice as GST-inclusive and back-calculates taxable base when includeGst = true', async () => {
    const order = await service.createRenatlOrdar({
      orderedByRole: 'admin',
      adminId: validAdminId,
      clientdetails: baseClientDetails,
      equipmentItems: [
        {
          equipmentId: validEquipmentId,
          quantity: 1,
          offerPrice: 6000,
          includeGst: true,
        },
      ],
      durationType: 'month',
      durationCount: 1,
      securityDepositAmount: 0,
    });

    expect(order.items[0].isOfferApplied).toBe(true);
    expect(order.items[0].includeGst).toBe(true);
    expect(order.items[0].rentPrice).toBe(6000);
    expect(order.items[0].basePrice).toBe(5714.29);
    expect(order.items[0].gstAmount).toBe(285.71);
    expect(order.grandTotal).toBe(6000);
  });

  it('ignores offerPrice when orderedByRole is user (security enforcement)', async () => {
    const order = await service.createRenatlOrdar({
      orderedByRole: 'user',
      userid: validUserId,
      clientdetails: baseClientDetails,
      equipmentItems: [
        {
          equipmentId: validEquipmentId,
          quantity: 1,
          offerPrice: 1,
          includeGst: true,
        },
      ],
      durationType: 'month',
      durationCount: 1,
    });

    expect(order.items[0].isOfferApplied).toBe(false);
    expect(order.items[0].rentPrice).toBe(5250);
    expect(order.grandTotal).toBe(5250);
  });

  it('pro-rates rent accurately when durationType is day and saves patientOrFamilyPhoto', async () => {
    const order = await service.createRenatlOrdar({
      orderedByRole: 'admin',
      adminId: validAdminId,
      clientdetails: baseClientDetails,
      equipmentItems: [
        {
          equipmentId: validEquipmentId,
          quantity: 1,
          offerPrice: 6000,
          includeGst: true,
        },
      ],
      durationType: 'day',
      durationCount: 15,
      securityDepositAmount: 500,
      patientOrFamilyPhoto: 'https://s3.example.com/patient-family.jpg',
    });

    expect(order.items[0].duration).toEqual({ durationType: 'day', durationCount: 15 });
    expect(order.grandTotal).toBe(3500); // (6000 / 30) * 15 + 500
    expect(order.patientOrFamilyPhoto).toBe('https://s3.example.com/patient-family.jpg');
  });

  it('renders offer price, GST percentage, HSN, and final price in rental invoice HTML', () => {
    const html = generateRentalInvoiceTemplate({
      invoiceNumber: '2026-001',
      rentalOrderNumber: 'SH-RNT-1001',
      duration: { durationType: 'month', durationCount: 1 },
      items: [
        {
          equipmentName: 'Oxygen Concentrator 5L',
          quantity: 1,
          rentPrice: 6300,
          basePrice: 6000,
          offerPrice: 6000,
          isOfferApplied: true,
          gstPercentage: 5,
          gstAmount: 300,
          hsnnumber: '901920',
        },
      ],
      grandTotal: 6300,
      amountPaid: 6300,
    });

    expect(html).toContain('OFFER PRICE');
    expect(html).toContain('HSN: 901920');
    expect(html).toContain('5%');
    expect(html).toContain('₹6,000 / mo');
    expect(html).toContain('₹6,300 / mo');
  });
});
