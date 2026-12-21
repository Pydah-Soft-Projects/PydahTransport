const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const router = express.Router();
const {
    getTaxHeaders,
    createTaxHeader,
    updateTaxHeader,
    deleteTaxHeader,
    getTaxHeaderEntries,
    createTaxHeaderEntry,
    updateTaxHeaderEntry,
    deleteTaxHeaderEntry,
    triggerTaxDueNotifications,
    getTaxNotificationLogs,
    getTaxNotificationConfig,
    updateTaxNotificationConfig
} = require('../controllers/taxHeaderController');
const { getUsers } = require('../controllers/userController');

const taxUploadDir = path.join(__dirname, '../public/uploads/tax-documents');
if (!fs.existsSync(taxUploadDir)) {
    fs.mkdirSync(taxUploadDir, { recursive: true });
}

const taxStorage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, taxUploadDir),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname || '');
        const safeBase = path.basename(file.originalname || 'file', ext).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40);
        cb(null, `${Date.now()}-${safeBase}${ext}`);
    }
});

const uploadTaxDoc = multer({
    storage: taxStorage,
    limits: { fileSize: 10 * 1024 * 1024 }
});

router.route('/').get(getTaxHeaders).post(createTaxHeader);
router.post('/upload', uploadTaxDoc.single('file'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ message: 'No file uploaded' });
    }
    res.status(201).json({
        url: `/uploads/tax-documents/${req.file.filename}`,
        name: req.file.originalname
    });
});
router.post('/check-due-notifications', triggerTaxDueNotifications);
router.get('/notification-logs', getTaxNotificationLogs);
router.get('/notification-users', getUsers);
router.route('/notification-config').get(getTaxNotificationConfig).put(updateTaxNotificationConfig);
router.route('/entries/:entryId').put(updateTaxHeaderEntry).delete(deleteTaxHeaderEntry);
router.route('/:id/entries').get(getTaxHeaderEntries).post(createTaxHeaderEntry);
router.route('/:id').put(updateTaxHeader).delete(deleteTaxHeader);

module.exports = router;
