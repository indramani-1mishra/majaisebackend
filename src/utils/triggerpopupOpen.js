const corn = require('node-cron');
const workerleadRepo = require('../repository/workerleadRepo')
const { getIo } = require("./socket");


const triggerpopupOpen = async () => {

    corn.schedule('* * * * *', async () => {
        try {
            const io = getIo();
            const leads = await workerleadRepo.findScheduledLeads();
            if (leads.length > 0) {
                for (let i = 0; i < leads.length; i++) {
                    io.to(leads[i]?.assignedHr?._id?.toString()).emit('find_Sceduled_Leads', [{
                        message: "HR have a scheduled lead",
                        leadId: leads[i]._id,
                        hrId: leads[i]?.assignedHr?._id?.toString(),
                        hrName: leads[i]?.assignedHr?.name,
                        status: leads[i]?.status,
                        callStatus: leads[i]?.callStatus,
                        workername: leads[i]?.name,
                        phoneNumber: leads[i]?.phone,
                        scheduleDateTime: leads[i]?.scheduledCallDateAndTime
                    }]);
                }
            }
        } catch (error) {
            console.error("Error fetching leads:", error);
        }
    });

}

module.exports = {
    triggerpopupOpen
}