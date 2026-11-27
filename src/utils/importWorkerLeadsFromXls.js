const fs = require('fs');
const path = require('path');

/**
 * Parses Microsoft XML SpreadsheetML (standard Meta/Facebook lead export format).
 * Extracts headers and row data into structured objects.
 */
const parseSpreadsheetXml = (filePath) => {
    if (!fs.existsSync(filePath)) {
        throw new Error(`File not found at path: ${filePath}`);
    }

    const content = fs.readFileSync(filePath, 'utf8');
    const rowRegex = /<Row[^>]*>([\s\S]*?)<\/Row>/gi;
    const cellRegex = /<Cell[^>]*>(?:<Data[^>]*>([\s\S]*?)<\/Data>)?<\/Cell>/gi;

    const rows = [];
    let match;
    while ((match = rowRegex.exec(content)) !== null) {
        const rowContent = match[1];
        const cells = [];
        let cellMatch;
        while ((cellMatch = cellRegex.exec(rowContent)) !== null) {
            cells.push(cellMatch[1] ? cellMatch[1].trim() : '');
        }
        rows.push(cells);
    }

    if (rows.length === 0) {
        throw new Error('No rows found in the provided spreadsheet file.');
    }

    const headers = rows[0].map(h => h.trim().toLowerCase());
    const data = [];

    for (let i = 1; i < rows.length; i++) {
        const cells = rows[i];
        const rowObj = {};
        headers.forEach((header, colIdx) => {
            rowObj[header] = cells[colIdx] || '';
        });
        // Store original row index (1-based for users)
        rowObj._rowIndex = i + 1;
        data.push(rowObj);
    }

    return { headers, data };
};

/**
 * Sanitizes and validates Indian 10-digit mobile number.
 * Handles numbers with +91, +1, spaces, dashes, or raw 10 digits.
 * Returns 10-digit string (e.g. "9955350931") or null if invalid.
 */
const sanitizeIndianMobile = (rawPhone) => {
    if (!rawPhone) return null;
    const digits = String(rawPhone).replace(/\D/g, '');
    if (digits.length >= 10) {
        const last10 = digits.slice(-10);
        if (/^[6-9]\d{9}$/.test(last10)) {
            return last10;
        }
    }
    return null;
};

/**
 * Core function to extract leads from XLS and import them sequentially using createLead.
 *
 * @param {string} filePath - Absolute or relative path to the XLS file.
 * @param {Function} createLeadFn - The workerleadService.createLead function.
 * @param {Object} options - Customization options.
 * @param {string} [options.defaultRole="GDA"] - Default applyForPosition enum value.
 * @param {string} [options.defaultStatus="APPLIED"] - Default lead status.
 * @param {string} [options.defaultCallStatus="PENDING"] - Default call status.
 * @param {string} [options.source="FACEBOOK"] - Lead source.
 * @param {Function} [options.onProgress] - Optional callback (current, total, info).
 */
const importWorkerLeadsFromXls = async (filePath, createLeadFn, options = {}) => {
    const {
        defaultRole = 'GDA',
        defaultStatus = 'APPLIED',
        defaultCallStatus = 'PENDING',
        source = 'FACEBOOK',
        onProgress = null
    } = options;

    if (typeof createLeadFn !== 'function') {
        throw new Error('createLeadFn must be a valid async function.');
    }

    console.log(`[Import] Starting lead extraction from: ${filePath}`);
    const { data: rawLeads } = parseSpreadsheetXml(filePath);
    console.log(`[Import] Parsed ${rawLeads.length} leads from spreadsheet.`);

    const summary = {
        totalInFile: rawLeads.length,
        processed: 0,
        created: 0,
        updated: 0,
        skippedDuplicateFbId: 0,
        invalidPhone: 0,
        failed: 0,
        errors: []
    };

    for (let i = 0; i < rawLeads.length; i++) {
        const row = rawLeads[i];
        summary.processed++;

        // Candidate Name
        const name = (row.full_name || row.candidate || row.name || 'Applicant').trim() || 'Applicant';

        // Phone Number
        const rawPhone = row.phone_number || row.phone || '';
        const cleanPhone = sanitizeIndianMobile(rawPhone);

        if (!cleanPhone) {
            summary.invalidPhone++;
            summary.errors.push({
                row: row._rowIndex,
                name,
                rawPhone,
                reason: 'Invalid or incomplete phone number (< 10 digits or non-Indian prefix)'
            });
            if (onProgress) onProgress(i + 1, rawLeads.length, { status: 'invalid_phone', name, rawPhone });
            continue;
        }

        // City / Location
        const currentCity = (row.city || row.location || '').trim();

        // Facebook Lead ID
        const facebookLeadId = (row.id || row.facebook_lead_id || row.facebookleadid || '').trim();

        const leadPayload = {
            name,
            phone: cleanPhone,
            currentCity,
            applyForPosition: defaultRole,
            status: defaultStatus,
            callStatus: defaultCallStatus,
            source,
            ...(facebookLeadId ? { facebookLeadId } : {})
        };

        try {
            const result = await createLeadFn(leadPayload);

            // createLead returns the document. If it updated by phone, it modified an existing lead.
            // Check if it was updated or newly created by checking createdAt vs updatedAt difference or isNew
            const isUpdated = result && result.createdAt && result.updatedAt &&
                new Date(result.updatedAt).getTime() - new Date(result.createdAt).getTime() > 2000;

            if (isUpdated) {
                summary.updated++;
            } else {
                summary.created++;
            }

            if (onProgress) {
                onProgress(i + 1, rawLeads.length, { status: isUpdated ? 'updated' : 'created', name, phone: cleanPhone });
            }

        } catch (err) {
            const errorMsg = err.message || String(err);

            if (errorMsg.includes('Lead already exist with this facebook lead id')) {
                summary.skippedDuplicateFbId++;
                if (onProgress) onProgress(i + 1, rawLeads.length, { status: 'skipped_duplicate_fb', name, phone: cleanPhone });
            } else {
                summary.failed++;
                summary.errors.push({
                    row: row._rowIndex,
                    name,
                    phone: cleanPhone,
                    reason: errorMsg
                });
                console.error(`[Import Error] Row ${row._rowIndex} (${cleanPhone}):`, errorMsg);
                if (onProgress) onProgress(i + 1, rawLeads.length, { status: 'failed', name, phone: cleanPhone, error: errorMsg });
            }
        }

        // Periodic logging every 50 records
        if ((i + 1) % 50 === 0 || i + 1 === rawLeads.length) {
            console.log(`[Import Progress] ${i + 1}/${rawLeads.length} leads processed... (Created: ${summary.created}, Updated: ${summary.updated}, Skipped Duplicate FB: ${summary.skippedDuplicateFbId}, Invalid Phone: ${summary.invalidPhone})`);
        }
    }

    console.log(`\n=================== IMPORT SUMMARY ===================`);
    console.log(`Total Leads in File   : ${summary.totalInFile}`);
    console.log(`Total Processed       : ${summary.processed}`);
    console.log(`Successfully Created  : ${summary.created}`);
    console.log(`Updated Existing Phone: ${summary.updated}`);
    console.log(`Skipped (FB ID Exists): ${summary.skippedDuplicateFbId}`);
    console.log(`Invalid Phone Format  : ${summary.invalidPhone}`);
    console.log(`Failed with Errors    : ${summary.failed}`);
    console.log(`======================================================\n`);

    return summary;
};

module.exports = {
    parseSpreadsheetXml,
    sanitizeIndianMobile,
    importWorkerLeadsFromXls
};
