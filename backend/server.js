const express = require('express');
const path = require('path');
const dotenv = require('dotenv');
dotenv.config();
const cors = require('cors');
const cron = require('node-cron');
const { connectDB, connectFeeDB, connectEmployeeDB } = require('./config/db');
const { expireStaffTransportRequests } = require('./jobs/expireStaffTransportRequests');
const { expireStudentTransportRequests } = require('./jobs/expireStudentTransportRequests');
const { unassignLeftBusStaff } = require('./jobs/unassignLeftBusStaff');
const { runTaxDueNotifications } = require('./services/taxDueNotificationService');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'public/uploads')));

const { protect } = require('./middleware/authMiddleware');
const busRoutes = require('./routes/busRoutes');
const routeRoutes = require('./routes/routeRoutes');
const authRoutes = require('./routes/authRoutes');
const employeeRoutes = require('./routes/employeeRoutes');
const campusRoutes = require('./routes/campusRoutes');
const taxHeaderRoutes = require('./routes/taxHeaderRoutes');
const { normalizeAllUserRoles } = require('./scripts/normalizeUserRolesInDb');
const { initGpsSyncWorker } = require('./jobs/gpsSyncWorker');

const { verifyTransportPassenger } = require('./controllers/transportRequestController');

// Public routes
app.use('/api/auth', authRoutes);
app.get('/api/transport-verify/:id', verifyTransportPassenger);
app.use('/api/buses', protect, busRoutes);
app.use('/api/other-vehicles', protect, require('./routes/otherVehicleRoutes'));
app.use('/api/routes', protect, routeRoutes);
app.use('/api/tax-headers', protect, taxHeaderRoutes);
app.use('/api/campuses', campusRoutes);
app.use('/api/employees', employeeRoutes);
app.use('/api/transport-requests', protect, require('./routes/transportRequestRoutes'));
app.use('/api/transport-dues', protect, require('./routes/transportDuesRoutes'));
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/inspection-sessions', require('./routes/inspectionRoutes'));
app.use('/api/students', protect, require('./routes/studentRoutes'));
app.use('/api/inventory', protect, require('./routes/inventoryRoutes'));
app.use('/api/print', require('./routes/print.routes'));
app.use('/api/gps', require('./routes/gpsTrackingRoutes'));
app.use('/api/communications', require('./routes/communicationRoutes'));
app.use('/api/verification', require('./routes/verificationRoutes'));
app.use('/api/settings', protect, require('./routes/settingsRoutes'));

// Legacy redirect for physically printed QR codes pointing to the backend domain
app.get('/verify-transport/:id', (req, res) => {
    const publicSiteUrl = process.env.PUBLIC_SITE_URL || 'https://transport.pydah.edu.in';
    const redirectUrl = `${publicSiteUrl.replace(/\/$/, '')}/verify-transport/${encodeURIComponent(req.params.id)}`;
    res.redirect(301, redirectUrl);
});

app.get('/', (req, res) => {
    res.json({ message: 'Pydah Transport API is running🎉' });
});

app.get('/api', (req, res) => {
    res.json({ message: 'Pydah Transport API is running🎉' });
});

const PORT = process.env.PORT;

const startDbs = async () => {
    await connectDB();
    await connectEmployeeDB();
    await connectFeeDB();
    await normalizeAllUserRoles();
};

startDbs()
    .then(() => {
        app.listen(PORT, () => console.log(`Server running on port ${PORT}`));

        // ── Nightly Expiry Jobs (Staff & Students) ──────────────────────────────
        // Runs every night at 2:00 AM IST.
        cron.schedule('0 2 * * *', async () => {
            console.log('[Cron] Running nightly staff transport expiry check...');
            await expireStaffTransportRequests();

            console.log('[Cron] Running nightly student transport expiry check...');
            await expireStudentTransportRequests();

            console.log('[Cron] Running nightly HRMS left bus staff unassignment check...');
            await unassignLeftBusStaff();
        }, {
            scheduled: true,
            timezone: 'Asia/Kolkata'
        });
 
        console.log('[Cron] Expiry jobs scheduled — runs daily at 02:00 AM IST');

        // ── Daily Tax Due-Date Reminder Notifications ──────────────────────────
        // Runs every morning at 9:00 AM IST.
        cron.schedule('0 9 * * *', async () => {
            console.log('[Cron] Running daily tax due-date notification check...');
            const summary = await runTaxDueNotifications();
            console.log('[Cron] Tax due notification summary:', JSON.stringify({
                date: summary.date,
                checkedHeaders: summary.checkedHeaders,
                sentCount: summary.sentCount,
                failedCount: summary.failedCount,
                skippedCount: summary.skippedCount,
            }));
        }, {
            scheduled: true,
            timezone: 'Asia/Kolkata'
        });

        console.log('[Cron] Tax due-date notifications scheduled — runs daily at 09:00 AM IST');

        // ── GPS Reports Background Ingestion Engine ─────────────────────────────
        initGpsSyncWorker();
    })
    .catch((err) => {
        console.error('Failed to start:', err);
        process.exit(1);
    });
