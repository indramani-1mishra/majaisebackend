const express = require("express");
const router = express.Router();
const callingAuthController = require("../controllers/callingAuthController");

// Login for the SafeHand Calling mobile app (30-day sliding sessions, separate from the web panel).
router.post("/login", callingAuthController.login);
router.post("/refresh", callingAuthController.refresh);
router.post("/logout", callingAuthController.logout);

module.exports = router;
