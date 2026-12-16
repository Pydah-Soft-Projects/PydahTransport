const express = require('express');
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

router.route('/').get(getTaxHeaders).post(createTaxHeader);
router.post('/check-due-notifications', triggerTaxDueNotifications);
router.get('/notification-logs', getTaxNotificationLogs);
router.get('/notification-users', getUsers);
router.route('/notification-config').get(getTaxNotificationConfig).put(updateTaxNotificationConfig);
router.route('/entries/:entryId').put(updateTaxHeaderEntry).delete(deleteTaxHeaderEntry);
router.route('/:id/entries').get(getTaxHeaderEntries).post(createTaxHeaderEntry);
router.route('/:id').put(updateTaxHeader).delete(deleteTaxHeader);

module.exports = router;
