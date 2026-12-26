const { mysqlPool } = require('../config/db');
const { getDefaultAcademicYear, resolveAcademicYear } = require('./transportRequestController');
const { resolveStudentPhoto } = require('../utils/studentPhoto');
const { validateStudentAcademicContext } = require('../utils/studentAcademicValidation');
const { getCollegesForCampuses } = require('./campusController');
const TransportRequest = require('../models/TransportRequest');
const { resolveStudentExpiries } = require('../utils/expiryResolver');

const getRestrictedCollegesForUser = async (user, selectedCampusId = null) => {
    const isSuperAdmin = user && user.roles && user.roles.includes('superadmin');
    if (isSuperAdmin) return null;

    let campusIds = [];
    if (selectedCampusId) {
        campusIds = [selectedCampusId];
    } else if (user && user.campuses && user.campuses.length > 0) {
        campusIds = user.campuses;
    }

    let campusColleges = [];
    if (campusIds.length > 0) {
        campusColleges = await getCollegesForCampuses(campusIds);
    }

    const hasCollegeRestriction = user && user.colleges && user.colleges.length > 0;

    if (hasCollegeRestriction) {
        if (campusColleges.length > 0) {
            return user.colleges.filter(c => campusColleges.includes(c));
        }
        return user.colleges;
    }

    if (campusColleges.length > 0) {
        return campusColleges;
    }

    return null;
};

const COURSE_EXPIRY_MIGRATION_MSG =
    'Remove the old course+academic-year-only unique key so each year can have its own date. Run: ' +
    'ALTER TABLE course_transport_expiry DROP INDEX uk_course_academic_year; ' +
    '(If year_of_study column is missing, add it first — see backend/mysql-schema/alter-transport-requests-semester.sql)';

let courseExpirySchemaOkCache = null;

const courseExpirySupportsYearOfStudy = async () => {
    if (courseExpirySchemaOkCache != null) return courseExpirySchemaOkCache;
    try {
        const [rows] = await mysqlPool.query(
            `SELECT INDEX_NAME, COLUMN_NAME
             FROM information_schema.STATISTICS
             WHERE TABLE_SCHEMA = DATABASE()
               AND TABLE_NAME = 'course_transport_expiry'
               AND NON_UNIQUE = 0
               AND INDEX_NAME != 'PRIMARY'`
        );
        const indexColumns = {};
        for (const row of rows) {
            if (!indexColumns[row.INDEX_NAME]) indexColumns[row.INDEX_NAME] = new Set();
            indexColumns[row.INDEX_NAME].add(row.COLUMN_NAME);
        }
        const hasYearWiseKey = Object.values(indexColumns).some(
            (cols) => cols.has('course_id') && cols.has('academic_year') && cols.has('year_of_study')
        );
        const hasLegacyCourseYearKey = Object.values(indexColumns).some(
            (cols) =>
                cols.size === 2 &&
                cols.has('course_id') &&
                cols.has('academic_year') &&
                !cols.has('year_of_study')
        );
        courseExpirySchemaOkCache = hasYearWiseKey && !hasLegacyCourseYearKey;
    } catch {
        courseExpirySchemaOkCache = false;
    }
    return courseExpirySchemaOkCache;
};

