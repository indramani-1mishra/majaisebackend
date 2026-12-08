import RentanEquipmentService from '../src/services/RentalEquipmentOrdar';
import { getEquipmentByIdService } from '../src/services/equipmentService';
import ClientRepo from '../src/repository/ClientRepository1';
import { autoCreateClientAccountService } from '../src/services/clientservice';
import PaymentTransaction from '../src/modals/PaymentTransaction';
import { generateRentalInvoiceTemplate } from '../src/utils/rentalInvoiceTemplate';
import { generateRentalAgreementTemplate } from '../src/utils/rentalAgreementTemplate';
import { createRentalInvoiceService } from '../src/services/invoiceService';
import { calculateEndDate } from '../src/utils/calculateendDate';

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
  findById: jest.fn(),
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
      updateRentalOrder: jest.fn(),
      recordRentalRenewal: jest.fn(),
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
    expect(order.grandTotal).toBe(5250 * 2);
    expect(order.remainingAmount).toBe(5250 * 2);
    expect(order.securityDepositAmount).toBe(500);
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
    expect(order.grandTotal).toBe(6300 * 2);
    expect(order.remainingAmount).toBe(6300 * 2);
    expect(order.securityDepositAmount).toBe(1000);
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
    expect(order.grandTotal).toBe(3000); // (6000 / 30) * 15 (security deposit excluded)
    expect(order.remainingAmount).toBe(3000);
    expect(order.securityDepositAmount).toBe(500);
    expect(order.patientOrFamilyPhoto).toBe('https://s3.example.com/patient-family.jpg');
  });

  it('sets remaining balance to 0 when full GST-inclusive rent is paid while keeping security deposit separate', async () => {
    (PaymentTransaction.create as jest.Mock).mockResolvedValue({ _id: '65f0a1b2c3d4e5f6a7b8c9ee' });
    mockRepo.addPaymentToOrder.mockImplementation(async (_id: string, payment: any) => ({
      _id,
      grandTotal: 10500,
      securityDepositAmount: 5000,
      paidAmount: payment.paidAmount,
      remainingAmount: payment.remainingAmount,
    }));

    const order = await service.createRenatlOrdar({
      orderedByRole: 'admin',
      adminId: validAdminId,
      clientdetails: baseClientDetails,
      equipmentItems: [{ equipmentId: validEquipmentId, quantity: 2 }],
      durationType: 'month',
      durationCount: 1,
      securityDepositAmount: 5000,
      isAdvanceAmountPaid: true,
      advanceAmount: 10500,
      paymentMethod: 'upi',
    });

    expect(mockRepo.addPaymentToOrder).toHaveBeenCalledWith(
      '65f0a1b2c3d4e5f6a7b8c9ff',
      expect.objectContaining({
        paidAmount: 10500,
        remainingAmount: 0,
      })
    );
    expect(order.grandTotal).toBe(10500);
    expect(order.securityDepositAmount).toBe(5000);
    expect(order.remainingAmount).toBe(0);
  });

  it('sets UP pincode orders to CGST + SGST and Gurugram pincode orders to IGST in createRenatlOrdar', async () => {
    const upOrder = await service.createRenatlOrdar({
      orderedByRole: 'admin',
      adminId: validAdminId,
      clientdetails: { ...baseClientDetails, pincode: '201301', city: 'Noida' },
      equipmentItems: [{ equipmentId: validEquipmentId, quantity: 1 }],
      durationType: 'month',
      durationCount: 1,
    });

    expect(upOrder.isSameState).toBe(true);
    expect(upOrder.gstType).toBe('CGST_SGST');
    expect(upOrder.placeOfSupplyState).toBe('Uttar Pradesh');
    expect(upOrder.items[0].cgstPercentage).toBe(2.5);
    expect(upOrder.items[0].sgstPercentage).toBe(2.5);
    expect(upOrder.items[0].igstPercentage).toBe(0);
    expect(upOrder.items[0].cgstAmount).toBe(125);
    expect(upOrder.items[0].sgstAmount).toBe(125);

    const haryanaOrder = await service.createRenatlOrdar({
      orderedByRole: 'admin',
      adminId: validAdminId,
      clientdetails: { ...baseClientDetails, pincode: '122001', city: 'Gurugram' },
      equipmentItems: [{ equipmentId: validEquipmentId, quantity: 1 }],
      durationType: 'month',
      durationCount: 1,
    });

    expect(haryanaOrder.isSameState).toBe(false);
    expect(haryanaOrder.gstType).toBe('IGST');
    expect(haryanaOrder.placeOfSupplyState).toBe('Haryana');
    expect(haryanaOrder.items[0].cgstPercentage).toBe(0);
    expect(haryanaOrder.items[0].sgstPercentage).toBe(0);
    expect(haryanaOrder.items[0].igstPercentage).toBe(5);
    expect(haryanaOrder.items[0].igstAmount).toBe(250);
  });

  it('renders offer price, GST percentage, HSN, and final price in rental invoice HTML (CGST + SGST for same state)', () => {
    const html = generateRentalInvoiceTemplate({
      invoiceNumber: '2026-001',
      rentalOrderNumber: 'SH-RNT-1001',
      duration: { durationType: 'month', durationCount: 1 },
      deliveryAddress: { city: 'Greater Noida', pincode: '201301' },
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
    expect(html).toContain('CGST 2.5% + SGST 2.5%');
    expect(html).toContain('CGST (2.5%):');
    expect(html).toContain('SGST (2.5%):');
    expect(html).toContain('Place of Supply:');
    expect(html).toContain('Uttar Pradesh (09)');
    expect(html).toContain('₹6,000 / mo');
    expect(html).toContain('₹6,300 / mo');
  });

  it('renders IGST for different-state pincodes and falls back to equipmentId.gstpercentage on legacy items', () => {
    const html = generateRentalInvoiceTemplate({
      invoiceNumber: '2026-002',
      rentalOrderNumber: 'SH-RNT-1002',
      duration: { durationType: 'month', durationCount: 1 },
      deliveryAddress: { city: 'Gurugram', pincode: '122001' },
      items: [
        {
          equipmentName: 'Oxygen Concentrator 5L',
          equipmentId: {
            gstpercentage: 5,
            hsnnumber: '901920',
          },
          quantity: 1,
          rentPrice: 5250,
          gstPercentage: 0,
        },
      ],
      grandTotal: 5250,
      amountPaid: 5250,
    });

    expect(html).toContain('HSN: 901920');
    expect(html).toContain('IGST 5%<br>');
    expect(html).toContain('IGST (5%):');
    expect(html).toContain('Haryana (06)');
    expect(html).toContain('₹5,000 / mo');
    expect(html).toContain('₹5,250 / mo');
    expect(html).not.toContain('0%<br>');
  });

  it('renders rental agreement HTML with separate security deposit and 0 balance due when rent is paid in full', () => {
    const html = generateRentalAgreementTemplate({
      rentalOrderNumber: 'SH-RNT-1003',
      duration: { durationType: 'month', durationCount: 1 },
      items: [
        {
          equipmentName: 'Oxygen Concentrator 5L',
          quantity: 2,
          rentPrice: 5250,
          status: 'booked',
        },
      ],
      grandTotal: 10500,
      securityDepositAmount: 5000,
      paidAmount: 10500,
      remainingAmount: 0,
    });

    expect(html).toContain('Security Deposit (Refundable):');
    expect(html).toContain('₹5,000');
    expect(html).toContain('₹10,500');
    expect(html).toContain('PAID IN FULL');
  });

  describe('Rental Order Renewal Service & Template', () => {
    const rentalOrderId = '65f0a1b2c3d4e5f6a7b8d001';
    const secondEquipmentId = '65f0a1b2c3d4e5f6a7b8d002';
    const newEquipmentId = '65f0a1b2c3d4e5f6a7b8d003';
    const txnId = '65f0a1b2c3d4e5f6a7b8d099';

    const baseExistingOrder = {
      _id: rentalOrderId,
      rentalOrderNumber: 'SH-RNT-9001',
      userid: validUserId,
      orderedBy: validAdminId,
      orderedByRole: 'admin',
      orderStatus: 'ongoing',
      paymentStatus: 'partialpaid',
      isSameState: true,
      gstType: 'CGST_SGST',
      deliveryAddress: { pincode: '201301', city: 'Noida', billingAddress: 'Sector 6' },
      grandTotal: 8250,
      paidAmount: 6250,
      remainingAmount: 2000, // overdue balance
      securityDepositAmount: 5000,
      rentstartDate: new Date('2026-10-01T00:00:00.000Z'),
      rentEndDate: new Date('2026-11-01T00:00:00.000Z'),
      duration: { durationType: 'month', durationCount: 1 },
      paymentTransaction: [],
      renewalHistory: [],
      items: [
        {
          equipmentId: validEquipmentId,
          equipmentName: 'Oxygen Concentrator 5L',
          quantity: 1,
          status: 'active',
          rentPrice: 5250,
          basePrice: 5000,
          gstPercentage: 5,
          gstAmount: 250,
          hsnnumber: '901920',
          duration: { durationType: 'month', durationCount: 1 },
        },
        {
          equipmentId: secondEquipmentId,
          equipmentName: 'Suction Machine',
          quantity: 1,
          status: 'active',
          rentPrice: 3000,
          basePrice: 2857.14,
          gstPercentage: 5,
          gstAmount: 142.86,
          hsnnumber: '901910',
          duration: { durationType: 'month', durationCount: 1 },
        },
      ],
    };

    beforeEach(() => {
      mockRepo.recordRentalRenewal.mockImplementation(async (_id: string, { setFields, paymentEntry, renewalEntry }: any) => ({
        ...baseExistingOrder,
        ...setFields,
        paymentTransaction: [...baseExistingOrder.paymentTransaction, paymentEntry],
        renewalHistory: [...baseExistingOrder.renewalHistory, renewalEntry],
      }));
    });

    it('settles overdue remainingAmount first, marks omitted items completed, adds new item, verifies PaymentTransaction, and extends rentEndDate', async () => {
      mockRepo.getRentalOrderById.mockResolvedValue(baseExistingOrder);
      (getEquipmentByIdService as jest.Mock).mockResolvedValueOnce({
        _id: newEquipmentId,
        name: 'Wheelchair Folding',
        isRentable: true,
        rentPricePerMonth: 1000,
        gstpercentage: 5,
        finalRentalPricePerMonth: 1050,
        hsnnumber: '871310',
      });
      // Expected payable: Overdue ₹2,000 + Kept eq1 (₹5,250) + New eq3 (₹1,050) = ₹8,300 (eq2 omitted -> completed ₹0)
      (PaymentTransaction.findById as jest.Mock).mockResolvedValue({
        _id: txnId,
        referenceId: rentalOrderId,
        userId: validUserId,
        status: 'success',
        amount: 8300,
        paymentMethod: 'upi',
      });

      const res = await service.renewRentalOrderService({
        rentalOrderId,
        paymentId: txnId,
        durationType: 'month',
        durationCount: 1,
        renewedByRole: 'user',
        userid: validUserId,
        items: [
          { equipmentId: validEquipmentId, quantity: 1 },
          { equipmentId: newEquipmentId, quantity: 1 },
        ],
      });

      expect(res.renewalSummary.overdueAmountCleared).toBe(2000);
      expect(res.renewalSummary.renewalCharge).toBe(6300);
      expect(res.renewalSummary.totalPaid).toBe(8300);
      expect(res.order.grandTotal).toBe(8250 + 6300);
      expect(res.order.paidAmount).toBe(6250 + 8300);
      expect(res.order.remainingAmount).toBe(0);
      expect(res.order.paymentStatus).toBe('paid');
      expect(res.order.orderStatus).toBe('ongoing');
      expect(new Date(res.order.rentEndDate).toISOString().slice(0, 10)).toBe('2026-12-01');

      const completedEq2 = res.order.items.find((i: any) => i.equipmentId === secondEquipmentId);
      const addedEq3 = res.order.items.find((i: any) => i.equipmentId === newEquipmentId);
      expect(completedEq2.status).toBe('completed');
      expect(addedEq3.status).toBe('active');
      expect(addedEq3.addedDuringRenewal).toBe(true);

      expect(createRentalInvoiceService).toHaveBeenCalledWith(
        expect.objectContaining({
          rentalOrder: rentalOrderId,
          paymentTransaction: txnId,
          rentalInvoiceType: 'renewal',
          amountPaid: 8300,
          remainingBalance: 0,
          overdueAmountCleared: 2000,
        })
      );
    });

    it('rejects replay when paymentId is already recorded in renewalHistory or paymentTransaction', async () => {
      mockRepo.getRentalOrderById.mockResolvedValue({
        ...baseExistingOrder,
        remainingAmount: 0,
        renewalHistory: [{ transactionId: txnId }],
      });
      (PaymentTransaction.findById as jest.Mock).mockResolvedValue({
        _id: txnId,
        referenceId: rentalOrderId,
        userId: validUserId,
        status: 'success',
        amount: 5250,
      });

      await expect(
        service.renewRentalOrderService({
          rentalOrderId,
          paymentId: txnId,
          durationType: 'month',
          durationCount: 1,
          renewedByRole: 'admin',
          adminId: validAdminId,
          items: [{ equipmentId: validEquipmentId, quantity: 1 }],
        })
      ).rejects.toThrow('already been applied');
    });

    it('rejects renewal when paid PaymentTransaction amount does not match overdue + renewal total', async () => {
      mockRepo.getRentalOrderById.mockResolvedValue(baseExistingOrder);
      (PaymentTransaction.findById as jest.Mock).mockResolvedValue({
        _id: txnId,
        referenceId: rentalOrderId,
        userId: validUserId,
        status: 'success',
        amount: 5250, // missing ₹2,000 overdue clearance
      });

      await expect(
        service.renewRentalOrderService({
          rentalOrderId,
          paymentId: txnId,
          durationType: 'month',
          durationCount: 1,
          renewedByRole: 'admin',
          adminId: validAdminId,
          items: [{ equipmentId: validEquipmentId, quantity: 1 }],
        })
      ).rejects.toThrow('Payment amount mismatch');
    });

    it('creates a MANUAL PaymentTransaction for Admin manual renewal with customStartDate and fullRenewal', async () => {
      mockRepo.getRentalOrderById.mockResolvedValue({
        ...baseExistingOrder,
        remainingAmount: 0,
        paidAmount: 8250,
      });
      (PaymentTransaction.create as jest.Mock).mockResolvedValue({
        _id: '65f0a1b2c3d4e5f6a7b8d0aa',
        amount: 8250,
        gateway: 'MANUAL',
        referenceType: 'RentalOrder',
        paymentMethod: 'cash',
      });

      const res = await service.renewRentalOrderService({
        rentalOrderId,
        isFullRenewal: true,
        durationType: 'month',
        durationCount: 1,
        renewedByRole: 'admin',
        adminId: validAdminId,
        customStartDate: '2026-11-05T00:00:00.000Z',
        paymentMethod: 'cash',
        amountPaid: 8250,
      });

      expect(PaymentTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({
          gateway: 'MANUAL',
          referenceType: 'RentalOrder',
          referenceId: rentalOrderId,
          amount: 8250,
          status: 'success',
        })
      );
      expect(new Date(res.order.rentEndDate).toISOString().slice(0, 10)).toBe('2026-12-05');
      expect(res.order.renewalHistory).toHaveLength(1);
    });

    it('calculates end dates cleanly without month-end overflow', () => {
      const janEnd = calculateEndDate(new Date('2026-01-31T00:00:00.000Z'), { durationType: 'month', durationCount: 1 });
      expect(janEnd.toISOString().slice(0, 10)).toBe('2026-02-28');

      const dayEnd = calculateEndDate(new Date('2026-11-01T00:00:00.000Z'), { durationType: 'day', durationCount: 15 });
      expect(dayEnd.toISOString().slice(0, 10)).toBe('2026-11-16');
    });

    it('renders Renewal Tax Invoice HTML with settled previous overdue balance line', () => {
      const html = generateRentalInvoiceTemplate({
        invoiceNumber: '2026-010',
        rentalOrderNumber: 'SH-RNT-9001',
        rentalInvoiceType: 'renewal',
        rentstartDate: new Date('2026-11-01T00:00:00.000Z'),
        rentEndDate: new Date('2026-12-01T00:00:00.000Z'),
        duration: { durationType: 'month', durationCount: 1 },
        deliveryAddress: { city: 'Noida', pincode: '201301' },
        items: [
          {
            equipmentName: 'Oxygen Concentrator 5L',
            quantity: 1,
            rentPrice: 5250,
            basePrice: 5000,
            gstPercentage: 5,
            gstAmount: 250,
            hsnnumber: '901920',
          },
        ],
        overdueAmountCleared: 2000,
        amountPaid: 7250,
      });

      expect(html).toContain('Rental Renewal Invoice');
      expect(html).toContain('Previous Overdue Balance Settled:');
      expect(html).toContain('₹2,000');
      expect(html).toContain('₹7,250');
      expect(html).toContain('PAID IN FULL');
    });
  });
});
