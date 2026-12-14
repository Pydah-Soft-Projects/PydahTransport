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
