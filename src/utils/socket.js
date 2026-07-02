const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../config/serverConfig");

let io;

function parseCookies(cookieHeader) {
    if (!cookieHeader) return {};
    const list = {};
    cookieHeader.split(';').forEach(cookie => {
        let parts = cookie.split('=');
        list[parts.shift().trim()] = decodeURI(parts.join('='));
    });
    return list;
}

module.exports = {
    init: (server) => {
        io = require("socket.io")(server, {
            cors: {
                origin: [
                    'https://www.safehandlifecare.com',
                    'https://safehandlifecare.com',
                    'http://localhost:3000',
                    'https://safehandwebsite.vercel.app'
                ],
                credentials: true,
                methods: ["GET", "POST"]
            }
        });

        io.on("connection", (socket) => {
            console.log(` New Client Connected: ${socket.id}`);

            // Worker joins their private room based on workerId
            socket.on("join_worker", (workerId) => {
                if (workerId) {
                    socket.join(workerId.toString());
                    console.log(`👷 Worker joined room: ${workerId}`);
                }
            });

            // Client/Worker joins the room for a specific jobCard
            socket.on("joinjobRoom", (jobCardId, ack) => {
                if (jobCardId) {
                    socket.join("job" + jobCardId);
                    console.log(`🚪 Client joined job room: job${jobCardId}`);
                    if (typeof ack === "function") {
                        ack({ success: true, message: `Joined room job${jobCardId}` });
                    }
                } else {
                    if (typeof ack === "function") {
                        ack({ success: false, message: "jobCardId is required" });
                    }
                }
            });

            // Update tracking status
            socket.on("update_tracking_status", async (data, ack) => {
                try {
                    const { jobCardId, workerId, status } = data;
                    if (!jobCardId || !workerId || !status) {
                        throw new Error("Missing required fields: jobCardId, workerId, status");
                    }
                    const jobcartService = require("../services/jobcartservice");
                    
                    const updatedJobCard = await jobcartService.updateTrackingStatusService(jobCardId, workerId, status);
                    
                    const room = "job" + jobCardId;
                    const ioInstance = module.exports.getIo();
                    ioInstance.to(room).emit("tracking_update", {
                        ontimeTrackingstatus: updatedJobCard.ontimeTrackingstatus,
                        message: `Tracking status updated to ${status}`
                    });
                    
                    if (typeof ack === "function") {
                        ack({ success: true, data: updatedJobCard });
                    }
                } catch (error) {
                    console.error("Error in update_tracking_status socket:", error.message);
                    if (typeof ack === "function") {
                        ack({ success: false, message: error.message });
                    }
                }
            });

            // Request OTP
            socket.on("request_otp", async (data, ack) => {
                try {
                    const { jobCardId, workerId, serviceType, type } = data;
                    if (!jobCardId || !workerId) {
                        throw new Error("Missing required fields: jobCardId, workerId");
                    }
                    const attendenceWorkerService = require("../services/AttendenceWorker");
                    const response = await attendenceWorkerService.requestAttendanceOtpService({
                        jobCardId,
                        workerId,
                        serviceType,
                        type
                    });
                    if (typeof ack === "function") {
                        ack(response);
                    }
                } catch (error) {
                    console.error("Error in request_otp socket:", error.message);
                    if (typeof ack === "function") {
                        ack({ success: false, message: error.message });
                    }
                }
            });

            // Verify OTP / Complete job
            socket.on("verify_otp", async (data, ack) => {
                try {
                    const { jobCardId, workerId, otp, type, serviceType } = data;
                    if (!jobCardId || !workerId || !otp) {
                        throw new Error("Missing required fields: jobCardId, workerId, otp");
                    }
                    const attendenceWorkerService = require("../services/AttendenceWorker");
                    const response = await attendenceWorkerService.verifyAttendanceOtpService({
                        jobCardId,
                        workerId,
                        otp,
                        type,
                        serviceType
                    });
                    
                    // Broadcast tracking update to job room
                    const room = "job" + jobCardId;
                    const ioInstance = module.exports.getIo();
                    ioInstance.to(room).emit("tracking_update", {
                        ontimeTrackingstatus: "jobcompleted",
                        message: "Service completed and verified"
                    });
                    
                    if (typeof ack === "function") {
                        ack(response);
                    }
                } catch (error) {
                    console.error("Error in verify_otp socket:", error.message);
                    if (typeof ack === "function") {
                        ack({ success: false, message: error.message });
                    }
                }
            });

            // Admin joins admin room (Requires verification)
            socket.on("join_admin", (tokenFromClient) => {
                try {
                    const cookieHeader = socket.handshake.headers.cookie;
                    const cookies = parseCookies(cookieHeader);
                    const token = tokenFromClient || cookies.adminToken || socket.handshake.query?.adminToken;
                    
                    if (!token) {
                        console.log("Unauthorized: join_admin failed - No token found");
                        socket.emit("auth_error", { message: "Unauthorized: No token found" });
                        return;
                    }

                    const decoded = jwt.verify(token, JWT_SECRET);
                    if (decoded && decoded.role === "admin") {
                        socket.join("admin_room");
                        console.log(` Admin joined room: admin_room (User ID: ${decoded.id || decoded.name})`);
                        socket.emit("auth_success", { message: "Successfully joined admin room" });
                    } else {
                        console.log("Forbidden: join_admin failed - User role is not admin");
                        socket.emit("auth_error", { message: "Forbidden: Not an admin" });
                    }
                } catch (err) {
                    console.log("Unauthorized: join_admin failed - Invalid token", err.message);
                    socket.emit("auth_error", { message: "Unauthorized: Invalid token" });
                }
            });

            socket.on("disconnect", () => {
                console.log(" Client Disconnected");
            });
        });

        return io;
    },

    getIo: () => {
        if (!io) {
            throw new Error("Socket.io not initialized!");
        }
        return io;
    }
};
