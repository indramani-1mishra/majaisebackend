import {
  findEquipmentByTheirMode,
  createEquipmentService,
  updateEquipmentService,
} from '../src/services/equipmentService';
import Equipment from '../src/modals/Equipment';

jest.mock('../src/modals/Equipment', () => ({
  aggregate: jest.fn(),
  create: jest.fn(),
  findById: jest.fn(),
  findByIdAndUpdate: jest.fn(),
}));

describe('Equipment Service - findEquipmentByTheirMode', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should default to rentable items when mode is omitted', async () => {
    (Equipment.aggregate as jest.Mock).mockResolvedValue([]);
    await findEquipmentByTheirMode();

    expect(Equipment.aggregate).toHaveBeenCalledTimes(1);
    const pipeline = (Equipment.aggregate as jest.Mock).mock.calls[0][0];
    expect(pipeline[0].$match.isRentable).toBe(true);
  });

  it('should query for both rentable and purchasable items when mode is "all"', async () => {
    const mockData = [{ _id: '1', name: 'Wheelchair', rentPricePerMonth: 1000, purchasePrice: 5000 }];
    (Equipment.aggregate as jest.Mock).mockResolvedValue(mockData);

    const result = await findEquipmentByTheirMode('all');

    expect(Equipment.aggregate).toHaveBeenCalledTimes(1);
    const pipeline = (Equipment.aggregate as jest.Mock).mock.calls[0][0];
    expect(pipeline[0].$match.$or).toBeDefined();
    expect(pipeline[0].$match.$or).toEqual([
      { isRentable: true },
      { isPurchasable: true },
      { isBoth: true },
    ]);
    expect(result).toEqual(mockData);
  });

  it('should query rentable items when mode is "rent"', async () => {
    (Equipment.aggregate as jest.Mock).mockResolvedValue([]);
    await findEquipmentByTheirMode('rent');

    expect(Equipment.aggregate).toHaveBeenCalledTimes(1);
    const pipeline = (Equipment.aggregate as jest.Mock).mock.calls[0][0];
    expect(pipeline[0].$match.isRentable).toBe(true);
    expect(pipeline[1].$project).toEqual({
      purchasePrice: 0,
      finalpurchasePrice: 0,
      isPurchasable: 0,
    });
  });

  it('should include finalRentalPricePerMonth when mode is "rent" with minimalFields', async () => {
    (Equipment.aggregate as jest.Mock).mockResolvedValue([]);
    await findEquipmentByTheirMode('rent', undefined, true);

    const pipeline = (Equipment.aggregate as jest.Mock).mock.calls[0][0];
    expect(pipeline[1].$project.finalRentalPricePerMonth).toBe(1);
    expect(pipeline[1].$project.gstpercentage).toBe(1);
    expect(pipeline[1].$project.hsnnumber).toBe(1);
  });

  it('should query purchasable items when mode is "buy"', async () => {
    (Equipment.aggregate as jest.Mock).mockResolvedValue([]);
    await findEquipmentByTheirMode('buy');

    expect(Equipment.aggregate).toHaveBeenCalledTimes(1);
    const pipeline = (Equipment.aggregate as jest.Mock).mock.calls[0][0];
    expect(pipeline[0].$match.isPurchasable).toBe(true);
  });

  it('should throw an error for unsupported mode', async () => {
    await expect(findEquipmentByTheirMode('unknown_mode')).rejects.toThrow('Invalid equipment mode');
  });
});

describe('Equipment Service - GST & HSN Pricing Logic', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  const basePayload = {
    name: 'Oxygen Concentrator',
    pic: 'https://example.com/pic.png',
    description: '5L Oxygen Concentrator',
    rentPricePerMonth: 2000,
    purchasePrice: 30000,
    hsnnumber: '901920',
    categoryId: '65f0a1b2c3d4e5f6a7b8c9d0',
  };

  it('should default GST to 5% when omitted and compute final prices on create', async () => {
    (Equipment.create as jest.Mock).mockImplementation(async (doc) => doc);

    const created = await createEquipmentService(basePayload);

    expect(Equipment.create).toHaveBeenCalledTimes(1);
    expect(created.gstpercentage).toBe(5);
    expect(created.finalRentalPricePerMonth).toBe(2100);
    expect(created.finalpurchasePrice).toBe(31500);
  });

  it('should calculate 18% GST accurately on create', async () => {
    (Equipment.create as jest.Mock).mockImplementation(async (doc) => doc);

    const created = await createEquipmentService({
      ...basePayload,
      gstpercentage: 18,
    });

    expect(created.gstpercentage).toBe(18);
    expect(created.finalRentalPricePerMonth).toBe(2360);
    expect(created.finalpurchasePrice).toBe(35400);
  });

  it('should accept admin-supplied final prices when accurate within tolerance', async () => {
    (Equipment.create as jest.Mock).mockImplementation(async (doc) => doc);

    const created = await createEquipmentService({
      ...basePayload,
      gstpercentage: 18,
      finalRentalPricePerMonth: 2360.5, // within 1.00 tolerance of 2360
      finalpurchasePrice: 35400,
    });

    expect(created.finalRentalPricePerMonth).toBe(2360.5);
    expect(created.finalpurchasePrice).toBe(35400);
  });

  it('should override incorrect admin-supplied final prices with calculated amounts', async () => {
    (Equipment.create as jest.Mock).mockImplementation(async (doc) => doc);

    const created = await createEquipmentService({
      ...basePayload,
      gstpercentage: 18,
      finalRentalPricePerMonth: 9999,
      finalpurchasePrice: 12345,
    });

    expect(created.finalRentalPricePerMonth).toBe(2360);
    expect(created.finalpurchasePrice).toBe(35400);
  });

  it('should throw error if hsnnumber is missing on create', async () => {
    await expect(
      createEquipmentService({
        ...basePayload,
        hsnnumber: '',
      })
    ).rejects.toThrow('HSN number is required');
  });

  it('should recalculate final prices when only rentPricePerMonth is updated', async () => {
    const validId = '65f0a1b2c3d4e5f6a7b8c9d0';
    (Equipment.findById as jest.Mock).mockResolvedValue({
      _id: validId,
      rentPricePerMonth: 2000,
      purchasePrice: 30000,
      gstpercentage: 18,
      finalRentalPricePerMonth: 2360,
      finalpurchasePrice: 35400,
    });
    (Equipment.findByIdAndUpdate as jest.Mock).mockImplementation(async (_id, update) => update);

    const updated = await updateEquipmentService(validId, {
      rentPricePerMonth: 3000,
    });

    expect(Equipment.findById).toHaveBeenCalledWith(validId);
    expect(updated.finalRentalPricePerMonth).toBe(3540);
    expect(updated.finalpurchasePrice).toBe(35400);
  });

  it('should recalculate both final prices when gstpercentage is updated', async () => {
    const validId = '65f0a1b2c3d4e5f6a7b8c9d0';
    (Equipment.findById as jest.Mock).mockResolvedValue({
      _id: validId,
      rentPricePerMonth: 2000,
      purchasePrice: 30000,
      gstpercentage: 5,
      finalRentalPricePerMonth: 2100,
      finalpurchasePrice: 31500,
    });
    (Equipment.findByIdAndUpdate as jest.Mock).mockImplementation(async (_id, update) => update);

    const updated = await updateEquipmentService(validId, {
      gstpercentage: 18,
    });

    expect(updated.finalRentalPricePerMonth).toBe(2360);
    expect(updated.finalpurchasePrice).toBe(35400);
  });
});
