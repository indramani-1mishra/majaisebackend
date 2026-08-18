
const clientRefundRepo = require('../repository/clientPayementRefund');
const jobCardRepo = require('../repository/jobcartRepository');
// 1. Corrected the repository file name to ClientRepository
const clientPaymentRepo = require('../repository/ClientRepository');
const clientRepo = require('../repository/ClientRepository1');
const { sendClientRefundmessage } = require('../utils/sendClientRefundMessage');
const getdate = require('../utils/getCurrentDate');

const calculatePerDaySalary = (workerMonthlyCost, date) => {
    const attendanceDate = date || getdate();
    const [day, month, year] = attendanceDate.split("/");
    const totaldaysInthisMonth = new Date(year, month, 0).getDate();
    const perdaySalary = Math.floor(workerMonthlyCost / totaldaysInthisMonth);
    return perdaySalary;
};

const createRefund = async (data) => {
    const { amount, reason, status } = data;
    const clientId = data.clientId || data.clientid;
    const jobCardId = data.jobCardId || data.jobCardid;

    if (!amount || !reason || !status || !jobCardId) {
        throw new Error('reason status amount, jobCardId are required');
    }
    let isclientExist;
    const jobcard = await jobCardRepo.getJobCardById(jobCardId);
    if (!jobcard) {
        throw new Error('Job card not found');
    }

    const clientPayement = await clientPaymentRepo.getLatestClientPaymentByJobCardId(jobCardId);
    if (!clientPayement) {
        throw new Error('Client payment not found');
    }
    if (clientId) {
        const client = await clientRepo.getClientByIdRepository(clientId);
        if (!client) {
            throw new Error('Client not found');
        }
        isclientExist = client;
    }

    // 2. Resolve perDayCustomerCost: check if monthlyCustomerCost exists and convert, otherwise fallback to perDayCustomerCost
    let perDayCustomerCost = 0;
    if (jobcard.monthlyCustomerCost && jobcard.monthlyCustomerCost > 0) {
        const currentDateStr = getdate();
        perDayCustomerCost = calculatePerDaySalary(jobcard.monthlyCustomerCost, currentDateStr);
    } else {
        perDayCustomerCost = Number(jobcard.perDayCustomerCost);
    }
    const paidUntillDate = clientPayement.paidUntilDate;
    const serviceStart = jobcard.serviceStart;
    const requestRefundAmount = Number(amount);

    // 3. Replaced throwing plain objects with standard Error objects
    if (isNaN(perDayCustomerCost) || perDayCustomerCost <= 0) {
        throw new Error('perDayCustomerCost should be greater than 0');
    }
    if (isNaN(requestRefundAmount) || requestRefundAmount <= 0) {
        throw new Error('Refund amount should be greater than 0');
    }

    // Calculating days covered by refund
    const dayCoveredByRefund = requestRefundAmount / perDayCustomerCost;

    // 4. Fixed Date calculation using milliseconds to handle fractional days and parse raw strings safely
    const millisecondsPerDay = 24 * 60 * 60 * 1000;
    const refundDurationMs = dayCoveredByRefund * millisecondsPerDay;
    const newPaidUntilDate = new Date(new Date(paidUntillDate).getTime() - refundDurationMs);

    if (newPaidUntilDate < new Date(serviceStart)) {
        throw new Error('Refund days exceed the service start date');
    }

    console.log("New Paid Until Date:", newPaidUntilDate);

    // Update client payment details in DB
    const updateClientpayment = await clientPaymentRepo.updateClientPayment(clientPayement._id, { paidUntilDate: newPaidUntilDate });

    // 5. Updated status value to 'approved' to match clientRefundSchema validation enum
    const createRefundRecord = await clientRefundRepo.createRefund({
        client: clientId,
        jobCard: jobCardId,
        amount: requestRefundAmount,
        reason,
        status: 'approved'
    });
    const clientNumebrifExist = isclientExist?.phoneNumber || jobcard?.patientDetails?.phone;
    const clientName = isclientExist?.name || jobcard?.patientDetails?.name;
    console.log(clientNumebrifExist + "number" + clientName + "name")
    // notify users 
    if (clientNumebrifExist && clientName) {
        await sendClientRefundmessage(clientNumebrifExist, clientName, requestRefundAmount, reason)
    }

    return createRefundRecord;
};


const getRefund = async (id, type) => {
    const refund = await clientRefundRepo.getRefund(id, type);
    return refund;
};


const updateRefund = async (id, data) => {
    const refund = await clientRefundRepo.updateRefund(id, data);
    return refund;
};

const deleteRefund = async (id) => {
    const refund = await clientRefundRepo.deleteRefund(id);
    return refund;
};

const getAllRefund = async () => {
    const refund = await clientRefundRepo.getAllRefund();
    return refund;
};

module.exports = {
    createRefund,
    getRefund,
    updateRefund,
    deleteRefund,
    getAllRefund
};
