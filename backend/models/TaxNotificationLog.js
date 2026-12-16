const mongoose = require('mongoose');

const taxNotificationLogSchema = new mongoose.Schema({
    taxHeaderId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'TaxHeader',
        required: true
    },
    taxName: {
        type: String,
        required: true
    },
    busId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Bus',
        required: true
    },
    busNumber: {
        type: String,
        required: true
    },
    dueDate: {
        type: String,
        required: true
    },
    offsetDays: {
        type: Number,
        required: true
    },
    channel: {
        type: String,
        enum: ['email', 'sms'],
        required: true
    },
    recipients: {
        type: [String],
        default: []
    },
    status: {
        type: String,
        enum: ['sent', 'failed', 'skipped'],
        default: 'sent'
    },
    error: {
        type: String,
        default: ''
    },
    sentAt: {
        type: Date,
        default: Date.now
    }
}, {
    timestamps: true
});

taxNotificationLogSchema.index({ taxHeaderId: 1, busId: 1, dueDate: 1, offsetDays: 1, channel: 1 });
taxNotificationLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('TaxNotificationLog', taxNotificationLogSchema);
