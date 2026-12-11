const { Types } = require("mongoose");
const SavedContact = require("../modals/savedContactModel");
const WorkerLead = require("../modals/workerlead");

const badRequest = (message, statusCode = 400) => Object.assign(new Error(message), { statusCode });

const normalizePhone = (value) => {
    const digits = String(value || "").replace(/\D/g, "");
    return digits.length >= 10 ? digits.slice(-10) : "";
};

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const cleanTags = (tags) =>
    Array.isArray(tags)
        ? [...new Set(tags.map((t) => String(t || "").trim()).filter(Boolean))].slice(0, 10)
        : undefined;

/** Links the contact to a worker lead with the same number, if there is one. */
const findLeadId = async (ten) => {
    const lead = await WorkerLead.findOne(
        { phone: { $in: [ten, `+91${ten}`, `91${ten}`, `0${ten}`, `+91 ${ten}`] } },
        { _id: 1 }
    ).lean();
    return lead?._id || null;
};

const list = async (ownerId, { q, page = 1, limit = 50 } = {}) => {
    const query = { owner: ownerId };
    const search = String(q || "").trim();
    if (search) {
        const digits = search.replace(/\D/g, "");
        const or = [{ name: { $regex: escapeRegex(search), $options: "i" } }];
        if (digits.length >= 3) or.push({ phone: { $regex: escapeRegex(digits) } });
        query.$or = or;
    }
    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const [contacts, total] = await Promise.all([
        SavedContact.find(query)
            .sort({ name: 1 })
            .collation({ locale: "en", strength: 2 })
            .skip((pageNum - 1) * limitNum)
            .limit(limitNum)
            .populate("lead", "name status")
            .lean(),
        SavedContact.countDocuments(query),
    ]);
    return { contacts, total, page: pageNum, limit: limitNum, totalPages: Math.ceil(total / limitNum) };
};

const create = async (ownerId, body = {}) => {
    const name = String(body.name || "").trim();
    const phone = normalizePhone(body.phone);
    if (!name) throw badRequest("Name is required");
    if (!phone) throw badRequest("Enter a valid 10-digit mobile number");

    const existing = await SavedContact.findOne({ owner: ownerId, phone }).lean();
    if (existing) throw badRequest(`This number is already saved as "${existing.name}"`, 409);

    const doc = await SavedContact.create({
        owner: ownerId,
        name,
        phone,
        rawPhone: String(body.phone || "").trim(),
        note: String(body.note || "").trim(),
        tags: cleanTags(body.tags) || [],
        lead: await findLeadId(phone),
    });
    return SavedContact.findById(doc._id).populate("lead", "name status").lean();
};

const update = async (ownerId, id, body = {}) => {
    if (!Types.ObjectId.isValid(id)) throw badRequest("Contact not found", 404);
    const set = {};
    if (body.name !== undefined) {
        const name = String(body.name || "").trim();
        if (!name) throw badRequest("Name is required");
        set.name = name;
    }
    if (body.phone !== undefined) {
        const phone = normalizePhone(body.phone);
        if (!phone) throw badRequest("Enter a valid 10-digit mobile number");
        const clash = await SavedContact.findOne({ owner: ownerId, phone, _id: { $ne: id } }).lean();
        if (clash) throw badRequest(`This number is already saved as "${clash.name}"`, 409);
        set.phone = phone;
        set.rawPhone = String(body.phone || "").trim();
        set.lead = await findLeadId(phone);
    }
    if (body.note !== undefined) set.note = String(body.note || "").trim();
    const tags = cleanTags(body.tags);
    if (tags) set.tags = tags;

    const doc = await SavedContact.findOneAndUpdate({ _id: id, owner: ownerId }, { $set: set }, { returnDocument: "after" })
        .populate("lead", "name status")
        .lean();
    if (!doc) throw badRequest("Contact not found", 404);
    return doc;
};

const remove = async (ownerId, id) => {
    if (!Types.ObjectId.isValid(id)) throw badRequest("Contact not found", 404);
    const res = await SavedContact.deleteOne({ _id: id, owner: ownerId });
    if (!res.deletedCount) throw badRequest("Contact not found", 404);
    return { deleted: true };
};

/** Map of 10-digit phone → contact, for the owner's numbers in `phones`. */
const indexByPhone = async (ownerId, phones) => {
    const unique = [...new Set(phones.filter(Boolean))];
    if (!unique.length) return new Map();
    const contacts = await SavedContact.find({ owner: ownerId, phone: { $in: unique } }, { _id: 1, phone: 1, name: 1 }).lean();
    return new Map(contacts.map((c) => [c.phone, c]));
};

module.exports = { list, create, update, remove, indexByPhone, normalizePhone };
