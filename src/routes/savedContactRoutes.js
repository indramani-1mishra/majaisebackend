const express = require("express");
const router = express.Router();
const savedContactController = require("../controllers/savedContactController");
const { authMiddleware } = require("../middleware/authmiddleware");

// Contacts saved in the SafeHand Calling app. Every route only ever touches the caller's own contacts.
router.use(authMiddleware);

router.get("/", savedContactController.list);          // ?q=search&page=&limit=
router.post("/", savedContactController.create);       // { name, phone, note?, tags? }
router.patch("/:id", savedContactController.update);
router.delete("/:id", savedContactController.remove);

module.exports = router;
