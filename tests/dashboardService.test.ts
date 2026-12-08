import ClientRepository from '../src/repository/ClientRepository';
import JobCard from '../src/modals/jobcartModel';
import ClientPayment from '../src/modals/clientPayment';
import WorkerPayout from '../src/modals/Workerpayeout';
import Enquiry from '../src/modals/enqueryModel';
import PaymentTransaction from '../src/modals/PaymentTransaction';
import RentalOrder from '../src/modals/rentalOrder';
import { getAdminDashboardSummary, resolveDateRange } from '../src/services/dashboardService';

jest.mock('../src/repository/ClientRepository', () => ({
  getLatestClientPaymentByJobCardId: jest.fn(),
}));

jest.mock('../src/modals/jobcartModel', () => ({
  find: jest.fn(),
}));

jest.mock('../src/modals/clientPayment', () => ({
  aggregate: jest.fn(),
}));

jest.mock('../src/modals/Workerpayeout', () => ({
  aggregate: jest.fn(),
}));

jest.mock('../src/modals/enqueryModel', () => ({
  countDocuments: jest.fn(),
}));

jest.mock('../src/modals/PaymentTransaction', () => ({
  aggregate: jest.fn(),
}));

jest.mock('../src/modals/rentalOrder', () => ({
  aggregate: jest.fn(),
}));

describe('dashboardService - Rental Revenue, Ongoing Equipment & Combined Total', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (JobCard.find as jest.Mock).mockResolvedValue([]);
    (ClientRepository.getLatestClientPaymentByJobCardId as jest.Mock).mockResolvedValue(null);
    (WorkerPayout.aggregate as jest.Mock).mockResolvedValue([{ total: 10000 }]);
    (Enquiry.countDocuments as jest.Mock).mockResolvedValue(4);
  });

  it('queries rental PaymentTransactions strictly by date range and rental reference without status filter', async () => {
    (ClientPayment.aggregate as jest.Mock)
      .mockResolvedValueOnce([{ total: 60000 }]) // all ClientPayment
      .mockResolvedValueOnce([{ total: 45000 }]) // active JobCards
      .mockResolvedValueOnce([{ total: 5000 }]); // billed

    (PaymentTransaction.aggregate as jest.Mock).mockResolvedValue([{ total: 25000 }]);
    (RentalOrder.aggregate as jest.Mock).mockResolvedValue([
      { totalEquipmentCount: 9, totalOrderCount: 3 },
    ]);

    const res = await getAdminDashboardSummary('custom', {
      startDate: '2026-11-01',
      endDate: '2026-11-30',
    });

    const rentalMatch = (PaymentTransaction.aggregate as jest.Mock).mock.calls[0][0][0].$match;
    expect(rentalMatch.referenceType).toEqual({ $in: ['RentalOrder', 'RentalOrdar'] });
    expect(rentalMatch.status).toBeUndefined();
    expect(rentalMatch.createdAt.$gte).toBeInstanceOf(Date);
    expect(rentalMatch.createdAt.$lte).toBeInstanceOf(Date);
    expect(rentalMatch.amount).toEqual({ $gt: 0 });

    const ongoingMatch = (RentalOrder.aggregate as jest.Mock).mock.calls[0][0][0].$match;
    expect(ongoingMatch).toEqual({ orderStatus: 'ongoing' });

    expect(res.summary.totalReceived).toBe(60000);
    expect(res.summary.activeJobCardReceived).toBe(45000);
    expect(res.summary.totalRentalReceived).toBe(25000);
    expect(res.summary.totalCombinedMoneyReceived).toBe(70000); // 45000 + 25000
    expect(res.stats.ongoingRentalEquipment).toBe(9);
    expect(res.stats.ongoingRentalOrders).toBe(3);
  });

  it('handles zero rental payments and empty ongoing rental orders gracefully', async () => {
    (ClientPayment.aggregate as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    (PaymentTransaction.aggregate as jest.Mock).mockResolvedValue([]);
    (RentalOrder.aggregate as jest.Mock).mockResolvedValue([]);

    const res = await getAdminDashboardSummary('today');

    expect(res.summary.totalRentalReceived).toBe(0);
    expect(res.summary.activeJobCardReceived).toBe(0);
    expect(res.summary.totalCombinedMoneyReceived).toBe(0);
    expect(res.stats.ongoingRentalEquipment).toBe(0);
    expect(res.stats.ongoingRentalOrders).toBe(0);
  });

  it('resolves start/end bounds cleanly for custom date range and normalizes inverted bounds', () => {
    const { startDate, endDate } = resolveDateRange('custom', {
      startDate: '2026-12-01',
      endDate: '2026-12-05',
    });
    expect(startDate.getFullYear()).toBe(2026);
    expect(startDate.getMonth()).toBe(11);
    expect(startDate.getDate()).toBe(1);
    expect(startDate.getHours()).toBe(0);
    expect(startDate.getMinutes()).toBe(0);
    expect(endDate).not.toBeNull();
    expect(endDate!.getDate()).toBe(5);
    expect(endDate!.getHours()).toBe(23);
    expect(endDate!.getMinutes()).toBe(59);

    const swapped = resolveDateRange('custom', {
      startDate: '2026-12-10',
      endDate: '2026-12-02',
    });
    expect(swapped.startDate.getDate()).toBe(2);
    expect(swapped.endDate!.getDate()).toBe(10);
  });
});
