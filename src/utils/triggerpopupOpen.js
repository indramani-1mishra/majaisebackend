const corn = require('node-cron');
const workerleadRepo = require('../repository/workerleadRepo')
const { getIo } = require("./socket");


const triggerpopupOpen = async () => {

    corn.schedule('* * * * *', async () => {
        try {
            const io = getIo();
            if (!io) return;

            const leads = await workerleadRepo.findScheduledLeads();
            if (leads && leads.length > 0) {
                for (let i = 0; i < leads.length; i++) {
                    const hrId = leads[i]?.assignedHr?._id?.toString() || (typeof leads[i]?.assignedHr === "string" ? leads[i]?.assignedHr : null);
                    const alertData = [{
                        message: "Scheduled lead call is due now!",
                        leadId: leads[i]._id,
                        hrId: hrId,
                        hrName: leads[i]?.assignedHr?.name || "HR Team",
                        status: leads[i]?.status,
                        callStatus: leads[i]?.callStatus,
                        workername: leads[i]?.name,
                        phoneNumber: leads[i]?.phone,
                        scheduleDateTime: leads[i]?.scheduledCallDateAndTime
                    }];

                    if (hrId) {
                        io.to(hrId).emit('find_Sceduled_Leads', alertData);
                    }
                    // io.to("admin_room").emit('find_Sceduled_Leads', alertData);
                    // io.emit('find_Sceduled_Leads', alertData);
                }
            }
        } catch (error) {
            console.error("Error fetching scheduled leads in popup cron:", error);
        }
    });

}

module.exports = {
    triggerpopupOpen
}