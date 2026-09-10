const jwt = require("jsonwebtoken");
const { JWT_SECRET, TURN_URLS, TURN_USERNAME, TURN_CREDENTIAL } = require("../config/serverConfig");

let io;
let vcallQueue = [];
let activeCalls = {};

async function getDynamicIceServers() {
    const iceServers = [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" },
        { urls: "stun:stun2.l.google.com:19302" },
        { urls: "stun:stun3.l.google.com:19302" },
        { urls: "stun:stun4.l.google.com:19302" }
    ];

    if (TURN_URLS) {
        const urls = TURN_URLS.split(",").map(url => url.trim());
        iceServers.push({
            urls: urls,
            username: TURN_USERNAME,
            credential: TURN_CREDENTIAL
        });
    }

    return iceServers;
}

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
                origin: (origin, callback) => {
                    if (!origin) return callback(null, true);
                    const cleanOrigin = origin.toLowerCase().trim();
                    if (
                        cleanOrigin === 'https://safehandlifecare.com' ||
                        cleanOrigin === 'https://www.safehandlifecare.com' ||
                        cleanOrigin === 'http://localhost:3000' ||
                        cleanOrigin === 'http://127.0.0.1:3000' ||
                        cleanOrigin.endsWith('.safehandlifecare.com') ||
                        cleanOrigin.endsWith('.vercel.app')
                    ) {
                        return callback(null, true);
                    }
                    return callback(null, true);
                },
                credentials: true,
                methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
            },
            transports: ['polling', 'websocket'],
            allowEIO3: true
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
            socket.on("join_hr_room", (hrId) => {
                if (hrId) {
                    socket.join(hrId?.toString());
                    console.log(`👨‍💼 HR joined room: ${hrId}`);
                }
            });
            // 📞 Video Call Verification System

            // 1. Worker joins the vcall queue
            socket.on("join_vcall_queue", async (data) => {
                const { workerId, name, phone } = data;
                if (!workerId) return;

                // Check if this worker is in an active call
                if (activeCalls[workerId]) {
                    console.log(`🔄 Worker ${name || workerId} reconnected. Resuming active call with admin.`);

                    const call = activeCalls[workerId];
                    // Clear worker cleanup timeout since they returned
                    if (call.workerCleanupTimeout) {
                        clearTimeout(call.workerCleanupTimeout);
                        delete call.workerCleanupTimeout;
                        console.log(`✅ Cleared worker cleanup timeout for ${workerId}`);
                    }

                    // Update worker's socket ID in active call mapping
                    call.workerSocketId = socket.id;

                    const iceServers = await getDynamicIceServers();

                    // Immediately accept call and notify worker
                    socket.emit("call_accepted_by_admin", {
                        adminSocketId: call.adminSocketId,
                        workerId,
                        iceServers
                    });

                    // Notify admin that connection is ready with new socket ID
                    io.to(call.adminSocketId).emit("call_ready", {
                        workerSocketId: socket.id,
                        workerId,
                        iceServers
                    });

                    return; // Do NOT add to vcallQueue
                }

                // Check allowed vcall queue timings (IST: 9:00 AM - 5:30 PM, Mon-Sat, Sunday closed, lunch 12:40 PM - 1:20 PM)
                const now = new Date();
                const utc = now.getTime() + (now.getTimezoneOffset() * 60000);
                const istTime = new Date(utc + (3600000 * 5.5)); // India Standard Time (+5:30 offset)

                const day = istTime.getDay(); // 0 = Sunday, 1 = Monday, ...
                const hour = istTime.getHours();
                const minutes = istTime.getMinutes();
                const totalMinutes = hour * 60 + minutes;

                const startAvailable = 9 * 60; // 9:00 AM
                const endAvailable = 17 * 60 + 30; // 5:30 PM
                const lunchStart = 12 * 60 + 40; // 12:40 PM
                const lunchEnd = 13 * 60 + 20; // 1:20 PM

                let isAvailable = true;
                if (day === 0) { // Sunday
                    isAvailable = false;
                } else if (totalMinutes < startAvailable || totalMinutes > endAvailable) {
                    isAvailable = false;
                } else if (totalMinutes >= lunchStart && totalMinutes <= lunchEnd) {
                    isAvailable = false;
                }

                if (!isAvailable) {
                    socket.emit("call_ended_by_admin", {
                        message: "Video Call Verification is only available Monday to Saturday, 9:00 AM to 5:30 PM (excluding lunch break from 12:40 PM to 1:20 PM). Sunday is CLOSED."
                    });
                    return;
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
            socket.on("admin_accept_call", async (data) => {
                const { workerId } = data;
                const workerEntry = vcallQueue.find(item => item.workerId === workerId);
                if (!workerEntry) {
                    socket.emit("error_message", { message: "Worker not found in queue" });
                    return;
                }

                const iceServers = await getDynamicIceServers();

                // Notify worker that call is accepted
                io.to(workerEntry.socketId).emit("call_accepted_by_admin", {
                    adminSocketId: socket.id,
                    workerId,
                    iceServers
                });

                // Notify admin that connection is ready
                socket.emit("call_ready", {
                    workerSocketId: workerEntry.socketId,
                    workerId,
                    iceServers
                });

                // Add to active calls mapping
                activeCalls[workerId] = {
                    adminSocketId: socket.id,
                    workerSocketId: workerEntry.socketId,
                    adminId: socket.adminId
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
                const { workerSocketId, workerId, status } = data;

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

                    const verificationStatus = status !== undefined ? !!status : true;

                    const result = await Worker.findByIdAndUpdate(
                        targetId,
                        { vcallVerification: verificationStatus },
                        { new: true }
                    );

                    if (result) {
                        console.log(`✅ Worker ${workerId} verification status updated to ${verificationStatus} in database.`);
                        socket.emit("admin_end_call_success", {
                            success: true,
                            workerId,
                            message: verificationStatus
                                ? "Worker verification approved successfully."
                                : "Worker verification rejected successfully."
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
                    if (decoded && (decoded.role === "hr" || decoded.role === "admin" || decoded.role === "staff" || decoded.role === "support" || decoded.role === "manager")) {
                        socket.join("admin_room");
                        socket.adminId = decoded.id;
                        console.log(` Admin joined room: admin_room (User ID: ${decoded.id || decoded.name})`);
                        socket.emit("auth_success", { message: "Successfully joined admin room" });

                        // Check if this admin has an active call session that was temporarily disconnected
                        Object.keys(activeCalls).forEach(async (workerId) => {
                            const call = activeCalls[workerId];
                            if (call.adminId === decoded.id) {
                                console.log(`🔄 Admin ${decoded.id} reconnected. Resuming active call session with worker: ${workerId}`);

                                // Clear cleanup timeout
                                if (call.adminCleanupTimeout) {
                                    clearTimeout(call.adminCleanupTimeout);
                                    delete call.adminCleanupTimeout;
                                    console.log(`✅ Cleared admin cleanup timeout for ${workerId}`);
                                }

                                // Update admin socket ID
                                call.adminSocketId = socket.id;

                                const iceServers = await getDynamicIceServers();

                                // Re-emit call_ready to admin to trigger reconnection
                                socket.emit("call_ready", {
                                    workerSocketId: call.workerSocketId,
                                    workerId,
                                    iceServers,
                                    isReconnect: true
                                });
                            }
                        });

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

                // Clean up active calls with grace period if admin/worker disconnects
                Object.keys(activeCalls).forEach(workerId => {
                    const call = activeCalls[workerId];
                    if (call.adminSocketId === socket.id) {
                        console.log(`🔌 Admin disconnected. Setting 25s grace period for worker: ${workerId}`);

                        // Notify worker that admin is temporarily disconnected
                        io.to(call.workerSocketId).emit("admin_temp_disconnected", {
                            message: "Admin disconnected. Waiting to reconnect..."
                        });

                        call.adminCleanupTimeout = setTimeout(() => {
                            console.log(`☠️ Grace period expired. Cleaning up active call with worker: ${workerId}`);
                            io.to(call.workerSocketId).emit("call_ended_by_admin", {
                                message: "The video call has ended because the admin disconnected."
                            });
                            delete activeCalls[workerId];
                        }, 25000); // 25 seconds grace period
                    }

                    if (call.workerSocketId === socket.id) {
                        console.log(`🔌 Worker disconnected. Setting 25s grace period for workerId: ${workerId}`);

                        // Notify admin that worker is temporarily disconnected
                        io.to(call.adminSocketId).emit("worker_temp_disconnected", {
                            message: "Worker disconnected. Waiting to reconnect..."
                        });

                        call.workerCleanupTimeout = setTimeout(() => {
                            console.log(`☠️ Grace period expired. Cleaning up active call with worker: ${workerId}`);
                            io.to(call.adminSocketId).emit("error_message", {
                                message: "Worker failed to reconnect. Call timed out."
                            });
                            io.to(call.adminSocketId).emit("call_timed_out", { workerId });
                            delete activeCalls[workerId];
                        }, 25000); // 25 seconds grace period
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
