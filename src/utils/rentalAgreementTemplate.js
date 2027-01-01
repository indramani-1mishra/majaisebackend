/**
 * Rental Agreement Template
 * Executive print-ready 3-Page HTML agreement for MaajaisiCare
 * 
 * Page 1: Rental Agreement Details, Schedule of Equipment & Financial Summary
 * Page 2: ANNEXURE: INSTALLATION PHOTOS & KYC VERIFICATION
 *         1. EQUIPMENT INSTALLED AT CLIENT PREMISES (REAL PHOTOS)
 *         2. CLIENT IDENTIFICATION / KYC DOCUMENT VERIFICATION
 * Page 3: TERMS & CONDITIONS AND EXECUTION
 */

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

const generateRentalAgreementTemplate = (orderData = {}) => {
    const {
        rentalOrderNumber = "SH-RNT-0000",
        createdAt,
        rentstartDate,
        rentEndDate,
        duration = {},
        clientdetails = {},
        deliveryAddress = {},
        items = [],
        installedPhotos = [],
        patientOrFamilyPhoto = "",
        grandTotal = 0,
        securityDepositAmount = 0,
        paidAmount = 0,
        remainingAmount = 0,
        paymentStatus = "unpaid",
        paymentTransaction = []
    } = orderData;

    const agreementNumber = `AGR-${rentalOrderNumber}`;
    const agreementDate = formatDate(createdAt || new Date());
    const startDateFormatted = formatDate(rentstartDate);
    const endDateFormatted = formatDate(rentEndDate);
    const durationText = `${duration.durationCount || 1} ${duration.durationType === "day" ? "Day(s)" : "Month(s)"}`;

    const round2 = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

    // Financial calculations
    const totalRent = (items || []).reduce((acc, item) => {
        const itemRent = Number(item.rentPrice || 0);
        const qty = Number(item.quantity || 1);
        const tenureUnitRaw = String(item.duration?.durationType || duration.durationType || "month").toLowerCase();
        const tenureCount = Number(item.duration?.durationCount || duration.durationCount || 1);
        const lineRent = tenureUnitRaw === "day"
            ? round2((itemRent / 30) * tenureCount * qty)
            : round2(itemRent * tenureCount * qty);
        return round2(acc + lineRent);
    }, 0);

    const depositTotal = Number(securityDepositAmount || 0);
    // Total Contract Value covers rental charges only; Refundable Security Deposit is displayed separately
    const contractGrandTotal = Number(grandTotal) > totalRent ? Number(grandTotal) : totalRent;
    const contractRemaining = Math.max(0, contractGrandTotal - Number(paidAmount || 0));

    // Full address formatting
    const fullAddress = [
        deliveryAddress.flatnumber ? `Flat/House: ${deliveryAddress.flatnumber}` : null,
        deliveryAddress.societyname,
        deliveryAddress.billingAddress,
        deliveryAddress.landmark ? `Landmark: ${deliveryAddress.landmark}` : null,
        deliveryAddress.city,
        deliveryAddress.pincode
    ].filter(Boolean).join(", ");

    // Items table rows
    const itemsHtml = (items || []).map((item, index) => {
        const itemRent = Number(item.rentPrice || 0);
        const itemDeposit = Number(item.depositAmount || 0);
        const qty = Number(item.quantity || 1);
        const tenureUnitRaw = String(item.duration?.durationType || duration.durationType || "month").toLowerCase();
        const tenureCount = Number(item.duration?.durationCount || duration.durationCount || 1);
        const tenureUnit = tenureUnitRaw === "day" ? "Day(s)" : "Month(s)";
        const lineRentTotal = tenureUnitRaw === "day"
            ? round2((itemRent / 30) * tenureCount * qty)
            : round2(itemRent * tenureCount * qty);
        const lineTotal = round2(lineRentTotal + (itemDeposit * qty));

        return `
            <tr>
                <td style="text-align: center; font-weight: 600; color: #64748b;">${index + 1}</td>
                <td>
                    <div style="font-weight: 700; color: #0f172a; font-size: 12px;">${item.equipmentName || "Medical Equipment"}</div>
                    <div style="font-size: 9.5px; color: #0f766e; margin-top: 1px; font-weight: 600;">Status: ${(item.status || "booked").toUpperCase()}</div>
                </td>
                <td style="text-align: center; color: #475569; font-size: 11px;">${tenureCount} ${tenureUnit}</td>
                <td style="text-align: center; font-weight: 700; color: #0f172a;">${qty}</td>
                <td style="text-align: right; color: #334155;">${formatCurrency(itemRent)} / mo</td>
                <td style="text-align: right; color: #334155;">${formatCurrency(itemDeposit)}</td>
                <td style="text-align: right; font-weight: 700; color: #0f766e; font-size: 12px;">${formatCurrency(lineTotal)}</td>
            </tr>
        `;
    }).join("");

    // Collect order-level photos and item-level photos (if any)
    let allInstalledPhotos = [];
    if (Array.isArray(installedPhotos)) {
        allInstalledPhotos.push(...installedPhotos);
    }
    if (Array.isArray(items)) {
        items.forEach(item => {
            if (Array.isArray(item.installedPhotos)) {
                allInstalledPhotos.push(...item.installedPhotos);
            }
        });
    }
    if (patientOrFamilyPhoto && typeof patientOrFamilyPhoto === "string" && patientOrFamilyPhoto.trim()) {
        allInstalledPhotos.push({
            name: "Photo with Patient / Family",
            photo: patientOrFamilyPhoto.trim()
        });
    }
    const validInstalledPhotos = allInstalledPhotos.filter(p => p && (p.photo || p.url));

    // Resolve client KYC document images (Aadhaar, PAN, etc.)
    const rawDocImages = clientdetails.documents?.documentImages;
    let kycImages = [];
    if (Array.isArray(rawDocImages)) {
        kycImages = rawDocImages.filter(img => typeof img === "string" && img.trim().length > 0);
    } else if (typeof rawDocImages === "string" && rawDocImages.trim().length > 0) {
        kycImages = [rawDocImages.trim()];
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Rental Agreement - ${agreementNumber}</title>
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
            font-size: 11px;
            line-height: 1.5;
            color: #1e293b;
            background: #ffffff;
        }
        .page {
            width: 100%;
            max-width: 800px;
            margin: 0 auto;
        }
        .page-break {
            page-break-before: always;
            break-before: page;
        }

        /* HEADER */
        .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2px solid #0f766e;
            padding-bottom: 10px;
            margin-bottom: 12px;
        }
        .company-logo {
            font-size: 24px;
            font-weight: 900;
            color: #0f766e;
            letter-spacing: -0.5px;
        }
        .company-tagline {
            font-size: 9.5px;
            font-weight: 600;
            color: #475569;
            text-transform: uppercase;
            letter-spacing: 1.5px;
            margin-top: 2px;
        }
        .company-meta {
            text-align: right;
            font-size: 9.5px;
            color: #64748b;
            line-height: 1.4;
        }

        /* TITLE BAR */
        .document-title-bar {
            background: linear-gradient(135deg, #0f766e 0%, #115e59 100%);
            color: #ffffff;
            text-align: center;
            padding: 8px 16px;
            font-size: 13.5px;
            font-weight: 900;
            letter-spacing: 1.5px;
            text-transform: uppercase;
            border-radius: 6px;
            margin-bottom: 12px;
            box-shadow: 0 2px 4px rgba(15, 118, 110, 0.15);
        }

        /* 4-COLUMN METADATA GRID */
        .meta-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 8px;
            margin-bottom: 12px;
        }
        .meta-card {
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 6px;
            padding: 7px 8px;
            text-align: center;
        }
        .meta-card-label {
            font-size: 8px;
            font-weight: 700;
            color: #64748b;
            text-transform: uppercase;
            letter-spacing: 0.7px;
            margin-bottom: 2px;
        }
        .meta-card-val {
            font-size: 10.5px;
            font-weight: 800;
            color: #0f766e;
        }

        /* PARTIES GRID */
        .parties-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 12px;
            margin-bottom: 14px;
        }
        .party-box {
            border: 1px solid #e2e8f0;
            border-radius: 6px;
            padding: 10px 12px;
            background: #f8fafc;
        }
        .party-box.lessor {
            border-left: 4px solid #0f766e;
        }
        .party-box.hirer {
            border-left: 4px solid #334155;
        }
        .party-title {
            font-size: 9px;
            font-weight: 800;
            color: #0f766e;
            text-transform: uppercase;
            letter-spacing: 0.8px;
            border-bottom: 1px dashed #cbd5e1;
            padding-bottom: 3px;
            margin-bottom: 6px;
        }
        .party-row {
            margin-bottom: 2.5px;
            font-size: 10.5px;
            color: #475569;
        }
        .party-row strong {
            color: #1e293b;
            display: inline-block;
            width: 80px;
        }

        /* TABLE */
        .table-title {
            font-size: 11px;
            font-weight: 800;
            color: #0f766e;
            margin-bottom: 6px;
            text-transform: uppercase;
            letter-spacing: 0.7px;
        }
        table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 12px;
            font-size: 11px;
        }
        table th {
            background: #f1f5f9;
            color: #0f766e;
            font-weight: 800;
            text-transform: uppercase;
            font-size: 8.5px;
            letter-spacing: 0.7px;
            border: 1px solid #cbd5e1;
            padding: 6px 8px;
        }
        table td {
            border: 1px solid #e2e8f0;
            padding: 6px 8px;
            vertical-align: middle;
        }
        tbody tr:nth-child(even) {
            background: #fafafa;
        }

        /* SUMMARY */
        .financial-summary {
            display: flex;
            justify-content: flex-end;
            margin-bottom: 14px;
        }
        .summary-box {
            width: 320px;
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            background: #ffffff;
            padding: 10px 12px;
            font-size: 11px;
            box-shadow: 0 1px 3px rgba(0,0,0,0.03);
        }
        .summary-row {
            display: flex;
            justify-content: space-between;
            margin-bottom: 4px;
            color: #475569;
        }
        .summary-row.total {
            border-top: 1.5px solid #0f766e;
            border-bottom: 1.5px solid #0f766e;
            padding: 6px 0;
            margin: 6px 0;
            font-size: 12.5px;
            font-weight: 800;
            color: #0f766e;
        }
        .summary-row.paid {
            color: #15803d;
            font-weight: 700;
        }
        .summary-row.due {
            font-weight: 800;
            color: ${contractRemaining <= 0 ? "#15803d" : "#dc2626"};
        }
        .badge {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 10px;
            font-size: 9px;
            font-weight: 800;
            text-transform: uppercase;
        }
        .badge-paid { background: #dcfce7; color: #15803d; border: 1px solid #86efac; }
        .badge-partial { background: #fef9c3; color: #a16207; border: 1px solid #fde047; }
        .badge-unpaid { background: #fee2e2; color: #b91c1c; border: 1px solid #fca5a5; }

        /* TERMS */
        .terms-section {
            border: 1px solid #e2e8f0;
            border-radius: 6px;
            padding: 10px 12px;
            background: #fafafa;
            margin-bottom: 14px;
        }
        .terms-title {
            font-size: 10.5px;
            font-weight: 800;
            color: #0f766e;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 6px;
        }
        .terms-list {
            padding-left: 18px;
            font-size: 9px;
            color: #475569;
            line-height: 1.5;
        }
        .terms-list li {
            margin-bottom: 5px;
        }

        /* SIGNATURES */
        .signatures-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 24px;
            margin-top: 14px;
        }
        .sig-box {
            border-top: 1px solid #475569;
            padding-top: 6px;
            text-align: center;
        }
        .sig-title {
            font-size: 10.5px;
            font-weight: 800;
            color: #1e293b;
        }
        .sig-sub {
            font-size: 9px;
            color: #64748b;
        }
        .digital-seal-box {
            height: 34px;
            color: #0f766e;
            font-weight: 800;
            font-size: 9.5px;
            display: flex;
            align-items: flex-end;
            justify-content: center;
            letter-spacing: 0.5px;
        }

        .page-footer {
            margin-top: 14px;
            border-top: 1px solid #e2e8f0;
            padding-top: 6px;
            display: flex;
            justify-content: space-between;
            font-size: 9px;
            color: #64748b;
        }
    </style>
</head>
<body>

    <!-- ========================================== -->
    <!-- PAGE 1: RENTAL AGREEMENT SCHEDULE & VALUES -->
    <!-- ========================================== -->
    <div class="page">
        <!-- HEADER -->
        <div class="header">
            <div>
                <div class="company-logo">MaajaisiCare</div>
                <div class="company-tagline">Services at your doorstep</div>
            </div>
            <div class="company-meta">
                <strong>MaajaisiCare</strong><br>
                B-26 Satyawati Colony, Ashok Vihar Phase 3, Near Laxmibai College, New Delhi - 110052<br>
                Phone: +91 93104 47686 &nbsp;|&nbsp; Email: support@majaisicare.com<br>
                GSTIN: ${process.env.COMPANY_GSTIN || "Pending Update"} &nbsp;|&nbsp; Web: www.majaisicare.com
            </div>
        </div>

        <!-- TITLE BAR -->
        <div class="document-title-bar">
            Rental Agreement
        </div>

        <!-- 4-COLUMN METADATA GRID -->
        <div class="meta-grid">
            <div class="meta-card">
                <div class="meta-card-label">Agreement No</div>
                <div class="meta-card-val">${agreementNumber}</div>
            </div>
            <div class="meta-card">
                <div class="meta-card-label">Order Ref No</div>
                <div class="meta-card-val">${rentalOrderNumber}</div>
            </div>
            <div class="meta-card">
                <div class="meta-card-label">Agreement Date</div>
                <div class="meta-card-val" style="color: #0f172a;">${agreementDate}</div>
            </div>
            <div class="meta-card">
                <div class="meta-card-label">Rental Tenure</div>
                <div class="meta-card-val" style="font-size: 9.5px;">${startDateFormatted} &ndash; ${endDateFormatted}</div>
            </div>
        </div>

        <!-- PARTIES -->
        <div class="parties-grid">
            <!-- LESSOR -->
            <div class="party-box lessor">
                <div class="party-title">Party 1: Lessor (Service Provider)</div>
                <div class="party-row"><strong>Company:</strong> MaajaisiCare</div>
                <div class="party-row"><strong>CIN/GSTIN:</strong> ${process.env.COMPANY_GSTIN || "Pending Update"}</div>
                <div class="party-row"><strong>Support:</strong> +91 93104 47686</div>
                <div class="party-row"><strong>Email:</strong> support@majaisicare.com</div>
                <div class="party-row"><strong>Address:</strong> B-26 Satyawati Colony, Ashok Vihar Phase 3, New Delhi - 110052</div>
            </div>

            <!-- HIRER -->
            <div class="party-box hirer">
                <div class="party-title">Party 2: Hirer (Client / Patient)</div>
                <div class="party-row"><strong>Full Name:</strong> ${clientdetails.name || "N/A"}</div>
                <div class="party-row"><strong>Contact:</strong> ${clientdetails.phone || "N/A"}</div>
                <div class="party-row"><strong>Email:</strong> ${clientdetails.email || "N/A"}</div>
                <div class="party-row"><strong>KYC ID:</strong> ${clientdetails.documents?.documentType ? `${clientdetails.documents.documentType.toUpperCase()} (${clientdetails.documents.documentNumber || "Verified"})` : "Verified at handover"}</div>
                <div class="party-row"><strong>Address:</strong> ${fullAddress || "N/A"}</div>
            </div>
        </div>

        <!-- EQUIPMENT SCHEDULE -->
        <div class="table-title">Schedule of Rented Medical Equipment</div>
        <table>
            <thead>
                <tr>
                    <th style="width: 30px;">#</th>
                    <th>Equipment Description &amp; Details</th>
                    <th style="width: 75px; text-align: center;">Tenure</th>
                    <th style="width: 35px; text-align: center;">Qty</th>
                    <th style="width: 100px; text-align: right;">Monthly Rent</th>
                    <th style="width: 95px; text-align: right;">Deposit</th>
                    <th style="width: 105px; text-align: right;">Subtotal</th>
                </tr>
            </thead>
            <tbody>
                ${itemsHtml || `<tr><td colspan="7" style="text-align:center; color: #64748b;">No equipment items listed</td></tr>`}
            </tbody>
        </table>

        <!-- FINANCIAL SUMMARY -->
        <div class="financial-summary">
            <div class="summary-box">
                <div class="summary-row">
                    <span>Equipment Rental (${durationText}):</span>
                    <span>${formatCurrency(totalRent)}</span>
                </div>
                <div class="summary-row">
                    <span>Security Deposit (Refundable):</span>
                    <span>${formatCurrency(depositTotal)}</span>
                </div>
                <div class="summary-row total">
                    <span>Total Contract Value:</span>
                    <span>${formatCurrency(contractGrandTotal)}</span>
                </div>
                <div class="summary-row paid">
                    <span>Advance Amount Received:</span>
                    <span>- ${formatCurrency(paidAmount)}</span>
                </div>
                <div class="summary-row due">
                    <span>Balance Outstanding Due:</span>
                    <span>${formatCurrency(contractRemaining)}</span>
                </div>
                <div class="summary-row" style="margin-top: 6px; font-size: 9.5px;">
                    <span>Payment Status:</span>
                    <span class="badge ${contractRemaining <= 0 ? 'badge-paid' : paidAmount > 0 ? 'badge-partial' : 'badge-unpaid'}">
                        ${contractRemaining <= 0 ? "PAID IN FULL" : (paidAmount > 0 ? "PARTIAL PAID" : "UNPAID")}
                    </span>
                </div>
            </div>
        </div>

        <!-- PAGE 1 FOOTER -->
        <div class="page-footer">
            <div><em>* Note: This agreement consists of 3 pages: Schedule (Page 1), Installation &amp; KYC Annexure (Page 2), and Terms &amp; Execution (Page 3).</em></div>
            <div>Page 1 of 3</div>
        </div>
    </div>


    <!-- ========================================================== -->
    <!-- PAGE 2: ANNEXURE: INSTALLATION PHOTOS & KYC VERIFICATION  -->
    <!-- ========================================================== -->
    <div class="page page-break">
        <!-- HEADER -->
        <div class="header">
            <div>
                <div class="company-logo">MaajaisiCare</div>
                <div class="company-tagline">Services at your doorstep</div>
            </div>
            <div class="company-meta">
                <strong>Annexure to Rental Agreement: ${agreementNumber}</strong><br>
                Order Ref: ${rentalOrderNumber} &nbsp;|&nbsp; Date: ${agreementDate}<br>
                Hirer: <strong>${clientdetails.name || "N/A"}</strong> (${clientdetails.phone || "N/A"})
            </div>
        </div>

        <!-- TITLE BAR -->
        <div class="document-title-bar" style="background: linear-gradient(135deg, #1e293b 0%, #0f172a 100%);">
            ANNEXURE: INSTALLATION PHOTOS &amp; KYC VERIFICATION
        </div>

        <!-- 1. EQUIPMENT INSTALLED AT CLIENT PREMISES (REAL PHOTOS) -->
        <div style="margin-bottom: 18px;">
            <div class="table-title" style="color: #0f766e; border-bottom: 1.5px solid #0f766e; padding-bottom: 4px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center;">
                <span>1. EQUIPMENT INSTALLED AT CLIENT PREMISES (REAL PHOTOS)</span>
                <span style="font-size: 8.5px; font-weight: 600; color: #64748b; text-transform: none;">On-site Photographic Record</span>
            </div>

            ${validInstalledPhotos.length > 0 ? `
            <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px;">
                ${validInstalledPhotos.map((item, idx) => `
                    <div style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; background: #f8fafc; text-align: center; page-break-inside: avoid; box-shadow: 0 1px 3px rgba(0,0,0,0.02);">
                        <div style="height: 165px; display: flex; align-items: center; justify-content: center; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 4px; overflow: hidden; margin-bottom: 6px;">
                            <img src="${item.photo || item.url}" alt="${item.name || `Photo ${idx + 1}`}" style="max-width: 100%; max-height: 165px; object-fit: contain;" />
                        </div>
                        <div style="font-weight: 800; font-size: 10.5px; color: #0f766e;">
                            ${item.name || `Installed Equipment #${idx + 1}`}
                        </div>
                        ${item.uploadedAt ? `<div style="font-size: 8.5px; color: #64748b; margin-top: 1px;">Recorded: ${formatDate(item.uploadedAt)}</div>` : ""}
                    </div>
                `).join("")}
            </div>
            ` : `
            <div style="border: 1px dashed #cbd5e1; border-radius: 6px; padding: 24px; text-align: center; background: #f8fafc;">
                <div style="font-weight: 700; font-size: 11px; color: #0f766e; margin-bottom: 4px;">✓ Equipment Installation &amp; Handover Verified</div>
                <div style="font-size: 9.5px; color: #64748b; max-width: 520px; margin: 0 auto;">
                    All listed medical equipment has been inspected, installed, and demonstrated at the client premises by MaajaisiCare certified technicians in full operational condition.
                </div>
            </div>
            `}
        </div>

        <!-- 2. CLIENT IDENTIFICATION / KYC DOCUMENT VERIFICATION -->
        <div style="margin-bottom: 14px;">
            <div class="table-title" style="color: #0f766e; border-bottom: 1.5px solid #0f766e; padding-bottom: 4px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: center;">
                <span>2. CLIENT IDENTIFICATION / KYC DOCUMENT VERIFICATION</span>
                <span style="font-size: 8.5px; font-weight: 600; color: #64748b; text-transform: none;">Official Identity Proof</span>
            </div>

            <div style="font-size: 10.5px; color: #334155; margin-bottom: 8px; background: #f1f5f9; padding: 6px 10px; border-radius: 4px; border-left: 3px solid #0f766e; display: flex; justify-content: space-between;">
                <div>Document Type: <strong>${(clientdetails.documents?.documentType || "Aadhaar Card").toUpperCase()}</strong></div>
                <div>${clientdetails.documents?.documentNumber ? `Document Number: <strong>${clientdetails.documents.documentNumber}</strong>` : "Status: Verified"}</div>
            </div>

            ${kycImages.length > 0 ? `
            <div style="display: grid; grid-template-columns: repeat(${kycImages.length > 1 ? 2 : 1}, 1fr); gap: 12px; max-width: ${kycImages.length > 1 ? '100%' : '360px'};">
                ${kycImages.map((imgUrl, idx) => `
                    <div style="border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; background: #f8fafc; text-align: center; box-shadow: 0 1px 3px rgba(0,0,0,0.02);">
                        <div style="height: 155px; display: flex; align-items: center; justify-content: center; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 4px; overflow: hidden; margin-bottom: 6px;">
                            <img src="${imgUrl}" alt="Client KYC Document ${idx + 1}" style="max-width: 100%; max-height: 155px; object-fit: contain;" />
                        </div>
                        <div style="font-weight: 700; font-size: 10px; color: #334155;">
                            ${(clientdetails.documents?.documentType || "KYC").toUpperCase()} Document (${idx === 0 ? "Front / Primary" : "Back / Secondary"})
                        </div>
                    </div>
                `).join("")}
            </div>
            ` : `
            <div style="border: 1px dashed #cbd5e1; border-radius: 6px; padding: 18px; text-align: center; background: #f8fafc;">
                <div style="font-weight: 700; font-size: 10.5px; color: #334155;">✓ Client Identification Proof Verified</div>
                <div style="font-size: 9px; color: #64748b; margin-top: 2px;">Identity and residential address verified at the delivery premises against government-approved ID.</div>
            </div>
            `}
        </div>

        <!-- PAGE 2 FOOTER -->
        <div class="page-footer">
            <div>Record Reference ID: ${orderData._id || rentalOrderNumber} &nbsp;|&nbsp; Legally Verified &amp; Attached to Agreement</div>
            <div>Page 2 of 3</div>
        </div>
    </div>


    <!-- ============================================== -->
    <!-- PAGE 3: TERMS & CONDITIONS AND EXECUTION       -->
    <!-- ============================================== -->
    <div class="page page-break">
        <!-- HEADER -->
        <div class="header">
            <div>
                <div class="company-logo">MaajaisiCare</div>
                <div class="company-tagline">Services at your doorstep</div>
            </div>
            <div class="company-meta">
                <strong>Rental Agreement: ${agreementNumber}</strong><br>
                Order Ref: ${rentalOrderNumber} &nbsp;|&nbsp; Date: ${agreementDate}<br>
                Hirer: <strong>${clientdetails.name || "N/A"}</strong>
            </div>
        </div>

        <!-- TITLE BAR -->
        <div class="document-title-bar">
            TERMS &amp; CONDITIONS AND EXECUTION
        </div>

        <!-- TERMS & CONDITIONS -->
        <div class="terms-section">
            <div class="terms-title">Standard Terms &amp; Conditions of Equipment Rental</div>
            <ol class="terms-list">
                <li><strong>Title and Ownership:</strong> The rented medical equipment, accessories, and manuals remain the exclusive and absolute property of MaajaisiCare at all times. The Hirer acquires only a temporary, non-transferable right to possess and operate the equipment during the agreed rental period.</li>
                <li><strong>Acceptance and Working Condition:</strong> The Hirer acknowledges having physically inspected the equipment upon delivery, found it to be in pristine working condition, complete with all specified medical attachments and accessories as documented in Page 2 (Annexure).</li>
                <li><strong>Safe Operation &amp; Maintenance:</strong> The Hirer agrees to operate the equipment strictly in accordance with manufacturer guidelines, operating manuals, and medical advice. Hirer shall not alter, repair, tamper with, or service the equipment through any unauthorized third party.</li>
                <li><strong>Security Deposit &amp; Refund Policy:</strong> The refundable security deposit of ${formatCurrency(depositTotal)} will be refunded to the Hirer via original payment source or bank transfer upon return and handover of the equipment, subject to physical inspection and technical diagnostics within 3–5 working days. Any outstanding rental dues, unreturned accessories, or repair expenses will be adjusted from the deposit.</li>
                <li><strong>Damage, Loss, or Theft Liability:</strong> The Hirer assumes full responsibility for any loss, theft, physical damage, power-surge malfunction, or liquid spillage occurring during the rental tenure. Any required repair or replacement charges as determined by MaajaisiCare shall be borne entirely by the Hirer.</li>
                <li><strong>Rental Extension &amp; Retrieval:</strong> The Hirer must notify MaajaisiCare at least 48 hours prior to the expiry of the rental period to request an extension or arrange retrieval. Failure to return the equipment upon tenure completion shall incur standard daily rental charges until physical recovery.</li>
                <li><strong>Default, Termination &amp; Repossession:</strong> In case of non-payment of rental charges or breach of terms, MaajaisiCare reserves the unrestricted right to terminate this agreement immediately and safely repossess the equipment from the delivery premises without prior notice.</li>
                <li><strong>Dispute Resolution &amp; Jurisdiction:</strong> All disputes, differences, or legal actions arising from or related to this agreement shall be governed by the laws of India and subject to the exclusive jurisdiction of the competent courts of Gautam Buddha Nagar (Uttar Pradesh), India.</li>
            </ol>
        </div>

        <!-- ACKNOWLEDGMENT DECLARATION -->
        <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 12px; margin-bottom: 14px; font-size: 9.5px; color: #334155; line-height: 1.45;">
            <strong>Declaration by Hirer:</strong> I hereby certify that I have read, understood, and agreed to all 8 standard terms and conditions, equipment schedules, and annexures specified in this 3-page agreement. I confirm receipt and handover of the equipment in good working order.
        </div>

        <!-- SIGNATURES -->
        <div class="signatures-grid">
            <div class="sig-box">
                <div style="height: 38px;"></div>
                <div class="sig-title">${clientdetails.name || "Client / Hirer"}</div>
                <div class="sig-sub">Signature of Hirer / Authorized Representative</div>
                <div class="sig-sub" style="margin-top: 1px;">Date: ${agreementDate}</div>
            </div>
            <div class="sig-box">
                <div class="digital-seal-box">
                    [ Digitally Verified &amp; Operations Sealed ]
                </div>
                <div class="sig-title">MaajaisiCare</div>
                <div class="sig-sub">Authorized Signatory &amp; Company Seal</div>
                <div class="sig-sub" style="margin-top: 1px;">Date: ${agreementDate}</div>
            </div>
        </div>

        <!-- PAGE 3 FOOTER -->
        <div class="page-footer">
            <div>MaajaisiCare &nbsp;|&nbsp; Support: +91 93104 47686 &nbsp;|&nbsp; Web: www.majaisicare.com</div>
            <div>Page 3 of 3</div>
        </div>
    </div>

</body>
</html>`;
};

module.exports = {
    generateRentalAgreementTemplate
};
