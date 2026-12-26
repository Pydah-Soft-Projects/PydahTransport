import React, { useState, useEffect, useRef, useMemo } from 'react';
import { flushSync } from 'react-dom';
import { useReactToPrint } from 'react-to-print';
import { FileText, Trash2, Calendar, Pencil, Users, CheckCircle2, XCircle, User, MapPin, GraduationCap, Clock, Bus, Printer, Ban, CreditCard, List, BarChart2, ChevronRight, ChevronDown } from 'lucide-react';
import Layout from '../components/Layout';
import Modal from '../components/Modal';
import TransportAdmitCard from '../components/TransportAdmitCard';
import TransportBusIdCardSheet from '../components/TransportBusIdCardSheet';
import Loader from '../components/Loader';
import { apiFetch, API_BASE } from '../utils/api';
import { triggerAdmitCardPrint } from '../utils/printAdmitCard';
import { printHtmlDocument, exportRequestsReportAsExcel } from '../utils/printHtml';
import QRCode from 'qrcode';
import { getTransportVerifyUrl } from '../utils/siteUrl';
import { getDefaultAcademicYear, getAcademicYearOptions } from '../utils/academicYear';
import { normalizeStudentPhoto } from '../utils/studentPhoto';

const statusDisplay = (s) => (s || 'pending').charAt(0).toUpperCase() + (s || 'pending').slice(1);

