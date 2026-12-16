const adminRepo = require("../repository/adminrepository");
const leadcounterRepo = require('../repository/leadcounterrepo')
async function findnextAvailableStaff() {
    try {
        const staffIds = await adminRepo.findActiveStaff();
        const count = await leadcounterRepo.getNextCounter();
        if (staffIds.length == 0) {
            return "NO STAFF AVAILABLE";
        }
        const hrIndex = count.counter % staffIds.length;
        return staffIds[hrIndex];
    } catch (error) {
        return error.message;
    }
}

async function findNextAvailableJrStaff(staffId) {
    try {
        const staffIds = await adminRepo.findActiveJrStaff(staffId);
        const count = await leadcounterRepo.getNextCounter();
        if (staffIds.length === 0) {
            return "NO STAFF AVAILABLE";
        }
        const hrIndex = count.staffcounter % staffIds.length;
        return staffIds[hrIndex];
    } catch (error) {
        return error.message;
    }
}

/**
 * Assigns an active staff member matching lead city via partial match on managing_City,
 * rotating via round-robin if multiple staff match the city, and falling back to
 * global active-staff round-robin if no staff manages the city or city is empty.
 */
async function findAvailableStaffByCity(city) {
    try {
        const normalizedCity = String(city || "").trim();
        if (normalizedCity) {
            const matchedStaff = await adminRepo.findActiveStaffByCity(normalizedCity);
            if (Array.isArray(matchedStaff) && matchedStaff.length === 1) {
                return matchedStaff[0]._id;
            }
            if (Array.isArray(matchedStaff) && matchedStaff.length > 1) {
                const count = await leadcounterRepo.getNextCounter();
                const counterVal = Number(count?.counter) || 0;
                const hrIndex = counterVal % matchedStaff.length;
                return matchedStaff[hrIndex]._id;
            }
        }

        return await findnextAvailableStaff();
    } catch (error) {
        return error.message;
    }
}

module.exports = { findnextAvailableStaff, findNextAvailableJrStaff, findAvailableStaffByCity };