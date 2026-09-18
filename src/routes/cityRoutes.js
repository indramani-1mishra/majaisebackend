const express = require("express");
const router = express.Router();
const cityController = require("../controllers/cityController");
const { authMiddleware, isAdmin } = require("../middleware/authmiddleware");
const { handleCityUpload } = require("../middleware/cityUpload");

// Public endpoints: Fetch operating cities
router.get("/", cityController.getAllCities);
router.get("/getall", cityController.getAllCities);
router.get("/:id", cityController.getCityById);
router.get("/get/:id", cityController.getCityById);

// Admin-only endpoints: Create, Update, Delete
router.post("/", authMiddleware, isAdmin, handleCityUpload, cityController.createCity);
router.post("/create", authMiddleware, isAdmin, handleCityUpload, cityController.createCity);
router.put("/:id", authMiddleware, isAdmin, handleCityUpload, cityController.updateCity);
router.put("/update/:id", authMiddleware, isAdmin, handleCityUpload, cityController.updateCity);
router.delete("/:id", authMiddleware, isAdmin, cityController.deleteCity);
router.delete("/delete/:id", authMiddleware, isAdmin, cityController.deleteCity);

module.exports = router;
