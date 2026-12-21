const TaxHeader = require('../models/TaxHeader');
const TaxNotificationLog = require('../models/TaxNotificationLog');
const TaxNotificationConfig = require('../models/TaxNotificationConfig');
const { runTaxDueNotifications } = require('../services/taxDueNotificationService');

const normalizeStringList = (raw) => {
    const arr = Array.isArray(raw)
        ? raw
        : String(raw || '').split(/[,;\n]+/);
    return [...new Set(arr.map((v) => String(v || '').trim()).filter(Boolean))];
};

const normalizeDueNotification = (raw = {}) => {
    const src = raw && typeof raw === 'object' ? raw : {};
    const daysRaw = Array.isArray(src.remindBeforeDays)
        ? src.remindBeforeDays
        : String(src.remindBeforeDays ?? '7,3,1,0').split(/[,;\s]+/);
    const remindBeforeDays = [...new Set(
        daysRaw
            .map((d) => Number(d))
            .filter((n) => Number.isFinite(n) && n >= 0 && n <= 365)
            .map((n) => Math.floor(n))
    )].sort((a, b) => b - a);

    return {
        enabled: Boolean(src.enabled),
        remindBeforeDays: remindBeforeDays.length > 0 ? remindBeforeDays : [7, 3, 1, 0],
        notifyOverdue: Boolean(src.notifyOverdue),
        channels: {
            email: src.channels?.email !== false,
            sms: Boolean(src.channels?.sms),
        },
        recipientEmails: normalizeStringList(src.recipientEmails).map((e) => e.toLowerCase()),
        recipientPhones: normalizeStringList(src.recipientPhones),
        notifyAllAdmins: src.notifyAllAdmins !== false,
        smsTemplateId: src.smsTemplateId || null,
    };
};

const ALLOWED_FIELD_TYPES = new Set(['text', 'number', 'date', 'textarea', 'select']);

const normalizeFields = (rawFields) => {
    if (!Array.isArray(rawFields)) return [];
    const usedKeys = new Set();
    const cleaned = [];

    for (const item of rawFields) {
        if (!item || typeof item !== 'object') continue;
        const label = String(item.label || item.name || '').trim();
        if (!label) continue;

        const baseKey = String(item.key || label)
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '') || 'field';

        let uniqueKey = baseKey;
        let idx = 2;
        while (usedKeys.has(uniqueKey)) {
            uniqueKey = `${baseKey}_${idx++}`;
        }
        usedKeys.add(uniqueKey);

        const type = ALLOWED_FIELD_TYPES.has(item.type) ? item.type : 'text';
        const options = type === 'select'
            ? (Array.isArray(item.options)
                ? item.options.map((o) => String(o).trim()).filter(Boolean)
                : String(item.options || '').split(',').map((o) => o.trim()).filter(Boolean))
            : [];

        cleaned.push({
            key: uniqueKey,
            label,
            type,
            required: Boolean(item.required),
            options
        });
    }

    return cleaned;
};

const normalizeBusAssignments = (rawAssignments) => {
    if (!Array.isArray(rawAssignments)) return [];
    const seen = new Set();
    const cleaned = [];

    for (const item of rawAssignments) {
        if (!item || typeof item !== 'object') continue;
        const busId = item.busId ? String(item.busId).trim() : '';
        const busNumber = item.busNumber ? String(item.busNumber).trim() : '';
        if (!busId || !busNumber || seen.has(busId)) continue;
        seen.add(busId);
        const fromDate = item.fromDate ? String(item.fromDate).trim() : '';
        const toDate = item.toDate ? String(item.toDate).trim() : '';
        const dueDate = (item.dueDate ? String(item.dueDate).trim() : '') || toDate;
        const rawPrice = item.price;
        const parsedPrice = rawPrice !== undefined && rawPrice !== null && rawPrice !== '' && Number.isFinite(Number(rawPrice))
            ? Number(rawPrice)
            : null;
        cleaned.push({
            busId,
            busNumber,
            dueDate,
            fromDate,
            toDate,
            price: parsedPrice,
            documentUrl: item.documentUrl ? String(item.documentUrl).trim() : '',
            documentName: item.documentName ? String(item.documentName).trim() : ''
        });
    }

    return cleaned;
};

