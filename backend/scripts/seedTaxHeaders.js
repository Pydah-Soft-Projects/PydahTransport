require('dotenv').config();
const mongoose = require('mongoose');
const Bus = require('../models/Bus');
const TaxHeader = require('../models/TaxHeader');

const addDaysIst = (days) => {
    const now = new Date();
    const istToday = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(now);
    const [y, m, d] = istToday.split('-').map(Number);
    const target = new Date(Date.UTC(y, m - 1, d + days));
    return target.toISOString().slice(0, 10);
};

const seedTaxHeaders = async () => {
    await mongoose.connect(process.env.MONGO_URI);
    const buses = await Bus.find().select('_id busNumber').sort({ busNumber: 1 }).limit(6).lean();

    if (buses.length === 0) {
        console.log('No buses found in database. Create at least one bus first.');
        await mongoose.disconnect();
        return;
    }

    const busAt = (idx) => buses[idx % buses.length];

    // 1. Update existing INSURANCE header if present so due date & notifications are configured
    const existingInsurance = await TaxHeader.findOne({ taxName: { $regex: /^INSURANCE$/i } });
    if (existingInsurance) {
        existingInsurance.hasDueDate = true;
        existingInsurance.dueNotification = {
            enabled: true,
            remindBeforeDays: [30, 15, 7, 3, 1, 0],
            notifyOverdue: true,
            channels: { email: true, sms: false },
            recipientEmails: [],
            recipientPhones: [],
            notifyAllAdmins: true,
            smsTemplateId: null,
        };
        if (Array.isArray(existingInsurance.busAssignments)) {
            existingInsurance.busAssignments = existingInsurance.busAssignments.map((a, i) => ({
                busId: a.busId,
                busNumber: a.busNumber,
                dueDate: a.dueDate || addDaysIst(i === 0 ? 7 : 15),
            }));
        }
        await existingInsurance.save();
        console.log('Updated existing INSURANCE tax header with due date & notification settings.');
    }

    const seedItems = [
        {
            taxName: 'Quarterly Road Tax',
            description: 'State transport quarterly road tax payment per bus',
            defaultAmount: 12500,
            isActive: true,
            hasDueDate: true,
            dueNotification: {
                enabled: true,
                remindBeforeDays: [7, 3, 1, 0],
                notifyOverdue: true,
                channels: { email: true, sms: false },
                recipientEmails: [],
                recipientPhones: [],
                notifyAllAdmins: true,
                smsTemplateId: null,
            },
            fields: [
                { key: 'amount', label: 'Amount', type: 'number', required: true, options: [] },
                { key: 'receipt_number', label: 'Receipt Number', type: 'text', required: false, options: [] },
                { key: 'payment_status', label: 'Payment Status', type: 'select', required: true, options: ['Paid', 'Pending'] },
            ],
            busAssignments: [
                { busId: busAt(0)._id, busNumber: busAt(0).busNumber, dueDate: addDaysIst(3) },
                { busId: busAt(1)._id, busNumber: busAt(1).busNumber, dueDate: addDaysIst(7) },
                { busId: busAt(2)._id, busNumber: busAt(2).busNumber, dueDate: addDaysIst(15) },
            ],
            entries: [
                {
                    busId: busAt(0)._id,
                    busNumber: busAt(0).busNumber,
                    dueDate: addDaysIst(3),
                    values: { amount: 12500, receipt_number: 'RT-2026-001', payment_status: 'Pending' },
                    submittedBy: 'Seed Script',
                },
            ],
        },
        {
            taxName: 'Fitness Certificate (FC)',
            description: 'Annual vehicle fitness inspection and RTO renewal',
            defaultAmount: 4500,
            isActive: true,
            hasDueDate: true,
            dueNotification: {
                enabled: true,
                remindBeforeDays: [30, 15, 7, 1, 0],
                notifyOverdue: true,
                channels: { email: true, sms: false },
                recipientEmails: [],
                recipientPhones: [],
                notifyAllAdmins: true,
                smsTemplateId: null,
            },
            fields: [
                { key: 'inspection_fee', label: 'Inspection Fee', type: 'number', required: true, options: [] },
                { key: 'rto_office', label: 'RTO Office', type: 'text', required: false, options: [] },
                { key: 'remarks', label: 'Remarks', type: 'textarea', required: false, options: [] },
            ],
            busAssignments: [
                { busId: busAt(0)._id, busNumber: busAt(0).busNumber, dueDate: addDaysIst(0) },
                { busId: busAt(1)._id, busNumber: busAt(1).busNumber, dueDate: addDaysIst(1) },
                { busId: busAt(3)._id, busNumber: busAt(3).busNumber, dueDate: addDaysIst(-2) },
            ],
            entries: [
                {
                    busId: busAt(0)._id,
                    busNumber: busAt(0).busNumber,
                    dueDate: addDaysIst(0),
                    values: { inspection_fee: 4500, rto_office: 'Kakinada RTO', remarks: 'Scheduled for morning slot' },
                    submittedBy: 'Seed Script',
                },
            ],
        },
        {
            taxName: 'Pollution Under Control (PUC)',
            description: 'Emission testing and PUC certificate renewal',
            defaultAmount: 600,
            isActive: true,
            hasDueDate: true,
            dueNotification: {
                enabled: true,
                remindBeforeDays: [7, 3, 0],
                notifyOverdue: false,
                channels: { email: true, sms: false },
                recipientEmails: [],
                recipientPhones: [],
                notifyAllAdmins: true,
                smsTemplateId: null,
            },
            fields: [
                { key: 'testing_fee', label: 'Testing Fee', type: 'number', required: false, options: [] },
                { key: 'certificate_no', label: 'Certificate No', type: 'text', required: true, options: [] },
            ],
            busAssignments: [
                { busId: busAt(2)._id, busNumber: busAt(2).busNumber, dueDate: addDaysIst(7) },
                { busId: busAt(4)._id, busNumber: busAt(4).busNumber, dueDate: addDaysIst(10) },
            ],
            entries: [],
        },
        {
            taxName: 'Permit Renewal',
            description: 'Stage / educational institution bus permit renewal',
            defaultAmount: 3200,
            isActive: true,
            hasDueDate: true,
            dueNotification: {
                enabled: false,
                remindBeforeDays: [15, 7, 1],
                notifyOverdue: false,
                channels: { email: true, sms: false },
                recipientEmails: [],
                recipientPhones: [],
                notifyAllAdmins: true,
                smsTemplateId: null,
            },
            fields: [
                { key: 'permit_fee', label: 'Permit Fee', type: 'number', required: true, options: [] },
                { key: 'permit_type', label: 'Permit Type', type: 'select', required: true, options: ['Educational Institution', 'State', 'Contract Carriage'] },
            ],
            busAssignments: [
                { busId: busAt(1)._id, busNumber: busAt(1).busNumber, dueDate: addDaysIst(20) },
                { busId: busAt(5)._id, busNumber: busAt(5).busNumber, dueDate: addDaysIst(25) },
            ],
            entries: [],
        },
        {
            taxName: 'General Maintenance Log',
            description: 'Non-due-date ad-hoc vehicle expense or service record',
            defaultAmount: 0,
            isActive: true,
            hasDueDate: false,
            dueNotification: {
                enabled: false,
                remindBeforeDays: [7, 3, 1, 0],
                notifyOverdue: false,
                channels: { email: true, sms: false },
                recipientEmails: [],
                recipientPhones: [],
                notifyAllAdmins: true,
                smsTemplateId: null,
            },
            fields: [
                { key: 'work_description', label: 'Work Description', type: 'textarea', required: true, options: [] },
                { key: 'cost', label: 'Cost', type: 'number', required: false, options: [] },
            ],
            busAssignments: [
                { busId: busAt(0)._id, busNumber: busAt(0).busNumber, dueDate: '' },
                { busId: busAt(2)._id, busNumber: busAt(2).busNumber, dueDate: '' },
            ],
            entries: [
                {
                    busId: busAt(0)._id,
                    busNumber: busAt(0).busNumber,
                    dueDate: '',
                    values: { work_description: 'Brake pad inspection and wheel alignment', cost: 2800 },
                    submittedBy: 'Seed Script',
                },
            ],
        },
    ];

    for (const item of seedItems) {
        const existing = await TaxHeader.findOne({ taxName: { $regex: new RegExp(`^${item.taxName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } });
        if (existing) {
            console.log(`Skipping "${item.taxName}" (already exists).`);
            continue;
        }
        await TaxHeader.create(item);
        console.log(`Seeded "${item.taxName}" with ${item.busAssignments.length} bus assignment(s).`);
    }

    await mongoose.disconnect();
    console.log('Tax headers seeding complete.');
};

seedTaxHeaders().catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
});
