const mongoose = require("mongoose");
const ClientRepo = require("../repository/ClientRepository1");
const validateuserFiled = require("../utils/validateuserFiled");
const { getEquipmentByIdService } = require("./equipmentService");
const { autoCreateClientAccountService } = require("./clientservice");
const PaymentTransaction = require("../modals/PaymentTransaction");
const { generateAndSendRentalAgreement } = require("./rentalAgreementService");
const { createRentalInvoiceService } = require("./invoiceService");
const { resolveOrderGstContext, splitGstAmount } = require("../utils/gstStateHelper");
const { calculateEndDate } = require("../utils/calculateendDate");

const round2 = (v) => Math.round((Number(v || 0) + Number.EPSILON) * 100) / 100;

const calculateDurationLineTotal = (finalUnitRate, durationType, durationCount, quantity) => {
    const qty = Math.max(1, Number(quantity || 1));
    const count = Math.max(1, Number(durationCount || 1));
    return durationType === "day"
        ? round2((Number(finalUnitRate || 0) / 30) * count * qty)
        : round2(Number(finalUnitRate || 0) * count * qty);
};

const buildPricedRentalItem = ({
    equipment,
    equipmentId,
    quantity = 1,
    offerPrice,
    offerprice,
    includeGst,
    allowOffer = false,
    durationType = "month",
    durationCount = 1,
    isSameState = true,
    status = "booked",
    existingItem = null,
    addedDuringRenewal = false
}) => {
    const qty = (!quantity || Number(quantity) <= 0) ? 1 : Number(quantity);
    const gstPercentage = Number(
        equipment?.gstpercentage ?? existingItem?.gstPercentage ?? 0
    );
    const rawOfferPrice = offerPrice !== undefined ? offerPrice : offerprice;
    const parsedOffer = (rawOfferPrice !== undefined && rawOfferPrice !== null && rawOfferPrice !== "")
        ? Number(rawOfferPrice)
        : null;
    const hasValidOffer = allowOffer && parsedOffer !== null && Number.isFinite(parsedOffer) && parsedOffer > 0;
    const isGstIncluded = Boolean(includeGst === true || includeGst === "true");

    let basePrice = 0;
    let gstAmount = 0;
    let finalPrice = 0;
    let appliedOffer = hasValidOffer;
    let savedOfferPrice = hasValidOffer ? round2(parsedOffer) : null;
    let savedIncludeGst = hasValidOffer ? isGstIncluded : true;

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
    } else if (existingItem) {
        finalPrice = Number(existingItem.rentPrice || 0);
        basePrice = (existingItem.basePrice !== undefined && existingItem.basePrice !== null && Number(existingItem.basePrice) > 0)
            ? Number(existingItem.basePrice)
            : (gstPercentage > 0 ? round2(finalPrice / (1 + gstPercentage / 100)) : finalPrice);
        gstAmount = (existingItem.gstAmount !== undefined && existingItem.gstAmount !== null && Number(existingItem.gstAmount) >= 0 && existingItem.basePrice > 0)
            ? Number(existingItem.gstAmount)
            : round2(Math.max(0, finalPrice - basePrice));
        appliedOffer = Boolean(existingItem.isOfferApplied);
        savedOfferPrice = existingItem.offerPrice ?? null;
        savedIncludeGst = existingItem.includeGst !== undefined ? Boolean(existingItem.includeGst) : true;
    } else {
        basePrice = round2(equipment.rentPricePerMonth || 0);
        finalPrice = Number(
            equipment.finalRentalPricePerMonth ?? round2(basePrice * (1 + gstPercentage / 100))
        );
        gstAmount = round2(Math.max(0, finalPrice - basePrice));
    }

    const taxSplit = splitGstAmount(gstAmount, gstPercentage, isSameState);
    const lineTotal = calculateDurationLineTotal(finalPrice, durationType, durationCount, qty);

    return {
        rentalData: {
            equipmentId: equipmentId,
            equipmentName: equipment?.name || existingItem?.equipmentName || "Medical Equipment",
            quantity: qty,
            status,
            rentPrice: finalPrice,
            basePrice,
            offerPrice: savedOfferPrice,
            isOfferApplied: appliedOffer,
            includeGst: savedIncludeGst,
            gstPercentage,
            gstAmount,
            cgstPercentage: taxSplit.cgstPercentage,
            sgstPercentage: taxSplit.sgstPercentage,
            igstPercentage: taxSplit.igstPercentage,
            cgstAmount: taxSplit.cgstAmount,
            sgstAmount: taxSplit.sgstAmount,
            igstAmount: taxSplit.igstAmount,
            hsnnumber: equipment?.hsnnumber || existingItem?.hsnnumber || "",
            depositAmount: Number(existingItem?.depositAmount || 0),
            addedDuringRenewal: Boolean(addedDuringRenewal || existingItem?.addedDuringRenewal),
            completedAt: null,
            duration: {
                durationType,
                durationCount
            }
        },
        lineTotal
    };
};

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

            const { rentalData, lineTotal } = buildPricedRentalItem({
                equipment,
                equipmentId,
                quantity,
                offerPrice,
                offerprice,
                includeGst,
                allowOffer: OrderByAdmin,
                durationType: normalizedDurationType,
                durationCount: normalizedDurationCount,
                isSameState: gstContext.isSameState,
                status: "booked"
            });

            items.push(rentalData);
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


    async renewRentalOrderService(renewalData = {}) {
        const rentalOrderId = renewalData.rentalOrderId || renewalData.orderId || renewalData.OrderId;
        if (!rentalOrderId || !mongoose.Types.ObjectId.isValid(rentalOrderId)) {
            throw new Error(`Invalid rentalOrderId format: "${rentalOrderId || ""}".`);
        }

        const rawRole = renewalData.renewedByRole || renewalData.orderedByRole || renewalData.reNewBy
            || (renewalData.adminId ? "admin" : "user");
        const isAdmin = String(rawRole).toLowerCase() === "admin";

        const order = await this.#RentalRepo.getRentalOrderById(rentalOrderId);
        if (!order) {
            throw new Error("Rental Order not found");
        }

        if (order.orderStatus === "cancelled" || order.orderStatus === "returned") {
            throw new Error(`Cannot renew a rental order with status "${order.orderStatus}".`);
        }

        const orderUserId = (order.userid?._id || order.userid)?.toString();
        const actorUserId = (renewalData.userid || renewalData.userId || renewalData.renewedBy || "")?.toString();
        const actorId = isAdmin
            ? (renewalData.adminId || renewalData.renewedBy || order.orderedBy || null)
            : (actorUserId || orderUserId);

        if (!isAdmin) {
            if (!actorUserId || !mongoose.Types.ObjectId.isValid(actorUserId)) {
                throw new Error("Valid User ID is required for client renewal");
            }
            const user = await ClientRepo.getClientByIdRepository(actorUserId);
            if (!user) {
                throw new Error("User not found with this ID");
            }
            if (!orderUserId || orderUserId.toLowerCase() !== actorUserId.toLowerCase()) {
                throw new Error("You are not authorized to renew this rental order");
            }
        }

        // Normalize duration
        const durationObj = renewalData.duration || {};
        const rawDurationType = renewalData.durationType || durationObj.durationType || durationObj.daurationType || "month";
        const normalizedDurationType = String(rawDurationType).toLowerCase() === "day" ? "day" : "month";
        const rawDurationCount = renewalData.durationCount ?? durationObj.durationCount ?? durationObj.daurationCount;
        const normalizedDurationCount = Number(rawDurationCount || 0);
        if (!Number.isFinite(normalizedDurationCount) || normalizedDurationCount <= 0) {
            throw new Error("Valid renewal durationCount (> 0) is required");
        }

        // Resolve GST mode from order snapshot or delivery address
        const fallbackGstCtx = resolveOrderGstContext({
            deliveryPincode: order.deliveryAddress?.pincode,
            deliveryState: order.deliveryAddress?.state,
            deliveryCity: order.deliveryAddress?.city,
            companyGstin: order.companyGstin,
        });
        const isSameState = typeof order.isSameState === "boolean" ? order.isSameState : fallbackGstCtx.isSameState;

        // Classify items into continuing/renewed, newly added, and completed/returned
        const isFullRenewal = Boolean(renewalData.isFullRenewal ?? renewalData.isfullRenwal);
        const inputItems = Array.isArray(renewalData.items)
            ? renewalData.items
            : (Array.isArray(renewalData.equipmentItems) ? renewalData.equipmentItems : []);

        if (!isFullRenewal && inputItems.length === 0) {
            throw new Error("At least one equipment item (or isFullRenewal=true) is required for renewal");
        }

        const existingItems = Array.isArray(order.items) ? order.items : [];
        const existingActiveById = new Map();
        const terminalExistingItems = [];

        for (const exItem of existingItems) {
            const exStatus = String(exItem.status || "booked").toLowerCase();
            const exEqId = (exItem.equipmentId?._id || exItem.equipmentId)?.toString();
            if (exStatus === "completed" || exStatus === "returned" || exStatus === "cancelled") {
                terminalExistingItems.push({ ...exItem, equipmentId: exEqId || exItem.equipmentId });
            } else if (exEqId) {
                existingActiveById.set(exEqId, { ...exItem, equipmentId: exEqId });
            }
        }

        const updatedOrderItems = [...terminalExistingItems];
        const renewalItemsForPeriod = [];
        const processedExistingIds = new Set();
        let expectedRenewalCharge = 0;

        if (isFullRenewal && inputItems.length === 0) {
            for (const [eqId, exItem] of existingActiveById.entries()) {
                processedExistingIds.add(eqId);
                const { rentalData: renewedItem, lineTotal } = buildPricedRentalItem({
                    equipment: typeof exItem.equipmentId === "object" ? exItem.equipmentId : null,
                    equipmentId: eqId,
                    quantity: exItem.quantity || 1,
                    allowOffer: false,
                    durationType: normalizedDurationType,
                    durationCount: normalizedDurationCount,
                    isSameState,
                    status: "active",
                    existingItem: exItem
                });
                updatedOrderItems.push(renewedItem);
                renewalItemsForPeriod.push(renewedItem);
                expectedRenewalCharge = round2(expectedRenewalCharge + lineTotal);
            }
        } else {
            for (const reqItem of inputItems) {
                const rawEqId = reqItem.equipmentId?._id || reqItem.equipmentId;
                const eqId = rawEqId ? rawEqId.toString() : "";
                if (!eqId || !mongoose.Types.ObjectId.isValid(eqId)) {
                    throw new Error(`Invalid equipmentId format in renewal items: "${eqId}".`);
                }

                const existingItem = existingActiveById.get(eqId) || null;
                const itemAction = String(reqItem.action || reqItem.status || "").toLowerCase();
                const isClosingItem = itemAction === "complete" || itemAction === "completed" || itemAction === "return" || itemAction === "returned";

                if (isClosingItem) {
                    if (!existingItem) {
                        throw new Error(`Cannot mark non-active equipment ${eqId} as completed during renewal`);
                    }
                    processedExistingIds.add(eqId);
                    updatedOrderItems.push({
                        ...existingItem,
                        equipmentId: eqId,
                        status: itemAction.startsWith("return") ? "returned" : "completed",
                        completedAt: new Date()
                    });
                    continue;
                }

                let fetchedEquipment = null;
                const hasOfferOverride = isAdmin && reqItem.offerPrice !== undefined && reqItem.offerPrice !== null && reqItem.offerPrice !== "";
                if (!existingItem || hasOfferOverride) {
                    fetchedEquipment = await getEquipmentByIdService(eqId);
                    if (!fetchedEquipment) {
                        throw new Error(`Equipment not found with id ${eqId}`);
                    }
                    if (!existingItem && fetchedEquipment.isRentable !== true) {
                        throw new Error(`Equipment ${fetchedEquipment.name} is not rentable`);
                    }
                }

                if (existingItem) {
                    processedExistingIds.add(eqId);
                }

                const { rentalData: activeItem, lineTotal } = buildPricedRentalItem({
                    equipment: fetchedEquipment,
                    equipmentId: eqId,
                    quantity: reqItem.quantity ?? existingItem?.quantity ?? 1,
                    offerPrice: reqItem.offerPrice,
                    offerprice: reqItem.offerprice,
                    includeGst: reqItem.includeGst,
                    allowOffer: isAdmin,
                    durationType: normalizedDurationType,
                    durationCount: normalizedDurationCount,
                    isSameState,
                    status: "active",
                    existingItem,
                    addedDuringRenewal: !existingItem
                });

                updatedOrderItems.push(activeItem);
                renewalItemsForPeriod.push(activeItem);
                expectedRenewalCharge = round2(expectedRenewalCharge + lineTotal);
            }

            // Omitted active items from partial renewal list are automatically marked completed (₹0 renewal charge)
            for (const [eqId, exItem] of existingActiveById.entries()) {
                if (!processedExistingIds.has(eqId)) {
                    updatedOrderItems.push({
                        ...exItem,
                        equipmentId: eqId,
                        status: "completed",
                        completedAt: new Date()
                    });
                }
            }
        }

        if (renewalItemsForPeriod.length === 0) {
            throw new Error("At least one active or newly added equipment item must remain active for renewal");
        }

        // Overdue balance must be settled alongside renewal charge
        const overdueDue = round2(Math.max(0, Number(order.remainingAmount || 0)));
        const expectedTotalPayable = round2(overdueDue + expectedRenewalCharge);
        const additionalSecurityDeposit = Math.max(0, Number(renewalData.additionalSecurityDeposit || 0));

        // Verify online/existing PaymentTransaction OR record manual Admin payment
        const paymentId = renewalData.paymentId || renewalData.transactionId;
        let resolvedTxn = null;
        let verifiedPaidAmount = 0;
        let resolvedPaymentMethod = renewalData.paymentMethod || "cash";

        if (paymentId) {
            if (!mongoose.Types.ObjectId.isValid(paymentId)) {
                throw new Error(`Invalid paymentId format: "${paymentId}".`);
            }
            const txnQuery = PaymentTransaction.findById(paymentId);
            resolvedTxn = typeof txnQuery?.lean === "function" ? await txnQuery.lean() : await txnQuery;
            if (!resolvedTxn) {
                throw new Error("Payment transaction not found");
            }
            if (String(resolvedTxn.status || "").toLowerCase() !== "success") {
                throw new Error(`Payment transaction status must be "success" (received "${resolvedTxn.status}")`);
            }

            // Ownership checks on PaymentTransaction
            if (resolvedTxn.referenceId && resolvedTxn.referenceId.toString() !== order._id.toString()) {
                throw new Error("Payment transaction does not belong to this rental order");
            }
            if (resolvedTxn.userId && orderUserId && resolvedTxn.userId.toString() !== orderUserId) {
                throw new Error("Payment transaction belongs to a different client");
            }

            // Replay guard
            const paymentIdStr = paymentId.toString();
            const alreadyUsedInHistory = Array.isArray(order.renewalHistory)
                && order.renewalHistory.some(h => h?.transactionId && h.transactionId.toString() === paymentIdStr);
            const alreadyUsedInPayments = Array.isArray(order.paymentTransaction)
                && order.paymentTransaction.some(p => {
                    const pid = p?.paymentId?._id || p?.paymentId;
                    return pid && pid.toString() === paymentIdStr;
                });
            if (alreadyUsedInHistory || alreadyUsedInPayments) {
                throw new Error("This paymentId has already been applied to this rental order");
            }

            const paidTxnAmount = round2(Number(resolvedTxn.amount || 0));
            if (Math.abs(paidTxnAmount - expectedTotalPayable) > 1) {
                throw new Error(
                    `Payment amount mismatch: expected ₹${expectedTotalPayable} (Overdue ₹${overdueDue} + Renewal ₹${expectedRenewalCharge}), got ₹${paidTxnAmount}`
                );
            }

            verifiedPaidAmount = paidTxnAmount;
            resolvedPaymentMethod = resolvedTxn.paymentMethod || resolvedPaymentMethod;
        } else {
            if (!isAdmin) {
                throw new Error("paymentId is required for client renewal");
            }
            const manualPaidRaw = renewalData.amountPaid;
            if (manualPaidRaw === undefined || manualPaidRaw === null || manualPaidRaw === "" || Number(manualPaidRaw) <= 0) {
                throw new Error(`amountPaid is required for manual admin renewal (expected ₹${expectedTotalPayable})`);
            }
            const manualPaidAmount = round2(Number(manualPaidRaw));
            if (Math.abs(manualPaidAmount - expectedTotalPayable) > 1) {
                throw new Error(
                    `Manual payment amount mismatch: expected ₹${expectedTotalPayable} (Overdue ₹${overdueDue} + Renewal ₹${expectedRenewalCharge}), got ₹${manualPaidAmount}`
                );
            }

            resolvedTxn = await PaymentTransaction.create({
                orderId: renewalData.transactionRef || `MANUAL-RNW-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
                userId: orderUserId || null,
                referenceType: "RentalOrder",
                referenceId: order._id,
                amount: manualPaidAmount,
                currency: "INR",
                paymentMethod: renewalData.paymentMethod || "cash",
                gateway: "MANUAL",
                status: "success",
                customerName: order.clientdetails?.name || "Client",
                customerPhone: order.clientdetails?.phone || "",
                customerEmail: order.clientdetails?.email || "",
                metadata: {
                    isRenewal: true,
                    durationType: normalizedDurationType,
                    durationCount: normalizedDurationCount,
                    overdueAmountCleared: overdueDue,
                    renewalCharge: expectedRenewalCharge
                }
            });
            verifiedPaidAmount = manualPaidAmount;
            resolvedPaymentMethod = renewalData.paymentMethod || "cash";
        }

        // Continuous start date from previous rentEndDate (or admin customStartDate)
        const baseStartDate = (isAdmin && renewalData.customStartDate)
            ? new Date(renewalData.customStartDate)
            : new Date(order.rentEndDate || order.rentstartDate || Date.now());
        if (Number.isNaN(baseStartDate.getTime())) {
            throw new Error("Invalid customStartDate or rentEndDate for renewal");
        }
        const newEndDate = calculateEndDate(baseStartDate, {
            durationType: normalizedDurationType,
            durationCount: normalizedDurationCount
        });

        const newGrandTotal = round2(Number(order.grandTotal || 0) + expectedRenewalCharge);
        const newPaidAmount = round2(Number(order.paidAmount || 0) + verifiedPaidAmount);
        const newRemainingAmount = Math.max(0, round2(newGrandTotal - newPaidAmount));
        const newPaymentStatus = newRemainingAmount <= 0 ? "paid" : "partialpaid";
        const newSecurityDeposit = round2(Number(order.securityDepositAmount || 0) + additionalSecurityDeposit);

        const paymentEntry = {
            paymentId: resolvedTxn._id,
            paidAmount: verifiedPaidAmount,
            remainingAmount: newRemainingAmount,
            paymentMethod: resolvedPaymentMethod,
            paymentDate: new Date()
        };

        const renewalEntry = {
            startDate: baseStartDate,
            endDate: newEndDate,
            duration: {
                durationType: normalizedDurationType,
                durationCount: normalizedDurationCount
            },
            overdueAmountCleared: overdueDue,
            renewalCharge: expectedRenewalCharge,
            amountPaid: verifiedPaidAmount,
            items: renewalItemsForPeriod,
            transactionId: resolvedTxn._id,
            renewedBy: actorId,
            renewedByRole: isAdmin ? "admin" : "user",
            note: renewalData.note || "",
            renewedAt: new Date()
        };

        const setFields = {
            items: updatedOrderItems,
            grandTotal: newGrandTotal,
            securityDepositAmount: newSecurityDeposit,
            paymentStatus: newPaymentStatus,
            orderStatus: "ongoing",
            rentEndDate: newEndDate,
            duration: {
                durationType: normalizedDurationType,
                durationCount: normalizedDurationCount
            },
            paymentId: resolvedTxn._id,
            isAdvanceAmountPaid: true,
            ...(renewalData.note !== undefined ? { note: renewalData.note } : {})
        };

        let updatedOrder = null;
        if (typeof this.#RentalRepo.recordRentalRenewal === "function") {
            updatedOrder = await this.#RentalRepo.recordRentalRenewal(order._id, {
                setFields: { ...setFields, paidAmount: newPaidAmount, remainingAmount: newRemainingAmount },
                paymentEntry,
                renewalEntry
            });
        } else {
            updatedOrder = await this.#RentalRepo.updateRentalOrder(order._id, {
                ...setFields,
                paidAmount: newPaidAmount,
                remainingAmount: newRemainingAmount,
                paymentTransaction: [...(order.paymentTransaction || []), paymentEntry],
                renewalHistory: [...(order.renewalHistory || []), renewalEntry]
            });
        }

        const finalOrder = updatedOrder || {
            ...order,
            ...setFields,
            paidAmount: newPaidAmount,
            remainingAmount: newRemainingAmount
        };

        // Trigger Renewal Tax Invoice generation & WhatsApp dispatch asynchronously
        createRentalInvoiceService({
            rentalOrder: finalOrder._id || order._id,
            paymentTransaction: resolvedTxn._id,
            rentalInvoiceType: "renewal",
            amountPaid: verifiedPaidAmount,
            remainingBalance: newRemainingAmount,
            renewalStartDate: baseStartDate,
            renewalEndDate: newEndDate,
            renewalDuration: {
                durationType: normalizedDurationType,
                durationCount: normalizedDurationCount
            },
            renewalItems: renewalItemsForPeriod,
            overdueAmountCleared: overdueDue
        }).catch(invErr => {
            console.error("[Rental Renewal Invoice] Background invoice generation failed:", invErr.message);
        });

        return {
            order: finalOrder,
            transaction: resolvedTxn,
            renewalSummary: {
                overdueAmountCleared: overdueDue,
                renewalCharge: expectedRenewalCharge,
                totalPaid: verifiedPaidAmount,
                remainingAmount: newRemainingAmount,
                renewalStartDate: baseStartDate,
                renewalEndDate: newEndDate,
                activeRenewedItemsCount: renewalItemsForPeriod.length
            }
        };
    }

    async renewRentOrder(renewalData) {
        return await this.renewRentalOrderService(renewalData);
    }
}




module.exports = RentanEquipmentService;