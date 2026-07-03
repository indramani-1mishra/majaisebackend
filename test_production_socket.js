const { io } = require("socket.io-client");

const SERVER_URL = "https://api.safehandlifecare.com";
const workerId = "6a182863677f1df25e364149";

console.log(`Testing connection to production WebSocket: ${SERVER_URL}`);
const socket = io(SERVER_URL, {
    transports: ["websocket"],
    query: { workerId }
});

const timeout = setTimeout(() => {
    console.error("❌ Connection Timeout: Could not connect to production WebSocket within 10 seconds.");
    socket.disconnect();
    process.exit(1);
}, 10000);

socket.on("connect", () => {
    clearTimeout(timeout);
    console.log("✅ Success: Successfully connected to production WebSocket server!");
    socket.disconnect();
    process.exit(0);
});

socket.on("connect_error", (err) => {
    clearTimeout(timeout);
    console.error("❌ Connection Error details:", err.message);
    socket.disconnect();
    process.exit(1);
});
