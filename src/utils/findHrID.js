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

module.exports = { findnextAvailableStaff, findNextAvailableJrStaff };