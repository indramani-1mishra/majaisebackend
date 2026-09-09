const express = require("express");
const router = express.Router();
const serviceController = require("../controllers/serviceController");
const { authMiddleware, isPermission } = require("../middleware/authmiddleware");

// CRUD Operations
router.post("/create", authMiddleware, isPermission("service", "create"), serviceController.uploadImages, serviceController.createServiceController);
router.patch("/update/:id", authMiddleware, isPermission("service", "update"), serviceController.uploadImages, serviceController.updateServiceController);
router.delete("/delete/:id", authMiddleware, isPermission("service", "delete"), serviceController.deleteServiceController);

// Public Retrieval
router.get("/getall", serviceController.getAllServicesController);
router.get("/:serviceId/skills", serviceController.getServiceSkillsController);
router.get("/get/:serviceId/skills", serviceController.getServiceSkillsController);
router.get("/get/:id", serviceController.getServiceByIdController);
router.get("/getbysubcategory/:subCategoryId", serviceController.getServicesBySubCategoryController);
router.get("/getbyidandcity/:id/:city", serviceController.getServiceByidandCityController);
router.get("/getbycityandsubcategory/:city/:subCategoryId", serviceController.getServiceByCityandSubCategoryIdController);
router.get("/getallcity", serviceController.getallcitycontroller);
router.get("/:id/skills", serviceController.getServiceSkillsController);

module.exports = router;
