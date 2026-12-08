const fs = require('fs');
const path = require('path');

const parseCsvLine = (line) => {
    const cells = [];
    let cur = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                cur += '"';
                i++;
            } else {
                inQuotes = !inQuotes;
            }
        } else if (ch === ',' && !inQuotes) {
            cells.push(cur.trim());
            cur = '';
        } else {
            cur += ch;
        }
    }
    cells.push(cur.trim());
    return cells;
};

/**
 * Parses standard UTF-8 CSV (including Meta Leads Center CSV exports with optional BOM).
 */
const parseCsvFile = (filePath) => {
    if (!fs.existsSync(filePath)) {
        throw new Error(`File not found at path: ${filePath}`);
    }

    const content = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);

    if (lines.length === 0) {
        throw new Error('No rows found in the provided CSV file.');
    }

    const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());
    const data = [];

    for (let i = 1; i < lines.length; i++) {
        const cells = parseCsvLine(lines[i]);
        const rowObj = {};
        headers.forEach((header, colIdx) => {
            rowObj[header] = cells[colIdx] || '';
        });
        rowObj._rowIndex = i + 1;
        data.push(rowObj);
    }

    return { headers, data };
};

/**
 * Auto-detects CSV vs Microsoft XML SpreadsheetML (.xls) and parses leads.
 */
const parseLeadsFile = (filePath) => {
    const ext = path.extname(filePath).toLowerCase();
    if (ext === '.csv') {
        return parseCsvFile(filePath);
    }
    const contentHead = fs.readFileSync(filePath, 'utf8').slice(0, 500);
    if (!/<Row[\s>]/i.test(contentHead) && !/<\?xml/i.test(contentHead)) {
        return parseCsvFile(filePath);
    }
    return parseSpreadsheetXml(filePath);
};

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
        skipExistingPhone = false,
        getLeadByPhoneFn = null,
        getExistingSetsFn = null,
        last = 0,
        first = 0,
        offset = 0,
        onProgress = null
    } = options;

    if (typeof createLeadFn !== 'function') {
        throw new Error('createLeadFn must be a valid async function.');
    }

    console.log(`[Import] Starting lead extraction from: ${filePath}`);
    const { data: parsedLeads } = parseLeadsFile(filePath);
    let rawLeads = parsedLeads;
    const offsetNum = Math.max(0, Number(offset) || 0);
    if (Number(last) > 0) {
        const endIdx = Math.max(0, parsedLeads.length - offsetNum);
        const startIdx = Math.max(0, endIdx - Number(last));
        rawLeads = parsedLeads.slice(startIdx, endIdx);
        console.log(`[Import] Parsed ${parsedLeads.length} leads; slicing LAST ${rawLeads.length} rows (offset ${offsetNum}, rows ${startIdx + 1}-${endIdx}).`);
    } else if (Number(first) > 0) {
        const startIdx = Math.min(parsedLeads.length, offsetNum);
        const endIdx = Math.min(parsedLeads.length, startIdx + Number(first));
        rawLeads = parsedLeads.slice(startIdx, endIdx);
        console.log(`[Import] Parsed ${parsedLeads.length} leads; slicing FIRST ${rawLeads.length} rows (offset ${offsetNum}, rows ${startIdx + 1}-${endIdx}).`);
    } else {
        console.log(`[Import] Parsed ${parsedLeads.length} leads from spreadsheet.`);
    }

    let existingPhonesSet = null;
    let existingFbIdsSet = null;
    if (skipExistingPhone && typeof getExistingSetsFn === 'function') {
        const loadedSets = await getExistingSetsFn();
        existingPhonesSet = loadedSets?.phones || new Set();
        existingFbIdsSet = loadedSets?.facebookLeadIds || new Set();
        console.log(`[Import] Loaded existing index for duplicate check: ${existingPhonesSet.size} phones, ${existingFbIdsSet.size} FB IDs.`);
    }

    const summary = {
        totalInFile: parsedLeads.length,
        targetSliceCount: rawLeads.length,
        processed: 0,
        created: 0,
        updated: 0,
        skippedExistingPhone: 0,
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

        // Phone Number (supports XLS phone_number / phone and CSV Phone / Secondary phone number / WhatsApp number)
        const rawPhone =
            row.phone_number ||
            row.phone ||
            row['secondary phone number'] ||
            row['whatsapp number'] ||
            '';
        const cleanPhone =
            sanitizeIndianMobile(row.phone_number || row.phone) ||
            sanitizeIndianMobile(row['secondary phone number']) ||
            sanitizeIndianMobile(row['whatsapp number']);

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
            if (skipExistingPhone) {
                if (existingPhonesSet && existingPhonesSet.has(cleanPhone)) {
                    summary.skippedExistingPhone++;
                    if (onProgress) {
                        onProgress(i + 1, rawLeads.length, { status: 'skipped_existing_phone', name, phone: cleanPhone });
                    }
                    continue;
                }
                if (facebookLeadId && existingFbIdsSet && existingFbIdsSet.has(facebookLeadId)) {
                    summary.skippedDuplicateFbId++;
                    if (onProgress) {
                        onProgress(i + 1, rawLeads.length, { status: 'skipped_duplicate_fb', name, phone: cleanPhone });
                    }
                    continue;
                }
                if (!existingPhonesSet && typeof getLeadByPhoneFn === 'function') {
                    const existingPhoneLead = await getLeadByPhoneFn(cleanPhone);
                    if (existingPhoneLead) {
                        summary.skippedExistingPhone++;
                        if (onProgress) {
                            onProgress(i + 1, rawLeads.length, { status: 'skipped_existing_phone', name, phone: cleanPhone });
                        }
                        continue;
                    }
                }
            }

            const result = await createLeadFn(leadPayload);
            if (existingPhonesSet) existingPhonesSet.add(cleanPhone);
            if (facebookLeadId && existingFbIdsSet) existingFbIdsSet.add(facebookLeadId);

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
            console.log(`[Import Progress] ${i + 1}/${rawLeads.length} leads processed... (Created: ${summary.created}, Updated: ${summary.updated}, Skipped Phone: ${summary.skippedExistingPhone}, Skipped FB ID: ${summary.skippedDuplicateFbId}, Invalid Phone: ${summary.invalidPhone})`);
        }
    }

    console.log(`\n=================== IMPORT SUMMARY ===================`);
    console.log(`Total Leads in File   : ${summary.totalInFile}`);
    console.log(`Total Processed       : ${summary.processed}`);
    console.log(`Successfully Created  : ${summary.created}`);
    console.log(`Updated Existing Phone: ${summary.updated}`);
    console.log(`Skipped (Phone Exists): ${summary.skippedExistingPhone}`);
    console.log(`Skipped (FB ID Exists): ${summary.skippedDuplicateFbId}`);
    console.log(`Invalid Phone Format  : ${summary.invalidPhone}`);
    console.log(`Failed with Errors    : ${summary.failed}`);
    console.log(`======================================================\n`);

    return summary;
};

module.exports = {
    parseSpreadsheetXml,
    parseCsvFile,
    parseLeadsFile,
    sanitizeIndianMobile,
    importWorkerLeadsFromXls
};
