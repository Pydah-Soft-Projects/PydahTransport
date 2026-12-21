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
    const buses = await Bus.find().select('_id busNumber status').sort({ busNumber: 1 }).lean();

    if (buses.length === 0) {
        console.log('No buses found in database. Create at least one bus first.');
        await mongoose.disconnect();
        return;
    }

    const buildBusAssignments = (defaultPrice) =>
        buses.map((bus) => ({
            busId: bus._id,
            busNumber: bus.busNumber,
            fromDate: '',
            toDate: '',
            dueDate: '',
            price: defaultPrice,
            documentUrl: '',
            documentName: '',
        }));

    const seedItems = [
        {
            taxName: 'Insurance',
            description: 'Annual comprehensive / third-party bus insurance policy',
            defaultAmount: 35000,
            isActive: true,
            hasDueDate: true,
            fromDate: '',
            toDate: '',
            dueNotification: {
                enabled: true,
                remindBeforeDays: [30, 15, 7, 3, 1, 0],
                notifyOverdue: true,
                channels: { email: true, sms: false },
                recipientEmails: [],
                recipientPhones: [],
                notifyAllAdmins: true,
                smsTemplateId: null,
            },
            fields: [],
            busAssignments: buildBusAssignments(35000),
            entries: [],
        },
        {
            taxName: 'Tax',
            description: 'Quarterly state transport road tax payment per bus',
            defaultAmount: 12500,
            isActive: true,
            hasDueDate: true,
            fromDate: '',
            toDate: '',
            dueNotification: {
                enabled: true,
                remindBeforeDays: [15, 7, 3, 1, 0],
                notifyOverdue: true,
                channels: { email: true, sms: false },
                recipientEmails: [],
                recipientPhones: [],
                notifyAllAdmins: true,
                smsTemplateId: null,
            },
            fields: [],
            busAssignments: buildBusAssignments(12500),
            entries: [],
        },
        {
            taxName: 'Pollution',
            description: 'Pollution Under Control (PUC) emission certificate renewal',
            defaultAmount: 600,
            isActive: true,
            hasDueDate: true,
            fromDate: '',
            toDate: '',
            dueNotification: {
                enabled: true,
                remindBeforeDays: [15, 7, 3, 1, 0],
                notifyOverdue: true,
                channels: { email: true, sms: false },
                recipientEmails: [],
                recipientPhones: [],
                notifyAllAdmins: true,
                smsTemplateId: null,
            },
            fields: [],
            busAssignments: buildBusAssignments(600),
            entries: [],
        },
        {
            taxName: 'Permit',
            description: 'Educational institution / state transport bus permit renewal',
            defaultAmount: 3200,
            isActive: true,
            hasDueDate: true,
            fromDate: '',
            toDate: '',
            dueNotification: {
                enabled: true,
                remindBeforeDays: [30, 15, 7, 3, 1, 0],
                notifyOverdue: true,
                channels: { email: true, sms: false },
                recipientEmails: [],
                recipientPhones: [],
                notifyAllAdmins: true,
                smsTemplateId: null,
            },
            fields: [],
            busAssignments: buildBusAssignments(3200),
            entries: [],
        },
    ];

    for (const item of seedItems) {
        const existing = await TaxHeader.findOne({
            taxName: { $regex: new RegExp(`^${item.taxName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        });
        if (existing) {
            existing.description = item.description;
            existing.defaultAmount = item.defaultAmount;
            existing.isActive = true;
            existing.hasDueDate = true;
            existing.fromDate = '';
            existing.toDate = '';
            existing.dueNotification = item.dueNotification;
            existing.fields = [];
            existing.busAssignments = item.busAssignments;
            await existing.save();
            console.log(`Updated "${item.taxName}" (notifications enabled, ${existing.busAssignments.length} bus assignment(s), no seeded dates).`);
            continue;
        }
        await TaxHeader.create(item);
        console.log(`Seeded "${item.taxName}" with notifications enabled and ${item.busAssignments.length} bus assignment(s), no seeded dates.`);
    }

    await mongoose.disconnect();
    console.log('Tax headers seeding complete.');
};

seedTaxHeaders().catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
});
