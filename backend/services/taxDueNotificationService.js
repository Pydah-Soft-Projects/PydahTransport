const TaxHeader = require('../models/TaxHeader');
const TaxNotificationLog = require('../models/TaxNotificationLog');
const TaxNotificationConfig = require('../models/TaxNotificationConfig');
const SmsTemplate = require('../models/SmsTemplate');
const sendEmail = require('./emailService');
const { normalizePhone, sendBulkSms, isBulkSmsConfigured } = require('./bulkSmsService');

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const getTodayIstString = () => {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
};

const parseUtcMidnightMs = (ymd) => {
    if (!DATE_REGEX.test(String(ymd || '').trim())) return null;
    const [y, m, d] = String(ymd).trim().split('-').map(Number);
    return Date.UTC(y, m - 1, d);
};

const escapeHtml = (val) => String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const formatDueEmailHtml = ({ taxName, description, busNumber, dueDate, diffDays }) => {
    const statusLabel = diffDays < 0
        ? `Overdue by ${Math.abs(diffDays)} day(s)`
        : diffDays === 0
            ? 'Due Today'
            : `Due in ${diffDays} day(s)`;

    const badgeColor = diffDays <= 0 ? '#dc2626' : diffDays <= 3 ? '#d97706' : '#2563eb';

    return `
        <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 10px; overflow: hidden;">
            <div style="background: #0f172a; color: #ffffff; padding: 16px 20px;">
                <h2 style="margin: 0; font-size: 16px;">Transport Tax &amp; Due Date Reminder</h2>
            </div>
            <div style="padding: 20px; color: #1e293b; font-size: 14px; line-height: 1.5;">
                <p style="margin-top: 0;">
                    <span style="display: inline-block; padding: 4px 10px; border-radius: 999px; background: ${badgeColor}; color: #ffffff; font-size: 12px; font-weight: bold;">
                        ${escapeHtml(statusLabel)}
                    </span>
                </p>
                <table style="width: 100%; border-collapse: collapse; margin: 14px 0;">
                    <tr>
                        <td style="padding: 8px 10px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold; width: 38%;">Tax / Component</td>
                        <td style="padding: 8px 10px; border: 1px solid #e2e8f0;">${escapeHtml(taxName)}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px 10px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">Bus Number</td>
                        <td style="padding: 8px 10px; border: 1px solid #e2e8f0; font-weight: bold;">${escapeHtml(busNumber)}</td>
                    </tr>
                    <tr>
                        <td style="padding: 8px 10px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">Due Date</td>
                        <td style="padding: 8px 10px; border: 1px solid #e2e8f0;">${escapeHtml(dueDate)}</td>
                    </tr>
                    ${description ? `
                    <tr>
                        <td style="padding: 8px 10px; border: 1px solid #e2e8f0; background: #f8fafc; font-weight: bold;">Description</td>
                        <td style="padding: 8px 10px; border: 1px solid #e2e8f0;">${escapeHtml(description)}</td>
                    </tr>` : ''}
                </table>
                <p style="margin-bottom: 0; color: #64748b; font-size: 12px;">
                    This is an automated reminder from the Pydah Transport Management System.
                </p>
            </div>
        </div>
    `;
};

const buildSmsBody = (template, params) => {
    let text = String(template?.body || '');
    const dltRegex = /\{#\s*var\s*#\}/gi;
    if (dltRegex.test(text) && Array.isArray(template?.varMappings) && template.varMappings.length > 0) {
        let idx = 0;
        text = text.replace(dltRegex, () => {
            const mapping = template.varMappings[idx++];
            if (!mapping) return '';
            if (mapping.type === 'custom') return String(mapping.value ?? '');
            if (mapping.type === 'field' && mapping.field) {
                return String(params[mapping.field] ?? '');
            }
            return '';
        });
    }
    Object.entries(params).forEach(([key, value]) => {
        text = text.replace(new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, 'gi'), String(value ?? ''));
    });
    return text;
};

