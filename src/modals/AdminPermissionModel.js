const mongoose = require("mongoose");

const permissionSchema = new mongoose.Schema({

   adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin",
      required: true,
      unique: true
   },
   permissions: [
      {
         module: {
            type: String,
            required: true,
            enum: [
               "worker",
               "admin",
               "service",
               "category",
               "enquiry",
               "jobCard",
               "invoice",
               "payment",
               "payout",
               "attendance",
               "client",
               "cart",
               "dashboard",
               "equipment",
               "rentalOrder",
               "rental",
               "product",
               "order",
               "checkout",
               "workerLead",
               "paymentTransaction",
               "location",
               "appVersion",
               "question",
               "skill",
               "jobPost",
               "review",
               "adminPermission",
               "clientPayment",
               "jobCardStaffTracker"

            ]
         },

         actions: [
            {
               type: String,
               enum: [
                  "create",
                  "view",
                  "update",
                  "delete",
                  "approve",
                  "assign",
                  "export",
                  "allLeads",
                  "performance"
               ]
            }
         ]
      }
   ]

}, { timestamps: true })

module.exports = mongoose.model(
   "Permission",
   permissionSchema
);