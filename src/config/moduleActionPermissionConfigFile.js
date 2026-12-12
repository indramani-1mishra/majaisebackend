// config/permissions.js

const PERMISSIONS = [

   {
      module: "worker",
      label: "Workers",
      icon: "FiUsers",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "assign", label: "Assign", icon: "FiUserCheck" }
      ]
   },

   {
      module: "admin",
      label: "Admins",
      icon: "FiShield",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "approve", label: "Approve", icon: "FiCheckSquare" },
         { action: "assign", label: "Assign", icon: "FiUserCheck" }
      ]
   },

   {
      module: "service",
      label: "Services",
      icon: "FiBriefcase",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "category",
      label: "Categories",
      icon: "FiFolder",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "enquiry",
      label: "Enquiries / Bookings",
      icon: "FiMessageSquare",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "assign", label: "Assign", icon: "FiUserCheck" }
      ]
   },

   {
      module: "jobCard",
      label: "Job Cards",
      icon: "FiClipboard",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "assign", label: "Assign", icon: "FiUserCheck" },
         { action: "approve", label: "Approve", icon: "FiCheckSquare" }
      ]
   },

   {
      module: "jobCardStaffTracker",
      label: "12-Hour JobCard Tracker",
      icon: "FiClock",

      actions: [
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" }
      ]
   },

   {
      module: "invoice",
      label: "Invoices",
      icon: "FiFileText",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "approve", label: "Approve", icon: "FiCheckSquare" },
         { action: "export", label: "Export", icon: "FiDownload" }
      ]
   },

   {
      module: "payment",
      label: "Payments",
      icon: "FiCreditCard",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "approve", label: "Approve", icon: "FiCheckSquare" }
      ]
   },

   {
      module: "payout",
      label: "Payouts",
      icon: "FiDollarSign",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "approve", label: "Approve", icon: "FiCheckSquare" }
      ]
   },

   {
      module: "attendance",
      label: "Attendance",
      icon: "FiCalendar",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "approve", label: "Approve", icon: "FiCheckSquare" }
      ]
   },

   {
      module: "client",
      label: "Users / Clients",
      icon: "FiUsers",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "workerLead",
      label: "Worker Leads",
      icon: "FiUserCheck",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "allLeads", label: "Show All Leads", icon: "FiUsers" },
         { action: "performance", label: "Staff Performance", icon: "FiTrendingUp" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "assign", label: "Assign", icon: "FiUserCheck" }
      ]
   },

   {
      module: "dashboard",
      label: "Dashboard",
      icon: "FiPieChart",

      actions: [
         { action: "view", label: "View", icon: "FiEye" }
      ]
   },

   {
      module: "equipment",
      label: "Equipment",
      icon: "FiTool",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "rentalOrder",
      label: "Rental Orders",
      icon: "FiRepeat",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "approve", label: "Approve", icon: "FiCheckSquare" },
         { action: "export", label: "Export", icon: "FiDownload" }
      ]
   },

   {
      module: "product",
      label: "Products",
      icon: "FiPackage",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "export", label: "Export", icon: "FiDownload" }
      ]
   },

   {
      module: "order",
      label: "Orders",
      icon: "FiList",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "approve", label: "Approve", icon: "FiCheckSquare" }
      ]
   },

   {
      module: "cart",
      label: "Cart",
      icon: "FiShoppingCart",

      actions: [
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "checkout",
      label: "Checkout",
      icon: "FiCheckSquare",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" }
      ]
   },

   {
      module: "paymentTransaction",
      label: "Payment Transactions",
      icon: "FiRefreshCw",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "location",
      label: "Locations",
      icon: "FiMapPin",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "appVersion",
      label: "App Versions",
      icon: "FiSmartphone",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "question",
      label: "Questions",
      icon: "FiHelpCircle",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "skill",
      label: "Skills",
      icon: "FiStar",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "jobPost",
      label: "Job Posts",
      icon: "FiSend",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "review",
      label: "Reviews",
      icon: "FiMessageCircle",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "adminPermission",
      label: "Admin Permissions",
      icon: "FiLock",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" }
      ]
   },

   {
      module: "clientPayment",
      label: "Client Payments",
      icon: "FiCreditCard",

      actions: [
         { action: "create", label: "Create", icon: "FiPlus" },
         { action: "view", label: "View", icon: "FiEye" },
         { action: "update", label: "Update", icon: "FiEdit2" },
         { action: "delete", label: "Delete", icon: "FiTrash2" },
         { action: "approve", label: "Approve", icon: "FiCheckSquare" }
      ]
   }

];



// ===============================
// ALL MODULES ARRAY
// ===============================

const MODULES = PERMISSIONS.map(
   item => item.module
);



// ===============================
// ALL ACTIONS ARRAY
// ===============================

const ACTIONS = [
   { action: "create", label: "Create", icon: "FiPlus" },
   { action: "view", label: "View", icon: "FiEye" },
   { action: "allLeads", label: "Show All Leads", icon: "FiUsers" },
   { action: "performance", label: "Staff Performance", icon: "FiTrendingUp" },
   { action: "update", label: "Update", icon: "FiEdit2" },
   { action: "delete", label: "Delete", icon: "FiTrash2" },
   { action: "approve", label: "Approve", icon: "FiCheckSquare" },
   { action: "assign", label: "Assign", icon: "FiUserCheck" },
   { action: "export", label: "Export", icon: "FiDownload" }
];



module.exports = {
   PERMISSIONS,
   MODULES,
   ACTIONS
};
