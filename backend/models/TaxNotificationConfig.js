const mongoose = require('mongoose');

const taxNotificationRecipientSchema = new mongoose.Schema({
    userId: {
        type: String,
        required: true,
        trim: true
    },
    name: {
        type: String,
        default: '',
        trim: true
    },
    empNo: {
        type: String,
        default: '',
        trim: true
    },
    email: {
        type: String,
        default: '',
        trim: true,
        lowercase: true
    },
    phone: {
        type: String,
        default: '',
        trim: true
    },
    roles: {
        type: [String],
        default: []
    },
    isSuperAdmin: {
        type: Boolean,
        default: false
    }
}, { _id: false });

const taxNotificationConfigSchema = new mongoose.Schema({
    key: {
        type: String,
        default: 'default',
        unique: true
    },
    recipients: {
        type: [taxNotificationRecipientSchema],
        default: []
    },
    updatedBy: {
        type: String,
        default: ''
    }
}, {
    timestamps: true
});

module.exports = mongoose.model('TaxNotificationConfig', taxNotificationConfigSchema);
