/**
 * Rental Equipment Tax Invoice Template
 * Executive print-ready HTML invoice for MaajaisiCare
 */

const { resolveOrderGstContext, splitGstAmount } = require("./gstStateHelper");

const formatCurrency = (amount) => {
    const num = Number(amount) || 0;
    return "₹" + num.toLocaleString("en-IN");
};

const formatDate = (dateValue) => {
    if (!dateValue) return "N/A";
    const d = new Date(dateValue);
    if (isNaN(d.getTime())) return "N/A";
    return d.toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric"
    });
};

const generateRentalInvoiceTemplate = (invoiceData = {}) => {
    const {
        invoiceNumber = "101",
        invoiceDate = new Date(),
        rentalOrderNumber = "SH-RNT-0000",
        rentalInvoiceType = "advance", // 'advance', 'balance', 'renewal'
        rentstartDate,
        rentEndDate,
        duration = {},
        clientdetails = {},
        deliveryAddress = {},
        items = [],
        grandTotal = 0,
        securityDepositAmount = 0,
        overdueAmountCleared = 0,
        isSameState,
        gstType,
        companyGstin,
        companyStateCode,
        placeOfSupplyState,
        placeOfSupplyStateCode,
        amountPaid = 0,
        remainingBalance = 0,
        paymentMethod = "cash",
        transactionId = ""
    } = invoiceData;

    const formattedInvoiceNo = `SHL-INV-${invoiceNumber}`;
    const formattedInvoiceDate = formatDate(invoiceDate);
    const startDateFormatted = formatDate(rentstartDate);
    const endDateFormatted = formatDate(rentEndDate);
    const durationText = `${duration.durationCount || 1} ${duration.durationType === "day" ? "Day(s)" : "Month(s)"}`;

    const round2 = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

    const resolvedGstCtx = resolveOrderGstContext({
        deliveryPincode: deliveryAddress.pincode,
        deliveryState: deliveryAddress.state,
        deliveryCity: deliveryAddress.city,
        companyGstin,
        isSameStateOverride: typeof isSameState === "boolean"
            ? isSameState
            : (gstType ? gstType === "CGST_SGST" : undefined),
    });
    const effectiveIsSameState = resolvedGstCtx.isSameState;
    const effectiveCompanyGstin = companyGstin || resolvedGstCtx.companyGstin || process.env.COMPANY_GSTIN || "Pending Update";
    const effectivePlaceState = placeOfSupplyState || resolvedGstCtx.placeOfSupplyState;
    const effectivePlaceCode = placeOfSupplyStateCode || resolvedGstCtx.placeOfSupplyStateCode;
    const effectiveCompanyStateCode = companyStateCode || resolvedGstCtx.companyStateCode;
    const placeOfSupplyLabel = effectivePlaceState
        ? `${effectivePlaceState}${effectivePlaceCode ? ` (${effectivePlaceCode})` : ""}`
        : (effectivePlaceCode ? `State Code ${effectivePlaceCode}` : "");

    // Precise Rental Calculation (Excluding any Security Deposit)
    let totalTaxableValue = 0;
    let totalGstAmount = 0;
    let calculatedTotalRent = 0;
    const uniqueGstRates = new Set();

    const itemCalculations = (items || []).map((item) => {
        const eqObj = item.equipmentId && typeof item.equipmentId === "object" ? item.equipmentId : null;
        const finalRate = Number(item.rentPrice || 0);
        const gstPct = (item.gstPercentage !== undefined && item.gstPercentage !== null && Number(item.gstPercentage) > 0)
            ? Number(item.gstPercentage)
            : Number(eqObj?.gstpercentage || 0);
        if (gstPct > 0) {
            uniqueGstRates.add(gstPct);
        }
        const hsnCode = item.hsnnumber || eqObj?.hsnnumber || "";
        const qty = Number(item.quantity || 1);
        const tenureUnitRaw = String(item.duration?.durationType || duration.durationType || "month").toLowerCase();
        const tenureCount = Number(item.duration?.durationCount || duration.durationCount || 1);
        const tenureUnit = tenureUnitRaw === "day" ? "Day(s)" : "Month(s)";

        const hasStoredBreakdown = item.basePrice && Number(item.basePrice) > 0 && Number(item.gstPercentage || 0) > 0;
        const baseRate = hasStoredBreakdown
            ? Number(item.basePrice)
            : (gstPct > 0 ? round2(finalRate / (1 + gstPct / 100)) : finalRate);
        const unitGstAmt = (hasStoredBreakdown && item.gstAmount !== undefined && item.gstAmount !== null && Number(item.gstAmount) >= 0)
            ? Number(item.gstAmount)
            : round2(Math.max(0, finalRate - baseRate));

        const multiplier = tenureUnitRaw === "day" ? (tenureCount / 30) * qty : tenureCount * qty;
        const lineTaxable = round2(baseRate * multiplier);
        const lineGst = round2(unitGstAmt * multiplier);
        const lineRentTotal = round2(finalRate * multiplier);
        const lineTaxSplit = splitGstAmount(lineGst, gstPct, effectiveIsSameState);

        totalTaxableValue = round2(totalTaxableValue + lineTaxable);
        totalGstAmount = round2(totalGstAmount + lineGst);
        calculatedTotalRent = round2(calculatedTotalRent + lineRentTotal);

        return {
            item,
            hsnCode,
            finalRate,
            baseRate,
            gstPct,
            unitGstAmt,
            qty,
            tenureCount,
            tenureUnit,
            lineTaxable,
            lineGst,
            lineRentTotal,
            ...lineTaxSplit,
        };
    });

    const totalTaxSplit = splitGstAmount(
        totalGstAmount,
        uniqueGstRates.size === 1 ? [...uniqueGstRates][0] : 0,
        effectiveIsSameState
    );
    const singleGstRate = uniqueGstRates.size === 1 ? [...uniqueGstRates][0] : null;
    const singleHalfRate = singleGstRate !== null ? round2(singleGstRate / 2) : null;

    const totalRent = calculatedTotalRent || Math.max(0, Number(grandTotal) - Number(securityDepositAmount || 0));
    if (calculatedTotalRent === 0 && totalRent > 0) {
        totalTaxableValue = totalRent;
    }

    const overdueCleared = Math.max(0, round2(Number(overdueAmountCleared || 0)));
    const invoiceTotal = round2(totalRent + overdueCleared);
    const invoicePaid = Math.min(Number(amountPaid || 0), invoiceTotal);
    const invoiceDue = Math.max(0, round2(invoiceTotal - invoicePaid));

    const isFullyPaid = invoiceDue <= 0;
    const paymentStatusBadge = isFullyPaid ? "PAID IN FULL" : (invoicePaid > 0 ? "PARTIAL PAID" : "UNPAID");

    // Full address formatting
    const fullAddress = [
        deliveryAddress.flatnumber ? `Flat/House: ${deliveryAddress.flatnumber}` : null,
        deliveryAddress.societyname,
        deliveryAddress.billingAddress,
        deliveryAddress.landmark ? `Landmark: ${deliveryAddress.landmark}` : null,
        deliveryAddress.city,
        deliveryAddress.pincode
    ].filter(Boolean).join(", ");

    // Items table rows (Strictly Rental Charges, No Deposit)
    const itemsHtml = itemCalculations.map((calc, index) => {
        const {
            item,
            hsnCode,
            finalRate,
            baseRate,
            gstPct,
            qty,
            tenureCount,
            tenureUnit,
            lineGst,
            cgstPercentage: itemCgstPct,
            sgstPercentage: itemSgstPct,
            igstPercentage: itemIgstPct,
            cgstAmount: lineCgstAmt,
            sgstAmount: lineSgstAmt,
            igstAmount: lineIgstAmt,
            lineRentTotal
        } = calc;
        const hsnLabel = hsnCode ? `HSN: ${hsnCode} &middot; ` : "";
        const offerBadge = item.isOfferApplied
            ? `<span style="display:inline-block;margin-left:4px;padding:1px 5px;border-radius:4px;background:#e0f2fe;color:#0369a1;font-size:8.5px;font-weight:700;">OFFER PRICE</span>`
            : "";
        const gstColumnHtml = effectiveIsSameState
            ? `CGST ${itemCgstPct}% + SGST ${itemSgstPct}%<br><span style="color:#64748b;font-size:9.5px;">(${formatCurrency(lineCgstAmt)} + ${formatCurrency(lineSgstAmt)})</span>`
            : `IGST ${itemIgstPct}%<br><span style="color:#64748b;font-size:9.5px;">(${formatCurrency(lineIgstAmt)})</span>`;

        return `
            <tr>
                <td style="text-align: center; font-weight: 600; color: #64748b;">${index + 1}</td>
                <td>
                    <div style="font-weight: 700; color: #0f172a; font-size: 12px;">${item.equipmentName || "Medical Equipment"}${offerBadge}</div>
                    <div style="font-size: 9.5px; color: #0f766e; margin-top: 2px;">${hsnLabel}SAC: 997312 &middot; Medical Equipment Rental</div>
                </td>
                <td style="text-align: center; color: #475569; font-size: 11px;">${tenureCount} ${tenureUnit}</td>
                <td style="text-align: center; font-weight: 700; color: #0f172a;">${qty}</td>
                <td style="text-align: right; color: #334155;">${formatCurrency(baseRate)} / mo</td>
                <td style="text-align: center; color: #0f766e; font-weight: 600; font-size: 10px; line-height: 1.35;">
                    ${gstColumnHtml}
                </td>
                <td style="text-align: right; color: #0f172a; font-weight: 600;">${formatCurrency(finalRate)} / mo</td>
                <td style="text-align: right; font-weight: 700; color: #0f766e; font-size: 12px;">${formatCurrency(lineRentTotal)}</td>
            </tr>
        `;
    }).join("");

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Tax Invoice - ${formattedInvoiceNo}</title>
    <style>
        @page {
            size: A4;
            margin: 12mm 15mm 15mm 15mm;
        }
        * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
        }
        body {
            font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
            font-size: 11.5px;
            line-height: 1.5;
            color: #1e293b;
            background: #ffffff;
        }
        .invoice-container {
            width: 100%;
            max-width: 800px;
            margin: 0 auto;
        }
        .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2px solid #0f766e;
            padding-bottom: 14px;
            margin-bottom: 16px;
        }
        .company-logo {
            font-size: 26px;
            font-weight: 800;
            color: #0f766e;
            letter-spacing: -0.5px;
        }
        .company-tagline {
            font-size: 10px;
            font-weight: 600;
            color: #475569;
            text-transform: uppercase;
            letter-spacing: 1.5px;
            margin-top: 2px;
        }
        .company-meta {
            font-size: 10px;
            color: #64748b;
            line-height: 1.45;
            margin-top: 5px;
        }
        .invoice-badge-block {
            text-align: right;
        }
        .invoice-title {
            font-size: 24px;
            font-weight: 900;
            color: #0f766e;
            text-transform: uppercase;
            letter-spacing: 1.5px;
        }
        .invoice-meta-row {
            font-size: 11px;
            color: #475569;
            margin-top: 3px;
        }
        .invoice-meta-row strong {
            color: #0f172a;
        }
        .status-pill {
            display: inline-block;
            padding: 3px 12px;
            border-radius: 14px;
            font-size: 9.5px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.8px;
            margin-top: 6px;
        }
        .status-paid { background: #dcfce7; color: #15803d; border: 1px solid #86efac; }
        .status-partial { background: #fef9c3; color: #a16207; border: 1px solid #fde047; }
        .status-unpaid { background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5; }

        .billed-grid {
            display: grid;
            grid-template-columns: 1.25fr 1fr;
            gap: 14px;
            margin-bottom: 16px;
        }
        .info-card {
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 12px 14px;
            background: #f8fafc;
        }
        .info-card.accent {
            border-left: 4px solid #0f766e;
        }
        .info-card-title {
            font-size: 10px;
            font-weight: 800;
            color: #0f766e;
            text-transform: uppercase;
            letter-spacing: 1px;
            margin-bottom: 6px;
            border-bottom: 1px dashed #cbd5e1;
            padding-bottom: 4px;
        }
        .info-card-name {
            font-size: 13.5px;
            font-weight: 800;
            color: #0f172a;
        }
        .info-card-line {
            font-size: 11px;
            color: #475569;
            margin-top: 3px;
        }
        .info-card-line strong {
            color: #1e293b;
        }

        table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 16px;
            font-size: 11.5px;
        }
        table th {
            background: #f1f5f9;
            color: #0f766e;
            font-weight: 800;
            text-transform: uppercase;
            font-size: 9.5px;
            letter-spacing: 0.8px;
            border: 1px solid #cbd5e1;
            padding: 9px 10px;
        }
        table td {
            border: 1px solid #e2e8f0;
            padding: 9px 10px;
            vertical-align: middle;
        }
        tbody tr:nth-child(even) {
            background: #fafafa;
        }

        .calculation-section {
            display: grid;
            grid-template-columns: 1.2fr 1fr;
            gap: 16px;
            margin-bottom: 16px;
        }
        .bank-details-box {
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            background: #f8fafc;
            padding: 12px 14px;
            font-size: 11px;
        }
        .bank-title {
            font-size: 10px;
            font-weight: 800;
            color: #0f766e;
            text-transform: uppercase;
            letter-spacing: 0.8px;
            margin-bottom: 8px;
            border-bottom: 1px dashed #cbd5e1;
            padding-bottom: 4px;
        }
        .bank-row {
            margin-bottom: 4px;
            color: #475569;
        }
        .bank-row strong {
            color: #1e293b;
            display: inline-block;
            width: 95px;
        }
        .upi-badge {
            display: inline-block;
            background: #e6fffa;
            border: 1px solid #99f6e4;
            color: #0f766e;
            font-weight: 700;
            padding: 3px 8px;
            border-radius: 4px;
            font-size: 10.5px;
            margin-top: 4px;
        }

        .summary-box {
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            background: #ffffff;
            padding: 12px 14px;
            font-size: 11.5px;
            box-shadow: 0 1px 3px rgba(0,0,0,0.04);
        }
        .summary-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 5px;
            color: #475569;
        }
        .summary-row.total {
            border-top: 1.5px solid #0f766e;
            border-bottom: 1.5px solid #0f766e;
            padding: 8px 0;
            margin: 8px 0;
            font-size: 13.5px;
            font-weight: 800;
            color: #0f766e;
        }
        .summary-row.paid {
            color: #15803d;
            font-weight: 700;
        }
        .summary-row.due {
            font-size: 12px;
            font-weight: 800;
            color: ${isFullyPaid ? "#15803d" : "#dc2626"};
        }

        .notes-section {
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            padding: 10px 14px;
            background: #fafafa;
            margin-bottom: 16px;
            font-size: 10px;
            color: #64748b;
            line-height: 1.55;
        }
        .notes-title {
            font-weight: 800;
            color: #0f766e;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 4px;
            font-size: 10.5px;
        }

        .footer-signatures {
            display: flex;
            justify-content: space-between;
            align-items: flex-end;
            margin-top: 20px;
            padding-top: 8px;
        }
        .sig-block {
            text-align: center;
            width: 220px;
        }
        .sig-line {
            border-top: 1px solid #475569;
            padding-top: 6px;
            font-size: 10.5px;
            font-weight: 700;
            color: #1e293b;
        }
        .digital-seal-box {
            height: 38px;
            color: #0f766e;
            font-weight: 800;
            font-size: 10px;
            display: flex;
            align-items: flex-end;
            justify-content: center;
            letter-spacing: 0.5px;
        }
    </style>
