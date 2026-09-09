const express = require("express");
const router = express.Router();
const skillController = require("../controllers/skillController");
const { authMiddleware, isPermission, allowAnyAuth } = require("../middleware/authmiddleware");

// Fetch skills (Workers need to read this during onboarding/self-registration, Admin needs it too)
router.get("/categories", allowAnyAuth, skillController.getSkillCategoriesController);
<<<<<<< HEAD
=======
router.get("/for-service/:serviceId", allowAnyAuth, skillController.getSkillsForServiceController);
router.get("/for-service", allowAnyAuth, skillController.getSkillsForServiceController);
>>>>>>> d0a614d648637c5e597c6a976086e6f3a148ec13
router.get("/", allowAnyAuth, skillController.getSkillsController);
router.get("/:id", allowAnyAuth, skillController.getSkillByIdController);

// Admin-only management endpoints
router.post("/", authMiddleware, isPermission("skill", "create"), skillController.createSkillController);
router.put("/:id", authMiddleware, isPermission("skill", "update"), skillController.updateSkillController);
router.delete("/:id", authMiddleware, isPermission("skill", "delete"), skillController.deleteSkillController);

module.exports = router;
