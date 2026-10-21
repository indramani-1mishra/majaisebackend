const express = require("express");
const router = express.Router();
const upload = require("../middleware/multer");
const adminController = require("../controllers/createAdminController");
const { authMiddleware, isAdmin } = require("../middleware/authmiddleware");

router.post("/create", authMiddleware, isAdmin, upload.single('image'), adminController.createAdminController);
router.put("/update/:id", authMiddleware, isAdmin, upload.single('image'), adminController.updateAdminController);
router.get("/getall", authMiddleware, adminController.getAllAdminsController);
router.delete("/delete/:id", authMiddleware, isAdmin, adminController.deleteAdminController);
router.get("/get/:id", authMiddleware, adminController.getAdminByIdController);
router.post("/makeadmin/:id", authMiddleware, isAdmin, adminController.makeAdminController);
router.put("/approve/:id", authMiddleware, isAdmin, adminController.approveAdminController);
router.put("/deactivate/:id", authMiddleware, isAdmin, adminController.deactivateAdminController);

// Manage under staff (HR -> staff or staff -> jrstaff)
router.post("/add-under-staff", authMiddleware, isAdmin, adminController.addUnderStaffController);
router.post("/remove-under-staff", authMiddleware, isAdmin, adminController.removeUnderStaffController);

// Permission config for frontend dynamic permission UI
router.get("/permissions/config", adminController.getPermissionConfigController);

module.exports = router;