</head>
<body>
    <div class="invoice-container">
        <!-- HEADER -->
        <div class="header">
            <div>
                <div class="company-logo">MaajaisiCare</div>
                <div class="company-tagline">Services at your doorstep</div>
                <div class="company-meta">
                    <strong>MaajaisiCare</strong><br>
                    B-26 Satyawati Colony, Ashok Vihar Phase 3, Near Laxmibai College, New Delhi - 110052<br>
                    Phone: +91 93104 47686 &nbsp;|&nbsp; Email: support@majaisicare.com<br>
                    GSTIN: ${effectiveCompanyGstin} (State: ${effectiveCompanyStateCode}) &nbsp;|&nbsp; Web: www.majaisicare.com
                </div>
            </div>
            <div class="invoice-badge-block">
                <div class="invoice-title">Tax Invoice</div>
                <div class="invoice-meta-row">Invoice No: <strong>#${formattedInvoiceNo}</strong></div>
                <div class="invoice-meta-row">Invoice Date: <strong>${formattedInvoiceDate}</strong></div>
                <div class="invoice-meta-row">Order No: <strong>${rentalOrderNumber}</strong></div>
                <div class="invoice-meta-row">Type: <strong>${rentalInvoiceType === 'advance' ? 'Advance Payment Invoice' : rentalInvoiceType === 'balance' ? 'Balance Clearance Invoice' : 'Rental Renewal Invoice'}</strong></div>
                <div>
                    <span class="status-pill ${isFullyPaid ? 'status-paid' : invoicePaid > 0 ? 'status-partial' : 'status-unpaid'}">
                        ${paymentStatusBadge}
                    </span>
                </div>
            </div>
        </div>

        <!-- BILLED TO & BOOKING DETAILS -->
        <div class="billed-grid">
            <div class="info-card accent">
                <div class="info-card-title">Billed To (Client / Hirer)</div>
                <div class="info-card-name">${clientdetails.name || "Valued Client"}</div>
                <div class="info-card-line">&#128241; ${clientdetails.phone || "N/A"} &nbsp;|&nbsp; &#9993; ${clientdetails.email || "N/A"}</div>
                <div class="info-card-line">&#128205; ${fullAddress || "N/A"}</div>
                ${clientdetails.documents?.documentType ? `<div class="info-card-line">KYC ID: <strong>${clientdetails.documents.documentType.toUpperCase()}</strong> (${clientdetails.documents.documentNumber || "Verified"})</div>` : ""}
            </div>
            <div class="info-card">
                <div class="info-card-title">Rental Period &amp; Booking Details</div>
                <div class="info-card-line"><strong>Rental Period:</strong> ${startDateFormatted} &ndash; ${endDateFormatted}</div>
                <div class="info-card-line"><strong>Tenure Duration:</strong> ${durationText}</div>
                <div class="info-card-line"><strong>Payment Mode:</strong> ${paymentMethod ? paymentMethod.toUpperCase() : "CASH"}</div>
                ${placeOfSupplyLabel ? `<div class="info-card-line"><strong>Place of Supply:</strong> ${placeOfSupplyLabel} (${effectiveIsSameState ? "Intra-State: CGST + SGST" : "Inter-State: IGST"})</div>` : ""}
                ${transactionId ? `<div class="info-card-line"><strong>Transaction Ref:</strong> ${transactionId}</div>` : ""}
                <div class="info-card-line" style="color: #0f766e; font-weight: 600; margin-top: 4px;">Service at your doorstep delivery</div>
            </div>
        </div>

        <!-- ITEMS TABLE (STRICTLY RENTAL CHARGES, NO DEPOSIT) -->
        <table>
            <thead>
                <tr>
                    <th style="width: 30px;">#</th>
                    <th>Equipment Description &amp; HSN/SAC</th>
                    <th style="width: 68px; text-align: center;">Duration</th>
                    <th style="width: 38px; text-align: center;">Qty</th>
                    <th style="width: 88px; text-align: right;">Offer / Base</th>
                    <th style="width: 72px; text-align: center;">GST</th>
                    <th style="width: 88px; text-align: right;">Final Rate</th>
                    <th style="width: 96px; text-align: right;">Total Amount</th>
                </tr>
            </thead>
            <tbody>
                ${itemsHtml || `<tr><td colspan="8" style="text-align: center; color: #64748b;">No equipment items found</td></tr>`}
            </tbody>
        </table>

        <!-- CALCULATION & BANK DETAILS -->
        <div class="calculation-section">
            <div class="bank-details-box">
                <div class="bank-title">Bank Transfer Details (For Online / Balance Payment)</div>
                <div class="bank-row"><strong>Account Name:</strong> MaajaisiCare</div>
                <div class="bank-row"><strong>Bank Name:</strong> ${process.env.COMPANY_BANK_NAME || "Shared on confirmation"}</div>
                <div class="bank-row"><strong>Account No:</strong> ${process.env.COMPANY_BANK_ACCOUNT || "Shared on confirmation"}</div>
                <div class="bank-row"><strong>IFSC Code:</strong> ${process.env.COMPANY_BANK_IFSC || "Shared on confirmation"}</div>
                <div class="bank-row"><strong>Branch:</strong> ${process.env.COMPANY_BANK_BRANCH || "New Delhi"}</div>
                <div class="bank-row" style="margin-top: 6px;">
                    <span class="upi-badge">UPI: ${process.env.COMPANY_UPI_ID || "Shared on confirmation"}</span>
                </div>
            </div>

            <div class="summary-box">
                <div class="summary-row">
                    <span>Taxable Base Value (SAC 997312):</span>
                    <span style="font-weight: 600; color: #0f172a;">${formatCurrency(totalTaxableValue)}</span>
                </div>
                ${effectiveIsSameState ? `
                <div class="summary-row">
                    <span>CGST${singleHalfRate !== null ? ` (${singleHalfRate}%)` : ""}:</span>
                    <span style="font-weight: 600; color: #0f766e;">+ ${formatCurrency(totalTaxSplit.cgstAmount)}</span>
                </div>
                <div class="summary-row">
                    <span>SGST${singleHalfRate !== null ? ` (${singleHalfRate}%)` : ""}:</span>
                    <span style="font-weight: 600; color: #0f766e;">+ ${formatCurrency(totalTaxSplit.sgstAmount)}</span>
                </div>
                ` : `
                <div class="summary-row">
                    <span>IGST${singleGstRate !== null ? ` (${singleGstRate}%)` : ""}:</span>
                    <span style="font-weight: 600; color: #0f766e;">+ ${formatCurrency(totalTaxSplit.igstAmount)}</span>
                </div>
                `}
                ${overdueCleared > 0 ? `
                <div class="summary-row">
                    <span>Previous Overdue Balance Settled:</span>
                    <span style="font-weight: 600; color: #b45309;">+ ${formatCurrency(overdueCleared)}</span>
                </div>
                ` : ""}
                <div class="summary-row total">
                    <span>Total Invoice Amount (incl. GST):</span>
                    <span>${formatCurrency(invoiceTotal)}</span>
                </div>
                <div class="summary-row paid">
                    <span>Amount Paid on Invoice:</span>
                    <span>- ${formatCurrency(invoicePaid)}</span>
                </div>
                <div class="summary-row due">
                    <span>Balance Outstanding Due:</span>
                    <span>${formatCurrency(invoiceDue)}</span>
                </div>
            </div>
        </div>

        <!-- NOTES -->
        <div class="notes-section">
            <div class="notes-title">Important Terms &amp; Declarations:</div>
            1. This document serves as an official Tax Invoice &amp; Payment Receipt issued under the GST Act for Medical Equipment Rental Services (SAC 997312).<br>
            2. Outstanding rental dues (if any) must be cleared prior to handover or on the scheduled billing dates.<br>
            3. MaajaisiCare delivers prompt healthcare equipment and services directly at your doorstep.<br>
            4. This is a computer-generated tax document and does not require a physical signature for digital transactions.
        </div>

        <!-- FOOTER SIGNATURES -->
        <div class="footer-signatures">
            <div class="sig-block">
                <div style="height: 38px;"></div>
                <div class="sig-line">Hirer / Client Signature</div>
            </div>
            <div class="sig-block">
                <div class="digital-seal-box">
                    [ Digitally Verified &amp; Sealed ]
                </div>
                <div class="sig-line">MaajaisiCare</div>
            </div>
        </div>
    </div>
</body>
</html>`;
};

module.exports = {
    generateRentalInvoiceTemplate
};