// @desc    Search students from MySQL
// @route   GET /api/students/search
// @access  Private/Admin
const searchStudents = async (req, res) => {
    const { q } = req.query;
    if (!q) {
        return res.status(400).json({ message: 'Search query is required' });
    }

    try {
        if (!mysqlPool) {
            return res.status(500).json({ message: 'MySQL connection not established' });
        }

        const isSuperAdmin = req.user && req.user.roles && req.user.roles.includes('superadmin');
        const hasCourseRestriction = req.user && !isSuperAdmin && req.user.courses && req.user.courses.length > 0;

        // Search by name, admission number, or PIN number
        let sql = `
            SELECT id, admission_number, admission_no, pin_no, student_name, course, branch, batch, current_year, current_semester, stud_type
            FROM students
            WHERE (student_name LIKE ? OR admission_number LIKE ? OR admission_no LIKE ? OR pin_no LIKE ?)
        `;
        const params = [`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`];

        const restrictedColleges = await getRestrictedCollegesForUser(req.user, req.query.campus);
        if (restrictedColleges !== null) {
            sql += ' AND college IN (?)';
            params.push(restrictedColleges.length > 0 ? restrictedColleges : ['']);
        }
        if (hasCourseRestriction) {
            sql += ' AND course IN (?)';
            params.push(req.user.courses);
        }

        sql += ' LIMIT 50';

        const [rows] = await mysqlPool.query(sql, params);
        res.json(rows);
    } catch (error) {
        console.error('Error searching students:', error);
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get all courses from MySQL
// @route   GET /api/students/courses
// @access  Private/Admin
const getCourses = async (req, res) => {
    try {
        if (!mysqlPool) {
            return res.status(500).json({ message: 'MySQL connection not established' });
        }

        const isSuperAdmin = req.user && req.user.roles && req.user.roles.includes('superadmin');
        const hasCourseRestriction = req.user && !isSuperAdmin && req.user.courses && req.user.courses.length > 0;

        const restrictedColleges = await getRestrictedCollegesForUser(req.user, req.query.campus);
        const hasCollegeRestriction = restrictedColleges !== null;
        const selectedCollege = req.query.college;
        const selectedCollegeId = req.query.college_id;

        let sql = 'SELECT c.id, c.college_id, c.name, c.code, c.total_years FROM courses c';
        const params = [];

        const needsCollegeJoin = hasCollegeRestriction || Boolean(selectedCollege);
        if (needsCollegeJoin) {
            sql += ' JOIN colleges coll ON c.college_id = coll.id';
        }

        sql += ' WHERE c.is_active = 1';

        if (hasCollegeRestriction) {
            sql += ' AND coll.name IN (?)';
            params.push(restrictedColleges.length > 0 ? restrictedColleges : ['']);
        }

        if (selectedCollegeId) {
            sql += ' AND c.college_id = ?';
            params.push(selectedCollegeId);
        } else if (selectedCollege) {
            sql += ' AND (coll.name = ? OR coll.code = ?)';
            params.push(selectedCollege, selectedCollege);
        }

        if (hasCourseRestriction) {
            sql += ' AND c.name IN (?)';
            params.push(req.user.courses);
        }

        sql += ' ORDER BY c.name ASC';

        const [rows] = await mysqlPool.query(sql, params);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching courses:', error);
        res.status(500).json({ message: error.message });
    }
};

// @desc    List course-level transport expiry dates for an academic year
// @route   GET /api/students/course-expiry?academicYear=2024-2025
const getCourseExpiry = async (req, res) => {
    const academicYear = resolveAcademicYear(req.query);
    const fallbackAcademicYear = process.env.CURRENT_ACADEMIC_YEAR || getDefaultAcademicYear();
    try {
        if (!mysqlPool) {
            return res.status(500).json({ message: 'MySQL connection not established' });
        }

        const [rows] = await mysqlPool.query(
            `SELECT c.id AS course_id, c.name AS course_name, c.code AS course_code, c.total_years,
                    yrs.year_of_study,
                    cte.id AS expiry_id, cte.expiry_date, cte.academic_year,
                    CASE
                        WHEN cte.expiry_date IS NOT NULL AND CURDATE() > cte.expiry_date THEN 1
                        ELSE 0
                    END AS is_past,
                    0 AS passenger_count,
                    0 AS active_passenger_count,
                    0 AS expired_passenger_count
             FROM courses c
             JOIN (
               SELECT 1 AS year_of_study UNION ALL SELECT 2 UNION ALL SELECT 3
               UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6
             ) yrs ON yrs.year_of_study <= c.total_years
             LEFT JOIN course_transport_expiry cte
               ON cte.course_id = c.id
              AND cte.academic_year = ?
              AND cte.year_of_study = yrs.year_of_study
             WHERE c.is_active = 1
             ORDER BY c.name ASC, yrs.year_of_study ASC`,
            [academicYear]
        );

        const approvedMongoReqs = await TransportRequest.find({ status: 'approved' }).lean();
        const filteredMongoReqs = approvedMongoReqs.filter(r => (r.academic_year || fallbackAcademicYear) === academicYear);

        // Resolve student request expiry details dynamically from SQL
        await resolveStudentExpiries(filteredMongoReqs, mysqlPool);

        const admissionNos = [...new Set(filteredMongoReqs.map(r => r.admission_number).filter(Boolean))];
        let studentMap = {};
        if (admissionNos.length > 0) {
            const [studentRows] = await mysqlPool.query(
                `SELECT admission_number, admission_no, course, current_year FROM students WHERE admission_number IN (?) OR admission_no IN (?)`,
                [admissionNos, admissionNos]
            );
            for (const s of studentRows) {
                if (s.admission_number) studentMap[s.admission_number] = s;
                if (s.admission_no) studentMap[s.admission_no] = s;
            }
        }

        const countsMap = {};

        for (const r of filteredMongoReqs) {
            const student = (r.admission_number && studentMap[r.admission_number]) || {};
            const courseName = student.course;
            const yearOfStudy = r.year_of_study || student.current_year || 1;
            if (!courseName) continue;

            const key = `${courseName}_${yearOfStudy}`;
            if (!countsMap[key]) {
                countsMap[key] = { passenger_count: 0, active_passenger_count: 0, expired_passenger_count: 0 };
            }
            countsMap[key].passenger_count += 1;

            const isExpired = r.is_expired;

            if (isExpired) {
                countsMap[key].expired_passenger_count += 1;
            } else {
                countsMap[key].active_passenger_count += 1;
            }
        }

        const formattedCourses = rows.map((row) => {
            const key = `${row.course_name}_${row.year_of_study}`;
            const counts = countsMap[key] || { passenger_count: 0, active_passenger_count: 0, expired_passenger_count: 0 };
            return {
                ...row,
                year_of_study: Number(row.year_of_study),
                passenger_count: counts.passenger_count,
                active_passenger_count: counts.active_passenger_count,
                expired_passenger_count: counts.expired_passenger_count,
            };
        });

        const yearWiseKeyOk = await courseExpirySupportsYearOfStudy();
        res.json({
            academicYear,
            courses: formattedCourses,
            yearWiseKeyOk,
            ...(yearWiseKeyOk ? {} : { migrationHint: COURSE_EXPIRY_MIGRATION_MSG }),
        });
    } catch (error) {
        if (error.code === 'ER_NO_SUCH_TABLE') {
            return res.status(503).json({
                message: 'Table course_transport_expiry not found. Run the SQL migration first.',
            });
        }
        console.error('Error fetching course expiry:', error);
        res.status(500).json({ message: error.message });
    }
};

// @desc    Set or update course-level transport expiry (overrides semester expiry for that course)
// @route   PUT /api/students/course-expiry
const setCourseExpiry = async (req, res) => {
    const { course_id, academic_year, expiry_date, year_of_study } = req.body || {};
    const academicYear = academic_year || resolveAcademicYear(req.body);
    const yearOfStudy = Number(year_of_study);

    if (!course_id || !expiry_date || !yearOfStudy || yearOfStudy < 1) {
        return res.status(400).json({ message: 'course_id, year_of_study, and expiry_date are required.' });
    }

    try {
        if (!mysqlPool) {
            return res.status(500).json({ message: 'MySQL connection not established' });
        }

        const [courseRows] = await mysqlPool.query(
            'SELECT id, name, total_years FROM courses WHERE id = ? AND is_active = 1 LIMIT 1',
            [course_id]
        );
        if (!courseRows[0]) {
            return res.status(404).json({ message: 'Course not found.' });
        }
        if (yearOfStudy > courseRows[0].total_years) {
            return res.status(400).json({
                message: `Year ${yearOfStudy} is invalid for ${courseRows[0].name} (max ${courseRows[0].total_years} years).`,
            });
        }

        const yearWiseKeyOk = await courseExpirySupportsYearOfStudy();
        if (!yearWiseKeyOk) {
            return res.status(503).json({ message: COURSE_EXPIRY_MIGRATION_MSG });
        }

        const [updateResult] = await mysqlPool.query(
            `UPDATE course_transport_expiry
             SET expiry_date = ?, updated_at = CURRENT_TIMESTAMP
             WHERE course_id = ? AND academic_year = ? AND year_of_study = ?`,
            [expiry_date, course_id, academicYear, yearOfStudy]
        );

        if (updateResult.affectedRows === 0) {
            try {
                await mysqlPool.query(
                    `INSERT INTO course_transport_expiry (course_id, academic_year, year_of_study, expiry_date)
                     VALUES (?, ?, ?, ?)`,
                    [course_id, academicYear, yearOfStudy, expiry_date]
                );
            } catch (insertError) {
                if (insertError.code === 'ER_DUP_ENTRY') {
                    return res.status(409).json({ message: COURSE_EXPIRY_MIGRATION_MSG });
                }
                throw insertError;
            }
        }

        const [saved] = await mysqlPool.query(
            `SELECT id, course_id, academic_year, year_of_study, expiry_date FROM course_transport_expiry
             WHERE course_id = ? AND academic_year = ? AND year_of_study = ? LIMIT 1`,
            [course_id, academicYear, yearOfStudy]
        );

        if (!saved[0]) {
            return res.status(500).json({
                message: `Saved expiry for Year ${yearOfStudy} but could not read it back. Check database constraints.`,
            });
        }

        res.json({
            message: `Transport expiry set for ${courseRows[0].name} Year ${yearOfStudy} (${academicYear}). Passes expire on ${expiry_date}, regardless of semester dates.`,
            ...saved[0],
            year_of_study: Number(saved[0].year_of_study),
            course_name: courseRows[0].name,
        });
    } catch (error) {
        if (error.code === 'ER_NO_SUCH_TABLE') {
            return res.status(503).json({
                message: 'Table course_transport_expiry not found. Run the SQL migration first.',
            });
        }
        console.error('Error setting course expiry:', error);
        res.status(500).json({ message: error.message });
    }
};

// @desc    Remove course-level transport expiry (falls back to per-request semester expiry)
// @route   DELETE /api/students/course-expiry/:courseId?academicYear=2024-2025
const deleteCourseExpiry = async (req, res) => {
    const courseId = req.params.courseId;
    const academicYear = resolveAcademicYear(req.query);
    const yearOfStudy = Number(req.query.yearOfStudy);

    if (!yearOfStudy || yearOfStudy < 1) {
        return res.status(400).json({ message: 'Query parameter yearOfStudy is required (e.g. 1, 2, 3).' });
    }

    try {
        if (!mysqlPool) {
            return res.status(500).json({ message: 'MySQL connection not established' });
        }

        const [result] = await mysqlPool.query(
            'DELETE FROM course_transport_expiry WHERE course_id = ? AND academic_year = ? AND year_of_study = ?',
            [courseId, academicYear, yearOfStudy]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({
                message: 'No course expiry record found for this course, academic year, and year of study.',
            });
        }

        res.json({
            message: 'Course transport expiry removed.',
            course_id: Number(courseId),
            academic_year: academicYear,
            year_of_study: yearOfStudy,
        });
    } catch (error) {
        if (error.code === 'ER_NO_SUCH_TABLE') {
            return res.status(503).json({
                message: 'Table course_transport_expiry not found. Run the SQL migration first.',
            });
        }
        console.error('Error deleting course expiry:', error);
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get single student profile (includes photo from students.student_photo)
// @route   GET /api/students/profile
// @access  Private/Admin
const getStudentProfile = async (req, res) => {
    const { id, admission_number, admission_no } = req.query;
    if (!id && !admission_number && !admission_no) {
        return res.status(400).json({ message: 'id or admission_number is required' });
    }

    try {
        if (!mysqlPool) {
            return res.status(500).json({ message: 'MySQL connection not established' });
        }

        const profileFields = `id, admission_number, admission_no, pin_no, student_name, course, branch, batch,
                    current_year, current_semester, stud_type, student_photo, student_data,
                    student_mobile, parent_mobile1, parent_mobile2, father_name, student_address,
                    city_village, district, college, email`;

        let rows;
        if (id) {
            [rows] = await mysqlPool.query(
                `SELECT ${profileFields} FROM students WHERE id = ? LIMIT 1`,
                [id]
            );
        } else {
            const adm = admission_number || admission_no;
            [rows] = await mysqlPool.query(
                `SELECT ${profileFields} FROM students WHERE admission_number = ? OR admission_no = ? LIMIT 1`,
                [adm, adm]
            );
        }

        if (!rows[0]) {
            return res.status(404).json({ message: 'Student not found' });
        }

        const row = rows[0];

        const isSuperAdmin = req.user && req.user.roles && req.user.roles.includes('superadmin');
        const hasCourseRestriction = req.user && !isSuperAdmin && req.user.courses && req.user.courses.length > 0;

        const restrictedColleges = await getRestrictedCollegesForUser(req.user, req.query.campus);
        if (restrictedColleges !== null && !restrictedColleges.includes(row.college)) {
            return res.status(403).json({ message: 'Access denied: student belongs to restricted college' });
        }
        if (hasCourseRestriction && !req.user.courses.includes(row.course)) {
            return res.status(403).json({ message: 'Access denied: student belongs to restricted course' });
        }

        // Fetch overall concessions for the student
        const admNo = row.admission_number || row.admission_no;
        let overallConcession = null;
        try {
            const [concessionRows] = await mysqlPool.query(
                'SELECT * FROM overall_concessions WHERE admission_number = ? LIMIT 1',
                [admNo]
            );
            if (concessionRows && concessionRows.length > 0) {
                overallConcession = concessionRows[0];
            }
        } catch (err) {
            console.error('Error fetching overall concession for profile:', err);
        }

        // Fetch transport fee head ID
        let transportFeeHeadId = null;
        try {
            const { getFeePortalModels } = require('../models/fee-portal-models');
            const feeModels = getFeePortalModels();
            if (feeModels) {
                const { FeeHead } = feeModels;
                const transportFeeHead = await FeeHead.findOne({
                    $or: [
                        { code: 'TRN01' },
                        { code: 'trn01' },
                        { name: { $regex: /transport/i } }
                    ]
                });
                if (transportFeeHead) {
                    transportFeeHeadId = transportFeeHead._id.toString();
                }
            }
        } catch (err) {
            console.error('Error resolving transport fee head ID for profile:', err);
        }

        res.json({
            ...row,
            student_photo: resolveStudentPhoto(row),
            overallConcession,
            transportFeeHeadId
        });
    } catch (error) {
        console.error('Error fetching student profile:', error);
        res.status(500).json({ message: error.message });
    }
};

// @desc    List configured academic years from MySQL
// @route   GET /api/students/academic-years
// @access  Private/Admin
const getAcademicYears = async (req, res) => {
    try {
        if (!mysqlPool) {
            return res.status(500).json({ message: 'MySQL connection not established' });
        }

        const [rows] = await mysqlPool.query(
            `SELECT id, year_label, start_date, end_date, is_active
             FROM academic_years
             WHERE is_active = 1
             ORDER BY year_label DESC`
        );
        res.json(rows);
    } catch (error) {
        if (error.code === 'ER_NO_SUCH_TABLE') {
            return res.status(503).json({ message: 'Table academic_years not found in student database.' });
        }
        console.error('Error fetching academic years:', error);
        res.status(500).json({ message: error.message });
    }
};

// @desc    Validate student batch, current year, and academic year alignment
// @route   GET /api/students/academic-validation
// @access  Private/Admin
const getAcademicValidation = async (req, res) => {
    const { id, admission_number, admission_no } = req.query;
    const academicYear = resolveAcademicYear(req.query);

    if (!id && !admission_number && !admission_no) {
        return res.status(400).json({ message: 'id or admission_number is required' });
    }

    try {
        if (!mysqlPool) {
            return res.status(500).json({ message: 'MySQL connection not established' });
        }

        let rows;
        if (id) {
            [rows] = await mysqlPool.query(
                'SELECT batch, course, branch, current_year, current_semester, student_name FROM students WHERE id = ? LIMIT 1',
                [id]
            );
        } else {
            const adm = admission_number || admission_no;
            [rows] = await mysqlPool.query(
                'SELECT batch, course, branch, current_year, current_semester, student_name FROM students WHERE admission_number = ? OR admission_no = ? LIMIT 1',
                [adm, adm]
            );
        }

        if (!rows[0]) {
            return res.status(404).json({ message: 'Student not found' });
        }

        const studentRecord = rows[0];
        const admNo = studentRecord.admission_number || studentRecord.admission_no || admission_number || admission_no;
        const fallbackYear = process.env.CURRENT_ACADEMIC_YEAR || getDefaultAcademicYear();

        const mongoReqs = await TransportRequest.find({
            admission_number: admNo,
            status: { $in: ['pending', 'approved'] }
        }).lean();
        const existingRequests = mongoReqs.filter(r => (r.academic_year || fallbackYear) === academicYear);

        if (existingRequests.length > 0) {
            return res.json({
                valid: false,
                reason: 'request_exists',
                message: 'The request already exists. Once check in the passengers list.',
                existingRequest: existingRequests[0]
            });
        }

        const result = await validateStudentAcademicContext(mysqlPool, rows[0], academicYear);
        res.json(result);
    } catch (error) {
        if (error.code === 'ER_NO_SUCH_TABLE') {
            return res.status(503).json({ message: 'Semesters or academic_years table not found in student database.' });
        }
        console.error('Error validating student academic context:', error);
        res.status(500).json({ message: error.message });
    }
};

const getColleges = async (req, res) => {
    try {
        if (!mysqlPool) {
            return res.status(500).json({ message: 'MySQL connection not established' });
        }

        const isSuperAdmin = req.user && req.user.roles && req.user.roles.includes('superadmin');
        const hasCollegeRestriction = req.user && !isSuperAdmin && req.user.colleges && req.user.colleges.length > 0;

        let sql = 'SELECT id, name, code FROM colleges WHERE is_active = 1';
        const params = [];

        const restrictedColleges = await getRestrictedCollegesForUser(req.user, req.query.campus);
        if (restrictedColleges !== null) {
            sql += ' AND name IN (?)';
            params.push(restrictedColleges.length > 0 ? restrictedColleges : ['']);
        }

        sql += ' ORDER BY name ASC';

        const [rows] = await mysqlPool.query(sql, params);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching colleges:', error);
        res.status(500).json({ message: error.message });
    }
};

// @desc    Get all branches from MySQL
// @route   GET /api/students/branches
// @access  Private/Admin
const getBranches = async (req, res) => {
    try {
        if (!mysqlPool) {
            return res.status(500).json({ message: 'MySQL connection not established' });
        }

        const isSuperAdmin = req.user && req.user.roles && req.user.roles.includes('superadmin');
        const hasCourseRestriction = req.user && !isSuperAdmin && req.user.courses && req.user.courses.length > 0;

        const restrictedColleges = await getRestrictedCollegesForUser(req.user, req.query.campus);
        const hasCollegeRestriction = restrictedColleges !== null;
        const selectedCollege = req.query.college;
        const selectedCollegeId = req.query.college_id;
        const selectedCourse = req.query.course;
        const selectedCourseId = req.query.course_id;

        let sql = `SELECT cb.id, cb.course_id, cb.name, cb.code
                   FROM course_branches cb
                   JOIN courses c ON cb.course_id = c.id`;
        const params = [];

        const needsCollegeJoin = hasCollegeRestriction || Boolean(selectedCollege);
        if (needsCollegeJoin) {
            sql += ' JOIN colleges coll ON c.college_id = coll.id';
        }

        sql += ' WHERE cb.is_active = 1 AND c.is_active = 1';

        if (hasCollegeRestriction) {
            sql += ' AND coll.name IN (?)';
            params.push(restrictedColleges.length > 0 ? restrictedColleges : ['']);
        }

        if (selectedCollegeId) {
            sql += ' AND c.college_id = ?';
            params.push(selectedCollegeId);
        } else if (selectedCollege) {
            sql += ' AND (coll.name = ? OR coll.code = ?)';
            params.push(selectedCollege, selectedCollege);
        }

        if (hasCourseRestriction) {
            sql += ' AND c.name IN (?)';
            params.push(req.user.courses);
        }

        if (selectedCourseId) {
            sql += ' AND c.id = ?';
            params.push(selectedCourseId);
        } else if (selectedCourse) {
            sql += ' AND (c.name = ? OR c.code = ?)';
            params.push(selectedCourse, selectedCourse);
        }

        sql += ' ORDER BY cb.name ASC';

        const [rows] = await mysqlPool.query(sql, params);
        res.json(rows);
    } catch (error) {
        console.error('Error fetching branches:', error);
        res.status(500).json({ message: error.message });
    }
};

module.exports = {
    searchStudents,
    getStudentProfile,
    getCourses,
    getBranches,
    getCourseExpiry,
    setCourseExpiry,
    deleteCourseExpiry,
    getAcademicYears,
    getAcademicValidation,
    getColleges,
};
