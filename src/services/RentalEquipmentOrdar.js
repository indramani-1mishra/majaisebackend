const mongoose = require("mongoose");
const ClientRepo = require("../repository/ClientRepository1");
const validateuserFiled = require("../utils/validateuserFiled");
const { getEquipmentByIdService } = require("./equipmentService");
const { autoCreateClientAccountService } = require("./clientservice");
const PaymentTransaction = require("../modals/PaymentTransaction");
const { generateAndSendRentalAgreement } = require("./rentalAgreementService");
const { createRentalInvoiceService } = require("./invoiceService");
const { resolveOrderGstContext, splitGstAmount } = require("../utils/gstStateHelper");

class RentanEquipmentService {
    #RentalRepo;
    constructor(RentalRepo) {
        this.#RentalRepo = RentalRepo;
    }

    async createRenatlOrdar(data) {
        console.log(data);
        // take the details of user to rent the equipment
        const { name, phone, email, pincode, landmark, flatnumber, societyname, billingAddress, city, state, documentType, documentNumber, documentImages } = data.clientdetails;
        // take the order details 
        let { orderedByRole, userid, securityDepositAmount, adminId,
            rentstartDate, rentEndDate, durationType, durationCount, note,
            branchCode, companyGstin, isSameState } = data;
        // take the equipment details    
        const equipmentItems = data.equipmentItems;
        const { isAdvanceAmountPaid, advanceAmount, paymentMethod, installedPhotos, patientOrFamilyPhoto } = data;

        const round2 = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;
        const normalizedDurationType = String(durationType || "month").toLowerCase() === "day" ? "day" : "month";
        const normalizedDurationCount = Math.max(1, Number(durationCount || 1));

        // check who ordered the equipment: user or admin
        const role = (orderedByRole || "").toLowerCase();
        const OrderByAdmin = role === 'admin';
        const userOrders = role === 'user';

        // initialize the grand total, items array, and user object     
        let grandTotal = 0;
        const items = [];
        let user = null;

        // check the order by user and if userid is not present throw error    
        console.log("userOrders", userOrders);
        if (userOrders && !userid) {
            throw new Error("Userid is required");
        }
        console.log("userid", userid);
        if (userid && !mongoose.Types.ObjectId.isValid(userid)) {
            throw new Error(`Invalid userid format: "${userid}". A valid MongoDB ObjectId must be a 24-character hexadecimal string.`);
        }
        console.log("clientdetails", data.clientdetails);
        // validate the user details
        const validUser = validateuserFiled(data.clientdetails);
        if (!validUser.isValid) {
            throw new Error(Object.values(validUser.errors).join(", "));
        }
        console.log("validUser", validUser);

        // if order by user then check user is present or not     
        if (userOrders) {

            console.log('enter in userorders');
            user = await ClientRepo.getClientByIdRepository(userid);
            if (!user) {
                throw new Error(`user not found with this id ${userid}`);
            }
            if (user.phone !== phone) {
                throw new Error("user phone number does not match with order phone number please login same user credentials or change phone number in your profile");
            }
        }

        // if order by admin and userid is not present, auto-create client account
        if (OrderByAdmin && !userid && adminId) {
            console.log('enter in order by admin');
            user = await autoCreateClientAccountService({
                name, phone, email, address: billingAddress, city, pincode, landmark,
            });
            console.log("user", user);
            if (user && user.client?._id) {
                userid = user.client._id;
                console.log("userid", userid);
            }
        }

        // check equipment items presence   
        if (!equipmentItems || equipmentItems.length <= 0) {
            throw new Error("equipmentitems is required");
        }
        console.log("equipmentItems", equipmentItems);

        const gstContext = resolveOrderGstContext({
            deliveryPincode: pincode,
            deliveryState: state,
            deliveryCity: city,
            branchCode,
            companyGstin,
            isSameStateOverride: isSameState,
        });

        // loop through equipment items and validate
        for (const item of equipmentItems) {
            let { equipmentId, quantity, offerPrice, offerprice, includeGst } = item;
            console.log("item", item);

            if (!equipmentId || !mongoose.Types.ObjectId.isValid(equipmentId)) {
                const receivedLen = equipmentId ? String(equipmentId).length : 0;
                throw new Error(
                    `Invalid equipmentId format: "${equipmentId}". A valid MongoDB ObjectId must be a 24-character hexadecimal string (received ${receivedLen} characters).`
                );
            }

            const equipment = await getEquipmentByIdService(equipmentId);

            if (!equipment) {
                throw new Error(`equipment not found with this id ${equipmentId}`);
            }

            if (!quantity || quantity <= 0) {
                quantity = 1;
            }

            const isRentable = equipment.isRentable === true;
            if (!isRentable) {
                throw new Error(`equipment ${equipment.name} is not rentable`);
            }

            const gstPercentage = Number(equipment.gstpercentage || 0);
            const rawOfferPrice = offerPrice !== undefined ? offerPrice : offerprice;
            const parsedOffer = (rawOfferPrice !== undefined && rawOfferPrice !== null && rawOfferPrice !== '')
                ? Number(rawOfferPrice)
                : null;
            const hasValidOffer = OrderByAdmin && parsedOffer !== null && Number.isFinite(parsedOffer) && parsedOffer > 0;
            const isGstIncluded = Boolean(includeGst === true || includeGst === 'true');

            let basePrice = 0;
            let gstAmount = 0;
            let finalPrice = 0;

            if (hasValidOffer) {
                if (isGstIncluded) {
                    finalPrice = round2(parsedOffer);
                    basePrice = gstPercentage > 0
                        ? round2(finalPrice / (1 + gstPercentage / 100))
                        : finalPrice;
                    gstAmount = round2(Math.max(0, finalPrice - basePrice));
                } else {
                    basePrice = round2(parsedOffer);
                    gstAmount = round2(basePrice * (gstPercentage / 100));
                    finalPrice = round2(basePrice + gstAmount);
                }
            } else {
                basePrice = round2(equipment.rentPricePerMonth || 0);
                finalPrice = Number(
                    equipment.finalRentalPricePerMonth ?? round2(basePrice * (1 + gstPercentage / 100))
                );
                gstAmount = round2(Math.max(0, finalPrice - basePrice));
            }

            const taxSplit = splitGstAmount(gstAmount, gstPercentage, gstContext.isSameState);

            const rentalData = {
                equipmentId: equipmentId,
                equipmentName: equipment.name,
                quantity: quantity,
                status: "booked",
                rentPrice: finalPrice,
                basePrice: basePrice,
                offerPrice: hasValidOffer ? round2(parsedOffer) : null,
                isOfferApplied: hasValidOffer,
                includeGst: hasValidOffer ? isGstIncluded : true,
                gstPercentage: gstPercentage,
                gstAmount: gstAmount,
                cgstPercentage: taxSplit.cgstPercentage,
                sgstPercentage: taxSplit.sgstPercentage,
                igstPercentage: taxSplit.igstPercentage,
                cgstAmount: taxSplit.cgstAmount,
                sgstAmount: taxSplit.sgstAmount,
                igstAmount: taxSplit.igstAmount,
                hsnnumber: equipment.hsnnumber || "",
                duration: {
                    durationType: normalizedDurationType,
                    durationCount: normalizedDurationCount
                }
            };

            items.push(rentalData);

            const lineTotal = normalizedDurationType === 'day'
                ? round2((finalPrice / 30) * normalizedDurationCount * Number(quantity || 1))
                : round2(finalPrice * normalizedDurationCount * Number(quantity || 1));
            grandTotal = round2(grandTotal + lineTotal);
        }

        const depositAmount = Number(securityDepositAmount || 0);
        // Order Grand Total is total rental charges (refundable security deposit is stored separately)
        const orderGrandTotal = grandTotal;

        // Validate advance payment amount before creating the order
        if (isAdvanceAmountPaid && advanceAmount) {
            if (Number(advanceAmount) <= 0) {
                throw new Error("Advance amount must be greater than 0");
            }
            if (Number(advanceAmount) > orderGrandTotal) {
                throw new Error(`Advance amount (₹${advanceAmount}) cannot be greater than the grand total (₹${orderGrandTotal})`);
            }
        }

        // Sanitize installed photos if provided
        let sanitizedInstalledPhotos = [];
        if (Array.isArray(installedPhotos)) {
            sanitizedInstalledPhotos = installedPhotos
                .filter(p => p && (p.photo || p.url))
                .map(p => ({
                    name: String(p.name || p.title || "Installed Equipment").trim(),
                    photo: String(p.photo || p.url).trim(),
                    uploadedAt: p.uploadedAt ? new Date(p.uploadedAt) : new Date()
                }));
        }

        // create the order            
        const createOrder = await this.#RentalRepo.createRentalOrder({
            userid: userid,
            items: items || [],
            installedPhotos: sanitizedInstalledPhotos,
            patientOrFamilyPhoto: typeof patientOrFamilyPhoto === 'string' ? patientOrFamilyPhoto.trim() : "",
            orderStatus: userOrders ? "booked" : "confirmed",
            clientdetails: {
                name: name || user?.name,
                phone: phone || user?.phone,
                email: email || user?.email,
                documents: {
                    documentType: documentType,
                    documentNumber: documentNumber,
                    documentImages: documentImages,
                },
            },
            deliveryAddress: {
                billingAddress,
                pincode,
                landmark,
                flatnumber,
                city: city,
                state: state || gstContext.placeOfSupplyState || "",
                societyname
            },
            paymentStatus: 'unpaid',
            paymentTransaction: [],
            grandTotal: orderGrandTotal,
            securityDepositAmount: depositAmount,
            isSameState: gstContext.isSameState,
            gstType: gstContext.gstType,
            companyGstin: gstContext.companyGstin,
            companyStateCode: gstContext.companyStateCode,
            placeOfSupplyState: gstContext.placeOfSupplyState,
            placeOfSupplyStateCode: gstContext.placeOfSupplyStateCode,
            isAdvanceAmountPaid: Boolean(isAdvanceAmountPaid && advanceAmount > 0),
            advanceAmount: (isAdvanceAmountPaid && advanceAmount > 0) ? Number(advanceAmount) : 0,
            paidAmount: 0,
            remainingAmount: orderGrandTotal,
            note: note || "",
            rentstartDate: rentstartDate ? new Date(rentstartDate) : new Date(),
            rentEndDate: rentEndDate ? new Date(rentEndDate) : new Date(),
            duration: {
                durationType: normalizedDurationType,
                durationCount: normalizedDurationCount
            },
            orderedBy: userOrders ? userid : adminId,
            orderedByRole: userOrders ? "user" : "admin",
            renewalHistory: [],
        });

        const order = createOrder ? createOrder : null;

        // If advance amount was paid via Admin, record PaymentTransaction and link to order
        if (isAdvanceAmountPaid && advanceAmount && OrderByAdmin && order) {
            const makepayment = {
                orderId: `MANUAL-RNT-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
                userId: userid,
                referenceType: "RentalOrder",
                referenceId: order._id,
                amount: Number(advanceAmount),
                currency: "INR",
                paymentMethod: paymentMethod || "cash",
                gateway: "MANUAL",
                status: "success",
                customerName: name || user?.name || "Client",
                customerPhone: phone || user?.phone || "",
                customerEmail: email || user?.email || ""
            };

            const transaction = await PaymentTransaction.create(makepayment);

            const remainingBalance = Math.max(0, orderGrandTotal - Number(advanceAmount));

            const updatedOrder = await this.#RentalRepo.addPaymentToOrder(order._id, {
                paymentId: transaction._id,
                paidAmount: Number(advanceAmount),
                remainingAmount: remainingBalance,
                paymentMethod: paymentMethod || "cash",
                paymentDate: new Date()
            });

            const finalOrder = updatedOrder || order;

            // 1. Trigger Agreement PDF generation, S3 upload, and WhatsApp dispatch asynchronously
            generateAndSendRentalAgreement(finalOrder._id).catch(err => {
                console.error("[Rental Agreement] Background generation failed:", err.message);
            });

            // 2. Trigger Advance Payment Tax Invoice generation, S3 upload, and WhatsApp dispatch asynchronously
            createRentalInvoiceService({
                rentalOrder: finalOrder._id,
                paymentTransaction: transaction._id,
                rentalInvoiceType: "advance",
                amountPaid: Number(advanceAmount),
                remainingBalance: remainingBalance
            }).catch(invErr => {
                console.error("[Rental Invoice] Background invoice generation failed:", invErr.message);
            });

            return finalOrder;
        }

        // Trigger Agreement PDF generation, S3 upload, and WhatsApp dispatch asynchronously for orders without advance payment
        if (order && order._id) {
            generateAndSendRentalAgreement(order._id).catch(err => {
                console.error("[Rental Agreement] Background generation failed:", err.message);
            });
        }

        return order;
    }



    async addPaymentToRentalOrder(paymentData) {
        const { orderId, paymentId, paidAmount, paymentMethod, paymentDate, isAdvance } = paymentData;
        let remainingAmount = paymentData.remainingAmount;

        if (remainingAmount === undefined) {
            const currentOrder = await this.#RentalRepo.getRentalOrderById(orderId);
            if (currentOrder) {
                const grandTotal = Number(currentOrder.grandTotal || 0);
                const currentPaid = Number(currentOrder.paidAmount || 0);
                remainingAmount = Math.max(0, grandTotal - (currentPaid + Number(paidAmount || 0)));
            }
        }

        const order = await this.#RentalRepo.addPaymentToOrder(orderId, {
            paymentId,
            paidAmount: Number(paidAmount || 0),
            remainingAmount: Number(remainingAmount !== undefined ? remainingAmount : 0),
            paymentMethod: paymentMethod || "cash",
            paymentDate: paymentDate || new Date(),
            isAdvance
        });
        return order;
    }
}

module.exports = RentanEquipmentService;