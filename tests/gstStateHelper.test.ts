import {
  getStateFromGstin,
  getStateFromPincode,
  resolveOrderGstContext,
  splitGstAmount,
} from '../src/utils/gstStateHelper';

describe('gstStateHelper - Pincode State Resolution & Multi-Branch GST Split', () => {
  it('detects UP pincodes (Noida, Moradabad, Gorakhpur) as same state under default UP GSTIN', () => {
    for (const pin of ['201301', '244001', '247001', '250001', '273001']) {
      const ctx = resolveOrderGstContext({ deliveryPincode: pin });
      expect(ctx.companyStateCode).toBe('09');
      expect(ctx.placeOfSupplyStateCode).toBe('09');
      expect(ctx.placeOfSupplyState).toBe('Uttar Pradesh');
      expect(ctx.isSameState).toBe(true);
      expect(ctx.gstType).toBe('CGST_SGST');
    }
  });

  it('keeps Uttarakhand 24x/26x boundary pincodes (248001, 263001) out of UP so they get IGST', () => {
    for (const pin of ['248001', '249201', '263001']) {
      const ctx = resolveOrderGstContext({ deliveryPincode: pin });
      expect(ctx.placeOfSupplyStateCode).toBe('05');
      expect(ctx.placeOfSupplyState).toBe('Uttarakhand');
      expect(ctx.isSameState).toBe(false);
      expect(ctx.gstType).toBe('IGST');
    }
  });

  it('detects Gurugram (122001) and Delhi (110001) as inter-state IGST under UP GSTIN', () => {
    const gurugram = resolveOrderGstContext({ deliveryPincode: '122001' });
    expect(gurugram.placeOfSupplyStateCode).toBe('06');
    expect(gurugram.placeOfSupplyState).toBe('Haryana');
    expect(gurugram.isSameState).toBe(false);
    expect(gurugram.gstType).toBe('IGST');

    const delhi = resolveOrderGstContext({ deliveryPincode: '110001' });
    expect(delhi.placeOfSupplyStateCode).toBe('07');
    expect(delhi.placeOfSupplyState).toBe('Delhi');
    expect(delhi.isSameState).toBe(false);
    expect(delhi.gstType).toBe('IGST');
  });

  it('treats Gurugram (122001) as same-state CGST+SGST when a Haryana branch GSTIN (06...) is used', () => {
    const futureBranchCtx = resolveOrderGstContext({
      deliveryPincode: '122001',
      companyGstin: '06ABCDE1234F1Z5',
    });

    expect(futureBranchCtx.companyStateCode).toBe('06');
    expect(futureBranchCtx.placeOfSupplyStateCode).toBe('06');
    expect(futureBranchCtx.isSameState).toBe(true);
    expect(futureBranchCtx.gstType).toBe('CGST_SGST');
  });

  it('extracts state info from valid GSTIN and resolves fallback hints cleanly', () => {
    expect(getStateFromGstin('09ABTCS3294F1ZP')).toEqual({
      stateCode: '09',
      stateName: 'Uttar Pradesh',
    });
    expect(getStateFromPincode('', { cityHint: 'Gurugram' })?.stateCode).toBe('06');
  });

  it('splits odd-paisa GST amounts accurately without rounding drift', () => {
    const sameStateSplit = splitGstAmount(285.71, 5, true);
    expect(sameStateSplit).toEqual({
      cgstPercentage: 2.5,
      sgstPercentage: 2.5,
      igstPercentage: 0,
      cgstAmount: 142.85,
      sgstAmount: 142.86,
      igstAmount: 0,
    });
    expect(sameStateSplit.cgstAmount + sameStateSplit.sgstAmount).toBeCloseTo(285.71, 2);

    const interStateSplit = splitGstAmount(900, 18, false);
    expect(interStateSplit).toEqual({
      cgstPercentage: 0,
      sgstPercentage: 0,
      igstPercentage: 18,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 900,
    });
  });
});
