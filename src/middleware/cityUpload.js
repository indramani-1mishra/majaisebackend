const multer = require("multer");
const multerS3 = require("multer-s3");
const s3 = require("../config/awsconfig");
const serverConfig = require("../config/serverConfig");

// Multer S3 Storage targeting a dedicated separate folder: "cities/"
const cityStorage = multerS3({
    s3: s3,
    bucket: serverConfig.AWS_BUCKET_NAME,
    acl: undefined,
    contentType: multerS3.AUTO_CONTENT_TYPE,
    metadata: function (req, file, cb) {
        cb(null, { fieldName: file.fieldname });
    },
    key: function (req, file, cb) {
        const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
        const cleanFileName = (file.originalname || "city-image.jpg").replace(/[\s+]+/g, "-");
        // Dedicated folder in AWS S3 for city pictures
        cb(null, `cities/${uniqueSuffix}-${cleanFileName}`);
    }
});

const uploadCity = multer({
    storage: cityStorage,
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith("image/")) {
            cb(null, true);
        } else {
            cb(new Error("Only image files (JPEG, PNG, WEBP, etc.) are allowed for city pictures!"), false);
        }
    },
    limits: { fileSize: 10 * 1024 * 1024 } // 10MB limit
});

// Middleware accepting file upload via 'image' (standard param), 'cityImage', 'picture', or 'file'
const uploadCityImage = uploadCity.fields([
    { name: "image", maxCount: 1 },
    { name: "cityImage", maxCount: 1 },
    { name: "picture", maxCount: 1 },
    { name: "file", maxCount: 1 }
]);

// Wrapper to handle single/field/any uploads cleanly and map to req.file
const handleCityUpload = (req, res, next) => {
    uploadCityImage(req, res, (err) => {
        if (err) {
            return res.status(400).json({ success: false, message: err.message });
        }
        if (req.files) {
            const fileObj =
                req.files.image?.[0] ||
                req.files.cityImage?.[0] ||
                req.files.picture?.[0] ||
                req.files.file?.[0];
            if (fileObj) {
                req.file = fileObj;
            }
        }
        next();
    });
};

module.exports = {
    uploadCity,
    uploadCityImage,
    handleCityUpload
};
