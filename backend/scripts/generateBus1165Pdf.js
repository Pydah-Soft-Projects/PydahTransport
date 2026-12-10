require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const { connectDB, mysqlPool } = require('../config/db');
const { fetchBusPassengers } = require('../services/print.service');
const { resolveStudentPhoto } = require('../utils/studentPhoto');

const formatYear = (val) => {
    if (!val || val === 'N/A') return '—';
    const num = parseInt(val, 10);
    if (isNaN(num)) return String(val);
    if (num === 1) return '1st Year';
    if (num === 2) return '2nd Year';
    if (num === 3) return '3rd Year';
    if (num === 4) return '4th Year';
    return `${num}th Year`;
};

// Default avatar SVG when student photo is missing
const defaultAvatar = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120" width="100" height="120" fill="%23cbd5e1"><rect width="100" height="120" fill="%23f1f5f9"/><circle cx="50" cy="45" r="25" fill="%2394a3b8"/><path d="M15 110 C15 80, 85 80, 85 110 Z" fill="%2394a3b8"/></svg>`;

async function generateReport() {
    console.log('Connecting to databases...');
    await connectDB();

    console.log('Fetching bus passengers for AP-39-WJ-1165 (R06)...');
    const passengers = await fetchBusPassengers("AP-39-WJ-1165", "2025-2026", true, null, true);
    console.log(`Retrieved ${passengers.length} passengers.`);

    const admissionNos = passengers.filter(p => p.admission_number).map(p => p.admission_number);
    const [dbStudents] = await mysqlPool.query(
        `SELECT admission_number, admission_no, student_name, course, branch, current_year, current_semester, batch, pin_no, student_data, student_photo
         FROM students
         WHERE admission_number IN (?) OR admission_no IN (?)`,
        [admissionNos, admissionNos]
    );

    const studentMap = {};
    for (const s of dbStudents) {
        if (s.admission_number) studentMap[s.admission_number] = s;
        if (s.admission_no) studentMap[s.admission_no] = s;
    }

    // Logo
    const logoPath = path.join(__dirname, '../../frontend/public/PYDAH_LOGO_PHOTO.jpg');
    let logoBase64 = '';
    if (fs.existsSync(logoPath)) {
        logoBase64 = `data:image/jpeg;base64,${fs.readFileSync(logoPath).toString('base64')}`;
    }

    const items = passengers.map((p, idx) => {
        const s = studentMap[p.admission_number] || {};
        let parsedData = {};
        try {
            parsedData = typeof s.student_data === 'string' ? JSON.parse(s.student_data) : (s.student_data || {});
        } catch (e) {}

        const rawYear = s.current_year || parsedData.current_year || p.year_of_study || parsedData['Current Academic Year'];
        const yearFormatted = p.user_type === 'employee' ? 'Staff' : formatYear(rawYear);
        const branchVal = s.branch || parsedData.branch || parsedData.Branch || p.branch || (p.user_type === 'employee' ? 'Transport Staff' : '—');
        const courseVal = s.course || parsedData.course || parsedData.Course || p.course || (p.user_type === 'employee' ? 'Employee' : '—');
        const nameVal = p.student_name || s.student_name || parsedData.student_name || p.employee_name || 'Unknown';
        const admissionVal = p.admission_number || p.emp_no || '—';
        const pinVal = s.pin_no || parsedData.pin_no || p.pin_no || '';
        const stageVal = p.stage_name || '—';
        const photoSrc = p.student_photo || defaultAvatar;

        return {
            sNo: idx + 1,
            name: nameVal,
            admissionNo: admissionVal,
            pinNo: pinVal,
            course: courseVal,
            branch: branchVal,
            year: yearFormatted,
            stage: stageVal,
            userType: p.user_type,
            photo: photoSrc
        };
    });

    const studentCount = items.filter(i => i.userType === 'student').length;
    const employeeCount = items.filter(i => i.userType === 'employee').length;

    const cardsHtml = items.map(item => `
        <div class="student-card">
            <div class="card-top-bar">
                <span class="sno-badge">#${item.sNo}</span>
                <span class="adm-badge">${item.admissionNo}</span>
            </div>
            <div class="photo-container">
                <img src="${item.photo}" alt="${item.name}" class="passport-photo" />
            </div>
            <div class="student-info">
                <div class="student-name" title="${item.name}">${item.name}</div>
                <div class="info-row">
                    <span class="info-label">Branch:</span>
                    <span class="info-val font-semibold text-blue-900">${item.branch}</span>
                </div>
                <div class="info-row">
                    <span class="info-label">Year:</span>
                    <span class="info-val font-semibold text-indigo-700">${item.year}</span>
                </div>
                <div class="info-row">
                    <span class="info-label">Course:</span>
                    <span class="info-val">${item.course}</span>
                </div>
                <div class="info-row stage-row">
                    <span class="info-label">Stage:</span>
                    <span class="info-val truncate">${item.stage}</span>
                </div>
            </div>
        </div>
    `).join('\n');

    const htmlContent = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Bus 1165 (R06) Passengers - 63 Members Roster</title>
    <style>
        @page {
            size: A4 portrait;
            margin: 8mm 8mm 10mm 8mm;
        }
        * {
            box-sizing: border-box;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
        }
        body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            background-color: #ffffff;
            color: #0f172a;
            margin: 0;
            padding: 0;
        }
        .header-container {
            border: 2px solid #1e3a8a;
            border-radius: 8px;
            padding: 10px 14px;
            background: linear-gradient(135deg, #f8fafc 0%, #eff6ff 100%);
            margin-bottom: 12px;
            display: flex;
            align-items: center;
            justify-content: space-between;
        }
        .logo-wrap {
            display: flex;
            align-items: center;
            gap: 12px;
        }
        .header-logo {
            height: 52px;
            width: auto;
            object-fit: contain;
        }
        .header-title-box h1 {
            font-size: 16px;
            font-weight: 800;
            color: #1e3a8a;
            margin: 0;
            letter-spacing: 0.5px;
            text-transform: uppercase;
        }
        .header-title-box h2 {
            font-size: 12px;
            font-weight: 700;
            color: #b91c1c;
            margin: 2px 0 0 0;
            letter-spacing: 0.3px;
        }
        .header-meta-box {
            text-align: right;
            border-left: 1px solid #cbd5e1;
            padding-left: 14px;
        }
        .meta-pill {
            display: inline-block;
            background: #1e3a8a;
            color: #ffffff;
            font-size: 11px;
            font-weight: 700;
            padding: 3px 8px;
            border-radius: 4px;
            margin-bottom: 3px;
        }
        .meta-sub {
            font-size: 10.5px;
            color: #334155;
            font-weight: 600;
            line-height: 1.3;
        }

        /* 4 cards per row grid for optimal A4 portrait fit */
        .cards-grid {
            display: grid;
            grid-template-columns: repeat(4, 1fr);
            gap: 8px;
        }

        .student-card {
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            background: #ffffff;
            padding: 6px;
            display: flex;
            flex-direction: column;
            align-items: center;
            page-break-inside: avoid;
            break-inside: avoid;
            box-shadow: 0 1px 2px rgba(0,0,0,0.05);
        }

        .card-top-bar {
            width: 100%;
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 5px;
            padding: 0 2px;
        }
        .sno-badge {
            background: #1e3a8a;
            color: #ffffff;
            font-size: 9px;
            font-weight: 800;
            padding: 1px 5px;
            border-radius: 3px;
        }
        .adm-badge {
            font-size: 9px;
            font-weight: 700;
            color: #475569;
            background: #f1f5f9;
            padding: 1px 5px;
            border-radius: 3px;
            border: 1px solid #e2e8f0;
        }

        .photo-container {
            width: 78px;
            height: 98px;
            border: 1.5px solid #0f172a;
            border-radius: 4px;
            overflow: hidden;
            background: #f8fafc;
            display: flex;
            align-items: center;
            justify-content: center;
            margin-bottom: 6px;
        }
        .passport-photo {
            width: 100%;
            height: 100%;
            object-fit: cover;
            display: block;
        }

        .student-info {
            width: 100%;
            display: flex;
            flex-direction: column;
            gap: 2px;
        }
        .student-name {
            font-size: 10.5px;
            font-weight: 800;
            color: #0f172a;
            text-align: center;
            line-height: 1.2;
            height: 26px;
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            margin-bottom: 4px;
            text-transform: uppercase;
        }
        .info-row {
            display: flex;
            justify-content: space-between;
            font-size: 9.5px;
            line-height: 1.25;
            padding: 1px 0;
            border-bottom: 1px dotted #e2e8f0;
        }
        .info-label {
            color: #64748b;
            font-weight: 600;
        }
        .info-val {
            color: #0f172a;
            font-weight: 700;
            text-align: right;
            max-width: 65%;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }
        .stage-row {
            border-bottom: none;
            padding-bottom: 0;
        }

        .footer-summary {
            margin-top: 10px;
            padding: 6px 12px;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            font-size: 10px;
            color: #475569;
            display: flex;
            justify-content: space-between;
            page-break-inside: avoid;
        }
    </style>
</head>
<body>
    <div class="header-container">
        <div class="logo-wrap">
            ${logoBase64 ? `<img src="${logoBase64}" class="header-logo" alt="Pydah Logo" />` : ''}
            <div class="header-title-box">
                <h1>PYDAH EDUCATIONAL INSTITUTIONS</h1>
                <h2>TRANSPORT DEPARTMENT - PASSENGER PHOTO ROSTER</h2>
            </div>
        </div>
        <div class="header-meta-box">
            <div class="meta-pill">BUS: AP-39-WJ-1165 (R06)</div>
            <div class="meta-sub">
                <div><strong>Route:</strong> R06 (Kothapeta Via Mandapeta, Alamuru)</div>
                <div><strong>Total Passengers:</strong> ${items.length} (Students: ${studentCount}, Staff: ${employeeCount})</div>
                <div><strong>Academic Year:</strong> 2025-2026</div>
            </div>
        </div>
    </div>

    <div class="cards-grid">
        ${cardsHtml}
    </div>

    <div class="footer-summary">
        <span>Verified by Pydah Transport Cell | Generated on ${new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}</span>
        <span>Page verified: All ${items.length} Passengers Active</span>
    </div>
</body>
</html>`;

    const htmlPath = path.join(__dirname, '../../Bus_1165_R06_Passengers.html');
    fs.writeFileSync(htmlPath, htmlContent, 'utf8');
    console.log(`Saved HTML report to: ${htmlPath}`);

    const pdfPath = path.join(__dirname, '../../Bus_1165_R06_Passengers.pdf');
    const bravePath = '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser';

    console.log('Generating PDF via headless Brave Browser...');
    const cmd = `"${bravePath}" --headless --disable-gpu --no-pdf-header-footer --print-to-pdf="${pdfPath}" "${htmlPath}"`;
    execSync(cmd);
    console.log(`Successfully generated PDF: ${pdfPath}`);

    // Check pdf size
    const stat = fs.statSync(pdfPath);
    console.log(`PDF File Size: ${(stat.size / 1024 / 1024).toFixed(2)} MB`);

    process.exit(0);
}

generateReport().catch(err => {
    console.error('Report Generation Error:', err);
    process.exit(1);
});

