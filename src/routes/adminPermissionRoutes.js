const express = require("express");
const router = express.Router();
const adminPermissionController = require("../controllers/adminPermissionController");
const { authMiddleware, isAdmin } = require("../middleware/authmiddleware");

// Secure all endpoints to require Admin role
//router.use();

// Routes
router.post("/create", authMiddleware, isAdmin, adminPermissionController.createPermissionController);
router.get("/admin/:adminId", adminPermissionController.getPermissionByAdminIdController);
router.put("/admin/:adminId", authMiddleware, isAdmin, adminPermissionController.upsertPermissionController);
router.post("/remove-action", authMiddleware, isAdmin, adminPermissionController.removeActionPermissionController);
router.post("/remove-module", authMiddleware, isAdmin, adminPermissionController.removeModulePermissionController);

module.exports = router;
