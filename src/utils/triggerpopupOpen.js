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
                    const lead = leads[i];
                    const targetAdminId = lead?.scheduledBy?._id?.toString()
                        || (typeof lead?.scheduledBy === "string" ? lead?.scheduledBy : null);

                    if (!targetAdminId) {
                        continue;
                    }

                    const targetAdminName = lead?.scheduledBy?.name || "Admin";

                    const alertData = [{
                        message: "Scheduled lead call is due now!",
                        leadId: lead._id,
                        hrId: targetAdminId,
                        hrName: targetAdminName,
                        status: lead?.status,
                        callStatus: lead?.callStatus,
                        workername: lead?.name,
                        phoneNumber: lead?.phone,
                        scheduleDateTime: lead?.scheduledCallDateAndTime
                    }];

                    if (targetAdminId) {
                        io.to(targetAdminId).emit('find_Sceduled_Leads', alertData);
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