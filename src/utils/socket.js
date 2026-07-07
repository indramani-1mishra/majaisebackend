const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../config/serverConfig");

let io;
let vcallQueue = [];
let activeCalls = {};

function sendQueuePosition(workerId) {
    const index = vcallQueue.findIndex(item => item.workerId === workerId);
    if (index !== -1) {
        io.to(vcallQueue[index].socketId).emit("queue_position_update", {
            position: index + 1,
            totalWaiting: vcallQueue.length
        });
    }
}

function broadcastQueueToAdmins() {
    io.to("admin_room").emit("queue_list_update", vcallQueue.map(item => ({
        workerId: item.workerId,
        name: item.name,
        phone: item.phone,
        requestedAt: item.requestedAt,
        socketId: item.socketId
    })));
}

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

            // 📞 Video Call Verification System

            // 1. Worker joins the vcall queue
            socket.on("join_vcall_queue", (data) => {
                const { workerId, name, phone } = data;
                if (!workerId) return;

                // Check if this worker is in an active call
                if (activeCalls[workerId]) {
                    console.log(`🔄 Worker ${name || workerId} reconnected. Resuming active call with admin.`);
                    
                    // Update worker's socket ID in active call mapping
                    activeCalls[workerId].workerSocketId = socket.id;

                    // Immediately accept call and notify worker
                    socket.emit("call_accepted_by_admin", {
                        adminSocketId: activeCalls[workerId].adminSocketId,
                        workerId
                    });

                    // Notify admin that connection is ready with new socket ID
                    io.to(activeCalls[workerId].adminSocketId).emit("call_ready", {
                        workerSocketId: socket.id,
                        workerId
                    });
                    
                    return; // Do NOT add to vcallQueue
                }

                // Prevent duplicate entries for the same worker
                vcallQueue = vcallQueue.filter(item => item.workerId !== workerId);

                vcallQueue.push({
                    workerId,
                    socketId: socket.id,
                    name: name || "Unknown Worker",
                    phone: phone || "",
                    requestedAt: new Date()
                });

                console.log(`👷 Worker ${name || workerId} joined vcall verification queue. Queue size: ${vcallQueue.length}`);

                // Send position to this worker
                sendQueuePosition(workerId);

                // Broadcast updated list to admins
                broadcastQueueToAdmins();
            });

            // 2. Admin accepts a worker from the queue
            socket.on("admin_accept_call", (data) => {
                const { workerId } = data;
                const workerEntry = vcallQueue.find(item => item.workerId === workerId);
                if (!workerEntry) {
                    socket.emit("error_message", { message: "Worker not found in queue" });
                    return;
                }

                // Notify worker that call is accepted
                io.to(workerEntry.socketId).emit("call_accepted_by_admin", {
                    adminSocketId: socket.id,
                    workerId
                });

                // Notify admin that connection is ready
                socket.emit("call_ready", {
                    workerSocketId: workerEntry.socketId,
                    workerId
                });

                // Add to active calls mapping
                activeCalls[workerId] = {
                    adminSocketId: socket.id,
                    workerSocketId: workerEntry.socketId
                };

                // Remove worker from the queue
                vcallQueue = vcallQueue.filter(item => item.workerId !== workerId);
                
                // Broadcast updated queue to remaining admins and update positions
                broadcastQueueToAdmins();
                vcallQueue.forEach(item => {
                    sendQueuePosition(item.workerId);
                });
            });

            // 3. Admin requests a specific worker to come online / join call
            socket.on("admin_request_worker_now", (data) => {
                const { workerId } = data;
                if (!workerId) return;

                io.to(workerId.toString()).emit("admin_request_vcall_join", {
                    message: "Admin is requesting you to join video call verification now."
                });
                console.log(`✉️ Admin requested worker ${workerId} to join video verification.`);
            });

            // 4. WebRTC Signaling Relay
            socket.on("send_sdp_offer", (data) => {
                const { targetSocketId, sdp } = data;
                io.to(targetSocketId).emit("receive_sdp_offer", {
                    fromSocketId: socket.id,
                    sdp
                });
            });

            socket.on("send_sdp_answer", (data) => {
                const { targetSocketId, sdp } = data;
                io.to(targetSocketId).emit("receive_sdp_answer", {
                    fromSocketId: socket.id,
                    sdp
                });
            });

            socket.on("send_ice_candidate", (data) => {
                const { targetSocketId, candidate } = data;
                io.to(targetSocketId).emit("receive_ice_candidate", {
                    fromSocketId: socket.id,
                    candidate
                });
            });

            // 5. Admin control (Mute/Unmute Worker)
            socket.on("admin_control_worker_audio", (data) => {
                const { workerSocketId, muteState } = data;
                io.to(workerSocketId).emit("worker_audio_state_change", {
                    muteState
                });
            });

            // 6. Admin ends the call (and saves verification to database)
            socket.on("admin_end_call", async (data) => {
                const { workerSocketId, workerId } = data;

                if (workerSocketId) {
                    io.to(workerSocketId).emit("call_ended_by_admin", {
                        message: "The video call verification has been completed by the admin."
                    });
                }

                // Remove from active calls
                if (workerId && activeCalls[workerId]) {
                    delete activeCalls[workerId];
                }

                try {
                    const Worker = require("../modals/workerModel");
                    const mongoose = require("mongoose");
                    let targetId = workerId;

                    if (!mongoose.Types.ObjectId.isValid(workerId)) {
                        const w = await Worker.findOne({ workerId: workerId });
                        if (w) {
                            targetId = w._id;
                        }
                    }

                    const result = await Worker.findByIdAndUpdate(
                        targetId,
                        { vcallVerification: true },
                        { new: true }
                    );

                    if (result) {
                        console.log(`✅ Worker ${workerId} verification status updated to true in database.`);
                        socket.emit("admin_end_call_success", {
                            success: true,
                            workerId,
                            message: "Worker verification saved successfully."
                        });
                    } else {
                        socket.emit("error_message", { message: "Worker not found in database" });
                    }
                } catch (err) {
                    console.error("❌ Error updating worker verification in socket:", err.message);
                    socket.emit("error_message", { message: "Failed to update verification status in database" });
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

                        // Send initial queue to the newly joined admin
                        socket.emit("queue_list_update", vcallQueue.map(item => ({
                            workerId: item.workerId,
                            name: item.name,
                            phone: item.phone,
                            requestedAt: item.requestedAt,
                            socketId: item.socketId
                        })));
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
                console.log(` Client Disconnected: ${socket.id}`);

                // Clean up worker from queue if they disconnected
                const removedWorker = vcallQueue.find(item => item.socketId === socket.id);
                if (removedWorker) {
                    vcallQueue = vcallQueue.filter(item => item.socketId !== socket.id);
                    console.log(`🔌 Worker ${removedWorker.workerId} disconnected. Removed from vcall queue.`);
                    
                    // Broadcast updated list to admins and remaining workers
                    broadcastQueueToAdmins();
                    vcallQueue.forEach(item => {
                        sendQueuePosition(item.workerId);
                    });
                }

                // Clean up active calls if admin disconnects
                Object.keys(activeCalls).forEach(workerId => {
                    if (activeCalls[workerId].adminSocketId === socket.id) {
                        console.log(`🔌 Admin disconnected. Cleaning up active call with worker: ${workerId}`);
                        // Notify worker if they are still online
                        io.to(activeCalls[workerId].workerSocketId).emit("call_ended_by_admin", {
                            message: "The video call has ended because the admin disconnected."
                        });
                        delete activeCalls[workerId];
                    }
                });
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
