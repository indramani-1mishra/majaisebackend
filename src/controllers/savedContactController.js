const savedContactService = require("../services/savedContactService");

const ownerId = (req) => req.user?.id || req.user?._id;

const fail = (res, error) => {
    // Duplicate key from the unique index (two saves racing).
    if (error?.code === 11000) error = Object.assign(new Error("This number is already saved"), { statusCode: 409 });
    res.status(error.statusCode || 400).json({ success: false, error: error.message, message: error.message });
};

const list = async (req, res) => {
    try {
        res.status(200).json({ success: true, data: await savedContactService.list(ownerId(req), req.query) });
    } catch (error) { fail(res, error); }
};

const create = async (req, res) => {
    try {
        res.status(201).json({ success: true, data: await savedContactService.create(ownerId(req), req.body), message: "Contact saved" });
    } catch (error) { fail(res, error); }
};

const update = async (req, res) => {
    try {
        res.status(200).json({ success: true, data: await savedContactService.update(ownerId(req), req.params.id, req.body), message: "Contact updated" });
    } catch (error) { fail(res, error); }
};

const remove = async (req, res) => {
    try {
        res.status(200).json({ success: true, data: await savedContactService.remove(ownerId(req), req.params.id), message: "Contact deleted" });
    } catch (error) { fail(res, error); }
};

module.exports = { list, create, update, remove };
