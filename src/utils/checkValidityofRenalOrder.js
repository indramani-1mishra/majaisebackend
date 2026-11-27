const cron = require("node-cron");
const RentalOrder = require("../modals/rentalOrder");
const sendRentalReminder = require('./rental_reminder');

const checkValidityOfRenTalOrdar = async () => {
    try {
        const allRenTalOrderWithStatusActive = await RentalOrder.find({
            orderStatus: "ongoing",
        }).select('rentEndDate clientdetails.name clientdetails.phone');

        for (const order of allRenTalOrderWithStatusActive) {
            try {
                if (!order?.clientdetails?.phone || !order?.rentEndDate) {
                    continue;
                }
                const today = new Date();
                const endDate = new Date(order.rentEndDate);
                const startDateInMs = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
                const endDateInMs = Date.UTC(endDate.getFullYear(), endDate.getMonth(), endDate.getDate());
                const differenceinDays = Math.ceil((endDateInMs - startDateInMs) / (1000 * 60 * 60 * 24));
                const clientName = order.clientdetails.name || 'Customer';

                if (differenceinDays <= 0) {
                    console.log(`Rental for ${clientName} has expired (${differenceinDays} days). Calling reminder...`);
                    await sendRentalReminder(order.clientdetails.phone, clientName, "expired");
                } else if (differenceinDays === 2) {
                    console.log(`Rental for ${clientName} will expire in 2 days. Calling reminder...`);
                    await sendRentalReminder(order.clientdetails.phone, clientName, "will expire in 2 days");
                }
            } catch (orderErr) {
                console.error(`[Rental Cron] Error processing order reminder for ${order?._id}:`, orderErr.message);
            }
        }
    } catch (err) {
        console.error("[Rental Cron] Error checking validity of rental orders:", err.message);
    }
};

const scheduleReminder = async () => {
    cron.schedule('0 10,22 * * *', async () => {
        await checkValidityOfRenTalOrdar();
    }, {
        timezone: "Asia/Kolkata"
    }
    );
};

module.exports = scheduleReminder;