const formatDate = (d) => (d ? new Date(d).toLocaleDateString() : '—');
const formatFare = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`;

const getFareSummary = (request) => {
    if (request?.user_type === 'employee') {
        return {
            normal: 'Free (₹0)',
            adjusted: null,
            label: null,
            hasAdjustment: false,
        };
    }

    const normalFare = request?.original_fare ?? request?.fare;
    const payableFare = request?.payable_fare ?? normalFare;
    const hasAdjustment = Boolean(request?.has_fare_adjustment);

    return {
        normal: formatFare(normalFare),
        adjusted: hasAdjustment ? formatFare(payableFare) : null,
        label: request?.fare_adjustment_type === 'CONCESSION' ? 'After concession' : 'Revised fee',
        hasAdjustment,
    };
};

const FareDisplay = ({ request }) => {
    if (request?.user_type === 'employee') {
        return <span className="text-slate-500 text-xs font-semibold">Free (₹0)</span>;
    }

    const fare = getFareSummary(request);
    return (
        <div className="space-y-0.5 text-xs">
            <p className="font-semibold text-slate-800">Normal: {fare.normal}</p>
            {fare.hasAdjustment && (
                <p className="text-[10px] font-bold text-emerald-750">
                    {fare.label}: {fare.adjusted}
                </p>
            )}
        </div>
    );
};

const courseExpiryKey = (courseId, yearOfStudy) => `${Number(courseId)}-${Number(yearOfStudy)}`;
const requestsCacheMap = new Map();

const TransportRequestsSkeleton = () => {
    return (
        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden animate-pulse">
            <div className="p-3 border-b border-slate-200 bg-slate-50/80 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div className="flex items-center gap-3">
                    <div className="h-8 w-44 bg-slate-200 rounded-lg"></div>
                    <div className="h-8 w-24 bg-slate-200 rounded-lg"></div>
                </div>
                <div className="h-8 w-48 bg-slate-200 rounded-lg"></div>
            </div>
            <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                    <thead>
                        <tr className="bg-slate-50/90 border-b border-slate-200">
                            <th className="p-3 w-10"><div className="h-4 w-4 bg-slate-200 rounded"></div></th>
                            <th className="p-3"><div className="h-4 w-16 bg-slate-200 rounded"></div></th>
                            <th className="p-3"><div className="h-4 w-28 bg-slate-200 rounded"></div></th>
                            <th className="p-3"><div className="h-4 w-24 bg-slate-200 rounded"></div></th>
                            <th className="p-3"><div className="h-4 w-24 bg-slate-200 rounded"></div></th>
                            <th className="p-3"><div className="h-4 w-20 bg-slate-200 rounded"></div></th>
                            <th className="p-3"><div className="h-4 w-16 bg-slate-200 rounded"></div></th>
                            <th className="p-3"><div className="h-4 w-20 bg-slate-200 rounded"></div></th>
                            <th className="p-3 text-right"><div className="h-4 w-16 bg-slate-200 rounded ml-auto"></div></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {[1, 2, 3, 4, 5, 6].map((i) => (
                            <tr key={i} className="hover:bg-slate-50/50">
                                <td className="p-3"><div className="h-4 w-4 bg-slate-200 rounded"></div></td>
                                <td className="p-3"><div className="h-4 w-16 bg-slate-200 rounded"></div></td>
                                <td className="p-3 space-y-1.5">
                                    <div className="h-4 w-36 bg-slate-200 rounded"></div>
                                    <div className="h-3 w-20 bg-slate-150 rounded"></div>
                                </td>
                                <td className="p-3 space-y-1.5">
                                    <div className="h-4 w-28 bg-slate-200 rounded"></div>
                                    <div className="h-3 w-24 bg-slate-150 rounded"></div>
                                </td>
                                <td className="p-3 space-y-1.5">
                                    <div className="h-4 w-32 bg-slate-200 rounded"></div>
                                    <div className="h-3 w-16 bg-slate-150 rounded"></div>
                                </td>
                                <td className="p-3"><div className="h-4 w-20 bg-slate-200 rounded"></div></td>
                                <td className="p-3"><div className="h-4 w-16 bg-slate-200 rounded"></div></td>
                                <td className="p-3"><div className="h-6 w-20 bg-slate-200 rounded-full"></div></td>
                                <td className="p-3 text-right"><div className="h-7 w-20 bg-slate-200 rounded-lg ml-auto"></div></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            <div className="block md:hidden divide-y divide-slate-100 p-2">
                {[1, 2, 3, 4].map((i) => (
                    <div key={i} className="p-4 space-y-3">
                        <div className="flex items-center justify-between">
                            <div className="h-4 w-28 bg-slate-200 rounded"></div>
                            <div className="h-5 w-16 bg-slate-200 rounded-full"></div>
                        </div>
                        <div className="h-5 w-44 bg-slate-200 rounded"></div>
                        <div className="h-4 w-32 bg-slate-150 rounded"></div>
                    </div>
                ))}
            </div>
        </div>
    );
};

const AbstractSkeleton = () => {
    return (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col animate-pulse mb-6">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <div className="h-5 w-5 bg-slate-200 rounded-md"></div>
                    <div className="space-y-1">
                        <div className="h-4 w-56 bg-slate-200 rounded-lg"></div>
                        <div className="h-3 w-72 bg-slate-150 rounded"></div>
                    </div>
                </div>
                <div className="h-7 w-24 bg-slate-200 rounded-full"></div>
            </div>
            <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                    <thead>
                        <tr className="bg-slate-100/90 border-b border-slate-200">
                            <th className="p-3"><div className="h-4 w-44 bg-slate-200 rounded"></div></th>
                            <th className="p-3"><div className="h-4 w-20 bg-slate-200 rounded mx-auto"></div></th>
                            <th className="p-3"><div className="h-4 w-12 bg-slate-200 rounded mx-auto"></div></th>
                            <th className="p-3"><div className="h-4 w-12 bg-slate-200 rounded mx-auto"></div></th>
                            <th className="p-3"><div className="h-4 w-12 bg-slate-200 rounded mx-auto"></div></th>
                            <th className="p-3"><div className="h-4 w-12 bg-slate-200 rounded mx-auto"></div></th>
                            <th className="p-3"><div className="h-4 w-24 bg-slate-200 rounded mx-auto"></div></th>
                            <th className="p-3"><div className="h-4 w-16 bg-slate-200 rounded mx-auto"></div></th>
                            <th className="p-3"><div className="h-4 w-16 bg-slate-200 rounded mx-auto"></div></th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {[1, 2, 3, 4, 5, 6].map((i) => (
                            <tr key={i} className="border-b border-slate-100">
                                <td className="p-3"><div className="h-4 w-52 bg-slate-200 rounded"></div></td>
                                <td className="p-3"><div className="h-4 w-12 bg-slate-200 rounded mx-auto"></div></td>
                                <td className="p-3"><div className="h-4 w-8 bg-slate-200 rounded mx-auto"></div></td>
                                <td className="p-3"><div className="h-4 w-8 bg-slate-200 rounded mx-auto"></div></td>
                                <td className="p-3"><div className="h-4 w-8 bg-slate-200 rounded mx-auto"></div></td>
                                <td className="p-3"><div className="h-4 w-8 bg-slate-200 rounded mx-auto"></div></td>
                                <td className="p-3"><div className="h-4 w-12 bg-slate-200 rounded mx-auto"></div></td>
                                <td className="p-3"><div className="h-4 w-8 bg-slate-200 rounded mx-auto"></div></td>
                                <td className="p-3"><div className="h-4 w-8 bg-slate-200 rounded mx-auto"></div></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

const TransportRequests = () => {
    const [requests, setRequests] = useState([]);
    const [expiryMap, setExpiryMap] = useState({});
    const pendingExpiriesRef = useRef(new Set());
    const [routes, setRoutes] = useState([]);
    const [courses, setCourses] = useState([]);
    const [branches, setBranches] = useState([]);
    const [colleges, setColleges] = useState([]);
    const [routeFilter, setRouteFilter] = useState('');
    const [collegeFilter, setCollegeFilter] = useState('');
    const [courseFilter, setCourseFilter] = useState('');
    const [branchFilter, setBranchFilter] = useState('');
    const [yearFilter, setYearFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [rowsPerPage, setRowsPerPage] = useState(10);
    const [userTypeFilter, setUserTypeFilter] = useState('student'); // 'student' or 'employee'
    const [sortField, setSortField] = useState('application_number');
    const [sortOrder, setSortOrder] = useState('desc');

    const getMergedRequest = React.useCallback((req) => {
        if (!req) return req;
        const id = req.id || req._id;
        const expiryInfo = expiryMap[id];
        if (expiryInfo) {
            return {
                ...req,
                effective_expiry_date: expiryInfo.effective_expiry_date,
                is_expired: expiryInfo.is_expired,
            };
        }
        return req;
    }, [expiryMap]);
    const [activeMainTab, setActiveMainTab] = useState('list'); // 'list' or 'abstract'
    const [expandedCollege, setExpandedCollege] = useState(null);

    const handleSort = (field) => {
        if (sortField === field) {
            setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortField(field);
            setSortOrder('desc');
        }
    };

    const filteredRequestsByType = React.useMemo(() => {
        const query = (searchQuery || '').trim().toLowerCase();

        let list = requests.filter((r) => {
            const userType = r.user_type || 'student';
            if (userType !== userTypeFilter) return false;

            if (!query) return true;

            const name = (r.student_name || r.employee_name || '').toLowerCase();
            const adm = (r.admission_number || r.emp_no || '').toLowerCase();
            const appNo = (r.application_number || '').toLowerCase();
            const appSerial = (r.application_serial != null ? String(r.application_serial) : '').toLowerCase();
            const pinNo = (r.pin_no || '').toLowerCase();
            const courseStr = (r.course || '').toLowerCase();
            const branchStr = (r.branch || '').toLowerCase();
            const collegeStr = (r.college || '').toLowerCase();
            const routeStr = (r.route_name || r.route_id || '').toLowerCase();
            const stageStr = (r.stage_name || '').toLowerCase();
            const busStr = (r.bus_id || '').toLowerCase();
            const mobileStr = (r.student_mobile || r.parent_mobile1 || '').toLowerCase();
            const statusStr = (r.status || '').toLowerCase();

            return (
                name.includes(query) ||
                adm.includes(query) ||
                appNo.includes(query) ||
                appSerial.includes(query) ||
                pinNo.includes(query) ||
                courseStr.includes(query) ||
                branchStr.includes(query) ||
                collegeStr.includes(query) ||
                routeStr.includes(query) ||
                stageStr.includes(query) ||
                busStr.includes(query) ||
                mobileStr.includes(query) ||
                statusStr.includes(query)
            );
        });

        return list.sort((a, b) => {
            let valA, valB;

            if (sortField === 'application_number') {
                valA = a.application_serial != null ? a.application_serial : (a.application_number || '');
                valB = b.application_serial != null ? b.application_serial : (b.application_number || '');
            } else if (sortField === 'pin_no') {
                valA = a.pin_no || '';
                valB = b.pin_no || '';
            } else if (sortField === 'admission_number') {
                valA = a.admission_number || a.emp_no || '';
                valB = b.admission_number || b.emp_no || '';
            } else if (sortField === 'name') {
                valA = a.student_name || a.employee_name || '';
                valB = b.student_name || b.employee_name || '';
            } else if (sortField === 'fare') {
                valA = a.payable_fare ?? a.fare ?? 0;
                valB = b.payable_fare ?? b.fare ?? 0;
            } else if (sortField === 'status') {
                valA = a.status || '';
                valB = b.status || '';
            } else {
                valA = a[sortField] || '';
                valB = b[sortField] || '';
            }

            let cmp = 0;
            if (typeof valA === 'number' && typeof valB === 'number') {
                cmp = valA - valB;
            } else {
                cmp = String(valA).localeCompare(String(valB), undefined, { numeric: true, sensitivity: 'base' });
            }

            if (cmp === 0) {
                const aNeed = a.new_id_card_needed ? 1 : 0;
                const bNeed = b.new_id_card_needed ? 1 : 0;
                cmp = bNeed - aNeed;
            }

            return sortOrder === 'asc' ? cmp : -cmp;
        });
    }, [requests, userTypeFilter, searchQuery, sortField, sortOrder]);
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState(null);
    const [message, setMessage] = useState({ text: '', type: '' });
    const [approveModal, setApproveModal] = useState({ open: false, requestId: null, data: null, selectedBusId: '', loading: true, error: null });
    const [selectedPassPassenger, setSelectedPassPassenger] = useState(null);
    const [fetchingPass, setFetchingPass] = useState(false);
    const [courseExpiryModalOpen, setCourseExpiryModalOpen] = useState(false);
    const [academicYear, setAcademicYear] = useState(getDefaultAcademicYear());
    const [selectedExpiryCourseId, setSelectedExpiryCourseId] = useState('');
    const [courseExpiryList, setCourseExpiryList] = useState([]);
    const [courseExpiryLoading, setCourseExpiryLoading] = useState(false);
    const [courseExpirySaving, setCourseExpirySaving] = useState(null);
    const [courseExpiryEdits, setCourseExpiryEdits] = useState({});
    const [courseExpirySchemaOk, setCourseExpirySchemaOk] = useState(true);
    const [editingYears, setEditingYears] = useState({});
    const [detailModal, setDetailModal] = useState({ open: false, request: null, loading: false });
    const [idCardStatusLoading, setIdCardStatusLoading] = useState(false);
    const [cancelModalOpen, setCancelModalOpen] = useState(false);
    const [cancelReason, setCancelReason] = useState('');
    const [idCardModalOpen, setIdCardModalOpen] = useState(false);
    const [idCardAcademicYear, setIdCardAcademicYear] = useState(getDefaultAcademicYear());
    const [idCardCollegeCode, setIdCardCollegeCode] = useState('');
    const [idCardCourseCode, setIdCardCourseCode] = useState('');
    const [idCardAllApplications, setIdCardAllApplications] = useState([]);
    const [idCardApplicationsLoading, setIdCardApplicationsLoading] = useState(false);
    const [idCardFromAppId, setIdCardFromAppId] = useState('');
    const [idCardToAppId, setIdCardToAppId] = useState('');
    const [idCardStartDate, setIdCardStartDate] = useState('');
    const [idCardEndDate, setIdCardEndDate] = useState('');
    const [idCardPerPage, setIdCardPerPage] = useState(6);
    const [idCardPassengers, setIdCardPassengers] = useState([]);
    const [idCardPadToFullPage, setIdCardPadToFullPage] = useState(true);
    const [idCardPrintLoading, setIdCardPrintLoading] = useState(false);
    const [fetchingIdCard, setFetchingIdCard] = useState(false);
    const [idCardPreviewCount, setIdCardPreviewCount] = useState(null);
    const [downloadingReport, setDownloadingReport] = useState(false);
    const [reportModalOpen, setReportModalOpen] = useState(false);
    const [includeReportAbstract, setIncludeReportAbstract] = useState(true);
    const [includeReportDetailed, setIncludeReportDetailed] = useState(true);
    const [selectedRequestIds, setSelectedRequestIds] = useState([]);
    // Stores the full row data for every selected ID so names remain visible
    // even after the filter/search changes and that row is no longer in `requests`.
    const [selectedRequestsMap, setSelectedRequestsMap] = useState({});
    const [idCardPrintMode, setIdCardPrintMode] = useState('range');
    const academicYearOptions = getAcademicYearOptions();
    const admitCardRef = useRef();
    const idCardSheetRef = useRef();

    const handlePrintAdmitCardClick = async (p) => {
        if (fetchingPass || fetchingIdCard) return;
        setFetchingPass(true);
        try {
            const response = await apiFetch(`${API_BASE}/print`, {
                method: 'POST',
                body: JSON.stringify({
                    template: 'transport-admit',
                    data: {
                        requestId: p._id || p.id,
                        userType: p.user_type || (p.emp_no && !p.admission_number ? 'employee' : 'student')
                    }
                })
            });
            if (response.ok) {
                const html = await response.text();
                printHtmlDocument(html, `Transport-Admit-Card-${p.admission_number || p.emp_no || p.id}`);
            } else {
                alert('Failed to generate admit card.');
            }
        } catch (error) {
            console.error('Error fetching admit card details:', error);
            alert('Error preparing admit card.');
        } finally {
            setFetchingPass(false);
        }
    };

    const attachQrToPassenger = async (passenger) => {
        const verifyUrl = getTransportVerifyUrl(passenger.id ?? passenger._id);
        if (!verifyUrl) return passenger;
        try {
            const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
                errorCorrectionLevel: 'M',
                margin: 1,
                width: 256,
            });
            return { ...passenger, qrDataUrl };
        } catch {
            return passenger;
        }
    };

    const handlePrintIdCardClick = async (req) => {
        if (fetchingIdCard || fetchingPass) return;
        if (req.status !== 'approved') {
            setMessage({ text: 'ID card is available only for approved requests.', type: 'error' });
            return;
        }
        setFetchingIdCard(true);
        try {
            const response = await apiFetch(`${API_BASE}/print`, {
                method: 'POST',
                body: JSON.stringify({
                    template: 'transport-bus-idcard-sheet',
                    data: {
                        requestIds: [req._id || req.id],
                        userType: req.user_type || (req.emp_no && !req.admission_number ? 'employee' : 'student'),
                        academicYear: req.academic_year || academicYear,
                        cardsPerPage: 6,
                        padToFullPage: false
                    }
                })
            });
            if (response.ok) {
                const html = await response.text();
                printHtmlDocument(html, `Bus-ID-Card-${req.admission_number || req.id}`);
            } else {
                alert('Failed to generate ID card.');
            }
        } catch (error) {
            console.error('Error printing ID card:', error);
            alert('Error preparing ID card.');
        } finally {
            setFetchingIdCard(false);
        }
    };

    const openReportModal = () => {
        setReportModalOpen(true);
    };

    const handleDownloadReport = async (incAbstract = includeReportAbstract, incDetailed = includeReportDetailed, format = 'print') => {
        const targetList = selectedRequestIds.length > 0
            ? Object.values(selectedRequestsMap)
            : filteredRequestsByType;

        if (downloadingReport || targetList.length === 0) return;
        setDownloadingReport(true);
        try {
            const requestIds = targetList.map(r => r.id || r._id);
            const selectedRouteObj = routes.find((r) => String(r.routeId) === String(routeFilter));
            const routeLabel = selectedRouteObj
                ? `${selectedRouteObj.routeName} (${selectedRouteObj.routeId})`
                : routeFilter;
            const response = await apiFetch(`${API_BASE}/print`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    template: 'passenger-report',
                    data: {
                        requestIds,
                        academicYear: academicYear || undefined,
                        includeAbstract: incAbstract,
                        includeDetailed: incDetailed,
                        isRequestsReport: true,
                        filters: {
                            userType: userTypeFilter || undefined,
                            route: routeLabel || undefined,
                            college: collegeFilter || undefined,
                            course: courseFilter || undefined,
                            branch: branchFilter || undefined,
                            year: yearFilter ? `${yearFilter}${yearFilter === '1' ? 'st' : yearFilter === '2' ? 'nd' : yearFilter === '3' ? 'rd' : 'th'} Year` : undefined,
                            status: statusFilter ? statusDisplay(statusFilter) : undefined,
                            search: searchQuery?.trim() || undefined,
                        },
                    }
                })
            });
            if (response.ok) {
                const html = await response.text();
                const fileTitle = `Transport-Requests-Report-${academicYear || 'All'}`;
                if (format === 'excel') {
                    await exportRequestsReportAsExcel(html, fileTitle);
                } else {
                    printHtmlDocument(html, fileTitle);
                }
            } else {
                alert('Failed to generate report.');
            }
        } catch (error) {
            console.error('Error generating report:', error);
            alert('Error generating report.');
        } finally {
            setDownloadingReport(false);
        }
    };

    const toggleSelectRequest = (req, e) => {
        e.stopPropagation();
        if ((req.status || '').toLowerCase() !== 'approved') {
            alert('Selection is only available for approved requests.');
            return;
        }
        const id = req.id;
        setSelectedRequestIds((prev) =>
            prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
        );
        setSelectedRequestsMap((prev) => {
            if (prev[id]) {
                // deselecting — remove from map
                const next = { ...prev };
                delete next[id];
                return next;
            }
            // selecting — store the row
            return { ...prev, [id]: req };
        });
    };

    const handleSelectAll = (e) => {
        const visibleApproved = filteredRequestsByType.filter(r => (r.status || '').toLowerCase() === 'approved');
        const visibleApprovedIds = visibleApproved.map(r => r.id);
        if (e.target.checked) {
            setSelectedRequestIds((prev) => [...new Set([...prev, ...visibleApprovedIds])]);
            setSelectedRequestsMap((prev) => {
                const next = { ...prev };
                visibleApproved.forEach(r => { next[r.id] = r; });
                return next;
            });
        } else {
            setSelectedRequestIds((prev) => prev.filter(id => !visibleApprovedIds.includes(id)));
            setSelectedRequestsMap((prev) => {
                const next = { ...prev };
                visibleApprovedIds.forEach(id => { delete next[id]; });
                return next;
            });
        }
    };



    const idCardCollegeOptions = useMemo(() => [...new Set(
        idCardAllApplications.map((app) => app.college_code).filter(Boolean)
    )].sort(), [idCardAllApplications]);

    const idCardCourseOptions = useMemo(() => [...new Set(
        idCardAllApplications
            .filter((app) => !idCardCollegeCode || app.college_code === idCardCollegeCode)
            .map((app) => app.course_code)
            .filter(Boolean)
    )].sort(), [idCardAllApplications, idCardCollegeCode]);

    const idCardApplications = useMemo(() => {
        return idCardAllApplications.filter((app) => {
            if (idCardCollegeCode && app.college_code !== idCardCollegeCode) return false;
            if (idCardCourseCode && app.course_code !== idCardCourseCode) return false;
            return true;
        });
    }, [idCardAllApplications, idCardCollegeCode, idCardCourseCode]);

    const fetchIdCardApplications = async (year, startD = idCardStartDate, endD = idCardEndDate) => {
        setIdCardApplicationsLoading(true);
        try {
            let url = `${API_BASE}/transport-requests/id-card-application-numbers?academicYear=${encodeURIComponent(year)}`;
            if (startD) url += `&startDate=${encodeURIComponent(startD)}`;
            if (endD) url += `&endDate=${encodeURIComponent(endD)}`;

            const response = await apiFetch(url);
            const data = await response.json().catch(() => ({}));
            if (response.ok) {
                const apps = data.applications || [];
                setIdCardAllApplications(apps);
            } else {
                setIdCardAllApplications([]);
                setMessage({ text: data.message || 'Failed to load transport application numbers.', type: 'error' });
            }
        } catch {
            setIdCardAllApplications([]);
            setMessage({ text: 'Error loading transport application numbers.', type: 'error' });
        } finally {
            setIdCardApplicationsLoading(false);
        }
    };

    useEffect(() => {
        if (!idCardApplications.length) {
            setIdCardFromAppId('');
            setIdCardToAppId('');
            return;
        }

        const fromExists = idCardApplications.some((a) => String(a.id) === String(idCardFromAppId));
        const firstId = String(idCardApplications[0].id);
        const lastId = String(idCardApplications[idCardApplications.length - 1].id);

        let activeFromId = fromExists ? idCardFromAppId : firstId;
        if (!fromExists) {
            setIdCardFromAppId(activeFromId);
        }

        const fromIdx = idCardApplications.findIndex((a) => String(a.id) === String(activeFromId));
        const toIdx = idCardApplications.findIndex((a) => String(a.id) === String(idCardToAppId));

        if (toIdx < fromIdx || toIdx === -1) {
            setIdCardToAppId(lastId);
        }
    }, [idCardApplications]);

    const fromIndex = useMemo(() => {
        if (!idCardApplications.length) return -1;
        const idx = idCardApplications.findIndex((a) => String(a.id) === String(idCardFromAppId));
        return idx >= 0 ? idx : 0;
    }, [idCardApplications, idCardFromAppId]);

    const idCardToOptions = useMemo(() => {
        if (fromIndex < 0) return [];
        return idCardApplications.slice(fromIndex);
    }, [idCardApplications, fromIndex]);

    const toIndex = useMemo(() => {
        if (!idCardApplications.length || fromIndex < 0) return -1;
        const idx = idCardApplications.findIndex((a) => String(a.id) === String(idCardToAppId));
        return idx >= fromIndex ? idx : idCardApplications.length - 1;
    }, [idCardApplications, fromIndex, idCardToAppId]);

    const selectedRangePassengers = useMemo(() => {
        if (fromIndex < 0 || toIndex < 0 || fromIndex > toIndex) return [];
        return idCardApplications.slice(fromIndex, toIndex + 1);
    }, [idCardApplications, fromIndex, toIndex]);

    const openIdCardModal = () => {
        setIdCardAcademicYear(academicYear);
        setIdCardCollegeCode('');
        setIdCardCourseCode('');
        setIdCardFromAppId('');
        setIdCardToAppId('');
        setIdCardStartDate('');
        setIdCardEndDate('');
        setIdCardPrintMode(selectedRequestIds.length > 0 ? 'selected' : 'range');
        setIdCardModalOpen(true);
    };

    const closeIdCardModal = () => {
        if (idCardPrintLoading) return;
        setIdCardModalOpen(false);
    };

    const handleIdCardFromChange = (newFromId) => {
        setIdCardFromAppId(newFromId);
        const newFromIdx = idCardApplications.findIndex((a) => String(a.id) === String(newFromId));
        const curToIdx = idCardApplications.findIndex((a) => String(a.id) === String(idCardToAppId));
        if (curToIdx < newFromIdx && newFromIdx >= 0) {
            setIdCardToAppId(String(idCardApplications[idCardApplications.length - 1].id));
        }
    };

    const handleConfirmPrintIdCards = async () => {
        let requestIds = [];

        if (idCardPrintMode === 'selected') {
            if (!selectedRequestIds.length) {
                setMessage({ text: 'No passengers selected for printing.', type: 'error' });
                return;
            }
            requestIds = selectedRequestIds;
        } else {
            if (!selectedRangePassengers.length) {
                setMessage({ text: 'No approved passengers found for the selected filters.', type: 'error' });
                return;
            }
            requestIds = selectedRangePassengers.map(p => p._id || p.id);
        }

        setIdCardPrintLoading(true);
        try {
            // Request printed ID Card Sheet HTML from the backend Print Service
            const printResponse = await apiFetch(`${API_BASE}/print`, {
                method: 'POST',
                body: JSON.stringify({
                    template: 'transport-bus-idcard-sheet',
                    data: {
                        requestIds,
                        academicYear: idCardAcademicYear,
                        cardsPerPage: 6,
                        padToFullPage: true
                    }
                })
            });

            if (printResponse.ok) {
                const html = await printResponse.text();
                printHtmlDocument(html, `Bus-ID-Cards-${idCardAcademicYear}`);
                setIdCardModalOpen(false);
                setSelectedRequestIds([]); // Clear selections after successful printing
                setSelectedRequestsMap({});
            } else {
                setMessage({ text: 'Failed to generate ID card sheet HTML.', type: 'error' });
            }
        } catch (error) {
            console.error('Error printing ID cards:', error);
            setMessage({ text: 'Error preparing ID cards for print.', type: 'error' });
        } finally {
            setIdCardPrintLoading(false);
        }
    };

    const openDetailModal = async (rawReq) => {
        const req = getMergedRequest(rawReq);
        // Open modal immediately with list data so it appears responsive
        setDetailModal({ open: true, request: req, loading: true });
        try {
            const response = await apiFetch(`${API_BASE}/transport-requests/${req.id}/full-details`);
            if (response.ok) {
                const freshData = await response.json();
                // Merge fresh transport fields on top of list-row data (which has expiry, is_expired, etc.)
                setDetailModal((prev) => ({
                    ...prev,
                    loading: false,
                    request: { ...req, ...freshData },
                }));
                // Also update the requests list so re-opened modal stays consistent
                setRequests((prev) =>
                    prev.map((r) => (r.id === req.id ? { ...r, ...freshData } : r))
                );
            } else {
                setDetailModal((prev) => ({ ...prev, loading: false }));
            }
        } catch {
            setDetailModal((prev) => ({ ...prev, loading: false }));
        }
    };

    const closeDetailModal = () => {
        setDetailModal({ open: false, request: null, loading: false });
        setCancelModalOpen(false);
        setCancelReason('');
    };

    const handleUpdateIdCardStatus = async (id, newStatus) => {
        setIdCardStatusLoading(true);
        try {
            const response = await apiFetch(`${API_BASE}/transport-requests/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ new_id_card_needed: newStatus }),
            });
            const data = await response.json().catch(() => ({}));
            if (response.ok) {
                // Update local detailModal state request object so it updates instantly in the UI
                setDetailModal((prev) => {
                    if (prev.request && (prev.request.id === id || prev.request._id === id || String(prev.request.id) === String(id))) {
                        return {
                            ...prev,
                            request: {
                                ...prev.request,
                                new_id_card_needed: newStatus
                            }
                        };
                    }
                    return prev;
                });

                // Refresh overall lists/requests
                fetchRequests();
            } else {
                alert(data.message || 'Failed to update ID card status.');
            }
        } catch (err) {
            console.error('Error updating ID card status:', err);
            alert('Something went wrong. Please try again.');
        } finally {
            setIdCardStatusLoading(false);
        }
    };

    const fetchRequests = async (isBackground = false) => {
        const cacheKey = `${academicYear}||${routeFilter}||${collegeFilter}||${courseFilter}||${branchFilter}||${yearFilter}||${statusFilter}||${searchQuery}`;

        if (!isBackground) {
            setLoading(true);
        }

        try {
            let url = `${API_BASE}/transport-requests?`;
            const params = new URLSearchParams();
            if (academicYear) params.append('academicYear', academicYear);
            if (routeFilter) params.append('route_id', routeFilter);
            if (collegeFilter) params.append('college', collegeFilter);
            if (courseFilter) params.append('course', courseFilter);
            if (branchFilter) params.append('branch', branchFilter);
            if (yearFilter) params.append('year', yearFilter);
            if (statusFilter) params.append('status', statusFilter);
            if (searchQuery) params.append('search', searchQuery);

            url += params.toString();

            const response = await apiFetch(url);
            if (response.ok) {
                const data = await response.json();
                data.sort((a, b) => {
                    const appA = a.application_number;
                    const appB = b.application_number;
                    if (appA && appB) {
                        return appB.localeCompare(appA, undefined, { numeric: true, sensitivity: 'base' });
                    }
                    if (appA) return -1;
                    if (appB) return 1;
                    return new Date(b.request_date) - new Date(a.request_date);
                });
                requestsCacheMap.set(cacheKey, data);
                setRequests(data);
            } else {
                console.error('Failed to fetch requests');
            }
        } catch (error) {
            console.error('Error fetching requests:', error);
        } finally {
            setLoading(false);
        }
    };

    const fetchRoutes = async () => {
        try {
            const response = await apiFetch(`${API_BASE}/routes`);
            if (response.ok) {
                const data = await response.json();
                setRoutes(Array.isArray(data) ? data : []);
            }
        } catch (e) {
            console.error('Error fetching routes:', e);
        }
    };

    const fetchColleges = async () => {
        try {
            const response = await apiFetch(`${API_BASE}/students/colleges`);
            if (response.ok) {
                const data = await response.json();
                setColleges(Array.isArray(data) ? data : []);
            }
        } catch (e) {
            console.error('Error fetching colleges:', e);
        }
    };

    const fetchCourses = async (selectedCollege = collegeFilter) => {
        try {
            const url = selectedCollege
                ? `${API_BASE}/students/courses?college=${encodeURIComponent(selectedCollege)}`
                : `${API_BASE}/students/courses`;
            const response = await apiFetch(url);
            if (response.ok) {
                const data = await response.json();
                setCourses(Array.isArray(data) ? data : []);
            } else {
                setCourses([]);
            }
        } catch (e) {
            console.error('Error fetching courses:', e);
            setCourses([]);
        }
    };

    const fetchBranches = async (selectedCourse = courseFilter, selectedCollege = collegeFilter) => {
        try {
            const params = new URLSearchParams();
            if (selectedCollege) params.append('college', selectedCollege);
            if (selectedCourse) params.append('course', selectedCourse);
            const qs = params.toString();
            const url = qs ? `${API_BASE}/students/branches?${qs}` : `${API_BASE}/students/branches`;
            const response = await apiFetch(url);
            if (response.ok) {
                const data = await response.json();
                setBranches(Array.isArray(data) ? data : []);
            } else {
                setBranches([]);
            }
        } catch (e) {
            console.error('Error fetching branches:', e);
            setBranches([]);
        }
    };

    const uniqueCourseNames = React.useMemo(
        () => [...new Set(courses.map((c) => c.name).filter(Boolean))],
        [courses]
    );

    const uniqueBranchNames = React.useMemo(
        () => [...new Set(branches.map((b) => b.name).filter(Boolean))],
        [branches]
    );

    const yearOptions = React.useMemo(() => {
        const selectedCourse = courseFilter
            ? courses.find((c) => c.name === courseFilter)
            : null;
        const maxYears = selectedCourse
            ? (Number(selectedCourse.total_years) || 4)
            : Math.max(4, ...courses.map((c) => Number(c.total_years) || 0));
        return Array.from({ length: maxYears }, (_, i) => i + 1);
    }, [courses, courseFilter]);

    const formatYearLabel = (y) => {
        const n = Number(y);
        if (n === 1) return '1st Year';
        if (n === 2) return '2nd Year';
        if (n === 3) return '3rd Year';
        return `${n}th Year`;
    };

    const fetchCourseExpiry = async () => {
        setCourseExpiryLoading(true);
        try {
            const response = await apiFetch(`${API_BASE}/students/course-expiry?academicYear=${encodeURIComponent(academicYear)}`);
            const data = await response.json();
            if (response.ok) {
                setCourseExpiryList(data.courses || []);
                setCourseExpirySchemaOk(data.yearWiseKeyOk !== false);
                const edits = {};
                (data.courses || []).forEach((c) => {
                    if (c.expiry_date) {
                        edits[courseExpiryKey(c.course_id, c.year_of_study)] = c.expiry_date.slice(0, 10);
                    }
                });
                setCourseExpiryEdits(edits);
                if (data.yearWiseKeyOk === false && data.migrationHint) {
                    setMessage({ text: data.migrationHint, type: 'error' });
                }
            } else {
                setMessage({ text: data.message || 'Failed to load course expiry settings.', type: 'error' });
            }
        } catch (e) {
            setMessage({ text: 'Error loading course expiry settings.', type: 'error' });
        } finally {
            setCourseExpiryLoading(false);
        }
    };

    const handleSaveCourseExpiry = async (courseId, courseName, yearOfStudy) => {
        const expiryDate = courseExpiryEdits[courseExpiryKey(courseId, yearOfStudy)];
        if (!expiryDate) {
            setMessage({ text: 'Please select an expiry date.', type: 'error' });
            return;
        }
        const saveKey = courseExpiryKey(courseId, yearOfStudy);
        setCourseExpirySaving(saveKey);
        try {
            const response = await apiFetch(`${API_BASE}/students/course-expiry`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    course_id: Number(courseId),
                    academic_year: academicYear,
                    year_of_study: Number(yearOfStudy),
                    expiry_date: expiryDate,
                }),
            });
            const data = await response.json();
            if (response.ok) {
                setMessage({ text: data.message || `Expiry set for ${courseName} Year ${yearOfStudy}.`, type: 'success' });
                setEditingYears((prev) => {
                    const next = { ...prev };
                    delete next[saveKey];
                    return next;
                });
                fetchCourseExpiry();
                fetchRequests();
            } else {
                setMessage({ text: data.message || 'Failed to save course expiry.', type: 'error' });
            }
        } catch (e) {
            setMessage({ text: 'Error saving course expiry.', type: 'error' });
        } finally {
            setCourseExpirySaving(null);
        }
    };

    const handleClearCourseExpiry = async (courseId, courseName, yearOfStudy) => {
        if (!window.confirm(`Remove expiry for ${courseName} Year ${yearOfStudy}? Students will fall back to semester-based expiry.`)) return;
        const saveKey = courseExpiryKey(courseId, yearOfStudy);
        setCourseExpirySaving(saveKey);
        try {
            const response = await apiFetch(
                `${API_BASE}/students/course-expiry/${courseId}?academicYear=${encodeURIComponent(academicYear)}&yearOfStudy=${yearOfStudy}`,
                { method: 'DELETE' }
            );
            const data = await response.json();
            if (response.ok) {
                setMessage({ text: data.message || 'Course expiry removed.', type: 'success' });
                setCourseExpiryEdits((prev) => {
                    const next = { ...prev };
                    delete next[courseExpiryKey(courseId, yearOfStudy)];
                    return next;
                });
                setEditingYears((prev) => {
                    const next = { ...prev };
                    delete next[courseExpiryKey(courseId, yearOfStudy)];
                    return next;
                });
                fetchCourseExpiry();
                fetchRequests();
            } else {
                setMessage({ text: data.message || 'Failed to remove course expiry.', type: 'error' });
            }
        } catch (e) {
            setMessage({ text: 'Error removing course expiry.', type: 'error' });
        } finally {
            setCourseExpirySaving(null);
        }
    };

    const openCourseExpiryModal = () => {
        setCourseExpiryModalOpen(true);
        setSelectedExpiryCourseId('');
        setEditingYears({});
    };

    const closeCourseExpiryModal = () => {
        setCourseExpiryModalOpen(false);
        setSelectedExpiryCourseId('');
        setEditingYears({});
    };

    const handleAcademicYearChange = (value) => {
        setAcademicYear(value);
        setSelectedExpiryCourseId('');
        setEditingYears({});
    };

    const startEditYear = (rowKey, existingDate) => {
        setEditingYears((prev) => ({ ...prev, [rowKey]: true }));
        if (existingDate) {
            setCourseExpiryEdits((prev) => ({ ...prev, [rowKey]: existingDate.slice(0, 10) }));
        }
    };

    const cancelEditYear = (rowKey, hadExpiry, existingDate) => {
        setEditingYears((prev) => {
            const next = { ...prev };
            delete next[rowKey];
            return next;
        });
        if (hadExpiry && existingDate) {
            setCourseExpiryEdits((prev) => ({ ...prev, [rowKey]: existingDate.slice(0, 10) }));
        } else {
            setCourseExpiryEdits((prev) => {
                const next = { ...prev };
                delete next[rowKey];
                return next;
            });
        }
    };

    const getYearsForSelectedCourse = () => {
        if (!selectedExpiryCourseId) return [];
        const fromApi = courseExpiryList.filter(
            (c) => String(c.course_id) === String(selectedExpiryCourseId)
        );
        if (fromApi.length > 0) return fromApi;

        const course = courses.find((c) => String(c.id) === String(selectedExpiryCourseId));
        if (!course) return [];
        const totalYears = course.total_years || 4;
        return Array.from({ length: totalYears }, (_, index) => ({
            course_id: course.id,
            course_name: course.name,
            year_of_study: index + 1,
            expiry_date: null,
            is_past: 0,
            passenger_count: 0,
            active_passenger_count: 0,
            expired_passenger_count: 0,
        }));
    };

    const selectedCourseMeta = courses.find((c) => String(c.id) === String(selectedExpiryCourseId));
    const selectedCourseYears = getYearsForSelectedCourse();
    const selectedCoursePassengerTotal = selectedCourseYears.reduce(
        (sum, row) => sum + Number(row.passenger_count || 0),
        0
    );
    const selectedCourseActiveTotal = selectedCourseYears.reduce(
        (sum, row) => sum + Number(row.active_passenger_count || 0),
        0
    );

    useEffect(() => {
        fetchRoutes();
        fetchColleges();
        fetchCourses('');
        fetchBranches('', '');
    }, []);

    useEffect(() => {
        if (courseExpiryModalOpen) {
            fetchCourseExpiry();
        }
    }, [courseExpiryModalOpen, academicYear]);

    useEffect(() => {
        if (idCardModalOpen) {
            fetchIdCardApplications(idCardAcademicYear, idCardStartDate, idCardEndDate);
        }
    }, [idCardModalOpen, idCardAcademicYear, idCardStartDate, idCardEndDate]);

    useEffect(() => {
        setLoading(true);
        fetchRequests();
        setCurrentPage(1);
    }, [academicYear, routeFilter, collegeFilter, courseFilter, branchFilter, yearFilter, statusFilter, searchQuery]);

    // Re-fetch requests when the browser tab/page becomes visible again,
    // so changes made in other pages (e.g. route change in AdminRaiseRequest) are reflected.
    useEffect(() => {
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible') {
                fetchRequests(true);
            }
        };
        document.addEventListener('visibilitychange', handleVisibilityChange);
        return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
    }, [academicYear, routeFilter, collegeFilter, courseFilter, branchFilter, yearFilter, statusFilter, searchQuery]);

    const isExpiredPass = (rawReq) => {
        const req = getMergedRequest(rawReq);
        const normalizedStatus = (req.status || '').toLowerCase();
        return normalizedStatus === 'expired' || (normalizedStatus === 'approved' && Boolean(req.is_expired));
    };

    const calculateStats = () => {
        const total = requests.length;
        const students = requests.filter(r => r.user_type === 'student').length;
        const employees = requests.filter(r => r.user_type === 'employee').length;
        const approved = requests.filter(r => (r.status || '').toLowerCase() === 'approved' && !isExpiredPass(r)).length;
        const expired = requests.filter(r => isExpiredPass(r)).length;
        const pending = requests.filter(r => (r.status || '').toLowerCase() === 'pending').length;
        const rejected = requests.filter(r => (r.status || '').toLowerCase() === 'rejected').length;
        const cancelled = requests.filter(r => (r.status || '').toLowerCase() === 'cancelled').length;
        return { total, students, employees, approved, expired, pending, rejected, cancelled };
    };

    const stats = calculateStats();

    const abstractionData = useMemo(() => {
        if (!requests || requests.length === 0) {
            return {
                totalRequests: 0,
                approvedCount: 0,
                pendingCount: 0,
                rejectedCount: 0,
                cancelledCount: 0,
                expiredCount: 0,
                totalPayableRevenue: 0,
                totalNormalRevenue: 0,
                totalConcessionsGiven: 0,
                routeSummary: [],
                collegeSummary: [],
                userTypeSummary: { studentCount: 0, studentPayable: 0, employeeCount: 0 }
            };
        }

        let approvedCount = 0;
        let pendingCount = 0;
        let rejectedCount = 0;
        let cancelledCount = 0;
        let expiredCount = 0;
        let totalPayableRevenue = 0;
        let totalNormalRevenue = 0;

        const collegeMap = new Map();
        let studentCount = 0;
        let studentPayable = 0;
        let employeeCount = 0;

        requests.forEach(r => {
            const status = (r.status || '').toLowerCase();
            const isExp = status === 'expired' || (status === 'approved' && Boolean(r.is_expired));

            if (isExp) expiredCount++;
            else if (status === 'approved') approvedCount++;
            else if (status === 'pending') pendingCount++;
            else if (status === 'rejected') rejectedCount++;
            else if (status === 'cancelled') cancelledCount++;

            const normal = Number(r.original_fare ?? r.fare ?? 0);
            const payable = r.user_type === 'employee' ? 0 : Number(r.payable_fare ?? normal);

            if (r.user_type === 'employee') {
                employeeCount++;
            } else {
                studentCount++;
                studentPayable += payable;
                totalPayableRevenue += payable;
                totalNormalRevenue += normal;
            }

            // College Breakdown
            const isEmp = r.user_type === 'employee';
            const cKey = isEmp || !r.college || r.college === 'Other / General' ? 'Employees' : r.college;
            const courseName = r.course || (isEmp ? 'Employee Transport' : 'General');
            const yr = Number(r.year_of_study || 1);
            const isCanc = status === 'cancelled';

            if (!collegeMap.has(cKey)) {
                collegeMap.set(cKey, {
                    collegeName: cKey,
                    total: 0,
                    approved: 0,
                    cancelled: 0,
                    expired: 0,
                    pending: 0,
                    payableFare: 0,
                    y1: 0,
                    y2: 0,
                    y3: 0,
                    y4: 0,
                    coursesMap: new Map()
                });
            }
            const cStat = collegeMap.get(cKey);
            cStat.total++;
            if (status === 'approved' && !isExp) cStat.approved++;
            if (isCanc) cStat.cancelled++;
            if (isExp) cStat.expired++;
            if (status === 'pending') cStat.pending++;
            cStat.payableFare += payable;
            if (r.user_type !== 'employee') {
                if (yr === 1) cStat.y1++;
                else if (yr === 2) cStat.y2++;
                else if (yr === 3) cStat.y3++;
                else if (yr === 4) cStat.y4++;
            }

            // Course level breakdown under College
            if (!cStat.coursesMap.has(courseName)) {
                cStat.coursesMap.set(courseName, {
                    courseName: courseName,
                    total: 0,
                    approved: 0,
                    cancelled: 0,
                    expired: 0,
                    pending: 0,
                    payableFare: 0,
                    y1: 0,
                    y2: 0,
                    y3: 0,
                    y4: 0,
                });
            }
            const crsStat = cStat.coursesMap.get(courseName);
            crsStat.total++;
            if (status === 'approved' && !isExp) crsStat.approved++;
            if (isCanc) crsStat.cancelled++;
            if (isExp) crsStat.expired++;
            if (status === 'pending') crsStat.pending++;
            crsStat.payableFare += payable;
            if (r.user_type !== 'employee') {
                if (yr === 1) crsStat.y1++;
                else if (yr === 2) crsStat.y2++;
                else if (yr === 3) crsStat.y3++;
                else if (yr === 4) crsStat.y4++;
            }
        });

        const collegeSummary = Array.from(collegeMap.values()).map(c => ({
            ...c,
            courses: Array.from(c.coursesMap.values()).sort((a, b) => b.total - a.total)
        })).sort((a, b) => {
            const isOtherA = a.collegeName.toLowerCase().includes('other') || a.collegeName.toLowerCase() === 'employees';
            const isOtherB = b.collegeName.toLowerCase().includes('other') || b.collegeName.toLowerCase() === 'employees';
            if (isOtherA && !isOtherB) return 1;
            if (!isOtherA && isOtherB) return -1;
            return b.total - a.total;
        });

        return {
            totalRequests: requests.length,
            approvedCount,
            pendingCount,
            rejectedCount,
            cancelledCount,
            expiredCount,
            totalPayableRevenue,
            totalNormalRevenue,
            totalConcessionsGiven: Math.max(0, totalNormalRevenue - totalPayableRevenue),
            collegeSummary,
            userTypeSummary: { studentCount, studentPayable, employeeCount }
        };
    }, [requests]);

    // Pagination logic
    const indexOfLastRow = currentPage * rowsPerPage;
    const indexOfFirstRow = indexOfLastRow - rowsPerPage;
    const currentRequests = filteredRequestsByType.slice(indexOfFirstRow, indexOfLastRow);
    const totalPages = Math.ceil(filteredRequestsByType.length / rowsPerPage);

    // Asynchronous resolution of student expiries in background (visible rows first)
    useEffect(() => {
        if (!currentRequests || currentRequests.length === 0) return;

        const missingIds = currentRequests
            .filter((r) => r.user_type !== 'employee' && (r.effective_expiry_date === null || r.effective_expiry_date === undefined))
            .map((r) => r.id || r._id)
            .filter((id) => id && !expiryMap[id] && !pendingExpiriesRef.current.has(String(id)));

        if (missingIds.length === 0) return;

        missingIds.forEach((id) => pendingExpiriesRef.current.add(String(id)));

        apiFetch(`${API_BASE}/transport-requests/resolve-expiries`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ requestIds: missingIds }),
        })
            .then((res) => res.json())
            .then((data) => {
                if (data && data.expiries) {
                    setExpiryMap((prev) => ({ ...prev, ...data.expiries }));
                }
            })
            .catch((err) => {
                console.error('Error resolving visible expiries:', err);
            });
    }, [currentRequests, expiryMap]);

    // Progressive background resolution of all remaining missing expiries in batches
    useEffect(() => {
        if (!requests || requests.length === 0) return;

        const missingIds = requests
            .filter((r) => r.user_type !== 'employee' && (r.effective_expiry_date === null || r.effective_expiry_date === undefined))
            .map((r) => r.id || r._id)
            .filter((id) => id && !expiryMap[id] && !pendingExpiriesRef.current.has(String(id)));

        if (missingIds.length === 0) return;

        const batch = missingIds.slice(0, 50);
        batch.forEach((id) => pendingExpiriesRef.current.add(String(id)));

        apiFetch(`${API_BASE}/transport-requests/resolve-expiries`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ requestIds: batch }),
        })
            .then((res) => res.json())
            .then((data) => {
                if (data && data.expiries) {
                    setExpiryMap((prev) => ({ ...prev, ...data.expiries }));
                }
            })
            .catch((err) => {
                console.error('Error resolving background expiries batch:', err);
            });
    }, [requests, expiryMap]);

    const openApproveModal = async (requestId) => {
        setApproveModal({ open: true, requestId, data: null, selectedBusId: '', loading: true, error: null });
        try {
            const response = await apiFetch(`${API_BASE}/transport-requests/${requestId}/semester-options`);
            const data = await response.json().catch(() => ({}));
            if (response.ok) {
                let defaultBusId = '';
                if (data.busesOnRoute && data.busesOnRoute.length === 1) {
                    defaultBusId = data.busesOnRoute[0].busNumber;
                }
                setApproveModal((m) => ({
                    ...m,
                    data,
                    selectedBusId: defaultBusId,
                    loading: false,
                    error: null,
                }));
            } else {
                setApproveModal((m) => ({ ...m, loading: false, error: data.message || 'Failed to load semester options' }));
            }
        } catch (err) {
            setApproveModal((m) => ({ ...m, loading: false, error: 'Could not load semester options' }));
        }
    };

    const closeApproveModal = () => {
        setApproveModal({ open: false, requestId: null, data: null, selectedBusId: '', loading: true, error: null });
    };

    const handleConfirmApprove = async () => {
        const id = approveModal.requestId;
        if (!id) return;

        if (approveModal.data?.busesOnRoute?.length > 0 && !approveModal.selectedBusId) {
            setApproveModal(m => ({ ...m, error: 'Please select a bus to assign the passenger to.' }));
            return;
        }

        setActionLoading(id);
        setMessage({ text: '', type: '' });
        try {
            const payload = { bus_id: approveModal.selectedBusId || null };
            const response = await apiFetch(`${API_BASE}/transport-requests/${id}/approve`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            const data = await response.json().catch(() => ({}));
            if (response.ok) {
                setMessage({
                    text: data.application_number
                        ? `Approved. Application No: ${data.application_number}`
                        : (data.message || 'Request approved. Transport fee created in Fee Management.'),
                    type: 'success',
                });
                closeApproveModal();
                fetchRequests();
            } else {
                setMessage({ text: data.message || 'Failed to approve', type: 'error' });
            }
        } catch (err) {
            setMessage({ text: 'Something went wrong. Please try again.', type: 'error' });
        } finally {
            setActionLoading(null);
        }
    };

    const handleApprove = (id) => {
        closeDetailModal();
        openApproveModal(id);
    };

    const handleReject = async (id) => {
        setActionLoading(id);
        setMessage({ text: '', type: '' });
        try {
            const response = await apiFetch(`${API_BASE}/transport-requests/${id}/reject`, {
                method: 'PATCH',
            });
            const data = await response.json().catch(() => ({}));
            if (response.ok) {
                setMessage({ text: data.message || 'Request rejected.', type: 'success' });
                closeDetailModal();
                fetchRequests();
            } else {
                setMessage({ text: data.message || 'Failed to reject', type: 'error' });
            }
        } catch (err) {
            setMessage({ text: 'Something went wrong. Please try again.', type: 'error' });
        } finally {
            setActionLoading(null);
        }
    };

    const handleCancelRequest = async (id) => {
        const reason = cancelReason.trim();
        if (!reason) {
            setMessage({ text: 'Please enter a cancellation reason.', type: 'error' });
            return;
        }

        setActionLoading(id);
        setMessage({ text: '', type: '' });
        try {
            const response = await apiFetch(`${API_BASE}/transport-requests/${id}/cancel`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reason }),
            });
            const data = await response.json().catch(() => ({}));
            if (response.ok) {
                setMessage({ text: data.message || 'Transport request cancelled.', type: 'success' });
                setCancelModalOpen(false);
                setCancelReason('');
                closeDetailModal();
                fetchRequests();
            } else {
                setMessage({ text: data.message || 'Failed to cancel request', type: 'error' });
            }
        } catch (err) {
            setMessage({ text: 'Something went wrong. Please try again.', type: 'error' });
        } finally {
            setActionLoading(null);
        }
    };

    const handleDelete = async (id, requestAcademicYear) => {
        const yearLabel = requestAcademicYear || academicYear || 'this academic year';
        if (!window.confirm(`Are you sure you want to delete this request for ${yearLabel}? If approved, only the transport fee for that academic year will be removed.`)) {
            return;
        }

        setActionLoading(id);
        setMessage({ text: '', type: '' });
        try {
            const response = await apiFetch(`${API_BASE}/transport-requests/${id}`, {
                method: 'DELETE',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    admin_name: 'Admin', // In a real app, this would come from auth state
                    admin_id: 1,
                    academicYear: requestAcademicYear || academicYear || undefined,
                })
            });
            const data = await response.json().catch(() => ({}));
            if (response.ok) {
                setMessage({ text: data.message || 'Request deleted successfully.', type: 'success' });
                closeDetailModal();
                fetchRequests();
            } else {
                setMessage({ text: data.message || 'Failed to delete request', type: 'error' });
            }
        } catch (err) {
            setMessage({ text: 'Something went wrong. Please try again.', type: 'error' });
        } finally {
            setActionLoading(null);
        }
    };

    const isPending = (req) => (req.status || '').toLowerCase() === 'pending';

    return (
        <Layout>
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-4 gap-3">
                <div className="hidden md:block">
                    <h2 className="text-xl font-bold text-slate-800 tracking-tight">Transport Requests</h2>
                    <p className="text-slate-500 text-xs mt-0.5">View, approve, or reject student transport requests. Approval creates the transport fee (TRN01) in Fee Management.</p>
                </div>
                <div className="grid grid-cols-3 gap-1.5 w-full sm:w-auto sm:flex sm:items-center sm:gap-3">
                    <button
                        type="button"
                        onClick={openReportModal}
                        disabled={downloadingReport || loading || (selectedRequestIds.length === 0 && filteredRequestsByType.length === 0)}
                        className="flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg bg-emerald-600 text-white font-bold sm:font-semibold text-[11px] sm:text-xs hover:bg-emerald-700 shadow-xs transition-all active:scale-95 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed text-center min-w-0"
                    >
                        <FileText size={13} className="shrink-0" />
                        <span className="truncate">{downloadingReport ? 'Preparing...' : 'Report'}</span>
                    </button>
                    <button
                        type="button"
                        onClick={openIdCardModal}
                        className="flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg bg-[var(--primary)] text-white font-bold sm:font-semibold text-[11px] sm:text-xs hover:bg-[var(--primary-hover)] shadow-xs transition-all active:scale-95 cursor-pointer text-center min-w-0"
                    >
                        <Printer size={13} className="shrink-0" />
                        <span className="truncate">Print Cards</span>
                    </button>
                    <button
                        type="button"
                        onClick={openCourseExpiryModal}
                        className="flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl sm:rounded-lg bg-purple-600 text-white font-bold sm:font-semibold text-[11px] sm:text-xs hover:bg-purple-700 shadow-xs transition-all active:scale-95 cursor-pointer text-center min-w-0"
                    >
                        <Calendar size={13} className="shrink-0" />
                        <span className="truncate">Expiry Settings</span>
                    </button>
                </div>
            </div>

            {/* Main Tabs Navigation: List View vs Report Abstraction */}
            <div className="flex items-center gap-1.5 mb-4 bg-slate-100 p-1 rounded-xl w-fit border border-slate-200 shadow-2xs">
                <button
                    type="button"
                    onClick={() => setActiveMainTab('list')}
                    className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${activeMainTab === 'list'
                            ? 'bg-[var(--primary)] text-white shadow-xs'
                            : 'text-slate-600 hover:bg-white hover:text-slate-900'
                        }`}
                >
                    <List size={14} />
                    <span>List View</span>
                </button>
                <button
                    type="button"
                    onClick={() => setActiveMainTab('abstract')}
                    className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${activeMainTab === 'abstract'
                            ? 'bg-[var(--primary)] text-white shadow-xs'
                            : 'text-slate-600 hover:bg-white hover:text-slate-900'
                        }`}
                >
                    <BarChart2 size={14} />
                    <span>Abstract</span>
                </button>
            </div>

            {activeMainTab === 'abstract' ? (
                loading ? (
                    <AbstractSkeleton />
                ) : (
                /* Report Abstraction View */
                <div className="space-y-4 mb-6">
                    {/* Full-width College & Branch Abstraction Table with Accordion Dropdown */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
                        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <GraduationCap size={18} className="text-blue-900" />
                                <div>
                                    <h4 className="text-sm font-extrabold text-slate-800 uppercase tracking-wider">College & Branch Abstraction</h4>
                                    <p className="text-[11px] text-slate-500">Click any college row to dropdown and view detailed course / branch breakdown</p>
                                </div>
                            </div>
                            <span className="text-xs font-bold bg-blue-50 text-blue-900 border border-blue-200 px-3 py-1 rounded-full">
                                {abstractionData.collegeSummary.length} Colleges
                            </span>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                                <thead>
                                    <tr className="bg-slate-100/90 text-[10.5px] text-slate-600 uppercase font-bold tracking-wider border-b border-slate-200">
                                        <th className="p-3">College / Institution</th>
                                        <th className="p-3 text-center">Total Applications</th>
                                        <th className="p-3 text-center text-blue-700">1st Yr</th>
                                        <th className="p-3 text-center text-blue-700">2nd Yr</th>
                                        <th className="p-3 text-center text-blue-700">3rd Yr</th>
                                        <th className="p-3 text-center text-blue-700">4th Yr</th>
                                        <th className="p-3 text-center text-emerald-700">Approved Active</th>
                                        <th className="p-3 text-center text-orange-700">Cancelled</th>
                                        <th className="p-3 text-center text-rose-700">Expired</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 font-semibold">
                                    {abstractionData.collegeSummary.map((c) => {
                                        const isExpanded = expandedCollege === c.collegeName;
                                        return (
                                            <React.Fragment key={c.collegeName}>
                                                <tr
                                                    onClick={() => setExpandedCollege(prev => prev === c.collegeName ? null : c.collegeName)}
                                                    className={`hover:bg-blue-50/60 transition-colors cursor-pointer border-b border-slate-100 ${
                                                        isExpanded ? 'bg-blue-50/50' : ''
                                                    }`}
                                                >
                                                    <td className="p-3">
                                                        <div className="flex items-center gap-2">
                                                            <div className={`p-1 rounded-md transition-transform ${isExpanded ? 'bg-blue-100 text-blue-900 rotate-90' : 'bg-slate-100 text-slate-500'}`}>
                                                                <ChevronRight size={14} />
                                                            </div>
                                                            <span className="font-bold text-slate-900 text-xs sm:text-sm">{c.collegeName}</span>
                                                            <span className="text-[10px] font-extrabold bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded border border-slate-200">
                                                                {c.courses.length} {c.courses.length === 1 ? 'Course' : 'Courses'}
                                                            </span>
                                                        </div>
                                                    </td>
                                                    <td className="p-3 text-center font-bold text-slate-800 text-xs sm:text-sm">{c.total}</td>
                                                    <td className="p-3 text-center text-blue-700 font-bold text-xs">{c.y1}</td>
                                                    <td className="p-3 text-center text-blue-700 font-bold text-xs">{c.y2}</td>
                                                    <td className="p-3 text-center text-blue-700 font-bold text-xs">{c.y3}</td>
                                                    <td className="p-3 text-center text-blue-700 font-bold text-xs">{c.y4}</td>
                                                    <td className="p-3 text-center text-emerald-700 font-extrabold text-xs sm:text-sm">{c.approved}</td>
                                                    <td className="p-3 text-center text-orange-700 font-extrabold text-xs sm:text-sm">{c.cancelled}</td>
                                                    <td className="p-3 text-center text-rose-700 font-extrabold text-xs sm:text-sm">{c.expired}</td>
                                                </tr>

                                                {/* Dropdown Course Breakdown Table Row */}
                                                {isExpanded && (
                                                    <tr className="bg-slate-50/90">
                                                        <td colSpan={9} className="p-3 sm:p-4 border-b border-slate-200">
                                                            <div className="bg-white rounded-lg border border-slate-200 shadow-2xs overflow-hidden">
                                                                <table className="w-full text-left text-xs border-collapse">
                                                                    <thead>
                                                                        <tr className="bg-slate-100/90 text-[10px] uppercase text-slate-700 font-bold border-b border-slate-200">
                                                                            <th className="p-2 pl-4">Course / Branch Name</th>
                                                                            <th className="p-2 text-center">Applications</th>
                                                                            <th className="p-2 text-center text-blue-900">1st Year</th>
                                                                            <th className="p-2 text-center text-blue-900">2nd Year</th>
                                                                            <th className="p-2 text-center text-blue-900">3rd Year</th>
                                                                            <th className="p-2 text-center text-blue-900">4th Year</th>
                                                                            <th className="p-2 text-center text-emerald-700">Approved</th>
                                                                            <th className="p-2 text-center text-orange-700">Cancelled</th>
                                                                            <th className="p-2 text-center text-rose-700">Expired</th>
                                                                        </tr>
                                                                    </thead>
                                                                    <tbody className="divide-y divide-slate-100 text-xs font-semibold">
                                                                        {c.courses.map((crs) => (
                                                                            <tr key={crs.courseName} className="hover:bg-blue-50/30 transition-colors">
                                                                                <td className="p-2 pl-4 font-bold text-slate-800 flex items-center gap-1.5">
                                                                                    <span className="text-slate-400 font-bold text-sm">↳</span>
                                                                                    {crs.courseName}
                                                                                </td>
                                                                                <td className="p-2 text-center font-bold text-slate-700">{crs.total}</td>
                                                                                <td className="p-2 text-center text-blue-800 font-medium">{crs.y1}</td>
                                                                                <td className="p-2 text-center text-blue-800 font-medium">{crs.y2}</td>
                                                                                <td className="p-2 text-center text-blue-800 font-medium">{crs.y3}</td>
                                                                                <td className="p-2 text-center text-blue-800 font-medium">{crs.y4}</td>
                                                                                <td className="p-2 text-center text-emerald-700 font-bold">{crs.approved}</td>
                                                                                <td className="p-2 text-center text-orange-700 font-bold">{crs.cancelled}</td>
                                                                                <td className="p-2 text-center text-rose-700 font-bold">{crs.expired}</td>
                                                                            </tr>
                                                                        ))}
                                                                    </tbody>
                                                                </table>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                )}
                                            </React.Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
                )
            ) : (
                <>
                    {/* Stats Cards */}
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-4">
                        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm flex items-center justify-between gap-3">
                            <div>
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Total Requests</p>
                                <p className="text-sm font-black text-slate-800 leading-tight mt-0.5">{stats.total}</p>
                                <p className="text-[8px] font-semibold text-slate-400 mt-0.5">({stats.students} Stud, {stats.employees} Emp)</p>
                            </div>
                            <div className="w-8 h-8 rounded-lg bg-[var(--primary)] text-white flex items-center justify-center shadow-sm shrink-0">
                                <FileText size={16} />
                            </div>
                        </div>
                        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm flex items-center justify-between gap-3">
                            <div>
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Active Approved</p>
                                <p className="text-sm font-black text-slate-800 leading-tight mt-0.5">{stats.approved}</p>
                            </div>
                            <div className="w-8 h-8 rounded-lg bg-emerald-500 text-white flex items-center justify-center shadow-sm shrink-0">
                                <CheckCircle2 size={16} />
                            </div>
                        </div>
                        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm flex items-center justify-between gap-3">
                            <div>
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Expired Passes</p>
                                <p className="text-sm font-black text-slate-800 leading-tight mt-0.5">{stats.expired}</p>
                            </div>
                            <div className="w-8 h-8 rounded-lg bg-rose-500 text-white flex items-center justify-center shadow-sm shrink-0">
                                <Ban size={16} />
                            </div>
                        </div>
                        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm flex items-center justify-between gap-3">
                            <div>
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Pending</p>
                                <p className="text-sm font-black text-slate-800 leading-tight mt-0.5">{stats.pending}</p>
                            </div>
                            <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shadow-sm shrink-0">
                                <Clock size={16} />
                            </div>
                        </div>
                        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm flex items-center justify-between gap-3">
                            <div>
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Rejected</p>
                                <p className="text-sm font-black text-slate-800 leading-tight mt-0.5">{stats.rejected}</p>
                            </div>
                            <div className="w-8 h-8 rounded-lg bg-red-600 text-white flex items-center justify-center shadow-sm shrink-0">
                                <XCircle size={16} />
                            </div>
                        </div>
                        <div className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm flex items-center justify-between gap-3">
                            <div>
                                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Cancelled</p>
                                <p className="text-sm font-black text-slate-800 leading-tight mt-0.5">{stats.cancelled}</p>
                            </div>
                            <div className="w-8 h-8 rounded-lg bg-orange-500 text-white flex items-center justify-center shadow-sm shrink-0">
                                <Trash2 size={16} />
                            </div>
                        </div>
                    </div>

                    {message.text && (
                        <div className={`mb-6 p-4 rounded-xl border ${message.type === 'success' ? 'bg-green-50 border-green-200 text-green-800' : 'bg-red-50 border-red-200 text-red-800'}`}>
                            {message.text}
                        </div>
                    )}

                    <div className="flex w-full flex-wrap items-center gap-2 mb-4 bg-white p-3 rounded-xl shadow-sm border border-slate-200">
                        <div className="flex-1 min-w-[145px]">
                            <select
                                value={academicYear}
                                onChange={(e) => setAcademicYear(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500/20 transition-all font-bold text-slate-700 bg-transparent cursor-pointer"
                            >
                                <option value="">All Academic Years</option>
                                {academicYearOptions.map((year) => (
                                    <option key={year} value={year}>{year}</option>
                                ))}
                            </select>
                        </div>

                        <div className="flex-[2] min-w-[200px] relative">
                            <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
                            <input
                                type="text"
                                placeholder="Search App No, Name, Pin, Adm No, Course, Route..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full pl-8.5 pr-2 py-1.5 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-blue-500/20 transition-all text-xs text-slate-800 placeholder-slate-400 font-medium"
                            />
                        </div>

                        <div className="flex-1 min-w-[120px]">
                            <select
                                value={routeFilter}
                                onChange={(e) => setRouteFilter(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500/20 transition-all text-ellipsis text-slate-700 font-bold bg-transparent cursor-pointer"
                            >
                                <option value="">All Routes</option>
                                {routes.map((r) => (
                                    <option key={r._id} value={r.routeId}>{r.routeName} ({r.routeId})</option>
                                ))}
                            </select>
                        </div>

                        <div className="flex-1 min-w-[120px]">
                            <select
                                value={collegeFilter}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    setCollegeFilter(val);
                                    setCourseFilter('');
                                    setBranchFilter('');
                                    fetchCourses(val);
                                    fetchBranches('', val);
                                }}
                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500/20 transition-all text-ellipsis text-slate-700 font-bold bg-transparent cursor-pointer"
                            >
                                <option value="">All Colleges</option>
                                {colleges.map((c) => (
                                    <option key={c.id} value={c.name}>{c.name}</option>
                                ))}
                            </select>
                        </div>

                        <div className="flex-1 min-w-[120px]">
                            <select
                                value={courseFilter}
                                onChange={(e) => {
                                    const val = e.target.value;
                                    setCourseFilter(val);
                                    setBranchFilter('');
                                    fetchBranches(val, collegeFilter);
                                }}
                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500/20 transition-all text-ellipsis text-slate-700 font-bold bg-transparent cursor-pointer"
                            >
                                <option value="">All Courses</option>
                                {uniqueCourseNames.map((name) => (
                                    <option key={name} value={name}>{name}</option>
                                ))}
                            </select>
                        </div>

                        <div className="flex-1 min-w-[120px]">
                            <select
                                value={branchFilter}
                                onChange={(e) => setBranchFilter(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500/20 transition-all text-ellipsis text-slate-700 font-bold bg-transparent cursor-pointer"
                            >
                                <option value="">All Branches</option>
                                {uniqueBranchNames.map((name) => (
                                    <option key={name} value={name}>{name}</option>
                                ))}
                            </select>
                        </div>

                        <div className="flex-1 min-w-[100px]">
                            <select
                                value={yearFilter}
                                onChange={(e) => setYearFilter(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500/20 transition-all text-ellipsis text-slate-700 font-bold bg-transparent cursor-pointer"
                            >
                                <option value="">All Years</option>
                                {yearOptions.map((y) => (
                                    <option key={y} value={String(y)}>{formatYearLabel(y)}</option>
                                ))}
                            </select>
                        </div>

                        <div className="flex-1 min-w-[120px]">
                            <select
                                value={statusFilter}
                                onChange={(e) => setStatusFilter(e.target.value)}
                                className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs outline-none focus:ring-2 focus:ring-blue-500/20 transition-all text-ellipsis text-slate-700 font-bold bg-transparent cursor-pointer"
                            >
                                <option value="">All Status</option>
                                <option value="pending">Pending</option>
                                <option value="approved">Approved (all)</option>
                                <option value="active">Active (not expired)</option>
                                <option value="expired">Expired</option>
                                <option value="rejected">Rejected</option>
                                <option value="cancelled">Cancelled</option>
                            </select>
                        </div>

                        {(routeFilter || collegeFilter || courseFilter || branchFilter || yearFilter || statusFilter || searchQuery) && (
                            <div className="flex-shrink-0">
                                <button
                                    onClick={() => {
                                        setRouteFilter('');
                                        setCollegeFilter('');
                                        setCourseFilter('');
                                        setBranchFilter('');
                                        setYearFilter('');
                                        setStatusFilter('');
                                        setSearchQuery('');
                                        fetchCourses('');
                                        fetchBranches('', '');
                                    }}
                                    className="text-xs text-red-650 hover:text-red-750 font-bold px-3 py-1.5 border border-red-100 bg-red-50 rounded-lg transition-all cursor-pointer"
                                >
                                    Reset
                                </button>
                            </div>
                        )}
                    </div>
                    {loading ? (
                        <TransportRequestsSkeleton />
                    ) : requests.length === 0 ? (
                        <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6 text-center text-slate-400 font-semibold text-xs">
                            No transport requests found{academicYear ? ` for academic year ${academicYear}` : ''}.
                        </div>
                    ) : (
                        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                            {/* Pagination & Filter Controls */}
                            <div className="p-3 border-b border-slate-200 bg-slate-50/80 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                                <div className="flex items-center justify-between gap-3 w-full md:w-auto">
                                    {/* User Type Tabs */}
                                    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 shadow-xs">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setUserTypeFilter('student');
                                                setCurrentPage(1);
                                            }}
                                            className={`px-3 py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wide transition-colors cursor-pointer ${userTypeFilter === 'student'
                                                ? 'bg-[var(--primary)] text-white shadow-xs'
                                                : 'text-slate-500 hover:bg-slate-50'
                                                }`}
                                        >
                                            Students
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setUserTypeFilter('employee');
                                                setCurrentPage(1);
                                            }}
                                            className={`px-3 py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wide transition-colors cursor-pointer ${userTypeFilter === 'employee'
                                                ? 'bg-[var(--primary)] text-white shadow-xs'
                                                : 'text-slate-500 hover:bg-slate-50'
                                                }`}
                                        >
                                            Employees
                                        </button>
                                    </div>

                                    {/* Rows per page */}
                                    <div className="flex items-center gap-1.5 text-xs text-slate-600 font-medium shrink-0">
                                        <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider hidden sm:inline">Rows:</span>
                                        <select
                                            value={rowsPerPage}
                                            onChange={(e) => {
                                                setRowsPerPage(Number(e.target.value));
                                                setCurrentPage(1);
                                            }}
                                            className="rounded-lg border border-slate-200 px-2 py-1 text-xs font-bold outline-none focus:ring-2 focus:ring-blue-500 bg-white shadow-xs text-slate-700 cursor-pointer"
                                        >
                                            <option value={10}>10</option>
                                            <option value={20}>20</option>
                                            <option value={50}>50</option>
                                            <option value={100}>100</option>
                                        </select>
                                    </div>
                                </div>

                        {/* Entry Count & Page Nav */}
                        <div className="flex items-center justify-between gap-3 w-full md:w-auto text-xs text-slate-600">
                            <span className="text-[11px] font-medium text-slate-500">
                                Showing <span className="font-bold text-slate-800">{indexOfFirstRow + 1}–{Math.min(indexOfLastRow, requests.length)}</span> of <span className="font-bold text-slate-800">{requests.length}</span>
                            </span>
                            <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-xl shadow-xs p-1">
                                <button
                                    onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                                    disabled={currentPage === 1}
                                    className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                    title="Previous Page"
                                >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
                                </button>
                                <span className="px-2 font-bold text-slate-700 text-[11px]">Page {currentPage} of {totalPages || 1}</span>
                                <button
                                    onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                                    disabled={currentPage === totalPages || totalPages === 0}
                                    className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
                                    title="Next Page"
                                >
                                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" /></svg>
                                </button>
                            </div>
                        </div>
                    </div>
                    {/* Mobile View Card List (< 768px) */}
                    <div className="block md:hidden divide-y divide-slate-100">
                        {currentRequests.map((req) => (
                            <div
                                key={req.id}
                                onClick={() => openDetailModal(req)}
                                className="p-4 space-y-2.5 hover:bg-slate-50/60 transition-colors cursor-pointer"
                            >
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0" onClick={(e) => e.stopPropagation()}>
                                        {(req.status || '').toLowerCase() === 'approved' ? (
                                            <input
                                                type="checkbox"
                                                checked={selectedRequestIds.includes(req.id)}
                                                onChange={(e) => toggleSelectRequest(req, e)}
                                                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                            />
                                        ) : (
                                            <input
                                                type="checkbox"
                                                disabled
                                                className="opacity-20 cursor-not-allowed"
                                            />
                                        )}
                                        <span className="font-bold text-indigo-700 font-mono text-xs bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-100 shrink-0">
                                            {req.application_number || '—'}
                                        </span>
                                    </div>

                                            <div className="shrink-0 text-right">
                                                {isExpiredPass(req) ? (
                                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border border-red-200 bg-red-50 text-red-700">
                                                        Expired
                                                    </span>
                                                ) : (
                                                    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${(req.status || '').toLowerCase() === 'approved' ? 'bg-green-50 border-green-200 text-green-700' :
                                                        (req.status || '').toLowerCase() === 'pending' ? 'bg-amber-50 border-amber-200 text-amber-700' :
                                                            (req.status || '').toLowerCase() === 'cancelled' ? 'bg-orange-50 border-orange-200 text-orange-750' :
                                                                'bg-slate-50 border-slate-200 text-slate-600'
                                                        }`}>
                                                        {statusDisplay(req.status)}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex justify-between items-start gap-2">
                                            <div className="min-w-0 flex-1">
                                                <p className="font-bold text-slate-900 text-sm truncate">{req.student_name || req.employee_name}</p>
                                                <p className="text-xs text-blue-600 font-semibold mt-0.5">
                                                    Adm/Emp: {req.admission_number || req.emp_no}
                                                    {req.pin_no && req.user_type !== 'employee' ? ` • Pin: ${req.pin_no}` : ''}
                                                </p>
                                            </div>
                                            {req.new_id_card_needed && (
                                                <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[8px] font-black uppercase tracking-wide bg-amber-100 text-amber-800 border border-amber-200">
                                                    New Card
                                                </span>
                                            )}
                                        </div>

                                        <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 flex items-center justify-between text-xs">
                                            <div>
                                                <p className="text-[9px] font-bold uppercase text-slate-400">Academic Info</p>
                                                {req.user_type === 'employee' ? (
                                                    <p className="font-bold text-slate-700">Employee</p>
                                                ) : (
                                                    <p className="font-bold text-slate-800">{req.course || '—'} (Y{req.year_of_study || '—'})</p>
                                                )}
                                            </div>

                                            <div className="text-right">
                                                <p className="text-[9px] font-bold uppercase text-slate-400">Fare</p>
                                                <FareDisplay request={req} />
                                            </div>
                                        </div>

                                {req.effective_expiry_date && req.user_type !== 'employee' && (
                                    <p className="text-[10px] text-slate-400 font-semibold">
                                        Effective Expiry: {formatDate(req.effective_expiry_date)}
                                    </p>
                                )}
                            </div>
                        ))}
                    </div>

                    {/* Desktop View Table */}
                    <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left border-collapse min-w-[700px]">
                            <thead>
                                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 font-bold tracking-wider select-none">
                                    <th className="px-3 py-2 w-8">
                                        <input
                                            type="checkbox"
                                            checked={
                                                requests.length > 0 &&
                                                requests
                                                    .filter(r => (r.status || '').toLowerCase() === 'approved')
                                                    .every(r => selectedRequestIds.includes(r.id))
                                                && requests.some(r => (r.status || '').toLowerCase() === 'approved')
                                            }
                                            onChange={handleSelectAll}
                                            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                        />
                                    </th>
                                    <th onClick={() => handleSort('pin_no')} className="px-3 py-2 cursor-pointer hover:bg-slate-100 transition-colors" title="Click to sort by Pin Number">
                                        <div className="flex items-center gap-1">
                                            <span>Pin Number</span>
                                            <span className="text-[10px] text-slate-400">{sortField === 'pin_no' ? (sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span>
                                        </div>
                                    </th>
                                    <th onClick={() => handleSort('admission_number')} className="px-3 py-2 cursor-pointer hover:bg-slate-100 transition-colors" title="Click to sort by Adm / Emp Number">
                                        <div className="flex items-center gap-1">
                                            <span>Adm Number</span>
                                            <span className="text-[10px] text-slate-400">{sortField === 'admission_number' ? (sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span>
                                        </div>
                                    </th>
                                    <th onClick={() => handleSort('application_number')} className="px-3 py-2 cursor-pointer hover:bg-slate-100/90 transition-colors bg-blue-50/60 text-indigo-900 font-black border-x border-slate-200/60" title="Click to sort by Application Number">
                                        <div className="flex items-center gap-1">
                                            <span>App No.</span>
                                            <span className="text-xs font-bold text-indigo-600">{sortField === 'application_number' ? (sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span>
                                        </div>
                                    </th>
                                    <th onClick={() => handleSort('name')} className="px-3 py-2 cursor-pointer hover:bg-slate-100 transition-colors" title="Click to sort by Name">
                                        <div className="flex items-center gap-1">
                                            <span>Name</span>
                                            <span className="text-[10px] text-slate-400">{sortField === 'name' ? (sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span>
                                        </div>
                                    </th>
                                    <th className="px-3 py-2">Academic Info</th>
                                    <th onClick={() => handleSort('year_of_study')} className="px-3 py-2 cursor-pointer hover:bg-slate-100 transition-colors" title="Click to sort by Year">
                                        <div className="flex items-center gap-1">
                                            <span>Year</span>
                                            <span className="text-[10px] text-slate-400">{sortField === 'year_of_study' ? (sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span>
                                        </div>
                                    </th>
                                    <th onClick={() => handleSort('fare')} className="px-3 py-2 cursor-pointer hover:bg-slate-100 transition-colors" title="Click to sort by Fare">
                                        <div className="flex items-center gap-1">
                                            <span>Fare</span>
                                            <span className="text-[10px] text-slate-400">{sortField === 'fare' ? (sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span>
                                        </div>
                                    </th>
                                    <th onClick={() => handleSort('status')} className="px-3 py-2 cursor-pointer hover:bg-slate-100 transition-colors" title="Click to sort by Status">
                                        <div className="flex items-center gap-1">
                                            <span>Status</span>
                                            <span className="text-[10px] text-slate-400">{sortField === 'status' ? (sortOrder === 'asc' ? '▲' : '▼') : '↕'}</span>
                                        </div>
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100 text-xs text-slate-700">
                                {currentRequests.map((req) => (
                                    <tr
                                        key={req.id}
                                        onClick={() => openDetailModal(req)}
                                        className="hover:bg-slate-50/60 transition-colors border-b border-slate-100/60 cursor-pointer text-xs"
                                    >
                                        <td className="px-3 py-2 w-8" onClick={(e) => e.stopPropagation()}>
                                            {(req.status || '').toLowerCase() === 'approved' ? (
                                                <input
                                                    type="checkbox"
                                                    checked={selectedRequestIds.includes(req.id)}
                                                    onChange={(e) => toggleSelectRequest(req, e)}
                                                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                                                />
                                            ) : (
                                                <input
                                                    type="checkbox"
                                                    disabled
                                                    className="opacity-20 cursor-not-allowed"
                                                />
                                            )}
                                        </td>
                                        <td className="px-3 py-2 font-semibold text-slate-700 text-xs">
                                            {req.user_type === 'employee' ? '—' : (req.pin_no || '—')}
                                        </td>
                                        <td className="px-3 py-2 font-semibold text-blue-600">{req.admission_number || req.emp_no}</td>
                                        <td className="px-3 py-2 font-bold text-indigo-700">{req.application_number || '—'}</td>
                                        <td className="px-3 py-2 font-semibold text-slate-900">
                                            <div className="flex flex-col gap-0.5">
                                                <span>{req.student_name || req.employee_name}</span>
                                                {req.new_id_card_needed && (
                                                    <span className="w-fit inline-flex items-center gap-0.5 px-1 py-0.5 rounded text-[8px] font-black uppercase tracking-wide bg-amber-100 text-amber-800 border border-amber-200 animate-pulse">
                                                        New Card Needed
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="px-3 py-2">
                                            {req.user_type === 'employee' ? (
                                                <span className="text-[10px] bg-slate-50 border border-slate-200 px-1.5 py-0.5 rounded text-slate-500 font-bold">Employee</span>
                                            ) : (
                                                <div className="flex flex-col gap-0.5">
                                                    <span className="text-[11px] font-bold uppercase text-slate-800 tracking-wide">{req.course || '—'}</span>
                                                    <div className="flex items-center gap-1 text-[9px] text-slate-400 font-bold uppercase tracking-wider">
                                                        <span className="bg-blue-50 text-blue-700 px-1 py-0.5 rounded font-black border border-blue-200/50">
                                                            Y{req.year_of_study || '—'}
                                                        </span>
                                                        <span>•</span>
                                                        <span className="font-semibold text-slate-500">{req.academic_year || '—'}</span>
                                                    </div>
                                                </div>
                                            )}
                                        </td>
                                        <td className="px-3 py-2 font-semibold text-slate-700 whitespace-nowrap">
                                            {req.user_type === 'employee' ? '—' : (req.year_of_study ? formatYearLabel(req.year_of_study) : '—')}
                                        </td>
                                        <td className="px-3 py-2 font-semibold text-slate-950">
                                            <FareDisplay request={req} />
                                        </td>
                                        <td className="px-3 py-2">
                                            {isExpiredPass(req) ? (
                                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border border-red-200 bg-red-50 text-red-700">
                                                    Expired
                                                </span>
                                            ) : (
                                                <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold border ${(req.status || '').toLowerCase() === 'approved' ? 'bg-green-50 border-green-200 text-green-700' :
                                                    (req.status || '').toLowerCase() === 'pending' ? 'bg-amber-50 border-amber-200 text-amber-700' :
                                                    (req.status || '').toLowerCase() === 'cancelled' ? 'bg-orange-50 border-orange-200 text-orange-750' :
                                                        'bg-slate-50 border-slate-200 text-slate-600'
                                                    }`}>
                                                    {statusDisplay(req.status)}
                                                </span>
                                            )}
                                            {req.effective_expiry_date && req.user_type !== 'employee' && (
                                                <p className="text-[9px] text-slate-400 font-semibold mt-1">
                                                    Until {formatDate(req.effective_expiry_date)}
                                                    {req.course_expiry_date ? ` (course Y${req.year_of_study || '?'})` : ''}
                                                </p>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                    
                    <TransportAdmitCard ref={admitCardRef} passenger={selectedPassPassenger} />
                </div>
            )}
            </>
            )}

            <Modal
                isOpen={detailModal.open}
                onClose={closeDetailModal}
                title="Passenger Request"
                maxWidth="max-w-5xl"
            >
                {detailModal.loading && (
                    <div className="flex items-center gap-2 text-sm text-slate-500 py-2 px-1">
                        <svg className="animate-spin h-4 w-4 text-blue-500" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" /><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" /></svg>
                        Refreshing details…
                    </div>
                )}
                {detailModal.request && (() => {
                    const req = detailModal.request;
                    const name = req.student_name || req.employee_name || '—';
                    const idNo = req.admission_number || req.emp_no || '—';
                    const isEmployee = req.user_type === 'employee';
                    const fareSummary = getFareSummary(req);
                    const statusKey = (req.status || '').toLowerCase();
                    const statusStyles = isExpiredPass(req)
                        ? 'bg-red-50 text-red-700 ring-red-100'
                        : statusKey === 'approved'
                            ? 'bg-emerald-50 text-emerald-700 ring-emerald-100'
                            : statusKey === 'pending'
                                ? 'bg-amber-50 text-amber-700 ring-amber-100'
                                : statusKey === 'cancelled'
                                    ? 'bg-orange-50 text-orange-700 ring-orange-100'
                                    : 'bg-slate-100 text-slate-600 ring-slate-200';

                    const DetailItem = ({ icon: Icon, label, value }) => (
                        <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-slate-50/80 border border-slate-100 min-w-0">
                            <div className="p-1.5 rounded-md bg-white text-slate-500 shrink-0 border border-slate-100">
                                <Icon size={14} />
                            </div>
                            <div className="min-w-0">
                                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400 leading-none">{label}</p>
                                <p className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5 truncate" title={value}>{value}</p>
                            </div>
                        </div>
                    );

                    const photoSrc = normalizeStudentPhoto(req.student_photo);

                    return (
                        <div className="space-y-4 sm:space-y-5">
                            {/* ── TOP: Photo + Student Details ───────────────────────── */}
                            <div className="relative overflow-hidden rounded-2xl bg-white border border-slate-200 p-4 sm:p-5 shadow-xs">
                                {/* decorative background blob */}
                                <div className="pointer-events-none absolute -top-6 -right-6 w-36 h-36 rounded-full bg-blue-50" />

                                <div className="relative flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-5 text-center sm:text-left">
                                    {/* Photo */}
                                    <div className="shrink-0">
                                        <div className="w-24 h-32 sm:w-32 sm:h-40 rounded-2xl border-2 border-slate-200 overflow-hidden bg-slate-50 shadow-sm flex items-center justify-center">
                                            {photoSrc ? (
                                                <img
                                                    src={photoSrc}
                                                    alt={name}
                                                    className="w-full h-full object-cover object-top"
                                                />
                                            ) : (
                                                <div className="flex flex-col items-center gap-1.5">
                                                    <User size={32} className="text-slate-300" />
                                                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wide">No Photo</span>
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Details beside/below photo */}
                                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5 w-full">
                                        <div>
                                            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5 mb-2">
                                                <span className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold uppercase tracking-wide ring-1 ${isEmployee ? 'bg-purple-100 text-purple-700 ring-purple-200' : 'bg-blue-100 text-blue-700 ring-blue-200'}`}>
                                                    {req.user_type || 'student'}
                                                </span>
                                                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ring-1 ${statusStyles}`}>
                                                    {isExpiredPass(req) ? 'Expired' : statusDisplay(req.status)}
                                                </span>
                                                {req.new_id_card_needed && (
                                                    <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold uppercase tracking-wide bg-amber-150 text-amber-900 ring-1 ring-amber-250 animate-pulse">
                                                        New Card Needed
                                                    </span>
                                                )}
                                            </div>

                                            <div className="flex flex-col sm:flex-row sm:items-baseline justify-center sm:justify-start gap-1 sm:gap-3">
                                                <h4 className="text-lg sm:text-2xl font-black leading-tight uppercase tracking-wide text-slate-900 truncate">{name}</h4>
                                                <span className="text-xs sm:text-sm font-bold text-blue-600 shrink-0">{idNo}</span>
                                            </div>
                                        </div>

                                        {/* Key Info Chips */}
                                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-1">
                                            {!isEmployee && req.course && (
                                                <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5 min-w-0 text-left">
                                                    <p className="text-[8px] font-bold text-slate-400 uppercase tracking-wide leading-none">Course</p>
                                                    <p className="text-xs font-bold text-slate-800 mt-0.5 truncate">{req.course}{req.branch ? ` · ${req.branch}` : ''}</p>
                                                </div>
                                            )}
                                            {!isEmployee && req.year_of_study != null && (
                                                <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5 min-w-0 text-left">
                                                    <p className="text-[8px] font-bold text-slate-400 uppercase tracking-wide leading-none">Year</p>
                                                    <p className="text-xs font-bold text-slate-800 mt-0.5">Year {req.year_of_study}</p>
                                                </div>
                                            )}
                                            {req.academic_year && (
                                                <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5 min-w-0 text-left">
                                                    <p className="text-[8px] font-bold text-slate-400 uppercase tracking-wide leading-none">Academic Year</p>
                                                    <p className="text-xs font-bold text-slate-800 mt-0.5 truncate">{req.academic_year}</p>
                                                </div>
                                            )}
                                            {req.application_number && (
                                                <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5 min-w-0 text-left">
                                                    <p className="text-[8px] font-bold text-slate-400 uppercase tracking-wide leading-none">Application No.</p>
                                                    <p className="text-xs font-bold text-slate-800 mt-0.5 truncate">{req.application_number}</p>
                                                </div>
                                            )}
                                            <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5 min-w-0 text-left">
                                                <p className="text-[8px] font-bold text-slate-400 uppercase tracking-wide leading-none">Requested</p>
                                                <p className="text-xs font-bold text-slate-800 mt-0.5 truncate">{formatDate(req.request_date)}</p>
                                            </div>
                                            <div className="rounded-xl bg-slate-50 border border-slate-100 p-2.5 min-w-0 text-left">
                                                <p className="text-[8px] font-bold text-slate-400 uppercase tracking-wide leading-none">Raised By</p>
                                                <p className="text-xs font-bold text-slate-800 mt-0.5 truncate">
                                                    {req.raised_by
                                                        ? `${req.raised_by.charAt(0).toUpperCase() + req.raised_by.slice(1)}${req.raised_by_id ? ` (${req.raised_by_id})` : ''}`
                                                        : 'Student'}
                                                </p>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* ── Action Buttons Bar & Transport Details ─────────────────────────────── */}
                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                                {/* Left Side: Transport Details (2 Columns data) */}
                                <div className="md:col-span-2 space-y-2">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Transport Details</p>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        {/* Route — full width across the 2 columns */}
                                        <div className="col-span-1 sm:col-span-2 flex items-start gap-2.5 px-3 py-2.5 rounded-xl bg-slate-50/80 border border-slate-100 min-w-0">
                                            <div className="p-1.5 rounded-md bg-white text-slate-500 shrink-0 border border-slate-100 mt-0.5">
                                                <MapPin size={14} />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400 leading-none">Route</p>
                                                <p className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5 break-words whitespace-normal">
                                                    {req.route_name || '—'} {req.route_id && <span className="text-slate-400 font-mono text-xs">({req.route_id})</span>}
                                                </p>
                                            </div>
                                        </div>
                                        <DetailItem icon={Bus} label="Stage" value={req.stage_name || '—'} />
                                        <DetailItem icon={Bus} label="Bus" value={req.bus_id || 'Not assigned'} />
                                        <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-slate-50/80 border border-slate-100 min-w-0">
                                            <div className="p-1.5 rounded-md bg-white text-slate-500 shrink-0 border border-slate-100">
                                                <FileText size={14} />
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400 leading-none">Fare</p>
                                                <p className="text-xs sm:text-sm font-semibold text-slate-900 mt-0.5">Normal: {fareSummary.normal}</p>
                                                {fareSummary.hasAdjustment && (
                                                    <p className="text-[11px] font-bold text-emerald-700">
                                                        {fareSummary.label}: {fareSummary.adjusted}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                        {!isEmployee && (
                                            req.is_expired !== undefined ? (
                                                <>
                                                    <DetailItem
                                                        icon={Clock}
                                                        label="Valid Until"
                                                        value={req.effective_expiry_date ? formatDate(req.effective_expiry_date) : 'Not configured'}
                                                    />
                                                    <DetailItem
                                                        icon={Clock}
                                                        label="Pass Status"
                                                        value={(req.is_expired || (req.status || '').toLowerCase() === 'expired') ? 'Expired' : 'Valid'}
                                                    />
                                                </>
                                            ) : (
                                                <>
                                                    <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-slate-50/80 border border-slate-100 min-w-0">
                                                        <div className="p-1.5 rounded-md bg-white text-slate-400 shrink-0 border border-slate-100">
                                                            <Clock size={14} />
                                                        </div>
                                                        <div className="min-w-0 space-y-1">
                                                            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400 leading-none">Valid Until</p>
                                                            <div className="h-3.5 w-20 bg-slate-200 rounded animate-pulse"></div>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-slate-50/80 border border-slate-100 min-w-0">
                                                        <div className="p-1.5 rounded-md bg-white text-slate-400 shrink-0 border border-slate-100">
                                                            <Clock size={14} />
                                                        </div>
                                                        <div className="min-w-0 space-y-1">
                                                            <p className="text-[9px] font-bold uppercase tracking-wider text-slate-400 leading-none">Pass Status</p>
                                                            <div className="h-3.5 w-14 bg-slate-200 rounded animate-pulse"></div>
                                                        </div>
                                                    </div>
                                                </>
                                            )
                                        )}
                                    </div>
                                </div>

                                {/* Right Side: Actions Section (Small size buttons) */}
                                <div className="bg-slate-50/80 p-3.5 rounded-2xl border border-slate-200 flex flex-col justify-start">
                                    <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Actions</p>
                                    <div className="flex flex-col gap-2">
                                        {isPending(req) && (
                                            <>
                                                <button
                                                    type="button"
                                                    onClick={() => handleApprove(req.id)}
                                                    disabled={actionLoading !== null}
                                                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-50 shadow-xs transition-colors cursor-pointer"
                                                >
                                                    <CheckCircle2 size={14} />
                                                    Approve
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => handleReject(req.id)}
                                                    disabled={actionLoading !== null}
                                                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-white text-amber-700 text-xs font-bold border border-amber-200 hover:bg-amber-50 disabled:opacity-50 transition-colors cursor-pointer"
                                                >
                                                    <XCircle size={14} />
                                                    {actionLoading === req.id ? 'Rejecting…' : 'Reject'}
                                                </button>
                                            </>
                                        )}
                                        {req.status === 'approved' && (
                                            <>
                                                <button
                                                    type="button"
                                                    disabled={fetchingPass || fetchingIdCard}
                                                    onClick={() => handlePrintAdmitCardClick(req)}
                                                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-black disabled:opacity-50 shadow-xs transition-colors cursor-pointer"
                                                >
                                                    <FileText size={14} />
                                                    {fetchingPass ? 'Preparing…' : 'Print Admit Card'}
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={fetchingPass || fetchingIdCard}
                                                    onClick={() => handlePrintIdCardClick(req)}
                                                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-blue-700 text-white text-xs font-bold hover:bg-blue-800 disabled:opacity-50 shadow-xs transition-colors cursor-pointer"
                                                >
                                                    <Printer size={14} />
                                                    {fetchingIdCard ? 'Preparing…' : 'Print ID Card'}
                                                </button>
                                                {req.new_id_card_needed && (
                                                    <button
                                                        type="button"
                                                        disabled={idCardStatusLoading}
                                                        onClick={() => handleUpdateIdCardStatus(req.id || req._id, false)}
                                                        className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg text-xs font-bold disabled:opacity-50 shadow-xs transition-colors border bg-amber-500 text-white hover:bg-amber-600 border-amber-650 cursor-pointer"
                                                    >
                                                        <CreditCard size={14} />
                                                        {idCardStatusLoading ? 'Updating…' : 'Mark Card Given'}
                                                    </button>
                                                )}
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setCancelModalOpen(true);
                                                        setCancelReason('');
                                                    }}
                                                    disabled={actionLoading !== null}
                                                    className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-white text-orange-700 text-xs font-bold border border-orange-200 hover:bg-orange-50 disabled:opacity-50 transition-colors cursor-pointer"
                                                >
                                                    <Ban size={14} />
                                                    Cancel Request
                                                </button>
                                            </>
                                        )}
                                        {statusKey === 'cancelled' && (
                                            <div className="rounded-lg border border-orange-200 bg-orange-50/70 p-2 text-xs text-orange-900">
                                                <p className="text-[10px] font-black uppercase tracking-wider text-orange-600 mb-0.5">Cancelled</p>
                                                <p className="font-semibold leading-snug">{req.cancellation_reason || 'No reason recorded'}</p>
                                                {req.cancelled_at && (
                                                    <p className="text-[10px] text-orange-700 mt-0.5">
                                                        {formatDate(req.cancelled_at)}
                                                    </p>
                                                )}
                                            </div>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => handleDelete(req.id, req.academic_year || academicYear)}
                                            disabled={actionLoading !== null}
                                            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-white text-red-600 text-xs font-bold border border-red-200 hover:bg-red-50 disabled:opacity-50 transition-colors cursor-pointer"
                                        >
                                            <Trash2 size={14} />
                                            Delete Request
                                        </button>
                                    </div>
                                </div>
                            </div>

                            {/* Staff Expiry Reason Notices */}
                            {isEmployee && req.status === 'expired' && req.expiry_reason === 'employee_left' && (
                                <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 flex items-start gap-2.5">
                                    <span className="text-base mt-0.5 shrink-0">🏢</span>
                                    <div>
                                        <p className="text-xs font-black text-orange-800 mb-0.5">Auto-Expired: Employee Left Organisation</p>
                                        <p className="text-[10px] text-orange-700 leading-relaxed">
                                            This transport request was automatically expired by the HRMS sync because the employee's leaving date was recorded.
                                        </p>
                                    </div>
                                </div>
                            )}
                            {isEmployee && req.status === 'expired' && req.expiry_reason === 'academic_year_ended' && (
                                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex items-start gap-2.5">
                                    <span className="text-base mt-0.5 shrink-0">📅</span>
                                    <div>
                                        <p className="text-xs font-black text-blue-800 mb-0.5">
                                            Auto-Expired: Academic Year Ended
                                            {req.academic_year ? ` (${req.academic_year})` : ''}
                                        </p>
                                        <p className="text-[10px] text-blue-700 leading-relaxed">
                                            This transport request was automatically expired at the end of the academic year.
                                        </p>
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })()}
            </Modal>

            <Modal
                isOpen={cancelModalOpen}
                onClose={() => {
                    setCancelModalOpen(false);
                    setCancelReason('');
                }}
                title="Cancel Transport Request"
                maxWidth="max-w-md"
            >
                <div className="space-y-4">
                    <p className="text-xs text-slate-500">
                        Please provide a cancellation reason. The seat for this passenger will be vacated, but the record will be retained in history.
                    </p>

                    <div>
                        <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                            Cancellation Reason
                        </label>
                        <textarea
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            rows={3}
                            placeholder="e.g. Student withdrew transport for this year"
                            className="w-full rounded-lg border border-slate-350 bg-white px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-orange-400 resize-none font-semibold text-slate-800"
                        />
                    </div>

                    <div className="flex justify-end gap-3 pt-3 border-t border-slate-100">
                        <button
                            type="button"
                            onClick={() => {
                                setCancelModalOpen(false);
                                setCancelReason('');
                            }}
                            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-lg transition-all"
                        >
                            Back
                        </button>
                        <button
                            type="button"
                            onClick={() => handleCancelRequest(detailModal.request?.id || detailModal.request?._id)}
                            disabled={actionLoading !== null || !cancelReason.trim()}
                            className="px-6 py-2 bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs rounded-lg transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                            {actionLoading !== null ? 'Cancelling…' : 'Confirm Cancel'}
                        </button>
                    </div>
                </div>
            </Modal>

            <Modal
                isOpen={courseExpiryModalOpen}
                onClose={closeCourseExpiryModal}
                title="Course & Year-wise Bus Pass Expiry"
                maxWidth="max-w-2xl"
            >
                <p className="text-sm text-slate-500 mb-5">
                    Select academic year and course, then set or edit expiry dates for each year of study.
                    Course expiry overrides semester dates for seat occupancy.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                            Academic Year
                        </label>
                        <select
                            value={academicYear}
                            onChange={(e) => handleAcademicYearChange(e.target.value)}
                            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                        >
                            {academicYearOptions.map((year) => (
                                <option key={year} value={year}>{year}</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                            Course
                        </label>
                        <select
                            value={selectedExpiryCourseId}
                            onChange={(e) => {
                                setSelectedExpiryCourseId(e.target.value);
                                setEditingYears({});
                            }}
                            className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white"
                        >
                            <option value="">Select a course</option>
                            {courses.map((course) => (
                                <option key={course.id} value={course.id}>
                                    {course.name}{course.code ? ` (${course.code})` : ''}
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                {!courseExpirySchemaOk && (
                    <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 mb-4">
                        The database still has the old <strong>course + academic year</strong> unique key, so saving
                        Year 2 overwrites Year 1. Run this on MySQL, then re-enter dates per year:
                        <pre className="mt-2 text-xs bg-red-100 p-2 rounded overflow-x-auto">
                            ALTER TABLE course_transport_expiry DROP INDEX uk_course_academic_year;
                        </pre>
                    </div>
                )}

                {!selectedExpiryCourseId ? (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
                        Choose a course to manage year-wise expiry dates.
                    </div>
                ) : courseExpiryLoading ? (
                    <Loader text="Loading expiry dates..." />
                ) : (
                    <div className="space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-gray-100">
                            <h4 className="font-bold text-slate-800">{selectedCourseMeta?.name || 'Selected course'}</h4>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-semibold text-slate-500">{academicYear}</span>
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold">
                                    <Users size={14} />
                                    {selectedCoursePassengerTotal} approved · {selectedCourseActiveTotal} active
                                </span>
                            </div>
                        </div>

                        {selectedCourseYears.map((yearRow) => {
                            const rowKey = courseExpiryKey(yearRow.course_id, yearRow.year_of_study);
                            const hasExpiry = Boolean(yearRow.expiry_date);
                            const isEditing = Boolean(editingYears[rowKey]);
                            const passengerCount = Number(yearRow.passenger_count || 0);
                            const activeCount = Number(yearRow.active_passenger_count || 0);
                            const expiredCount = Number(yearRow.expired_passenger_count || 0);

                            return (
                                <div
                                    key={rowKey}
                                    className="rounded-xl border border-gray-100 bg-gray-50/60 p-4 flex flex-col gap-3"
                                >
                                    <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                                        <div className="sm:w-36 flex-shrink-0 space-y-1.5">
                                            <span className="inline-flex bg-blue-100 text-blue-800 px-3 py-1 rounded-lg text-xs font-bold">
                                                Year {yearRow.year_of_study}
                                            </span>
                                            <p className="text-[11px] text-slate-600 font-medium flex items-center gap-1">
                                                <Users size={12} className="text-slate-400" />
                                                {passengerCount} passenger{passengerCount !== 1 ? 's' : ''}
                                            </p>
                                            {passengerCount > 0 && (
                                                <p className="text-[10px] text-slate-500 leading-snug">
                                                    <span className="text-green-700 font-semibold">{activeCount} active</span>
                                                    {expiredCount > 0 && (
                                                        <> · <span className="text-red-600 font-semibold">{expiredCount} expired</span></>
                                                    )}
                                                </p>
                                            )}
                                        </div>

                                        {!isEditing ? (
                                            <>
                                                <div className="flex-1 min-w-0">
                                                    <p className="text-xs text-slate-500 uppercase font-semibold mb-1">Expiry Date</p>
                                                    {hasExpiry ? (
                                                        <p className={`font-semibold ${yearRow.is_past ? 'text-red-600' : 'text-green-700'}`}>
                                                            {formatDate(yearRow.expiry_date)}
                                                            {yearRow.is_past ? ' · Expired' : ''}
                                                        </p>
                                                    ) : (
                                                        <p className="text-sm text-gray-400">Not set — semester-based expiry applies</p>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2 flex-shrink-0">
                                                    {hasExpiry ? (
                                                        <>
                                                            <button
                                                                type="button"
                                                                onClick={() => startEditYear(rowKey, yearRow.expiry_date)}
                                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-200 text-blue-700 text-xs font-semibold hover:bg-blue-50"
                                                            >
                                                                <Pencil size={14} />
                                                                Edit
                                                            </button>
                                                            <button
                                                                type="button"
                                                                disabled={courseExpirySaving === rowKey}
                                                                onClick={() => handleClearCourseExpiry(yearRow.course_id, yearRow.course_name, yearRow.year_of_study)}
                                                                className="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50 disabled:opacity-50"
                                                            >
                                                                Clear
                                                            </button>
                                                        </>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => startEditYear(rowKey, null)}
                                                            className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold hover:bg-[var(--primary-hover)]"
                                                        >
                                                            Set Date
                                                        </button>
                                                    )}
                                                </div>
                                            </>
                                        ) : (
                                            <>
                                                <div className="flex-1 min-w-0">
                                                    <label className="block text-xs text-slate-500 uppercase font-semibold mb-1">
                                                        {hasExpiry ? 'New expiry date' : 'Set expiry date'}
                                                    </label>
                                                    <input
                                                        type="date"
                                                        value={courseExpiryEdits[rowKey] || ''}
                                                        onChange={(e) => setCourseExpiryEdits((prev) => ({ ...prev, [rowKey]: e.target.value }))}
                                                        className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm bg-white"
                                                    />
                                                </div>
                                                <div className="flex items-center gap-2 flex-shrink-0">
                                                    <button
                                                        type="button"
                                                        disabled={courseExpirySaving === rowKey}
                                                        onClick={() => handleSaveCourseExpiry(yearRow.course_id, yearRow.course_name, yearRow.year_of_study)}
                                                        className="px-3 py-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-semibold hover:bg-[var(--primary-hover)] disabled:opacity-50"
                                                    >
                                                        {courseExpirySaving === rowKey ? 'Saving...' : hasExpiry ? 'Update' : 'Save'}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => cancelEditYear(rowKey, hasExpiry, yearRow.expiry_date)}
                                                        className="px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 text-xs font-semibold hover:bg-white"
                                                    >
                                                        Cancel
                                                    </button>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </Modal>

            <Modal
                isOpen={approveModal.open}
                onClose={closeApproveModal}
                title="Approve transport request"
            >
                {approveModal.loading && (
                    <p className="text-gray-500 py-4">Loading…</p>
                )}
                {approveModal.error && (
                    <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl p-4 mb-4">
                        {approveModal.error}
                    </div>
                )}
                {!approveModal.loading && approveModal.data && (
                    <>
                        <div className="mb-4 p-3 bg-gray-50 rounded-xl text-sm">
                            <p><span className="font-medium text-gray-600">{approveModal.data.user_type === 'employee' ? 'Employee' : 'Student'}:</span> {approveModal.data.studentName}</p>
                            <p><span className="font-medium text-gray-600">ID Number:</span> {approveModal.data.admissionNumber}</p>
                            {approveModal.data.user_type !== 'employee' && (
                                <p><span className="font-medium text-gray-600">Course / Year:</span> {approveModal.data.course} – Year {approveModal.data.yearOfStudy}</p>
                            )}
                            {approveModal.data.academic_year && (
                                <p><span className="font-medium text-gray-600">Academic Year:</span> {approveModal.data.academic_year}</p>
                            )}
                        </div>
                        {(approveModal.data.application_number || approveModal.data.next_application_number) && (
                            <div className="mb-4 p-4 rounded-xl border border-indigo-200 bg-indigo-50">
                                <p className="text-xs font-bold uppercase tracking-wide text-indigo-700">Application Number</p>
                                <p className="text-2xl font-black text-indigo-900 mt-1 tracking-wider">
                                    {approveModal.data.application_number || approveModal.data.next_application_number}
                                </p>
                                {!approveModal.data.application_number && approveModal.data.next_application_number && (
                                    <p className="text-xs text-indigo-600 mt-1">Will be assigned when you confirm approval</p>
                                )}
                                {(approveModal.data.college_code || approveModal.data.course_code) && (
                                    <p className="text-xs text-indigo-600 mt-2">
                                        College: <span className="font-semibold">{approveModal.data.college_code || approveModal.data.college_name || '—'}</span>
                                        {' · '}
                                        Course: <span className="font-semibold">{approveModal.data.course_code || approveModal.data.course_name || '—'}</span>
                                    </p>
                                )}
                            </div>
                        )}
                        {approveModal.data.route_name && (
                            <div className="mb-4 p-4 rounded-xl border border-blue-100 bg-blue-50">
                                <p className="text-sm font-semibold text-blue-900 mb-2">Route: {approveModal.data.route_name} {approveModal.data.route_id && <span className="text-blue-600">({approveModal.data.route_id})</span>}</p>
                                {approveModal.data.busesOnRoute && approveModal.data.busesOnRoute.length > 0 ? (
                                    <>
                                        <p className="text-xs font-semibold text-blue-800 mb-2">Select a Bus to Assign:</p>
                                        <select
                                            value={approveModal.selectedBusId}
                                            onChange={(e) => setApproveModal(m => ({ ...m, selectedBusId: e.target.value, error: null }))}
                                            className="w-full text-sm p-2 border border-blue-200 rounded outline-none focus:ring-2 focus:ring-blue-400 bg-white"
                                        >
                                            <option value="">-- Choose Bus --</option>
                                            {approveModal.data.busesOnRoute.map((b) => (
                                                <option key={b.busNumber} value={b.busNumber} disabled={b.seatsAvailable <= 0}>
                                                    {b.busNumber} ({b.seatsAvailable <= 0 ? '🚫 FULL' : `Filled: ${b.seatsFilled}/${b.capacity} | ${b.seatsAvailable} available`})
                                                </option>
                                            ))}
                                        </select>
                                    </>
                                ) : (
                                    <p className="text-sm text-blue-700">No buses assigned to this route yet. Assign in Bus Management → Bus–Route mapping.</p>
                                )}
                            </div>
                        )}
                        {approveModal.data.user_type !== 'employee' ? (
                            <>
                                <p className="text-sm text-gray-700 mb-2">Transport is valid until the <strong>end of the academic year</strong> (last semester), regardless of which sem the student applied in.</p>
                                {approveModal.data.expiry ? (
                                    <div className="p-4 rounded-xl border border-green-200 bg-green-50 text-green-800">
                                        <p className="font-semibold">Expiry date: {formatDate(approveModal.data.expiry.expiry_date)}</p>
                                        <p className="text-sm mt-1">{approveModal.data.expiry.label}</p>
                                    </div>
                                ) : (
                                    <p className="text-gray-500 py-2">No semester config found for this course/year. Approval will still succeed; expiry will not be set.</p>
                                )}
                            </>
                        ) : (
                            <p className="text-sm font-medium p-4 rounded-xl border bg-purple-50 text-purple-800 border-purple-200">
                                Employee transport requests do not have academic expiry dates and are free of charge.
                            </p>
                        )}
                        <div className="flex gap-3 mt-6">
                            <button
                                type="button"
                                onClick={handleConfirmApprove}
                                disabled={actionLoading !== null}
                                className="flex-1 bg-green-600 text-white font-semibold py-3 rounded-xl hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {actionLoading === approveModal.requestId ? 'Approving…' : 'Confirm & Approve'}
                            </button>
                            <button
                                type="button"
                                onClick={closeApproveModal}
                                className="px-4 py-3 rounded-xl border border-gray-300 text-gray-700 hover:bg-gray-50"
                            >
                                Cancel
                            </button>
                        </div>
                    </>
                )}
            </Modal>

            <Modal
                isOpen={idCardModalOpen}
                onClose={closeIdCardModal}
                title="Print Bus ID Cards"
                maxWidth="max-w-2xl"
            >
                {/* <p className="text-sm text-slate-500 mb-5">
                    Select academic year, transport application number range, and how many ID cards to print per A4 page
                    (front + back layout as per the official template).
                </p> */}

                {idCardApplicationsLoading ? (
                    <Loader text="Loading transport application numbers..." />
                ) : (
                    <div className="space-y-4">
                        <div>
                            <label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                                Print Mode
                            </label>
                            <div className="flex gap-6 p-3 bg-slate-50 rounded-xl border border-slate-200/60 mb-2">
                                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                                    <input
                                        type="radio"
                                        name="idCardPrintMode"
                                        value="range"
                                        checked={idCardPrintMode === 'range'}
                                        onChange={() => setIdCardPrintMode('range')}
                                        className="cursor-pointer"
                                    />
                                    By Application Range
                                </label>
                                <label className={`inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer ${selectedRequestIds.length === 0 ? 'opacity-40 cursor-not-allowed' : ''}`}>
                                    <input
                                        type="radio"
                                        name="idCardPrintMode"
                                        value="selected"
                                        checked={idCardPrintMode === 'selected'}
                                        onChange={() => {
                                            if (selectedRequestIds.length > 0) {
                                                setIdCardPrintMode('selected');
                                            }
                                        }}
                                        disabled={selectedRequestIds.length === 0}
                                        className="cursor-pointer disabled:cursor-not-allowed"
                                    />
                                    Selected Candidates ({selectedRequestIds.length})
                                </label>
                            </div>
                        </div>

                        {idCardPrintMode === 'selected' ? (
                            <div className="p-4 rounded-xl border border-blue-200 bg-blue-50 space-y-3">
                                <p className="text-sm font-semibold text-blue-900">
                                    Will print ID cards for the <strong>{selectedRequestIds.length}</strong> passenger(s) selected from the list.
                                </p>
                                <ul className="divide-y divide-blue-100 rounded-lg border border-blue-100 bg-white overflow-hidden max-h-48 overflow-y-auto">
                                    {selectedRequestIds.map((id) => {
                                        const req = selectedRequestsMap[id] || requests.find(r => r.id === id);
                                        const name = req?.student_name || req?.employee_name || `ID: ${id}`;
                                        const appNo = req?.application_number;
                                        const admNo = req?.admission_number || req?.emp_no;
                                        return (
                                            <li key={id} className="flex items-center justify-between px-3 py-2 text-xs">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <span className="w-5 h-5 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center font-black text-[9px] shrink-0">
                                                        {(name[0] || '?').toUpperCase()}
                                                    </span>
                                                    <span className="font-semibold text-slate-800 truncate">{name}</span>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0 ml-2">
                                                    {appNo && <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">{appNo}</span>}
                                                    {admNo && <span className="text-[10px] text-slate-400 font-medium">{admNo}</span>}
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        ) : (
                            <>
                                {/* Date Range Filters */}
                                <div>
                                    <label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                                        Application Created Date Range
                                    </label>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-[10px] text-slate-400 mb-1">From Date</label>
                                            <input
                                                type="date"
                                                value={idCardStartDate}
                                                onChange={(e) => setIdCardStartDate(e.target.value)}
                                                disabled={idCardPrintLoading}
                                                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:opacity-60 text-slate-700 font-semibold"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[10px] text-slate-400 mb-1">To Date</label>
                                            <input
                                                type="date"
                                                value={idCardEndDate}
                                                onChange={(e) => setIdCardEndDate(e.target.value)}
                                                disabled={idCardPrintLoading}
                                                className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:opacity-60 text-slate-700 font-semibold"
                                            />
                                        </div>
                                    </div>
                                </div>

                                {/* Academic Year, College and Course in single row */}
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                                    <div>
                                        <label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                                            Academic Year
                                        </label>
                                        <select
                                            value={idCardAcademicYear}
                                            onChange={(e) => setIdCardAcademicYear(e.target.value)}
                                            disabled={idCardPrintLoading}
                                            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:opacity-60 text-slate-700 font-semibold"
                                        >
                                            {academicYearOptions.map((year) => (
                                                <option key={year} value={year}>{year}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                                            College Code
                                        </label>
                                        <select
                                            value={idCardCollegeCode}
                                            onChange={(e) => {
                                                setIdCardCollegeCode(e.target.value);
                                                setIdCardCourseCode('');
                                            }}
                                            disabled={idCardPrintLoading || idCardAllApplications.length === 0}
                                            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:opacity-60 text-slate-700 font-semibold"
                                        >
                                            <option value="">All Colleges</option>
                                            {idCardCollegeOptions.map((code) => (
                                                <option key={code} value={code}>{code}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                                            Course Code
                                        </label>
                                        <select
                                            value={idCardCourseCode}
                                            onChange={(e) => setIdCardCourseCode(e.target.value)}
                                            disabled={idCardPrintLoading || idCardAllApplications.length === 0}
                                            className="w-full rounded-xl border border-gray-200 px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:opacity-60 text-slate-700 font-semibold"
                                        >
                                            <option value="">All Courses</option>
                                            {idCardCourseOptions.map((code) => (
                                                <option key={code} value={code}>{code}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>

                                {!idCardApplications.length ? (
                                    <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
                                        No approved transport application numbers found for the selected filters ({idCardAcademicYear}).
                                    </div>
                                ) : (
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                        <div>
                                            <label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                                                From Transport Application No.
                                            </label>
                                            <select
                                                value={idCardFromAppId}
                                                onChange={(e) => handleIdCardFromChange(e.target.value)}
                                                disabled={idCardPrintLoading || !idCardApplications.length}
                                                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:opacity-60 font-medium"
                                            >
                                                {idCardApplications.map((app) => (
                                                    <option key={`from-${app.id}`} value={app.id}>
                                                        {app.application_number} — {app.student_name} ({app.college_code || 'UNK'}-{app.course_code || 'GEN'})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                        <div>
                                            <label className="block text-xs font-bold uppercase tracking-wide text-slate-500 mb-2">
                                                To Transport Application No.
                                            </label>
                                            <select
                                                value={idCardToAppId}
                                                onChange={(e) => setIdCardToAppId(e.target.value)}
                                                disabled={idCardPrintLoading || !idCardApplications.length}
                                                className="w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-blue-500 bg-white disabled:opacity-60 font-medium"
                                            >
                                                {idCardToOptions.map((app) => (
                                                    <option key={`to-${app.id}`} value={app.id}>
                                                        {app.application_number} — {app.student_name} ({app.college_code || 'UNK'}-{app.course_code || 'GEN'})
                                                    </option>
                                                ))}
                                            </select>
                                        </div>
                                    </div>
                                )}
                            </>
                        )}

                        <div className="rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-xs text-slate-600 leading-relaxed">
                            ID cards will be printed in a 6 cards per A4 page layout (front + back layout) to match the official template.
                        </div>

                        {idCardPrintMode === 'range' && selectedRangePassengers.length > 0 && (
                            <div className="rounded-xl border border-blue-100 bg-blue-50 px-4 py-3 text-sm text-blue-800">
                                <strong>{selectedRangePassengers.length}</strong> approved passenger{selectedRangePassengers.length === 1 ? '' : 's'} selected for printing.
                                <span> Will print across {Math.ceil(selectedRangePassengers.length / idCardPerPage)} page{Math.ceil(selectedRangePassengers.length / idCardPerPage) === 1 ? '' : 's'}.</span>
                            </div>
                        )}
                    </div>
                )}

                <div className="flex flex-wrap gap-3 mt-6">
                    <button
                        type="button"
                        onClick={handleConfirmPrintIdCards}
                        disabled={idCardPrintLoading || (idCardPrintMode === 'selected' ? selectedRequestIds.length === 0 : (idCardApplicationsLoading || selectedRangePassengers.length === 0))}
                        className="flex-1 flex items-center justify-center gap-2 bg-[var(--primary)] text-white font-semibold py-3 rounded-xl hover:bg-[var(--primary-hover)] disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <Printer size={18} />
                        {idCardPrintLoading ? 'Preparing…' : 'Print ID Cards'}
                    </button>
                    <button
                        type="button"
                        onClick={closeIdCardModal}
                        disabled={idCardPrintLoading}
                        className="px-4 py-3 rounded-xl border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                    >
                        Cancel
                    </button>
                </div>
            </Modal>

            <TransportBusIdCardSheet
                ref={idCardSheetRef}
                passengers={idCardPassengers}
                academicYear={idCardAcademicYear}
                cardsPerPage={idCardPerPage}
                padToFullPage={idCardPadToFullPage}
            />

            {/* Report Section Selection Modal */}
            <Modal
                isOpen={reportModalOpen}
                onClose={() => setReportModalOpen(false)}
                title="Print Passenger Report"
                maxWidth="max-w-md"
            >
                <div className="space-y-4 pt-1">
                    <p className="text-sm font-medium text-slate-600">
                        Choose which sections to include in the report.
                    </p>

                    <div className="space-y-3">
                        {/* Abstract Option Card */}
                        <label className={`flex items-start gap-3.5 p-4 rounded-2xl border-2 transition-all cursor-pointer ${includeReportAbstract ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}>
                            <input
                                type="checkbox"
                                checked={includeReportAbstract}
                                onChange={(e) => setIncludeReportAbstract(e.target.checked)}
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                            <div>
                                <h4 className="text-sm font-bold text-slate-900">Abstract</h4>
                                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                                    Route-wise summary table with totals for students and employees.
                                </p>
                            </div>
                        </label>

                        {/* Detailed Option Card */}
                        <label className={`flex items-start gap-3.5 p-4 rounded-2xl border-2 transition-all cursor-pointer ${includeReportDetailed ? 'border-blue-500 bg-blue-50/50' : 'border-slate-200 bg-white hover:bg-slate-50'
                            }`}>
                            <input
                                type="checkbox"
                                checked={includeReportDetailed}
                                onChange={(e) => setIncludeReportDetailed(e.target.checked)}
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                            <div>
                                <h4 className="text-sm font-bold text-slate-900">Detailed</h4>
                                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                                    Stage-wise passenger list with names, IDs, course, and bus details.
                                </p>
                            </div>
                        </label>
                    </div>

                    <div className="flex gap-2.5 pt-3">
                        <button
                            type="button"
                            onClick={() => setReportModalOpen(false)}
                            className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 font-semibold text-xs hover:bg-slate-50 cursor-pointer"
                        >
                            Cancel
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                if (!includeReportAbstract && !includeReportDetailed) {
                                    alert('Please select at least one section to include in the report.');
                                    return;
                                }
                                setReportModalOpen(false);
                                handleDownloadReport(includeReportAbstract, includeReportDetailed, 'excel');
                            }}
                            disabled={downloadingReport}
                            className="flex-1 py-2.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-700 font-semibold text-xs hover:bg-emerald-100 shadow-sm disabled:opacity-50 cursor-pointer"
                        >
                            {downloadingReport ? 'Preparing…' : 'Export Excel'}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                if (!includeReportAbstract && !includeReportDetailed) {
                                    alert('Please select at least one section to include in the report.');
                                    return;
                                }
                                setReportModalOpen(false);
                                handleDownloadReport(includeReportAbstract, includeReportDetailed, 'print');
                            }}
                            disabled={downloadingReport}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-blue-600 text-white font-bold text-xs hover:bg-blue-700 shadow-md ring-2 ring-blue-500/25 transition-all disabled:opacity-50 cursor-pointer"
                        >
                            <FileText className="w-3.5 h-3.5" />
                            <span>{downloadingReport ? 'Preparing…' : 'Download PDF'}</span>
                        </button>
                    </div>
                </div>
            </Modal>
        </Layout >
    );
};

export default TransportRequests;
