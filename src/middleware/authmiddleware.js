const jwt = require("jsonwebtoken");
const { JWT_SECRET, NODE_ENV } = require("../config/serverConfig");

const AdminPermissionModel = require("../modals/AdminPermissionModel");
const AdminModel = require("../modals/adminModal");
const authMiddleware = async (req, res, next) => {
    try {
        const token = req.cookies.adminToken;
        if (!token) {
            return res.status(401).json({ message: "No token found or invalid format, Unauthorized" });
        }
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        const findRole = await AdminModel.findById(decoded.id);

        if (findRole.role !== decoded.role) {
            decoded.role = findRole.role;

        }
        const permission = await AdminPermissionModel.findOne({ adminId: decoded.id });

        console.log("permissions", JSON.stringify(permission));
        req.user.permission = permission?.permissions;

        next();
    } catch (error) {
        return res.status(401).json({ message: "Unauthorized", error: error.message });
    }
}

const optionalAdminAuth = async (req, res, next) => {
    try {
        const token = req.cookies.adminToken;
        if (token) {
            const decoded = jwt.verify(token, JWT_SECRET);
            req.user = decoded;
            const findRole = await AdminModel.findById(decoded.id);

            if (findRole && findRole.role !== decoded.role) {
                decoded.role = findRole.role;
            }
            const permission = await AdminPermissionModel.findOne({ adminId: decoded.id });
            req.user.permission = permission?.permissions;
        }
    } catch (error) {
        // Silently catch and proceed
    }
    next();
}

const isAdmin = (req, res, next) => {
    try {
        if (!req.user) {

            return res.status(401).json({ message: "User not authenticated" });
        }
        if (req.user.role !== "admin") {
            return res.status(403).json({ message: "Forbidden" });
        }
        return next();

    } catch (error) {
        return res.status(401).json({ message: "Unauthorized", error: error.message });
    }
}

const workerAuthMiddleware = async (req, res, next) => {
    try {
        const token = req.cookies.workerAccessToken;
        if (!token) {
            return res.status(401).json({ message: "No token found or invalid format, Unauthorized" });
        }
        const decoded = jwt.verify(token, JWT_SECRET);
        req.worker = decoded;
        next();
    } catch (error) {
        return res.status(401).json({ message: "Unauthorized", error: error.message });
    }
}

const allowAnyAuth = (req, res, next) => {
    const token = req.cookies?.adminToken;
    const workerToken = req.cookies?.workerAccessToken;
    let clientToken = req.cookies?.clientAccessToken;
    if (!clientToken && req.headers.authorization && req.headers.authorization.startsWith("Bearer ")) {
        clientToken = req.headers.authorization.split(" ")[1];
    }
    console.log("token", token);
    console.log("workerToken", workerToken);
    console.log("clientToken", clientToken);

    if (token) {
        try {
            const decoded = jwt.verify(token, JWT_SECRET);
            req.admin = decoded;
            return next();
        } catch (err) {
            console.log("adminToken verification failed in allowAnyAuth:", err.message);
        }
    }

    if (workerToken) {
        try {
            const decoded = jwt.verify(workerToken, JWT_SECRET);
            req.worker = decoded;
            return next();
        } catch (err) {
            console.log("workerToken verification failed in allowAnyAuth:", err.message);
        }
    }

    if (clientToken) {
        try {
            const decoded = jwt.verify(clientToken, JWT_SECRET);
            req.user = decoded;
            return next();
        } catch (err) {
            console.log("clientToken verification failed in allowAnyAuth:", err.message);
        }
    }

    return res.status(401).json({ message: "Unauthorized" });
};

const clientAuthMiddleware = async (req, res, next) => {
    try {
        let token = req.cookies?.clientAccessToken;
        if (!token && req.headers.authorization && req.headers.authorization.startsWith("Bearer ")) {
            token = req.headers.authorization.split(" ")[1];
        }
        if (!token) {
            return res.status(401).json({ success: false, message: "Authentication required. Please login." });
        }
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded;
        next();
    } catch (error) {
        return res.status(401).json({ success: false, message: "Invalid or expired session. Please login again." });
    }
}

const optionalClientAuthMiddleware = async (req, res, next) => {
    try {
        let token = req.cookies?.clientAccessToken;
        if (!token && req.headers.authorization && req.headers.authorization.startsWith("Bearer ")) {
            token = req.headers.authorization.split(" ")[1];
        }

        if (token) {
            const decoded = jwt.verify(token, JWT_SECRET);
            req.user = decoded;
        }
    } catch (error) {
        // Silently ignore errors (e.g. expired token or no token) to allow public access
    }
    next();
}

const isPermission = (module, action) => {
    return (req, res, next) => {
        if (!module || !action) {
            return res.status(400).json({
                message: "Module and action are required"
            });
        }
        if (!req.user) {

            return res.status(401).json({
                message: "User not authenticated"
            });
        }

        console.log("isPermission Check:", {
            userId: req.user.id,
            userRole: req.user.role,
            requiredModule: module,
            requiredAction: action,
            userPermissions: req.user.permission
        });

        if (req.user.role === "admin") {
            return next();
        }

        const hasPermission = req.user?.permission?.length > 0 && req.user?.permission?.some(
            (permission) => {
                return permission.module === module &&
                    permission.actions.includes(action)
            }
        );

        console.log("isPermission hasPermission Result:", hasPermission);

        if (!hasPermission) {
            return res.status(403).json({
                message: "You don't have permission to perform this action"
            });
        }

        next();
    };
};

module.exports = {
    authMiddleware,
    optionalAdminAuth,
    isAdmin,
    workerAuthMiddleware,
    allowAnyAuth,
    clientAuthMiddleware,
    optionalClientAuthMiddleware,
    isPermission
};