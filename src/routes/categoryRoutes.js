const express = require("express");
const router = express.Router();
const categoryController = require("../controllers/serviceCategoryController");
const { authMiddleware, isPermission } = require("../middleware/authmiddleware");
const upload = require("../middleware/multer");

router.post("/create", authMiddleware, isPermission("category", "create"), upload.single("image"), categoryController.createServiceCategoryController);
router.get("/getall", categoryController.getAllServiceCategoriesController);
router.get("/get/:id", categoryController.getServiceCategoryByIdController);
router.put("/update/:id", authMiddleware, isPermission("category", "update"), upload.single("image"), categoryController.updateServiceCategoryController);
router.delete("/delete/:id", authMiddleware, isPermission("category", "delete"), categoryController.deleteServiceCategoryController);

module.exports = router;
