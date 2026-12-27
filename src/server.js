const express = require('express');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const path = require('path');
const http = require('http');
const { PORT } = require('./config/serverConfig');
const connectToDatabase = require('./config/dbConfig');
const { createDefaultAdmin } = require('./controllers/createAdminController');
const authRoutes = require('./routes/adminAuthRoutes');
const socketUtils = require('./utils/socket');
const attendanceRoutes = require('./routes/AttendenceRoutes');
const swaggerUi = require('swagger-ui-express');
const swaggerDocument = require('./swagger/master_swagger.json');
const { NODE_ENV } = require('./config/serverConfig')


const app = express();
const isAllowedOrigin = (origin) => {
    if (!origin) return true;
    const cleanOrigin = origin.toLowerCase().trim();
    if (
        cleanOrigin === 'https://safehandlifecare.com' ||
        cleanOrigin === 'https://www.safehandlifecare.com' ||
        cleanOrigin === 'http://localhost:3000' ||
        cleanOrigin === 'http://127.0.0.1:3000' ||
        cleanOrigin === 'http://192.168.1.26:3000' ||
        cleanOrigin.endsWith('.safehandlifecare.com') ||
        cleanOrigin.endsWith('.vercel.app') ||
        cleanOrigin.includes('ccavenue.com') ||
        cleanOrigin.includes('kotak.com')
    ) {
        return true;
    }
    return false;
};