const coerceAndValidateEntryValues = (fields, rawValues) => {
    const src = rawValues && typeof rawValues === 'object' ? rawValues : {};
    const sanitized = {};

    for (const field of fields) {
        const rawVal = src[field.key];
        const isEmpty = rawVal === undefined || rawVal === null || String(rawVal).trim() === '';

        if (field.required && isEmpty) {
            return { error: `${field.label} is required` };
        }

        if (isEmpty) {
            sanitized[field.key] = '';
            continue;
        }

        if (field.type === 'number') {
            const num = Number(rawVal);
            if (!Number.isFinite(num)) {
                return { error: `${field.label} must be a valid number` };
            }
            sanitized[field.key] = num;
        } else {
            sanitized[field.key] = String(rawVal).trim();
        }
    }

    return { values: sanitized };
};

// @desc    Get all tax headers
// @route   GET /api/tax-headers
// @access  Private/Admin
const getTaxHeaders = async (req, res) => {
    try {
        const taxHeaders = await TaxHeader.find().select('-entries').sort({ createdAt: -1 });
        res.json(taxHeaders);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Create a new tax header
// @route   POST /api/tax-headers
// @access  Private/Admin
const createTaxHeader = async (req, res) => {
    try {
        const { taxName, description, defaultAmount, isActive, hasDueDate, fromDate, toDate, dueNotification, fields, busAssignments } = req.body;

        if (!taxName || !taxName.trim()) {
            return res.status(400).json({ message: 'Tax name is required' });
        }

        const existingTaxHeader = await TaxHeader.findOne({ 
            taxName: { $regex: `^${taxName.trim()}$`, $options: 'i' } 
        });

        if (existingTaxHeader) {
            return res.status(400).json({ message: 'Tax header with this name already exists' });
        }

        const hasDue = Boolean(hasDueDate);
        const normalizedNotif = hasDue
            ? normalizeDueNotification(dueNotification)
            : { ...normalizeDueNotification(dueNotification), enabled: false };

        const newTaxHeader = new TaxHeader({
            taxName: taxName.trim(),
            description: description?.trim() || '',
            defaultAmount: defaultAmount ? parseFloat(defaultAmount) : 0,
            isActive: isActive !== undefined ? isActive : true,
            hasDueDate: hasDue,
            fromDate: fromDate ? String(fromDate).trim() : '',
            toDate: toDate ? String(toDate).trim() : '',
            dueNotification: normalizedNotif,
            fields: normalizeFields(fields),
            busAssignments: normalizeBusAssignments(busAssignments)
        });

        const savedTaxHeader = await newTaxHeader.save();

        res.status(201).json(savedTaxHeader);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

// @desc    Update a tax header
// @route   PUT /api/tax-headers/:id
// @access  Private/Admin
const updateTaxHeader = async (req, res) => {
    try {
        const taxHeader = await TaxHeader.findById(req.params.id);

        if (!taxHeader) {
            return res.status(404).json({ message: 'Tax header not found' });
        }

        const { taxName, description, defaultAmount, isActive, hasDueDate, fromDate, toDate, dueNotification, fields, busAssignments } = req.body;

        if (taxName && taxName.trim() && taxName.trim() !== taxHeader.taxName) {
            const existingTaxHeader = await TaxHeader.findOne({ 
                taxName: { $regex: `^${taxName.trim()}$`, $options: 'i' },
                _id: { $ne: req.params.id }
            });

            if (existingTaxHeader) {
                return res.status(400).json({ message: 'Tax header with this name already exists' });
            }

            taxHeader.taxName = taxName.trim();
        }

        if (description !== undefined) {
            taxHeader.description = description?.trim() || '';
        }

        if (defaultAmount !== undefined) {
            taxHeader.defaultAmount = parseFloat(defaultAmount);
        }

        if (isActive !== undefined) {
            taxHeader.isActive = isActive;
        }

        if (hasDueDate !== undefined) {
            taxHeader.hasDueDate = Boolean(hasDueDate);
            if (!taxHeader.hasDueDate && taxHeader.dueNotification) {
                taxHeader.dueNotification.enabled = false;
            }
        }

        if (fromDate !== undefined) {
            taxHeader.fromDate = fromDate ? String(fromDate).trim() : '';
        }

        if (toDate !== undefined) {
            taxHeader.toDate = toDate ? String(toDate).trim() : '';
        }

        if (dueNotification !== undefined) {
            const normalizedNotif = normalizeDueNotification(dueNotification);
            if (!taxHeader.hasDueDate) {
                normalizedNotif.enabled = false;
            }
            taxHeader.dueNotification = normalizedNotif;
        }

        if (fields !== undefined) {
            taxHeader.fields = normalizeFields(fields);
        }

        if (busAssignments !== undefined) {
            taxHeader.busAssignments = normalizeBusAssignments(busAssignments);
        }

        const updatedTaxHeader = await taxHeader.save();
        res.json(updatedTaxHeader);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

// @desc    Delete a tax header
// @route   DELETE /api/tax-headers/:id
// @access  Private/Admin
const deleteTaxHeader = async (req, res) => {
    try {
        const taxHeader = await TaxHeader.findByIdAndDelete(req.params.id);

        if (!taxHeader) {
            return res.status(404).json({ message: 'Tax header not found' });
        }

        res.json({ message: 'Tax header deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get entries for a tax header
// @route   GET /api/tax-headers/:id/entries
// @access  Private/Admin
const getTaxHeaderEntries = async (req, res) => {
    try {
        const taxHeader = await TaxHeader.findById(req.params.id).select('entries').lean();
        if (!taxHeader) {
            return res.status(404).json({ message: 'Tax header not found' });
        }
        const entries = Array.isArray(taxHeader.entries)
            ? [...taxHeader.entries].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
            : [];
        res.json(entries);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Create an entry for a tax header's dynamic form
// @route   POST /api/tax-headers/:id/entries
// @access  Private/Admin
const createTaxHeaderEntry = async (req, res) => {
    try {
        const taxHeader = await TaxHeader.findById(req.params.id);
        if (!taxHeader) {
            return res.status(404).json({ message: 'Tax header not found' });
        }

        const fields = Array.isArray(taxHeader.fields) ? taxHeader.fields : [];
        const rawBusNumber = req.body.busNumber ? String(req.body.busNumber).trim() : '';
        if (fields.length === 0 && !rawBusNumber) {
            return res.status(400).json({ message: 'This tax header has no configured form fields' });
        }

        const { error, values } = coerceAndValidateEntryValues(fields, req.body.values || req.body);
        if (error) {
            return res.status(400).json({ message: error });
        }

        const toDateVal = req.body.toDate ? String(req.body.toDate).trim() : '';
        const dueDateVal = (req.body.dueDate ? String(req.body.dueDate).trim() : '') || toDateVal;
        const rawPrice = req.body.price;
        const parsedPrice = rawPrice !== undefined && rawPrice !== null && rawPrice !== '' && Number.isFinite(Number(rawPrice))
            ? Number(rawPrice)
            : null;

        taxHeader.entries.push({
            busId: req.body.busId || null,
            busNumber: rawBusNumber,
            dueDate: dueDateVal,
            fromDate: req.body.fromDate ? String(req.body.fromDate).trim() : '',
            toDate: toDateVal,
            price: parsedPrice,
            documentUrl: req.body.documentUrl ? String(req.body.documentUrl).trim() : '',
            documentName: req.body.documentName ? String(req.body.documentName).trim() : '',
            values,
            submittedBy: req.user?.name || req.user?.username || ''
        });
        await taxHeader.save();

        const createdEntry = taxHeader.entries[taxHeader.entries.length - 1];
        res.status(201).json(createdEntry);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

// @desc    Update a submitted tax/due entry
// @route   PUT /api/tax-headers/entries/:entryId
// @access  Private/Admin
const updateTaxHeaderEntry = async (req, res) => {
    try {
        const taxHeader = await TaxHeader.findOne({ 'entries._id': req.params.entryId });
        if (!taxHeader) {
            return res.status(404).json({ message: 'Entry not found' });
        }

        const entry = taxHeader.entries.id(req.params.entryId);
        if (!entry) {
            return res.status(404).json({ message: 'Entry not found' });
        }

        const fields = Array.isArray(taxHeader.fields) ? taxHeader.fields : [];
        if (fields.length > 0) {
            const { error, values } = coerceAndValidateEntryValues(fields, req.body.values || req.body);
            if (error) {
                return res.status(400).json({ message: error });
            }
            entry.values = values;
        } else if (req.body.values && typeof req.body.values === 'object') {
            entry.values = req.body.values;
        }

        if (req.body.busId !== undefined) entry.busId = req.body.busId || null;
        if (req.body.busNumber !== undefined) entry.busNumber = req.body.busNumber ? String(req.body.busNumber).trim() : '';
        if (req.body.dueDate !== undefined) entry.dueDate = req.body.dueDate ? String(req.body.dueDate).trim() : '';
        if (req.body.fromDate !== undefined) entry.fromDate = req.body.fromDate ? String(req.body.fromDate).trim() : '';
        if (req.body.toDate !== undefined) {
            entry.toDate = req.body.toDate ? String(req.body.toDate).trim() : '';
            if (!entry.dueDate && entry.toDate) entry.dueDate = entry.toDate;
        }
        if (req.body.price !== undefined) {
            const rawPrice = req.body.price;
            entry.price = rawPrice !== null && rawPrice !== '' && Number.isFinite(Number(rawPrice))
                ? Number(rawPrice)
                : null;
        }
        if (req.body.documentUrl !== undefined) entry.documentUrl = req.body.documentUrl ? String(req.body.documentUrl).trim() : '';
        if (req.body.documentName !== undefined) entry.documentName = req.body.documentName ? String(req.body.documentName).trim() : '';

        await taxHeader.save();
        res.json(entry);
    } catch (error) {
        res.status(400).json({ message: error.message });
    }
};

// @desc    Delete a submitted tax/due entry
// @route   DELETE /api/tax-headers/entries/:entryId
// @access  Private/Admin
const deleteTaxHeaderEntry = async (req, res) => {
    try {
        const taxHeader = await TaxHeader.findOne({ 'entries._id': req.params.entryId });
        if (!taxHeader) {
            return res.status(404).json({ message: 'Entry not found' });
        }

        taxHeader.entries.pull(req.params.entryId);
        await taxHeader.save();
        res.json({ message: 'Entry deleted successfully' });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Trigger due-date notifications check manually
// @route   POST /api/tax-headers/check-due-notifications
// @access  Private/Admin
const triggerTaxDueNotifications = async (req, res) => {
    try {
        const taxHeaderId = req.body?.taxHeaderId || null;
        const summary = await runTaxDueNotifications({ taxHeaderId });
        res.json({ success: true, summary });
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get tax due notification logs
// @route   GET /api/tax-headers/notification-logs
// @access  Private/Admin
const getTaxNotificationLogs = async (req, res) => {
    try {
        const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
        const query = {};
        if (req.query.taxHeaderId) {
            query.taxHeaderId = req.query.taxHeaderId;
        }
        const logs = await TaxNotificationLog.find(query)
            .sort({ createdAt: -1 })
            .limit(limit)
            .lean();
        res.json(logs);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get global tax notification recipients config
// @route   GET /api/tax-headers/notification-config
// @access  Private/Admin
const getTaxNotificationConfig = async (req, res) => {
    try {
        let config = await TaxNotificationConfig.findOne({ key: 'default' }).lean();
        if (!config) {
            config = { key: 'default', recipients: [], updatedBy: '' };
        }
        res.json(config);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

// @desc    Update global tax notification recipients config
// @route   PUT /api/tax-headers/notification-config
// @access  Private/Admin
const updateTaxNotificationConfig = async (req, res) => {
    try {
        const rawRecipients = Array.isArray(req.body?.recipients) ? req.body.recipients : [];
        const seen = new Set();
        const cleaned = [];

        for (const item of rawRecipients) {
            if (!item || typeof item !== 'object') continue;
            const userId = String(item.userId || item._id || '').trim();
            if (!userId || seen.has(userId)) continue;
            seen.add(userId);
            cleaned.push({
                userId,
                name: String(item.name || item.employee_name || '').trim(),
                empNo: String(item.empNo || item.emp_no || '').trim(),
                email: String(item.email || '').trim().toLowerCase(),
                phone: String(item.phone || '').trim(),
                roles: Array.isArray(item.roles) ? item.roles.map((r) => String(r).trim()).filter(Boolean) : [],
                isSuperAdmin: Boolean(item.isSuperAdmin || item.is_superadmin),
            });
        }

        const updatedBy = req.user?.employee_name || req.user?.name || req.user?.username || 'admin';
        const config = await TaxNotificationConfig.findOneAndUpdate(
            { key: 'default' },
            { $set: { recipients: cleaned, updatedBy } },
            { upsert: true, new: true }
        ).lean();

        res.json(config);
    } catch (error) {
        res.status(500).json({ message: error.message });
    }
};

module.exports = {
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
};
