import ExcelJS from 'exceljs';

/**
 * Open a hidden iframe, write HTML, and trigger the browser print dialog.
 */
export function printHtmlDocument(html, title, onClose, options) {
    const deferPrintMs = options?.deferPrintMs ?? 4000;
    if (typeof document === 'undefined') return;

    const iframe = document.createElement('iframe');
    iframe.setAttribute('style', 'position:fixed;left:-9999px;top:0;width:210mm;height:297mm;border:0;pointer-events:none;');
    iframe.setAttribute('title', title);
    document.body.appendChild(iframe);

    let done = false;
    let printTriggered = false;

    const cleanup = () => {
        if (done) return;
        done = true;
        if (iframe.parentNode) {
            iframe.remove();
        }
        onClose?.();
    };

    const triggerPrint = () => {
        if (printTriggered) return;
        printTriggered = true;
        const win = iframe.contentWindow;
        if (!win || !iframe.parentNode) {
            cleanup();
            return;
        }
        const hasTailwindCdn = Boolean(win.document?.querySelector('script[src*="tailwindcss"]'));
        const startPrint = () => {
            win.requestAnimationFrame(() => {
                win.focus();
                win.print();
                win.onafterprint = cleanup;
            });
        };
        if (hasTailwindCdn) {
            setTimeout(startPrint, 150);
        } else {
            startPrint();
        }
    };

    iframe.onload = triggerPrint;
    const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!iframeDoc) {
        cleanup();
        return;
    }

    iframeDoc.open();
    iframeDoc.write(html);
    iframeDoc.close();

    // Fallback if onload doesn't fire (e.g. cached images or fast loads)
    setTimeout(() => {
        if (!printTriggered) {
            triggerPrint();
        }
    }, deferPrintMs);
}