const runTaxDueNotifications = async ({ taxHeaderId = null } = {}) => {
    const todayStr = getTodayIstString();
    const todayMs = parseUtcMidnightMs(todayStr);

    const summary = {
        date: todayStr,
        checkedHeaders: 0,
        checkedAssignments: 0,
        sentCount: 0,
        failedCount: 0,
        skippedCount: 0,
        details: [],
    };

    try {
        const query = {
            isActive: true,
            hasDueDate: true,
            'dueNotification.enabled': true,
        };
        if (taxHeaderId) {
            query._id = taxHeaderId;
        }

        const headers = await TaxHeader.find(query).lean();
        summary.checkedHeaders = headers.length;
        if (headers.length === 0) {
            return summary;
        }

        // Load configured recipients from Notification Service (User Management)
        const notifConfig = await TaxNotificationConfig.findOne({ key: 'default' }).lean();
        const configuredRecipients = Array.isArray(notifConfig?.recipients) ? notifConfig.recipients : [];
        const configuredEmails = configuredRecipients
            .map((r) => String(r.email || '').trim().toLowerCase())
            .filter(Boolean);
        const configuredPhones = configuredRecipients
            .map((r) => normalizePhone(r.phone))
            .filter(Boolean);

        for (const header of headers) {
            const cfg = header.dueNotification || {};
            const remindDays = Array.isArray(cfg.remindBeforeDays)
                ? cfg.remindBeforeDays.map(Number).filter((n) => Number.isFinite(n))
                : [7, 3, 1, 0];
            const notifyOverdue = Boolean(cfg.notifyOverdue);
            const emailEnabled = cfg.channels?.email !== false;
            const smsEnabled = Boolean(cfg.channels?.sms);

            const assignments = Array.isArray(header.busAssignments) ? header.busAssignments : [];
            for (const assignment of assignments) {
                summary.checkedAssignments += 1;
                const dueDate = String(assignment.dueDate || assignment.toDate || '').trim();
                const dueMs = parseUtcMidnightMs(dueDate);
                if (!dueMs) continue;

                const diffDays = Math.round((dueMs - todayMs) / 86400000);
                const matchesOffset = remindDays.includes(diffDays) || (notifyOverdue && diffDays < 0);
                if (!matchesOffset) continue;

                // 1. Email Channel
                if (emailEnabled) {
                    const emails = new Set(configuredEmails);
                    (Array.isArray(cfg.recipientEmails) ? cfg.recipientEmails : [])
                        .map((e) => String(e || '').trim().toLowerCase())
                        .filter(Boolean)
                        .forEach((e) => emails.add(e));
                    const recipientList = Array.from(emails);

                    const alreadySent = await TaxNotificationLog.findOne({
                        taxHeaderId: header._id,
                        busId: assignment.busId,
                        dueDate,
                        offsetDays: diffDays,
                        channel: 'email',
                        status: 'sent',
                    }).lean();

                    if (alreadySent) {
                        summary.skippedCount += 1;
                    } else if (recipientList.length === 0) {
                        summary.skippedCount += 1;
                        await TaxNotificationLog.create({
                            taxHeaderId: header._id,
                            taxName: header.taxName,
                            busId: assignment.busId,
                            busNumber: assignment.busNumber,
                            dueDate,
                            offsetDays: diffDays,
                            channel: 'email',
                            recipients: [],
                            status: 'skipped',
                            error: 'No recipients selected in Notification Service',
                        });
                    } else {
                        const subjectPrefix = diffDays < 0
                            ? `[OVERDUE] ${header.taxName}`
                            : diffDays === 0
                                ? `[DUE TODAY] ${header.taxName}`
                                : `[REMINDER: ${diffDays}d left] ${header.taxName}`;
                        const subject = `${subjectPrefix} — Bus ${assignment.busNumber} (${dueDate})`;
                        const html = formatDueEmailHtml({
                            taxName: header.taxName,
                            description: header.description,
                            busNumber: assignment.busNumber,
                            dueDate,
                            diffDays,
                        });

                        const sentTo = [];
                        const errors = [];
                        for (const email of recipientList) {
                            try {
                                await sendEmail({ email, subject, html });
                                sentTo.push(email);
                            } catch (err) {
                                errors.push(`${email}: ${err.message}`);
                            }
                        }

                        const status = sentTo.length > 0 ? 'sent' : 'failed';
                        if (status === 'sent') summary.sentCount += 1;
                        else summary.failedCount += 1;

                        await TaxNotificationLog.create({
                            taxHeaderId: header._id,
                            taxName: header.taxName,
                            busId: assignment.busId,
                            busNumber: assignment.busNumber,
                            dueDate,
                            offsetDays: diffDays,
                            channel: 'email',
                            recipients: recipientList,
                            status,
                            error: errors.join('; '),
                        });

                        summary.details.push({
                            taxName: header.taxName,
                            busNumber: assignment.busNumber,
                            dueDate,
                            diffDays,
                            channel: 'email',
                            status,
                            recipients: recipientList,
                            error: errors.join('; '),
                        });
                    }
                }

                // 2. SMS Channel
                if (smsEnabled) {
                    const phones = new Set(configuredPhones);
                    (Array.isArray(cfg.recipientPhones) ? cfg.recipientPhones : [])
                        .map((p) => normalizePhone(p))
                        .filter(Boolean)
                        .forEach((p) => phones.add(p));
                    const phoneList = Array.from(phones);

                    const alreadySent = await TaxNotificationLog.findOne({
                        taxHeaderId: header._id,
                        busId: assignment.busId,
                        dueDate,
                        offsetDays: diffDays,
                        channel: 'sms',
                        status: 'sent',
                    }).lean();

                    if (alreadySent) {
                        summary.skippedCount += 1;
                    } else if (!isBulkSmsConfigured() || !cfg.smsTemplateId || phoneList.length === 0) {
                        summary.skippedCount += 1;
                        await TaxNotificationLog.create({
                            taxHeaderId: header._id,
                            taxName: header.taxName,
                            busId: assignment.busId,
                            busNumber: assignment.busNumber,
                            dueDate,
                            offsetDays: diffDays,
                            channel: 'sms',
                            recipients: phoneList,
                            status: 'skipped',
                            error: !isBulkSmsConfigured()
                                ? 'BulkSMS not configured'
                                : !cfg.smsTemplateId
                                    ? 'No SMS template selected'
                                    : 'No valid recipient phone numbers',
                        });
                    } else {
                        const template = await SmsTemplate.findById(cfg.smsTemplateId).lean();
                        if (!template || !template.dltTemplateId) {
                            summary.skippedCount += 1;
                        } else {
                            const message = buildSmsBody(template, {
                                tax_name: header.taxName,
                                bus_number: assignment.busNumber,
                                due_date: dueDate,
                                days_remaining: diffDays,
                            });
                            const smsRes = await sendBulkSms({
                                numbers: phoneList,
                                message,
                                unicode: Boolean(template.unicode),
                                templateId: String(template.dltTemplateId).trim(),
                            });
                            const status = smsRes.success ? 'sent' : 'failed';
                            if (status === 'sent') summary.sentCount += 1;
                            else summary.failedCount += 1;

                            await TaxNotificationLog.create({
                                taxHeaderId: header._id,
                                taxName: header.taxName,
                                busId: assignment.busId,
                                busNumber: assignment.busNumber,
                                dueDate,
                                offsetDays: diffDays,
                                channel: 'sms',
                                recipients: phoneList,
                                status,
                                error: smsRes.success ? '' : (smsRes.error || smsRes.response || 'SMS send failed'),
                            });

                            summary.details.push({
                                taxName: header.taxName,
                                busNumber: assignment.busNumber,
                                dueDate,
                                diffDays,
                                channel: 'sms',
                                status,
                                recipients: phoneList,
                            });
                        }
                    }
                }
            }
        }
    } catch (err) {
        console.error('[TaxDueNotify] Error running tax due notifications:', err.message);
    }

    return summary;
};

module.exports = {
    runTaxDueNotifications,
};
