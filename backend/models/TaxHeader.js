const mongoose = require('mongoose');

const taxHeaderFieldSchema = new mongoose.Schema({
    key: {
        type: String,
        required: true,
        trim: true
    },
    label: {
        type: String,
        required: true,
        trim: true
    },
    type: {
        type: String,
        enum: ['text', 'number', 'date', 'textarea', 'select'],
        default: 'text'
    },
    required: {
        type: Boolean,
        default: false
    },
    options: {
        type: [String],
        default: []
    }
}, { _id: false });

const taxHeaderBusAssignmentSchema = new mongoose.Schema({
    busId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Bus',
        required: true
    },
    busNumber: {
        type: String,
        required: true,
        trim: true
    },
    dueDate: {
        type: String,
        default: ''
    },
    fromDate: {
        type: String,
        default: ''
    },
    toDate: {
        type: String,
        default: ''
    },
    price: {
        type: Number,
        default: null
    },
    documentUrl: {
        type: String,
        default: ''
    },
    documentName: {
        type: String,
        default: ''
    }
}, { _id: false });

const taxDueEntrySchema = new mongoose.Schema({
    busId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Bus',
        default: null
    },
    busNumber: {
        type: String,
        default: '',
        trim: true
    },
    dueDate: {
        type: String,
        default: ''
    },
    fromDate: {
        type: String,
        default: ''
    },
    toDate: {
        type: String,
        default: ''
    },
    price: {
        type: Number,
        default: null
    },
    documentUrl: {
        type: String,
        default: ''
    },
    documentName: {
        type: String,
        default: ''
    },
    values: {
        type: mongoose.Schema.Types.Mixed,
        default: {}
    },
    submittedBy: {
        type: String,
        default: ''
    }
}, {
    timestamps: true
});

const taxHeaderSchema = new mongoose.Schema({
    taxName: {
        type: String,
        required: true,
        unique: true,
        trim: true
    },
    description: {
        type: String,
        trim: true
    },
    defaultAmount: {
        type: Number,
        default: 0
    },
    isActive: {
        type: Boolean,
        default: true
    },
    hasDueDate: {
        type: Boolean,
        default: false
    },
    fromDate: {
        type: String,
        default: ''
    },
    toDate: {
        type: String,
        default: ''
    },
    dueNotification: {
        enabled: {
            type: Boolean,
            default: false
        },
        remindBeforeDays: {
            type: [Number],
            default: [7, 3, 1, 0]
        },
        notifyOverdue: {
            type: Boolean,
            default: false
        },
        channels: {
            email: {
                type: Boolean,
                default: true
            },
            sms: {
                type: Boolean,
                default: false
            }
        },
        recipientEmails: {
            type: [String],
            default: []
        },
        recipientPhones: {
            type: [String],
            default: []
        },
        notifyAllAdmins: {
            type: Boolean,
            default: true
        },
        smsTemplateId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'SmsTemplate',
            default: null
        }
    },
    fields: {
        type: [taxHeaderFieldSchema],
        default: []
    },
    busAssignments: {
        type: [taxHeaderBusAssignmentSchema],
        default: []
    },
    entries: {
        type: [taxDueEntrySchema],
        default: []
    }
}, {
    timestamps: true
});

module.exports = mongoose.model('TaxHeader', taxHeaderSchema);
