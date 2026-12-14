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
    deleteTaxHeaderEntry
} = require('../controllers/taxHeaderController');

router.route('/').get(getTaxHeaders).post(createTaxHeader);
router.route('/entries/:entryId').put(updateTaxHeaderEntry).delete(deleteTaxHeaderEntry);
router.route('/:id/entries').get(getTaxHeaderEntries).post(createTaxHeaderEntry);
router.route('/:id').put(updateTaxHeader).delete(deleteTaxHeader);

module.exports = router;