const corsOptions = {
    origin: (origin, callback) => {
        if (isAllowedOrigin(origin)) {
            callback(null, true);
        } else {
            callback(null, false);
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin']
};

// Middlewares
app.use(cors(corsOptions));
app.use(express.json());
app.use(express.json({ limit: "50mb" }))
app.use(express.urlencoded({ limit: "50mb", extended: true }))
app.use(cookieParser());

// Require Routes
const serviceRoutes = require('./routes/serviceRoutes');
const categoryRoutes = require('./routes/categoryRoutes');
const subCategoryRoutes = require('./routes/subCategoryRoutes');

const enqueryRoutes = require('./routes/enqueryRoutes');
const workerRoutes = require('./routes/workerRoutes');
const adminRoutes = require('./routes/adminRoutes');
const workerAuthRoutes = require('./routes/workerAuthRoutes');
const jobCartRoutes = require('./routes/jobCartRoutes');
const clientPaymentRoutes = require('./routes/clientPaymentRoutes');
const workerPayoutRoutes = require('./routes/workerPayoutRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const clientRoutes = require('./routes/clientRoutes');
const cartRoutes = require('./routes/cartRoutes');
const equipmentCategoryRoutes = require('./routes/equipmentCategoryRoutes');
const equipmentRoutes = require('./routes/equipmentRoutes');
const equipmentOrderRoutes = require('./routes/equipmentOrderRoutes');
const checkoutRoutes = require('./routes/checkoutRoutes');
const productCategoryRoutes = require('./routes/productCategoryRoutes');
const productSubCategoryRoutes = require('./routes/productSubCategoryRoutes');
const productRoutes = require('./routes/productRoutes');
const productOrderRoutes = require('./routes/productOrderRoutes');
const orderRoutes = require('./routes/orderRoutes');
const invoiceRoutes = require('./routes/invoiceRoutes');
const workerTransactionRoutes = require('./routes/workerTransactionRoutes');
const locationRoutes = require('./routes/locationRoutes');
const jobPostRoutes = require('./routes/jobPostRoutes');
const appVersionRoutes = require('./routes/appVersionRoutes');
const questionRoutes = require('./routes/questionRoutes');
const skillRoutes = require('./routes/skillRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const adminPermissionRoutes = require('./routes/adminPermissionRoutes');
const clientRefundRoutes = require('./routes/clientRefundAmout');
const workerleadRoutes = require('./routes/workerleadRoutes');
const callTrackingRoutes = require('./routes/callTrackingRoutes');
const callingAuthRoutes = require('./routes/callingAuthRoutes');
const savedContactRoutes = require('./routes/savedContactRoutes');
const cityRoutes = require('./routes/cityRoutes');
const dutyConfirmationRoutes = require('./routes/dutyConfirmationRoutes');
const rentalRoutes = require('./routes/rentalRoutes');
const jobCardStaffTrackerRoutes = require('./routes/jobCardStaffTrackerRoutes');


// API Routing setup
app.use('/api/cities', cityRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/subcategories', subCategoryRoutes);

app.use('/api/enqueries', enqueryRoutes);
app.use('/api/admins', adminRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/workers', workerRoutes);
app.use('/api/worker-auth', workerAuthRoutes);
app.use('/api/jobcards', jobCartRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/payments', clientPaymentRoutes);
app.use('/api/worker-payouts', workerPayoutRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/clients', clientRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/equipment-categories', equipmentCategoryRoutes);
app.use('/api/equipments', equipmentRoutes);
app.use('/api/equipment-orders', equipmentOrderRoutes);
app.use('/api/checkout', checkoutRoutes);
app.use('/api/product-categories', productCategoryRoutes);
app.use('/api/product-subcategories', productSubCategoryRoutes);
app.use('/api/products', productRoutes);
app.use('/api/product-orders', productOrderRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/invoices', invoiceRoutes);
app.use('/api/worker-transactions', workerTransactionRoutes);
app.use('/api/location', locationRoutes);
app.use('/api/jobposts', jobPostRoutes);
app.use('/api/app', appVersionRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/skills', skillRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/permissions', adminPermissionRoutes);
app.use('/api/client-refunds', clientRefundRoutes);
app.use('/api/worker-leads', workerleadRoutes);
app.use('/api/worker-lead', workerleadRoutes);
app.use('/api/workerleads', workerleadRoutes);
app.use('/api/workerlead', workerleadRoutes);
app.use('/api/call-tracking', callTrackingRoutes);
app.use('/api/calling-auth', callingAuthRoutes);
app.use('/api/contacts', savedContactRoutes);
app.use('/api/duty-confirmations', dutyConfirmationRoutes);
app.use('/api/rentals', rentalRoutes);
app.use('/api/rental-orders', rentalRoutes);
app.use('/api/jobcard-staff-tracker', jobCardStaffTrackerRoutes);



// Swagger Documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

// Test Route for Socket.io
app.get("/test", (req, res) => {
    res.sendFile(path.join(__dirname, '../test-socket.html'));
});

app.get("/testing", (req, res) => {
    res.send(`<h1>Testing Server is running..... ${TESTINGPORT}</h1>`);
});


app.get("/", (req, res) => {
    res.send(`<h1>Server is running with dockerimages ..... ${PORT}</h1>`);
});




const server = http.createServer(app);

// Initialize Socket.io
socketUtils.init(server);

createDefaultAdmin();

const { startPaymentReminderCron } = require('./services/paymentReminderService');
const { startDutyConfirmationScheduler } = require('./services/checkInReminderService');
const { startLocationWatchdogScheduler } = require('./services/locationWatchdogService');

const scheduleReminder = require('./utils/checkValidityofRenalOrder');
//const { startGKQuestionCron } = require('./services/gkQuestionCronService');
const TESTINGPORT = 5001;
// Change to "production" for production environment

console.log(NODE_ENV)
const CURRENT_PORT = NODE_ENV === "local" ? TESTINGPORT : PORT;


server.listen(CURRENT_PORT, async () => {
    console.log(`${NODE_ENV} Server is running on port ${CURRENT_PORT}`);
    await connectToDatabase();

    // Auto-migrate skills to GDA BASIC / GDA ADVANCE if any legacy GDA skills exist
    try {
        const migrateSkills = require('./utils/migrateSkills');
        await migrateSkills();
        const migrateServiceSkillCategories = require('./utils/migrateServiceSkillCategories');
        await migrateServiceSkillCategories();
        await scheduleReminder();
    } catch (migErr) {
        console.error("Skill migration warning:", migErr.message);
    }

    // Start background duty confirmation scheduler (12-hour shifts)
    startDutyConfirmationScheduler();
    // Start ongoing-work location health watchdog (2-minute stale-location Admin alert)
    startLocationWatchdogScheduler();
    const { triggerpopupOpen } = require('./utils/triggerpopupOpen');
    triggerpopupOpen()


});
// Trigger nodemon reload

