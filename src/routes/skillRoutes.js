const express = require("express");
const router = express.Router();
const skillController = require("../controllers/skillController");
const { authMiddleware, isAdmin, allowAnyAuth } = require("../middleware/authmiddleware");

// Fetch skills (Workers need to read this during onboarding/self-registration, Admin needs it too)
router.get("/", allowAnyAuth, skillController.getSkillsController);
router.get("/:id", allowAnyAuth, skillController.getSkillByIdController);

// Admin-only management endpoints
router.post("/", authMiddleware, isAdmin, skillController.createSkillController);
router.put("/:id", authMiddleware, isAdmin, skillController.updateSkillController);
router.delete("/:id", authMiddleware, isAdmin, skillController.deleteSkillController);

module.exports = router;
