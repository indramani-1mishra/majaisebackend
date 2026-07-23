const express = require("express");
const router = express.Router();
const { AdminLogin, AdminLogout, AdminRefreshToken, getmyprofileController } = require("../controllers/AdminAuth");
const { authMiddleware } = require("../middleware/authmiddleware");

router.post("/login", AdminLogin);
router.post("/refresh", AdminRefreshToken);
router.post("/logout", AdminLogout);
router.get("/profile", authMiddleware, getmyprofileController);

module.exports = router;