export function exportHtmlAsExcel(html, filename) {
    if (typeof document === 'undefined') return;

    const FONT_FAMILY = 'Calibri, Arial, sans-serif';
    const FONT_SIZE   = '11pt';

    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    // Step 1: Remove entire "COURSE-WISE STATISTICS" section including table
    const bodyHTML = doc.body.innerHTML;
    const courseWiseIndex = bodyHTML.indexOf('COURSE-WISE');
    
    if (courseWiseIndex !== -1) {
        const nextStageIndex = bodyHTML.indexOf('Stage:', courseWiseIndex);
        
        if (nextStageIndex !== -1) {
            const beforeSection = bodyHTML.substring(0, courseWiseIndex);
            const afterSection = bodyHTML.substring(nextStageIndex);
            doc.body.innerHTML = beforeSection + afterSection;
        } else {
            const beforeSection = bodyHTML.substring(0, courseWiseIndex);
            doc.body.innerHTML = beforeSection;
        }
    }

    // Step 2: Process all tables and find/remove Stage rows, add Stage column
    const tables = Array.from(doc.querySelectorAll('table'));
    const processedTables = new Set();
    
    tables.forEach((table) => {
        if (processedTables.has(table)) return;
        
        const rows = Array.from(table.querySelectorAll('tr'));
        let stageRowIndex = -1;
        let stageName = '';
        
        // Find Stage: row in this table
        for (let i = 0; i < rows.length; i++) {
            const firstCell = rows[i].querySelector('td, th');
            if (firstCell) {
                const cellText = firstCell.textContent.trim();
                const match = cellText.match(/^Stage:\s*(.+)/);
                if (match) {
                    stageRowIndex = i;
                    stageName = match[1].trim();
                    break;
                }
            }
        }
        
        // If found Stage row in this table, add Stage column and remove Stage row
        if (stageRowIndex !== -1 && stageName) {
            const thead = table.querySelector('thead');
            const tbody = table.querySelector('tbody');
            
            // Add Stage header
            if (thead) {
                const headerRow = thead.querySelector('tr');
                if (headerRow) {
                    const stageTh = document.createElement('th');
                    stageTh.textContent = 'Stage';
                    stageTh.style.border = '1px solid #000';
                    stageTh.style.padding = '4px 8px';
                    stageTh.style.background = '#d9d9d9';
                    stageTh.style.fontWeight = 'bold';
                    headerRow.insertBefore(stageTh, headerRow.firstChild);
                }
            }
            
            // Add Stage data to all tbody rows
            if (tbody) {
                const bodyRows = Array.from(tbody.querySelectorAll('tr'));
                bodyRows.forEach((tr, idx) => {
                    // Skip if this is the Stage row itself
                    if (idx !== stageRowIndex) {
                        const stageTd = document.createElement('td');
                        stageTd.textContent = stageName;
                        stageTd.style.border = '1px solid #000';
                        stageTd.style.padding = '4px 8px';
                        tr.insertBefore(stageTd, tr.firstChild);
                    }
                });
            }
            
            // Remove the Stage row
            if (stageRowIndex < rows.length) {
                rows[stageRowIndex].remove();
            }
            
            processedTables.add(table);
        }
    });

    // Strip every <style> block
    doc.querySelectorAll('style').forEach((s) => s.remove());

    // Fix tables
    doc.querySelectorAll('table').forEach((table) => {
        table.style.tableLayout    = 'auto';
        table.style.width          = 'auto';
        table.style.borderCollapse = 'collapse';
        table.removeAttribute('width');
    });

    // Strip font properties from all elements
    doc.querySelectorAll('*').forEach((el) => {
        el.style.removeProperty('font-size');
        el.style.removeProperty('font-family');
        el.style.removeProperty('width');
        el.style.removeProperty('max-width');
        el.style.removeProperty('min-width');
        el.style.removeProperty('letter-spacing');
        el.style.removeProperty('text-transform');
    });

    // Cell formatting
    doc.querySelectorAll('th, td').forEach((cell) => {
        cell.style.border        = '1px solid #000';
        cell.style.padding       = '4px 8px';
        cell.style.whiteSpace    = 'normal';
        cell.style.wordWrap      = 'break-word';
        cell.style.verticalAlign = 'middle';
    });

    doc.querySelectorAll('th').forEach((th) => {
        th.style.background  = '#d9d9d9';
        th.style.fontWeight  = 'bold';
        th.style.textAlign   = th.style.textAlign || 'center';
    });

    // Single uniform stylesheet
    const sheet = doc.createElement('style');
    sheet.textContent = `
        * { font-family: ${FONT_FAMILY}; font-size: ${FONT_SIZE}; color: #000; }
        table { border-collapse: collapse; }
        th, td { border: 1px solid #000; padding: 4px 8px; vertical-align: middle; mso-number-format: "@"; }
        th { background: #d9d9d9; font-weight: bold; }
        .abstract-total-row td, .abstract-total-row th { font-weight: bold; border-top: 2px solid #000; }
    `;
    doc.head.appendChild(sheet);

    const excelHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:x="urn:schemas-microsoft-com:office:excel"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="utf-8"/>
<!--[if gte mso 9]><xml>
<x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
<x:Name>Report</x:Name>
<x:WorksheetOptions><x:DisplayGridlines/><x:FitToPage/></x:WorksheetOptions>
</x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook>
</xml><![endif]-->
${doc.head.innerHTML}
</head>
<body>${doc.body.innerHTML}</body>
</html>`;

    const blob = new Blob(['\uFEFF' + excelHtml], {
        type: 'application/vnd.ms-excel;charset=utf-8',
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename.endsWith('.xls') ? filename : `${filename}.xls`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/**
 * Export Transport Requests Passenger Report HTML into a multi-sheet .xlsx workbook
 * with separate Abstract and Detailed tabs.
 */
export async function exportRequestsReportAsExcel(html, filename) {
    if (typeof document === 'undefined') return;

    const parser = new DOMParser();
    const doc = parser.parseFromString(html, 'text/html');

    const titleEl = doc.querySelector('.report-title');
    const headerLines = titleEl
        ? Array.from(titleEl.querySelectorAll('h1, p'))
            .map((el) => el.textContent.replace(/\s+/g, ' ').trim())
            .filter(Boolean)
        : [];

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'PydahTransport';
    workbook.created = new Date();

    const thinBorder = {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'thin', color: { argb: 'FF000000' } },
        right: { style: 'thin', color: { argb: 'FF000000' } },
    };

    const appendSectionSheet = (sheetName, rootEl) => {
        const ws = workbook.addWorksheet(sheetName);
        ws.views = [{ showGridLines: true }];

        headerLines.forEach((line, idx) => {
            const row = ws.addRow([line]);
            row.font = {
                name: 'Calibri',
                size: idx === 0 ? 13 : 10,
                bold: idx === 0 || line.startsWith('Filters:'),
            };
        });
        if (headerLines.length > 0) ws.addRow([]);

        const blocks = rootEl.querySelectorAll('h2, .no-break > div:first-child, table');
        const processedBanners = new Set();

        blocks.forEach((el) => {
            if (el.tagName === 'H2') {
                const text = el.textContent.replace(/\s+/g, ' ').trim();
                if (text) {
                    const row = ws.addRow([text]);
                    row.font = { name: 'Calibri', size: 11, bold: true };
                }
                return;
            }

            if (el.tagName === 'DIV') {
                if (processedBanners.has(el)) return;
                processedBanners.add(el);
                const spans = Array.from(el.querySelectorAll('span')).map((s) => s.textContent.trim()).filter(Boolean);
                const bannerText = spans.length > 0 ? spans.join('  |  ') : el.textContent.replace(/\s+/g, ' ').trim();
                if (bannerText) {
                    const row = ws.addRow([bannerText]);
                    row.font = { name: 'Calibri', size: 10, bold: true };
                }
                return;
            }

            if (el.tagName === 'TABLE') {
                const rows = Array.from(el.querySelectorAll('tr'));
                rows.forEach((tr) => {
                    const cells = Array.from(tr.children).filter((c) => c.tagName === 'TH' || c.tagName === 'TD');
                    const values = [];
                    const spanMeta = [];
                    let colIdx = 1;

                    cells.forEach((cell) => {
                        const span = Number(cell.getAttribute('colspan') || 1);
                        const txt = cell.textContent.replace(/\s+/g, ' ').trim();
                        values.push(txt);
                        spanMeta.push({ colIdx, span, isHeader: cell.tagName === 'TH' });
                        for (let k = 1; k < span; k++) values.push('');
                        colIdx += span;
                    });

                    const excelRow = ws.addRow(values);
                    const isTotalRow = tr.classList.contains('abstract-total-row');
                    const bgInline = (tr.getAttribute('style') || '').toLowerCase();
                    const isGroupSummaryRow = bgInline.includes('#f0f0f0');

                    spanMeta.forEach(({ colIdx: startCol, span, isHeader }) => {
                        if (span > 1) {
                            ws.mergeCells(excelRow.number, startCol, excelRow.number, startCol + span - 1);
                        }
                        for (let c = startCol; c < startCol + span; c++) {
                            const xlCell = excelRow.getCell(c);
                            xlCell.border = thinBorder;
                            xlCell.alignment = {
                                vertical: 'middle',
                                horizontal: isHeader ? 'center' : (c === 1 ? 'center' : 'left'),
                                wrapText: true,
                            };
                            xlCell.font = {
                                name: 'Calibri',
                                size: 10,
                                bold: isHeader || isTotalRow || isGroupSummaryRow,
                            };
                            if (isHeader) {
                                xlCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
                            } else if (isGroupSummaryRow) {
                                xlCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F0F0' } };
                            }
                        }
                    });
                });
                ws.addRow([]);
            }
        });

        ws.columns.forEach((column) => {
            let maxLen = 10;
            column.eachCell({ includeEmpty: false }, (cell, rowNumber) => {
                if (rowNumber <= headerLines.length + 1) return;
                const val = cell.value ? String(cell.value) : '';
                if (val.length > maxLen) maxLen = val.length;
            });
            column.width = Math.min(Math.max(maxLen + 3, 10), 42);
        });
    };

    const abstractEl = doc.querySelector('.abstract-requests-section');
    const detailedEl = doc.querySelector('.detailed-requests-section');

    if (abstractEl) appendSectionSheet('Abstract', abstractEl);
    if (detailedEl) appendSectionSheet('Detailed', detailedEl);
    if (!abstractEl && !detailedEl) {
        appendSectionSheet('Report', doc.body);
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/**
 * Export Maintenance Bills grouped by date into an .xlsx workbook with a Summary sheet
 * and one subsheet per date.
 */
export async function exportBillsByDateAsExcel(bills = [], { fromDate = '', toDate = '', busFilter = 'all' } = {}) {
    if (typeof document === 'undefined' || !Array.isArray(bills) || bills.length === 0) return;

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'PydahTransport';
    workbook.created = new Date();

    const thinBorder = {
        top: { style: 'thin', color: { argb: 'FF000000' } },
        left: { style: 'thin', color: { argb: 'FF000000' } },
        bottom: { style: 'thin', color: { argb: 'FF000000' } },
        right: { style: 'thin', color: { argb: 'FF000000' } },
    };

    const formatNum = (v) => Number(v || 0);
    const getVehicleText = (bill) => {
        if (Array.isArray(bill.busIds) && bill.busIds.length > 0) {
            const labels = bill.busIds
                .map((b) => (typeof b === 'string' ? b : (b?.busNumber || b?.vehicleNumber || '')))
                .filter(Boolean);
            if (labels.length > 0) return [...new Set(labels)].join(', ');
        }
        return bill.busId?.busNumber || bill.busId?.vehicleNumber || (typeof bill.busId === 'string' ? bill.busId : 'N/A');
    };
    const getItemsText = (bill) => {
        const list = bill.items || bill.lines || [];
        return list
            .map((line) => {
                const name = line.itemId?.itemName
                    ? (line.variantName ? `${line.itemId.itemName} - ${line.variantName}` : line.itemId.itemName)
                    : (line.description || line.variantName || 'Item');
                const qty = line.quantity != null ? `x${line.quantity}` : '';
                return `${name} ${qty}`.trim();
            })
            .filter(Boolean)
            .join('; ');
    };
    const toDateKey = (rawDate) => {
        if (!rawDate) return 'Unknown-Date';
        if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())) {
            return rawDate.trim();
        }
        const d = new Date(rawDate);
        if (isNaN(d.getTime())) return 'Unknown-Date';
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, '0');
        const dd = String(d.getDate()).padStart(2, '0');
        return `${yyyy}-${mm}-${dd}`;
    };
    const formatSheetTabName = (dateKey) => {
        if (dateKey === 'Unknown-Date') return 'Unknown-Date';
        const [yyyy, mm, dd] = dateKey.split('-');
        return `${dd}-${mm}-${yyyy}`;
    };
    const formatDisplayDate = (dateKey) => {
        if (dateKey === 'Unknown-Date') return 'Unknown Date';
        const [yyyy, mm, dd] = dateKey.split('-');
        return `${dd}/${mm}/${yyyy}`;
    };

    // Group bills by YYYY-MM-DD
    const dateMap = new Map();
    bills.forEach((bill) => {
        const key = toDateKey(bill.date || bill.billDate || bill.createdAt);
        if (!dateMap.has(key)) dateMap.set(key, []);
        dateMap.get(key).push(bill);
    });

    const sortedDateKeys = Array.from(dateMap.keys()).sort();

    // 1. Summary Sheet
    const summaryWs = workbook.addWorksheet('Summary');
    summaryWs.views = [{ showGridLines: true }];
    const rangeLabel = fromDate || toDate
        ? `${fromDate ? formatDisplayDate(fromDate) : 'Start'} to ${toDate ? formatDisplayDate(toDate) : 'End'}`
        : 'All Dates';
    const vehicleLabel = busFilter && busFilter !== 'all' ? busFilter : 'All Fleet';

    const titleRow = summaryWs.addRow(['Vehicle Maintenance & Spares Bills — Date-Wise Summary']);
    titleRow.font = { name: 'Calibri', size: 13, bold: true };
    const metaRow = summaryWs.addRow([`Date Range: ${rangeLabel}  |  Vehicle: ${vehicleLabel}  |  Total Bills: ${bills.length}`]);
    metaRow.font = { name: 'Calibri', size: 10, bold: true };
    summaryWs.addRow([]);

    const sumHeaders = ['S.No', 'Date', 'No. of Bills', 'Subtotal', 'Tax / GST', 'Discount', 'Grand Total'];
    const sumHeaderRow = summaryWs.addRow(sumHeaders);
    sumHeaderRow.eachCell((cell) => {
        cell.border = thinBorder;
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
        cell.font = { name: 'Calibri', size: 10, bold: true };
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
    });

    let grandSub = 0;
    let grandTax = 0;
    let grandDisc = 0;
    let grandTot = 0;

    sortedDateKeys.forEach((dateKey, idx) => {
        const list = dateMap.get(dateKey);
        const sub = list.reduce((s, b) => s + formatNum(b.subtotal), 0);
        const tax = list.reduce((s, b) => s + formatNum(b.taxTotal ?? b.gstTotal), 0);
        const disc = list.reduce((s, b) => s + formatNum(b.discountTotal), 0);
        const tot = list.reduce((s, b) => s + formatNum(b.totalAmount ?? b.grandTotal), 0);
        grandSub += sub;
        grandTax += tax;
        grandDisc += disc;
        grandTot += tot;

        const r = summaryWs.addRow([idx + 1, formatDisplayDate(dateKey), list.length, sub, tax, disc, tot]);
        r.eachCell((cell, col) => {
            cell.border = thinBorder;
            cell.font = { name: 'Calibri', size: 10 };
            cell.alignment = { vertical: 'middle', horizontal: col <= 3 ? 'center' : 'right' };
            if (col >= 4) cell.numFmt = '#,##0.00';
        });
    });

    const sumTotalRow = summaryWs.addRow(['', 'Total', bills.length, grandSub, grandTax, grandDisc, grandTot]);
    sumTotalRow.eachCell((cell, col) => {
        cell.border = thinBorder;
        cell.font = { name: 'Calibri', size: 10, bold: true };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F0F0' } };
        cell.alignment = { vertical: 'middle', horizontal: col <= 3 ? 'center' : 'right' };
        if (col >= 4) cell.numFmt = '#,##0.00';
    });

    summaryWs.columns.forEach((col, i) => {
        col.width = i === 1 ? 16 : i === 0 ? 8 : 15;
    });

    // 2. Per-Date Subsheets
    const usedSheetNames = new Set(['Summary']);
    sortedDateKeys.forEach((dateKey) => {
        const list = dateMap.get(dateKey);
        let sheetName = formatSheetTabName(dateKey).slice(0, 31);
        let suffix = 1;
        while (usedSheetNames.has(sheetName)) {
            sheetName = `${formatSheetTabName(dateKey).slice(0, 27)}_${suffix++}`;
        }
        usedSheetNames.add(sheetName);

        const ws = workbook.addWorksheet(sheetName);
        ws.views = [{ showGridLines: true }];

        const dayTotal = list.reduce((s, b) => s + formatNum(b.totalAmount ?? b.grandTotal), 0);
        const h1 = ws.addRow([`Maintenance & Spares Bills — ${formatDisplayDate(dateKey)}`]);
        h1.font = { name: 'Calibri', size: 13, bold: true };
        const h2 = ws.addRow([`Total Bills: ${list.length}  |  Day Total: ₹${dayTotal.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`]);
        h2.font = { name: 'Calibri', size: 10, bold: true };
        ws.addRow([]);

        const headers = ['S.No', 'Bill No', 'Date', 'Vendor', 'Vehicle / Bus', 'Items', 'Subtotal', 'Tax / GST', 'Discount', 'Grand Total', 'Remarks', 'Raised By'];
        const headerRow = ws.addRow(headers);
        headerRow.eachCell((cell) => {
            cell.border = thinBorder;
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
            cell.font = { name: 'Calibri', size: 10, bold: true };
            cell.alignment = { vertical: 'middle', horizontal: 'center' };
        });

        let daySub = 0;
        let dayTax = 0;
        let dayDisc = 0;
        let dayGrand = 0;

        list.forEach((bill, idx) => {
            const sub = formatNum(bill.subtotal);
            const tax = formatNum(bill.taxTotal ?? bill.gstTotal);
            const disc = formatNum(bill.discountTotal);
            const tot = formatNum(bill.totalAmount ?? bill.grandTotal);
            daySub += sub;
            dayTax += tax;
            dayDisc += disc;
            dayGrand += tot;

            const row = ws.addRow([
                idx + 1,
                bill.billNo ? `#${bill.billNo}` : 'N/A',
                formatDisplayDate(dateKey),
                bill.vendorId?.name || 'Unknown',
                getVehicleText(bill),
                getItemsText(bill),
                sub,
                tax,
                disc,
                tot,
                bill.remarks || '',
                bill.adminName || 'Admin',
            ]);
            row.eachCell((cell, col) => {
                cell.border = thinBorder;
                cell.font = { name: 'Calibri', size: 10 };
                if (col >= 7 && col <= 10) {
                    cell.alignment = { vertical: 'middle', horizontal: 'right' };
                    cell.numFmt = '#,##0.00';
                } else {
                    cell.alignment = { vertical: 'middle', horizontal: col <= 3 ? 'center' : 'left', wrapText: true };
                }
            });
        });

        const totalRow = ws.addRow(['', '', '', '', '', 'Total', daySub, dayTax, dayDisc, dayGrand, '', '']);
        totalRow.eachCell((cell, col) => {
            cell.border = thinBorder;
            cell.font = { name: 'Calibri', size: 10, bold: true };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F0F0' } };
            if (col >= 7 && col <= 10) {
                cell.alignment = { vertical: 'middle', horizontal: 'right' };
                cell.numFmt = '#,##0.00';
            } else {
                cell.alignment = { vertical: 'middle', horizontal: col === 6 ? 'right' : 'center' };
            }
        });

        ws.columns.forEach((column, idx) => {
            let maxLen = 10;
            column.eachCell({ includeEmpty: false }, (cell, rowNumber) => {
                if (rowNumber <= 3) return;
                const val = cell.value ? String(cell.value) : '';
                if (val.length > maxLen) maxLen = val.length;
            });
            column.width = Math.min(Math.max(maxLen + 3, idx === 0 ? 7 : 11), 42);
        });
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const suffixName = fromDate || toDate
        ? `-${fromDate ? formatSheetTabName(fromDate) : 'start'}-to-${toDate ? formatSheetTabName(toDate) : 'end'}`
        : '';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `Maintenance-Bills${suffixName}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
