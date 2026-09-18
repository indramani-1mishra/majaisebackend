const express = require("express");
const router = express.Router();
const cityController = require("../controllers/cityController");
const { authMiddleware, isAdmin } = require("../middleware/authmiddleware");
const upload = require("../middleware/multer");

// Middleware to accept image file upload under 'cityImage', 'image', or 'picture'
const uploadCityImage = upload.fields([
    { name: "cityImage", maxCount: 1 },
    { name: "image", maxCount: 1 },
    { name: "picture", maxCount: 1 }
]);

const handleUpload = (req, res, next) => {
    uploadCityImage(req, res, (err) => {
        if (err) {
            return res.status(400).json({ success: false, message: err.message });
        }
        if (req.files) {
            const fileObj = req.files.cityImage?.[0] || req.files.image?.[0] || req.files.picture?.[0];
            if (fileObj) req.file = fileObj;
        }
        next();
    });
};

// Public endpoints: Fetch operating cities
router.get("/", cityController.getAllCities);
router.get("/getall", cityController.getAllCities);
router.get("/:id", cityController.getCityById);
router.get("/get/:id", cityController.getCityById);

// Admin-only endpoints: Create, Update, Delete
router.post("/", authMiddleware, isAdmin, handleUpload, cityController.createCity);
router.post("/create", authMiddleware, isAdmin, handleUpload, cityController.createCity);
router.put("/:id", authMiddleware, isAdmin, handleUpload, cityController.updateCity);
router.put("/update/:id", authMiddleware, isAdmin, handleUpload, cityController.updateCity);
router.delete("/:id", authMiddleware, isAdmin, cityController.deleteCity);
router.delete("/delete/:id", authMiddleware, isAdmin, cityController.deleteCity);

module.exports = router;
