import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Layout from '../components/Layout';
import Modal from '../components/Modal';
import Loader from '../components/Loader';
import { apiFetch } from '../utils/api';
import { campusIdsMatch, filterCampusesForUser, getCampusId } from '../utils/campus';
import {
    Bus,
    Users,
    User,
    MapPin,
    Edit,
    Trash2,
    Plus,
    UserCheck,
    Armchair,
    X,
    History,
    AlertTriangle,
    Truck,
    ChevronLeft,
    ChevronRight,
    Search,
    MoreVertical,
    FileText,
    Bell,
    Mail,
    Upload
} from 'lucide-react';

const API = import.meta.env.VITE_API_URL || '';
const resolveUploadUrl = (url) => {
    if (!url) return '';
    if (/^https?:\/\//i.test(url)) return url;
    const origin = API.replace(/\/api\/?$/, '');
    return `${origin}${url.startsWith('/') ? url : `/${url}`}`;
};

const TABS = { buses: 'buses', otherVehicles: 'otherVehicles', mapping: 'mapping', staffMapping: 'staffMapping', staff: 'staff', taxHeaders: 'taxHeaders' };

const createEmptyTaxHeader = () => ({
    taxName: '',
    description: '',
    defaultAmount: '',
    isActive: true,
    hasDueDate: false,
    fromDate: '',
    toDate: '',
    dueNotification: {
        enabled: false,
        remindBeforeDaysText: '7, 3, 1, 0',
        notifyOverdue: false,
        emailEnabled: true,
        smsEnabled: false,
        recipientEmailsText: '',
        recipientPhonesText: '',
        notifyAllAdmins: true,
        smsTemplateId: ''
    },
    fields: []
});


const todayDateInput = () => new Date().toISOString().slice(0, 10);

const getTaxDueStatus = (dueDate) => {
    const raw = String(dueDate || '').trim();
    if (!raw || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
        return {
            chipClass: 'bg-slate-100 text-slate-700 border-slate-200',
            closeClass: 'text-slate-400 hover:text-red-600',
            tag: ''
        };
    }
    const todayStr = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).format(new Date());
    const [ty, tm, td] = todayStr.split('-').map(Number);
    const [dy, dm, dd] = raw.split('-').map(Number);
    const diffDays = Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(ty, tm - 1, td)) / 86400000);

    if (diffDays < 0) {
        return {
            chipClass: 'bg-red-50 text-red-700 border-red-200',
            closeClass: 'text-red-400 hover:text-red-700',
            tag: `Overdue ${Math.abs(diffDays)}d`
        };
    }
    if (diffDays === 0) {
        return {
            chipClass: 'bg-amber-50 text-amber-800 border-amber-300',
            closeClass: 'text-amber-500 hover:text-red-600',
            tag: 'Due Today'
        };
    }
    if (diffDays <= 3) {
        return {
            chipClass: 'bg-amber-50 text-amber-700 border-amber-200',
            closeClass: 'text-amber-400 hover:text-red-600',
            tag: `${diffDays}d left`
        };
    }
    return {
        chipClass: 'bg-blue-50 text-blue-700 border-blue-200',
        closeClass: 'text-blue-400 hover:text-red-600',
        tag: `${diffDays}d left`
    };
};

const normalizeStaffName = (name) => (name || '').trim().toLowerCase();

const matchStaffByName = (list, name) =>
    list.find((s) => normalizeStaffName(s.employee_name) === normalizeStaffName(name));

const withCurrentStaffOption = (list, currentName) => {
    if (!currentName) return list;
    if (list.some((s) => s.employee_name === currentName)) return list;
    return [{ _id: 'current-assigned', employee_name: currentName, emp_no: 'Assigned' }, ...list];
};

const BusManagement = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const tabParam = searchParams.get('tab');
    const filterParam = searchParams.get('filter');

    const getTabFromParam = (param) => {
        if (param === 'otherVehicles') return TABS.otherVehicles;
        if (param === 'staffMapping' || param === 'mapping') return TABS.staffMapping;
        if (param === 'staff') return TABS.staff;
        if (param === 'taxHeaders') return TABS.taxHeaders;
        return TABS.buses;
    };

    const [activeTab, setActiveTab] = useState(() => getTabFromParam(tabParam));
    const [staffSubTab, setStaffSubTab] = useState('drivers');
    const [staffAssignmentFilter, setStaffAssignmentFilter] = useState(
        filterParam || 'all'
    );
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const mobileMenuRef = useRef(null);

    useEffect(() => {
        if (tabParam) {
            setActiveTab(getTabFromParam(tabParam));
        }
        if (filterParam) {
            setStaffAssignmentFilter(filterParam);
        }
    }, [tabParam, filterParam]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (mobileMenuRef.current && !mobileMenuRef.current.contains(event.target)) {
                setIsMobileMenuOpen(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);


    const [buses, setBuses] = useState([]);
    const [otherVehicles, setOtherVehicles] = useState([]);
    const [isOtherVehicleMode, setIsOtherVehicleMode] = useState(false);
    const [routes, setRoutes] = useState([]);
    const [campuses, setCampuses] = useState([]);
    const [selectedCampusFilter, setSelectedCampusFilter] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [loading, setLoading] = useState(true);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingId, setEditingId] = useState(null);
    const [assigningBusId, setAssigningBusId] = useState(null);
    const [assigningStaffBusId, setAssigningStaffBusId] = useState(null);
    const [drivers, setDrivers] = useState([]);
    const [cleaners, setCleaners] = useState([]);
    const [driversLoading, setDriversLoading] = useState(false);
    const [cleanersLoading, setCleanersLoading] = useState(false);
    const [staffDrafts, setStaffDrafts] = useState({});

    const [formData, setFormData] = useState({
        busNumber: '',
        capacity: '',
        type: 'Standard',
        vehicleModel: '',
        registrationDate: '',
        status: 'Active',
        campus: '',
        driverName: '',
        attendantName: '',
        hasFuelSensor: false
    });
    const [isTaxesModalOpen, setIsTaxesModalOpen] = useState(false);
    const [selectedBusForTaxes, setSelectedBusForTaxes] = useState(null);
    const selectedBusForTaxesRef = useRef(null); // mirrors selectedBusForTaxes for use inside async callbacks
    const [taxHeaders, setTaxHeaders] = useState([]);
    const [taxHeadersLoading, setTaxHeadersLoading] = useState(true);
    const [isTaxHeaderModalOpen, setIsTaxHeaderModalOpen] = useState(false);
    const [editingTaxHeaderId, setEditingTaxHeaderId] = useState(null);
    const [newTaxHeader, setNewTaxHeader] = useState(createEmptyTaxHeader);
    const [smsTemplates, setSmsTemplates] = useState([]);
    const [triggeringDueCheck, setTriggeringDueCheck] = useState(false);
    const [dueCheckFeedback, setDueCheckFeedback] = useState({ text: '', type: '' });
    const [notifUsers, setNotifUsers] = useState([]);
    const [notifUsersLoading, setNotifUsersLoading] = useState(false);
    const [notifRecipients, setNotifRecipients] = useState([]);
    const [notifConfigLoading, setNotifConfigLoading] = useState(false);
    const [savingNotifConfig, setSavingNotifConfig] = useState(false);
    const [notifConfigFeedback, setNotifConfigFeedback] = useState({ text: '', type: '' });
    const [notifUserSearch, setNotifUserSearch] = useState('');
    const [notifLogs, setNotifLogs] = useState([]);
    const [selectedFormHeaderId, setSelectedFormHeaderId] = useState('');
    const [dueFormValues, setDueFormValues] = useState({});
    const [dueFormBusId, setDueFormBusId] = useState('');
    const [dueFormDueDate, setDueFormDueDate] = useState('');
    const [dueEntries, setDueEntries] = useState([]);
    const [dueEntriesLoading, setDueEntriesLoading] = useState(false);
    const [editingDueEntryId, setEditingDueEntryId] = useState(null);
    const [dueFormSubmitting, setDueFormSubmitting] = useState(false);
    const [dueFormFeedback, setDueFormFeedback] = useState({ text: '', type: '' });
    const [taxesDuesSubTab, setTaxesDuesSubTab] = useState('forms'); // 'forms' | 'busWise'
    const [selectedBusWiseId, setSelectedBusWiseId] = useState('');
    const [busWiseSearch, setBusWiseSearch] = useState('');
    const [busWiseFilterMode, setBusWiseFilterMode] = useState('all'); // 'all' | 'attached'
    const [checkedBusWiseKeys, setCheckedBusWiseKeys] = useState([]);
    const [attachModalSingleBusKey, setAttachModalSingleBusKey] = useState('');
    const [assignSelectedFormDueDates, setAssignSelectedFormDueDates] = useState({}); // { [headerId]: '' }
    const [assignSelectedFormMeta, setAssignSelectedFormMeta] = useState({}); // { [headerId]: { fromDate, toDate, documentUrl, documentName } }
    const [assignSelectedFormFieldValues, setAssignSelectedFormFieldValues] = useState({}); // { [headerId]: { [fieldKey]: val } }
    const [uploadingTaxHeaderId, setUploadingTaxHeaderId] = useState('');
    const [assignFormsSubmitting, setAssignFormsSubmitting] = useState(false);
    const [assignFormsFeedback, setAssignFormsFeedback] = useState({ text: '', type: '' });
    const [busWiseEntriesByHeader, setBusWiseEntriesByHeader] = useState({});
    const [busWiseEntriesLoading, setBusWiseEntriesLoading] = useState(false);
    const [busWiseDraftByHeader, setBusWiseDraftByHeader] = useState({});
    const [busWiseSubmittingHeaderId, setBusWiseSubmittingHeaderId] = useState('');
    const [isAttachFormsModalOpen, setIsAttachFormsModalOpen] = useState(false);
    const [attachFormsBusSearch, setAttachFormsBusSearch] = useState('');
    const [busFormsModalBusKey, setBusFormsModalBusKey] = useState('');
    
    // Taxes table state - tracks amount and endDate for each tax header on the selected bus
    const [taxValues, setTaxValues] = useState({}); // { taxHeaderName: { amount: '', endDate: '' } }
    const [taxToast, setTaxToast] = useState({ text: '', type: '' }); // inline toast for the taxes modal

    // Tax History Modal
    const [isTaxHistoryModalOpen, setIsTaxHistoryModalOpen] = useState(false);
    const [taxHistoryData, setTaxHistoryData] = useState(null);        // { taxHeader, history[], stats{} }
    const [taxHistoryLoading, setTaxHistoryLoading] = useState(false);



    // Pagination State
    const [currentPage, setCurrentPage] = useState(1);
    const itemsPerPage = 15;

    useEffect(() => {
        setCurrentPage(1);
    }, [activeTab, staffSubTab, selectedCampusFilter, taxesDuesSubTab, busWiseFilterMode, busWiseSearch]);

    useEffect(() => {
        if (activeTab === TABS.taxHeaders) {
            fetchNotifConfigAndLogs();
        }
    }, [activeTab]);

    useEffect(() => {
        if (activeTab === TABS.taxHeaders && taxesDuesSubTab === 'notifications' && notifUsers.length === 0) {
            fetchNotifUsers();
        }
    }, [activeTab, taxesDuesSubTab]);

    const fetchBuses = async () => {
        try {
            const response = await apiFetch(`${API}/buses`);
            const data = await response.json();
            const busList = Array.isArray(data) ? data : [];
            setBuses(busList);

            // Sync the open modal's bus + taxValues with fresh data
            const currentSelected = selectedBusForTaxesRef.current;
            if (currentSelected) {
                const fresh = busList.find(b => b._id === currentSelected._id);
                if (fresh) {
                    setSelectedBusForTaxes(fresh);
                    selectedBusForTaxesRef.current = fresh;
                    // Rebuild taxValues from saved data so expired warnings recompute
                    const updatedValues = {};
                    (fresh.taxes || []).forEach(tax => {
                        updatedValues[tax.taxHeader] = {
                            amount: tax.amount.toString(),
                            endDate: tax.endDate ? new Date(tax.endDate).toISOString().slice(0, 10) : ''
                        };
                    });
                    setTaxValues(updatedValues);
                }
            }

            return busList;
        } catch (error) {
            console.error('Error fetching buses:', error);
            setBuses([]);
            return [];
        } finally {
            setLoading(false);
        }
    };

    const fetchOtherVehicles = async () => {
        try {
            const response = await apiFetch(`${API}/other-vehicles`);
            const data = await response.json();
            const vehicleList = Array.isArray(data) ? data : [];
            setOtherVehicles(vehicleList);

            // Sync the open modal's vehicle + taxValues with fresh data
            const currentSelected = selectedBusForTaxesRef.current;
            if (currentSelected) {
                const fresh = vehicleList.find(b => b._id === currentSelected._id);
                if (fresh) {
                    setSelectedBusForTaxes(fresh);
                    selectedBusForTaxesRef.current = fresh;
                    const updatedValues = {};
                    (fresh.taxes || []).forEach(tax => {
                        updatedValues[tax.taxHeader] = {
                            amount: tax.amount.toString(),
                            endDate: tax.endDate ? new Date(tax.endDate).toISOString().slice(0, 10) : ''
                        };
                    });
                    setTaxValues(updatedValues);
                }
            }

            return vehicleList;
        } catch (error) {
            console.error('Error fetching other vehicles:', error);
            setOtherVehicles([]);
            return [];
        } finally {
            setLoading(false);
        }
    };

    const fetchRoutes = async () => {
        try {
            const response = await apiFetch(`${API}/routes`);
            const data = await response.json();
            setRoutes(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error('Error fetching routes:', error);
            setRoutes([]);
        }
    };

    const loadDrivers = async () => {
        setDriversLoading(true);
        try {
            const adminInfo = JSON.parse(localStorage.getItem('adminInfo'));
            const token = adminInfo?.token;

            if (!token) {
                console.error('No token found in localStorage');
                setDrivers([]);
                return [];
            }

            const response = await apiFetch(`${API}/employees/drivers`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            const data = await response.json();
            const list = Array.isArray(data) ? data : [];
            setDrivers(list);
            return list;
        } catch (error) {
            console.error('Error fetching drivers:', error);
            setDrivers([]);
            return [];
        } finally {
            setDriversLoading(false);
        }
    };

    const loadCleaners = async () => {
        setCleanersLoading(true);
        try {
            const adminInfo = JSON.parse(localStorage.getItem('adminInfo'));
            const token = adminInfo?.token;

            if (!token) {
                setCleaners([]);
                return [];
            }

            const response = await apiFetch(`${API}/employees/cleaners`, {
                headers: {
                    'Authorization': `Bearer ${token}`
                }
            });
            const data = await response.json();
            const list = Array.isArray(data) ? data : [];
            setCleaners(list);
            return list;
        } catch (error) {
            console.error('Error fetching cleaners:', error);
            setCleaners([]);
            return [];
        } finally {
            setCleanersLoading(false);
        }
    };

    const fetchCampuses = async () => {
        try {
            const response = await apiFetch(`${API}/campuses`);
            const data = await response.json();
            setCampuses(Array.isArray(data) ? data : []);
        } catch (error) {
            console.error('Error fetching campuses:', error);
        }
    };

    const fetchTaxHeaders = async () => {
        setTaxHeadersLoading(true);
        try {
            const response = await apiFetch(`${API}/tax-headers`);
            const data = await response.json();
            const list = Array.isArray(data) ? data : [];
            setTaxHeaders(list);
            setSelectedFormHeaderId((prev) => {
                const hasConfig = (h) => (Array.isArray(h.fields) && h.fields.length > 0) || (Array.isArray(h.busAssignments) && h.busAssignments.length > 0);
                if (prev && list.some((h) => h._id === prev && hasConfig(h))) {
                    return prev;
                }
                const firstConfigured = list.find(hasConfig);
                return firstConfigured ? firstConfigured._id : '';
            });
        } catch (error) {
            console.error('Error fetching tax headers:', error);
            setTaxHeaders([]);
        } finally {
            setTaxHeadersLoading(false);
        }
    };

    const fetchSmsTemplates = async () => {
        try {
            const response = await apiFetch(`${API}/communications/templates`);
            if (response.ok) {
                const json = await response.json();
                setSmsTemplates(Array.isArray(json.data) ? json.data : []);
            }
        } catch (error) {
            console.error('Error fetching SMS templates:', error);
        }
    };

    const handleTriggerDueCheck = async () => {
        setTriggeringDueCheck(true);
        setDueCheckFeedback({ text: '', type: '' });
        try {
            const response = await apiFetch(`${API}/tax-headers/check-due-notifications`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({})
            });
            const data = await response.json().catch(() => ({}));
            if (response.ok && data.summary) {
                const s = data.summary;
                setDueCheckFeedback({
                    text: `Checked ${s.checkedHeaders} tax/due(s), ${s.checkedAssignments} bus assignment(s): ${s.sentCount} sent, ${s.skippedCount} skipped, ${s.failedCount} failed.`,
                    type: s.failedCount > 0 ? 'error' : 'success'
                });
                fetchNotifConfigAndLogs();
            } else {
                setDueCheckFeedback({
                    text: data.message || 'Failed to run due-date notification check.',
                    type: 'error'
                });
            }
        } catch (error) {
            setDueCheckFeedback({
                text: error.message || 'Failed to run due-date notification check.',
                type: 'error'
            });
        } finally {
            setTriggeringDueCheck(false);
        }
    };

    const fetchNotifConfigAndLogs = async () => {
        setNotifConfigLoading(true);
        try {
            const [cfgRes, logsRes] = await Promise.all([
                apiFetch(`${API}/tax-headers/notification-config`),
                apiFetch(`${API}/tax-headers/notification-logs?limit=20`)
            ]);
            if (cfgRes.ok) {
                const cfg = await cfgRes.json();
                setNotifRecipients(Array.isArray(cfg.recipients) ? cfg.recipients : []);
            }
            if (logsRes.ok) {
                const logs = await logsRes.json();
                setNotifLogs(Array.isArray(logs) ? logs : []);
            }
        } catch (error) {
            console.error('Error loading notification config/logs:', error);
        } finally {
            setNotifConfigLoading(false);
        }
    };

    const fetchNotifUsers = async () => {
        setNotifUsersLoading(true);
        try {
            const res = await apiFetch(`${API}/tax-headers/notification-users`);
            if (res.ok) {
                const users = await res.json();
                setNotifUsers(Array.isArray(users) ? users : []);
            }
        } catch (error) {
            console.error('Error loading users for notification service:', error);
        } finally {
            setNotifUsersLoading(false);
        }
    };

    const toggleNotifRecipient = (user) => {
        const uid = String(user._id);
        setNotifRecipients((prev) => {
            const exists = prev.some((r) => String(r.userId) === uid);
            if (exists) {
                return prev.filter((r) => String(r.userId) !== uid);
            }
            return [
                ...prev,
                {
                    userId: uid,
                    name: user.employee_name || user.name || user.username || '',
                    empNo: user.emp_no || '',
                    email: user.email || '',
                    phone: user.phone || '',
                    roles: Array.isArray(user.roles) ? user.roles : [],
                    isSuperAdmin: Boolean(user.is_superadmin)
                }
            ];
        });
    };

    const handleSaveNotifRecipients = async () => {
        setSavingNotifConfig(true);
        setNotifConfigFeedback({ text: '', type: '' });
        try {
            const res = await apiFetch(`${API}/tax-headers/notification-config`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ recipients: notifRecipients })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                setNotifRecipients(Array.isArray(data.recipients) ? data.recipients : notifRecipients);
                setNotifConfigFeedback({
                    text: `Saved ${Array.isArray(data.recipients) ? data.recipients.length : notifRecipients.length} recipient(s). Only these users will receive tax due reminders.`,
                    type: 'success'
                });
            } else {
                setNotifConfigFeedback({ text: data.message || 'Failed to save recipients.', type: 'error' });
            }
        } catch (error) {
            setNotifConfigFeedback({ text: error.message || 'Failed to save recipients.', type: 'error' });
        } finally {
            setSavingNotifConfig(false);
        }
    };

    const fetchTaxDueEntries = async (headerId) => {
        if (!headerId) {
            setDueEntries([]);
            return;
        }
        setDueEntriesLoading(true);
        try {
            const response = await apiFetch(`${API}/tax-headers/${headerId}/entries`);
            const data = await response.json();
            setDueEntries(response.ok && Array.isArray(data) ? data : []);
        } catch (error) {
            console.error('Error fetching tax/due entries:', error);
            setDueEntries([]);
        } finally {
            setDueEntriesLoading(false);
        }
    };

    useEffect(() => {
        if (activeTab === TABS.taxHeaders && selectedFormHeaderId) {
            fetchTaxDueEntries(selectedFormHeaderId);
        }
    }, [activeTab, selectedFormHeaderId]);

    const busWiseRegistry = React.useMemo(() => {
        const busMap = new Map();

        (Array.isArray(buses) ? buses : []).forEach((bus) => {
            const key = String(bus._id || bus.busNumber || '');
            if (!key) return;
            busMap.set(key, {
                busKey: key,
                busId: bus._id || '',
                busNumber: bus.busNumber || '',
                busRecord: bus,
                attachedForms: []
            });
        });

        (Array.isArray(taxHeaders) ? taxHeaders : []).forEach((header) => {
            const assignments = Array.isArray(header.busAssignments) ? header.busAssignments : [];
            assignments.forEach((assignment) => {
                const rawBusId = assignment.busId && typeof assignment.busId === 'object' ? assignment.busId._id : assignment.busId;
                const matchedBus = buses.find(
                    (b) => (rawBusId && String(b._id) === String(rawBusId)) || (assignment.busNumber && b.busNumber === assignment.busNumber)
                );
                const key = String(matchedBus?._id || rawBusId || assignment.busNumber || '');
                if (!key) return;
                if (!busMap.has(key)) {
                    busMap.set(key, {
                        busKey: key,
                        busId: matchedBus?._id || rawBusId || '',
                        busNumber: matchedBus?.busNumber || assignment.busNumber || '',
                        busRecord: matchedBus || null,
                        attachedForms: []
                    });
                }
                const entry = busMap.get(key);
                if (!entry.attachedForms.some((f) => String(f.header._id) === String(header._id))) {
                    entry.attachedForms.push({ header, assignment });
                }
            });
        });

        return Array.from(busMap.values()).sort((a, b) =>
            (a.busNumber || '').localeCompare(b.busNumber || '', undefined, { numeric: true })
        );
    }, [taxHeaders, buses]);

    const busWiseAssignedCount = React.useMemo(
        () => busWiseRegistry.filter((item) => item.attachedForms.length > 0).length,
        [busWiseRegistry]
    );

    const activeBusWiseEntry = React.useMemo(() => {
        if (busWiseRegistry.length === 0) return null;
        return busWiseRegistry.find((item) => item.busKey === selectedBusWiseId) || busWiseRegistry[0];
    }, [busWiseRegistry, selectedBusWiseId]);

    const fetchBusWiseEntries = async (attachedForms) => {
        if (!Array.isArray(attachedForms) || attachedForms.length === 0) {
            setBusWiseEntriesByHeader({});
            return;
        }
        setBusWiseEntriesLoading(true);
        try {
            const results = await Promise.all(
                attachedForms.map(async ({ header }) => {
                    const res = await apiFetch(`${API}/tax-headers/${header._id}/entries`);
                    const data = await res.json().catch(() => []);
                    return [header._id, res.ok && Array.isArray(data) ? data : []];
                })
            );
            setBusWiseEntriesByHeader(Object.fromEntries(results));
        } catch (error) {
            console.error('Error fetching bus-wise tax entries:', error);
            setBusWiseEntriesByHeader({});
        } finally {
            setBusWiseEntriesLoading(false);
        }
    };

    useEffect(() => {
        if (busWiseRegistry.length === 0) {
            if (selectedBusWiseId) setSelectedBusWiseId('');
            return;
        }
        const exists = busWiseRegistry.some((item) => item.busKey === selectedBusWiseId);
        if (!exists) {
            setSelectedBusWiseId(busWiseRegistry[0].busKey);
        }
    }, [busWiseRegistry, selectedBusWiseId]);

    useEffect(() => {
        setBusWiseDraftByHeader({});
    }, [selectedBusWiseId]);

    useEffect(() => {
        if (activeTab === TABS.taxHeaders && taxesDuesSubTab === 'busWise' && activeBusWiseEntry) {
            fetchBusWiseEntries(activeBusWiseEntry.attachedForms);
        }
    }, [activeTab, taxesDuesSubTab, activeBusWiseEntry?.busKey, taxHeaders]);

    useEffect(() => {
        fetchBuses();
        fetchOtherVehicles();
        fetchRoutes();
        loadDrivers();
        loadCleaners();
        fetchTaxHeaders();
        fetchCampuses();
    }, []);

    const filteredBuses = (selectedCampusFilter
        ? buses.filter((bus) => campusIdsMatch(getCampusId(bus.campus), selectedCampusFilter))
        : buses
    ).filter((bus) => {
        const searchLower = searchQuery.toLowerCase();
        return (
            (bus.busNumber || '').toLowerCase().includes(searchLower) ||
            (bus.vehicleModel || '').toLowerCase().includes(searchLower) ||
            (bus.type || '').toLowerCase().includes(searchLower) ||
            (bus.driverName || '').toLowerCase().includes(searchLower)
        );
    });

    const staffFilteredBuses = filteredBuses.filter((bus) => {
        if (staffAssignmentFilter === 'unassigned') {
            return !bus.driverName || !bus.attendantName;
        }
        if (staffAssignmentFilter === 'no_driver') {
            return !bus.driverName;
        }
        if (staffAssignmentFilter === 'no_cleaner') {
            return !bus.attendantName;
        }
        return true;
    });

    const adminInfo = JSON.parse(localStorage.getItem('adminInfo') || '{}');
    const userCampuses = adminInfo.campuses || [];
    const isSuperAdmin = adminInfo.role === 'admin' || (adminInfo.roles && adminInfo.roles.includes('superadmin'));

    const allowedCampuses = filterCampusesForUser(campuses, userCampuses, isSuperAdmin);

    useEffect(() => {
        if (campuses.length > 0 && !isSuperAdmin && userCampuses.length === 1) {
            setSelectedCampusFilter(String(userCampuses[0]));
        }
    }, [campuses]);

    const buildStaffDraft = (bus) => ({
        driverName: bus.driverName || '',
        attendantName: bus.attendantName || '',
        driverExitDate: todayDateInput(),
        driverEntryDate: todayDateInput(),
        cleanerExitDate: todayDateInput(),
        cleanerEntryDate: todayDateInput(),
    });

    useEffect(() => {
        if (!buses.length) return;
        setStaffDrafts(Object.fromEntries(buses.map((bus) => [bus._id, buildStaffDraft(bus)])));
    }, [buses]);

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setFormData(prev => ({
            ...prev,
            [name]: type === 'checkbox' ? checked : value
        }));
    };

    const formatDateForInput = (value) => {
        if (!value) return '';
        try {
            return new Date(value).toISOString().slice(0, 10);
        } catch {
            return '';
        }
    };

    const handleEdit = (vehicle, e) => {
        e.stopPropagation();
        const isOther = otherVehicles.some(v => v._id === vehicle._id);
        setIsOtherVehicleMode(isOther);
        setFormData({
            busNumber: isOther ? vehicle.vehicleNumber : vehicle.busNumber,
            capacity: vehicle.capacity,
            type: vehicle.type,
            vehicleModel: vehicle.vehicleModel || '',
            registrationDate: formatDateForInput(vehicle.registrationDate),
            status: vehicle.status,
            campus: getCampusId(vehicle.campus) || '',
            driverName: vehicle.driverName || '',
            attendantName: vehicle.attendantName || '',
            hasFuelSensor: Boolean(vehicle.hasFuelSensor)
        });
        setEditingId(vehicle._id);
        setIsModalOpen(true);
    };

    const handleDelete = async (id, e) => {
        e.stopPropagation();
        const isOther = otherVehicles.some(v => v._id === id);
        const nameLabel = isOther ? 'vehicle' : 'bus';
        if (!window.confirm(`Are you sure you want to delete this ${nameLabel}?`)) return;

        try {
            const baseUrl = isOther ? `${API}/other-vehicles` : `${API}/buses`;
            const response = await apiFetch(`${baseUrl}/${id}`, {
                method: 'DELETE'
            });

            if (response.ok) {
                if (isOther) {
                    fetchOtherVehicles();
                } else {
                    fetchBuses();
                }
            } else {
                alert(`Failed to delete ${nameLabel}`);
            }
        } catch (error) {
            console.error(`Error deleting ${nameLabel}:`, error);
            alert(`Error deleting ${nameLabel}`);
        }
    };

    const handleCloseModal = () => {
        setIsModalOpen(false);
        setEditingId(null);
        setIsOtherVehicleMode(false);
        setFormData({
            busNumber: '',
            capacity: '',
            type: 'Standard',
            vehicleModel: '',
            registrationDate: '',
            status: 'Active',
            campus: '',
            driverName: '',
            attendantName: '',
            hasFuelSensor: false
        });
    };

    const handleStaffDraftChange = (busId, field, value) => {
        setStaffDrafts((prev) => ({
            ...prev,
            [busId]: {
                ...(prev[busId] || buildStaffDraft({ driverName: '', attendantName: '' })),
                [field]: value,
            },
        }));
    };

    const handleStaffDraftDateChange = (busId, field, value) => {
        setStaffDrafts((prev) => ({
            ...prev,
            [busId]: { ...prev[busId], [field]: value },
        }));
    };

    const handleDismissStaffChanges = (bus) => {
        setStaffDrafts((prev) => ({
            ...prev,
            [bus._id]: buildStaffDraft(bus),
        }));
    };

    const hasStaffDraftChanges = (bus) => {
        const draft = staffDrafts[bus._id] || {
            driverName: bus.driverName || '',
            attendantName: bus.attendantName || '',
        };
        return (
            normalizeStaffName(draft.driverName) !== normalizeStaffName(bus.driverName) ||
            normalizeStaffName(draft.attendantName) !== normalizeStaffName(bus.attendantName)
        );
    };

    const handleStaffSaveClick = async (bus) => {
        const draft = staffDrafts[bus._id] || buildStaffDraft(bus);
        const driverChanged = normalizeStaffName(draft.driverName) !== normalizeStaffName(bus.driverName);
        const cleanerChanged = normalizeStaffName(draft.attendantName) !== normalizeStaffName(bus.attendantName);

        if (!driverChanged && !cleanerChanged) {
            alert('No changes to save for this bus.');
            return;
        }

        if (driverChanged) {
            if (bus.driverName && !draft.driverExitDate) {
                alert('Please set the exit date for the previous driver.');
                return;
            }
            if (draft.driverName && !draft.driverEntryDate) {
                alert('Please set the entry date for the new driver.');
                return;
            }
        }
        if (cleanerChanged) {
            if (bus.attendantName && !draft.cleanerExitDate) {
                alert('Please set the exit date for the previous cleaner.');
                return;
            }
            if (draft.attendantName && !draft.cleanerEntryDate) {
                alert('Please set the entry date for the new cleaner.');
                return;
            }
        }

        const staffChanges = {};
        if (driverChanged) {
            staffChanges.driver = {
                previousName: bus.driverName || null,
                newName: draft.driverName || null,
                exitDate: bus.driverName ? draft.driverExitDate : null,
                entryDate: draft.driverName ? draft.driverEntryDate : null,
                empNo: matchStaffByName(drivers, draft.driverName)?.emp_no || null,
            };
        }
        if (cleanerChanged) {
            staffChanges.cleaner = {
                previousName: bus.attendantName || null,
                newName: draft.attendantName || null,
                exitDate: bus.attendantName ? draft.cleanerExitDate : null,
                entryDate: draft.attendantName ? draft.cleanerEntryDate : null,
                empNo: matchStaffByName(cleaners, draft.attendantName)?.emp_no || null,
            };
        }

        setAssigningStaffBusId(bus._id);
        try {
            const response = await apiFetch(`${API}/buses/${bus._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ staffChanges }),
            });
            if (response.ok) {
                fetchBuses();
            } else {
                const data = await response.json().catch(() => ({}));
                alert(data.message || 'Failed to update staff assignment');
            }
        } catch (error) {
            console.error('Error assigning staff:', error);
            alert('Error updating staff assignment');
        } finally {
            setAssigningStaffBusId(null);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();

        try {
            const baseUrl = isOtherVehicleMode ? `${API}/other-vehicles` : `${API}/buses`;
            const url = editingId
                ? `${baseUrl}/${editingId}`
                : baseUrl;

            const method = editingId ? 'PUT' : 'POST';

            const payload = { ...formData };
            if (isOtherVehicleMode) {
                payload.vehicleNumber = payload.busNumber;
                delete payload.busNumber;
            }

            const response = await apiFetch(url, {
                method: method,
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(payload)
            });

            if (response.ok) {
                handleCloseModal();
                if (isOtherVehicleMode) {
                    fetchOtherVehicles();
                } else {
                    fetchBuses();
                }
            } else {
                const errData = await response.json().catch(() => ({}));
                alert(errData.message || `Failed to ${editingId ? 'update' : 'create'} ${isOtherVehicleMode ? 'vehicle' : 'bus'}`);
            }
        } catch (error) {
            console.error(`Error ${editingId ? 'updating' : 'creating'} ${isOtherVehicleMode ? 'vehicle' : 'bus'}:`, error);
            alert(`Error ${editingId ? 'updating' : 'creating'} ${isOtherVehicleMode ? 'vehicle' : 'bus'}`);
        }
    };

    const handleOpenTaxesModal = (bus) => {
        setSelectedBusForTaxes(bus);
        selectedBusForTaxesRef.current = bus;
        // Initialize tax values for the selected bus
        const initialValues = {};
        bus.taxes.forEach(tax => {
            initialValues[tax.taxHeader] = {
                amount: tax.amount.toString(),
                endDate: tax.endDate ? new Date(tax.endDate).toISOString().slice(0, 10) : ''
            };
        });
        setTaxValues(initialValues);
        setIsTaxesModalOpen(true);
    };

    const handleCloseTaxesModal = () => {
        setIsTaxesModalOpen(false);
        setSelectedBusForTaxes(null);
        selectedBusForTaxesRef.current = null;
        setTaxValues({});
    };

    // Table-based tax editing
     const handleUpdateTaxInTable = async (taxId, taxData) => {
         if (!selectedBusForTaxes) return;
         
         const isOther = otherVehicles.some(v => v._id === selectedBusForTaxes._id);
         const baseUrl = isOther ? `${API}/other-vehicles/${selectedBusForTaxes._id}/taxes` : `${API}/buses/${selectedBusForTaxes._id}/taxes`;
         
         try {
             const response = await apiFetch(`${baseUrl}/${taxId}`, {
                 method: 'PUT',
                 headers: { 'Content-Type': 'application/json' },
                 body: JSON.stringify({
                     taxHeader: taxData.taxHeader,
                     amount: parseFloat(taxData.amount),
                     endDate: taxData.endDate
                 })
             });
             
             if (response.ok) {
                 if (isOther) {
                     await fetchOtherVehicles();
                 } else {
                     await fetchBuses();
                 }
             } else {
                 const errorData = await response.json();
                 alert(errorData.message || `Failed to update tax: ${errorData.message}`);
             }
         } catch (error) {
             console.error('Error updating tax:', error);
             alert('Error updating tax');
         }
     };
     
     const handleAddTaxInTable = async (taxData) => {
         if (!selectedBusForTaxes) return;
         
         const isOther = otherVehicles.some(v => v._id === selectedBusForTaxes._id);
         const baseUrl = isOther ? `${API}/other-vehicles/${selectedBusForTaxes._id}/taxes` : `${API}/buses/${selectedBusForTaxes._id}/taxes`;
         
         try {
             const response = await apiFetch(baseUrl, {
                 method: 'POST',
                 headers: { 'Content-Type': 'application/json' },
                 body: JSON.stringify({
                     taxHeader: taxData.taxHeader,
                     amount: parseFloat(taxData.amount),
                     endDate: taxData.endDate
                 })
             });
             
             if (response.ok) {
                 if (isOther) {
                     await fetchOtherVehicles();
                 } else {
                     await fetchBuses();
                 }
             } else {
                 const errorData = await response.json();
                 alert(errorData.message || `Failed to add tax: ${errorData.message}`);
             }
         } catch (error) {
             console.error('Error adding tax:', error);
             alert('Error adding tax');
          }
      };

    const handleOpenTaxHeaderModal = (taxHeader = null) => {
        if (smsTemplates.length === 0) {
            fetchSmsTemplates();
        }
        if (taxHeader) {
            setEditingTaxHeaderId(taxHeader._id);
            setSelectedFormHeaderId(taxHeader._id);
            setDueFormValues({});
            setDueFormBusId('');
            setDueFormDueDate('');
            setEditingDueEntryId(null);
            setDueFormFeedback({ text: '', type: '' });
            fetchTaxDueEntries(taxHeader._id);
            const dn = taxHeader.dueNotification || {};
            setNewTaxHeader({
                taxName: taxHeader.taxName,
                description: taxHeader.description || '',
                defaultAmount: taxHeader.defaultAmount || '',
                isActive: taxHeader.isActive,
                hasDueDate: Boolean(taxHeader.hasDueDate),
                fromDate: taxHeader.fromDate || '',
                toDate: taxHeader.toDate || '',
                dueNotification: {
                    enabled: Boolean(dn.enabled),
                    remindBeforeDaysText: Array.isArray(dn.remindBeforeDays) && dn.remindBeforeDays.length > 0
                        ? dn.remindBeforeDays.join(', ')
                        : '7, 3, 1, 0',
                    notifyOverdue: Boolean(dn.notifyOverdue),
                    emailEnabled: dn.channels?.email !== false,
                    smsEnabled: Boolean(dn.channels?.sms),
                    recipientEmailsText: Array.isArray(dn.recipientEmails) ? dn.recipientEmails.join(', ') : '',
                    recipientPhonesText: Array.isArray(dn.recipientPhones) ? dn.recipientPhones.join(', ') : '',
                    notifyAllAdmins: dn.notifyAllAdmins !== false,
                    smsTemplateId: dn.smsTemplateId || ''
                },
                fields: Array.isArray(taxHeader.fields)
                    ? taxHeader.fields.map((f) => ({
                        key: f.key || '',
                        label: f.label || '',
                        type: f.type || 'text',
                        required: Boolean(f.required),
                        optionsText: Array.isArray(f.options) ? f.options.join(', ') : ''
                    }))
                    : []
            });
        } else {
            setEditingTaxHeaderId(null);
            setNewTaxHeader(createEmptyTaxHeader());
        }
        setIsTaxHeaderModalOpen(true);
    };

    const handleCloseTaxHeaderModal = () => {
        setIsTaxHeaderModalOpen(false);
        setEditingTaxHeaderId(null);
        setDueFormValues({});
        setDueFormBusId('');
        setDueFormDueDate('');
        setEditingDueEntryId(null);
        setDueFormFeedback({ text: '', type: '' });
        setNewTaxHeader(createEmptyTaxHeader());
    };

    const handleAddBuilderField = () => {
        setNewTaxHeader((prev) => ({
            ...prev,
            fields: [
                ...(prev.fields || []),
                { key: '', label: '', type: 'text', required: false, optionsText: '' }
            ]
        }));
    };

    const handleUpdateBuilderField = (idx, patch) => {
        setNewTaxHeader((prev) => ({
            ...prev,
            fields: (prev.fields || []).map((field, i) => (i === idx ? { ...field, ...patch } : field))
        }));
    };

    const handleRemoveBuilderField = (idx) => {
        setNewTaxHeader((prev) => ({
            ...prev,
            fields: (prev.fields || []).filter((_, i) => i !== idx)
        }));
    };

    const handleAddOrUpdateTaxHeader = async () => {
        if (!newTaxHeader.taxName.trim()) {
            alert('Please fill in tax name');
            return;
        }

        const preparedFields = (newTaxHeader.fields || [])
            .map((f) => ({
                key: f.key || undefined,
                label: (f.label || '').trim(),
                type: f.type || 'text',
                required: Boolean(f.required),
                options: f.type === 'select'
                    ? String(f.optionsText || '').split(',').map((o) => o.trim()).filter(Boolean)
                    : []
            }))
            .filter((f) => f.label);

        try {
            const url = editingTaxHeaderId
                ? `${API}/tax-headers/${editingTaxHeaderId}`
                : `${API}/tax-headers`;

            const method = editingTaxHeaderId ? 'PUT' : 'POST';

            const dn = newTaxHeader.dueNotification || {};
            const remindBeforeDays = String(dn.remindBeforeDaysText || '7,3,1,0')
                .split(/[,;\s]+/)
                .map((s) => Number(s.trim()))
                .filter((n) => Number.isFinite(n) && n >= 0 && n <= 365);

            const payload = {
                taxName: newTaxHeader.taxName.trim(),
                description: newTaxHeader.description.trim(),
                defaultAmount: newTaxHeader.defaultAmount ? parseFloat(newTaxHeader.defaultAmount) : 0,
                isActive: newTaxHeader.isActive,
                hasDueDate: Boolean(newTaxHeader.hasDueDate),
                fromDate: newTaxHeader.fromDate || '',
                toDate: newTaxHeader.toDate || '',
                dueNotification: {
                    enabled: Boolean(newTaxHeader.hasDueDate && dn.enabled),
                    remindBeforeDays: remindBeforeDays.length > 0 ? remindBeforeDays : [7, 3, 1, 0],
                    notifyOverdue: Boolean(dn.notifyOverdue),
                    channels: {
                        email: Boolean(dn.emailEnabled),
                        sms: Boolean(dn.smsEnabled)
                    },
                    recipientEmails: String(dn.recipientEmailsText || '').split(/[,;\n]+/).map((e) => e.trim()).filter(Boolean),
                    recipientPhones: String(dn.recipientPhonesText || '').split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean),
                    notifyAllAdmins: dn.notifyAllAdmins !== false,
                    smsTemplateId: dn.smsTemplateId || null
                },
                fields: preparedFields
            };

            const response = await apiFetch(url, {
                method: method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });

            if (response.ok) {
                const savedHeader = await response.json();
                await fetchTaxHeaders();
                const hasConfig = savedHeader?._id && ((Array.isArray(savedHeader.fields) && savedHeader.fields.length > 0) || (Array.isArray(savedHeader.busAssignments) && savedHeader.busAssignments.length > 0));
                if (hasConfig) {
                    setSelectedFormHeaderId(savedHeader._id);
                    setDueFormValues({});
                    setDueFormBusId('');
                    setDueFormDueDate('');
                    setEditingDueEntryId(null);
                }
                handleCloseTaxHeaderModal();
            } else {
                const errJson = await response.json().catch(() => ({}));
                alert(errJson.message || `Failed to ${editingTaxHeaderId ? 'update' : 'add'} tax header`);
            }
        } catch (error) {
            console.error(`Error ${editingTaxHeaderId ? 'updating' : 'adding'} tax header:`, error);
            alert(`Error ${editingTaxHeaderId ? 'updating' : 'adding'} tax header`);
        }
    };

    const handleDeleteTaxHeader = async (id) => {
        if (!window.confirm('Are you sure you want to delete this tax header?')) return;

        try {
            const response = await apiFetch(`${API}/tax-headers/${id}`, {
                method: 'DELETE'
            });

            if (response.ok) {
                if (selectedFormHeaderId === id) {
                    setSelectedFormHeaderId('');
                    setDueFormValues({});
                    setDueFormBusId('');
                    setDueFormDueDate('');
                    setDueEntries([]);
                }
                fetchTaxHeaders();
            } else {
                alert('Failed to delete tax header');
            }
        } catch (error) {
            console.error('Error deleting tax header:', error);
            alert('Error deleting tax header');
        }
    };

    const handleSubmitDueEntry = async (header) => {
        if (!header?._id) return;
        const assignedList = Array.isArray(header.busAssignments) ? header.busAssignments : [];
        const selectedAssigned = assignedList.find((b) => String(b.busId) === String(dueFormBusId));
        if (assignedList.length > 0 && !selectedAssigned) {
            setDueFormFeedback({ text: 'Please select a bus.', type: 'error' });
            return;
        }
        setDueFormFeedback({ text: '', type: '' });
        setDueFormSubmitting(true);
        try {
            const url = editingDueEntryId
                ? `${API}/tax-headers/entries/${editingDueEntryId}`
                : `${API}/tax-headers/${header._id}/entries`;
            const method = editingDueEntryId ? 'PUT' : 'POST';

            const res = await apiFetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    busId: selectedAssigned?.busId || null,
                    busNumber: selectedAssigned?.busNumber || '',
                    dueDate: dueFormDueDate || selectedAssigned?.dueDate || '',
                    values: dueFormValues
                })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                setDueFormValues({});
                setDueFormBusId('');
                setDueFormDueDate('');
                setEditingDueEntryId(null);
                setDueFormFeedback({
                    text: editingDueEntryId ? 'Entry updated successfully.' : 'Entry saved successfully.',
                    type: 'success'
                });
                await fetchTaxDueEntries(header._id);
            } else {
                setDueFormFeedback({ text: data.message || 'Failed to save entry.', type: 'error' });
            }
        } catch (error) {
            console.error('Error saving tax/due entry:', error);
            setDueFormFeedback({ text: 'Error saving entry.', type: 'error' });
        } finally {
            setDueFormSubmitting(false);
        }
    };

    const handleEditDueEntry = (entry) => {
        setEditingDueEntryId(entry._id);
        setDueFormValues({ ...(entry.values || {}) });
        setDueFormBusId(entry.busId ? String(entry.busId) : '');
        setDueFormDueDate(entry.dueDate || '');
        setDueFormFeedback({ text: '', type: '' });
    };

    const handleDeleteDueEntry = async (entryId, headerId) => {
        if (!window.confirm('Are you sure you want to delete this entry?')) return;
        try {
            const res = await apiFetch(`${API}/tax-headers/entries/${entryId}`, { method: 'DELETE' });
            if (res.ok) {
                if (editingDueEntryId === entryId) {
                    setEditingDueEntryId(null);
                    setDueFormValues({});
                }
                await fetchTaxDueEntries(headerId);
            } else {
                alert('Failed to delete entry');
            }
        } catch (error) {
            console.error('Error deleting entry:', error);
            alert('Error deleting entry');
        }
    };

    const updateBusWiseDraft = (headerId, updater) => {
        setBusWiseDraftByHeader((prev) => {
            const current = prev[headerId] || { values: {}, dueDate: undefined, fromDate: undefined, toDate: undefined, price: undefined, documentUrl: undefined, documentName: undefined, editingEntryId: null, feedback: { text: '', type: '' } };
            const next = typeof updater === 'function' ? updater(current) : { ...current, ...updater };
            return { ...prev, [headerId]: next };
        });
    };

    const handleUploadTaxDocument = async (file) => {
        if (!file) return null;
        const formData = new FormData();
        formData.append('file', file);
        const res = await apiFetch(`${API}/tax-headers/upload`, {
            method: 'POST',
            body: formData
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            throw new Error(data.message || 'Failed to upload file');
        }
        return data;
    };

    const refreshHeaderEntriesEverywhere = async (headerId) => {
        try {
            const res = await apiFetch(`${API}/tax-headers/${headerId}/entries`);
            const data = await res.json().catch(() => []);
            const entries = res.ok && Array.isArray(data) ? data : [];
            setBusWiseEntriesByHeader((prev) => ({ ...prev, [headerId]: entries }));
            if (selectedFormHeaderId === headerId) {
                setDueEntries(entries);
            }
        } catch (error) {
            console.error('Error refreshing header entries:', error);
        }
    };

    const handleSubmitBusWiseEntry = async (header, assignment, busItem) => {
        if (!header?._id || !busItem) return;
        const draft = busWiseDraftByHeader[header._id] || {};
        const effectiveFromDate = draft.fromDate !== undefined ? draft.fromDate : (assignment?.fromDate || '');
        const effectiveToDate = draft.toDate !== undefined ? draft.toDate : (assignment?.toDate || assignment?.dueDate || '');
        const effectiveDueDate = draft.dueDate !== undefined ? draft.dueDate : (effectiveToDate || assignment?.dueDate || '');
        const effectivePriceRaw = draft.price !== undefined ? draft.price : (assignment?.price ?? header?.defaultAmount ?? '');
        const parsedPrice = effectivePriceRaw !== '' && effectivePriceRaw !== null && effectivePriceRaw !== undefined && Number.isFinite(Number(effectivePriceRaw))
            ? Number(effectivePriceRaw)
            : null;
        const effectiveDocUrl = draft.documentUrl !== undefined ? draft.documentUrl : (assignment?.documentUrl || '');
        const effectiveDocName = draft.documentName !== undefined ? draft.documentName : (assignment?.documentName || '');
        updateBusWiseDraft(header._id, { feedback: { text: '', type: '' } });
        setBusWiseSubmittingHeaderId(header._id);
        try {
            const url = draft.editingEntryId
                ? `${API}/tax-headers/entries/${draft.editingEntryId}`
                : `${API}/tax-headers/${header._id}/entries`;
            const method = draft.editingEntryId ? 'PUT' : 'POST';
            const res = await apiFetch(url, {
                method,
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    busId: busItem.busId || null,
                    busNumber: busItem.busNumber || '',
                    dueDate: effectiveDueDate,
                    fromDate: effectiveFromDate,
                    toDate: effectiveToDate,
                    price: parsedPrice,
                    documentUrl: effectiveDocUrl,
                    documentName: effectiveDocName,
                    values: draft.values || {}
                })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok) {
                updateBusWiseDraft(header._id, {
                    values: {},
                    dueDate: undefined,
                    fromDate: undefined,
                    toDate: undefined,
                    price: undefined,
                    documentUrl: undefined,
                    documentName: undefined,
                    editingEntryId: null,
                    feedback: {
                        text: draft.editingEntryId ? 'Entry updated successfully.' : 'Entry saved successfully.',
                        type: 'success'
                    }
                });
                if (draft.fromDate !== undefined || draft.toDate !== undefined || draft.dueDate !== undefined || draft.price !== undefined || draft.documentUrl !== undefined) {
                    const nextAssignments = (Array.isArray(header.busAssignments) ? header.busAssignments : []).map((a) => {
                        const aId = String(a.busId && typeof a.busId === 'object' ? a.busId._id : a.busId);
                        if (aId === String(busItem.busId) || a.busNumber === busItem.busNumber) {
                            return {
                                busId: aId,
                                busNumber: a.busNumber,
                                dueDate: effectiveDueDate,
                                fromDate: effectiveFromDate,
                                toDate: effectiveToDate,
                                price: parsedPrice,
                                documentUrl: effectiveDocUrl,
                                documentName: effectiveDocName
                            };
                        }
                        return {
                            busId: aId,
                            busNumber: a.busNumber,
                            dueDate: a.dueDate || '',
                            fromDate: a.fromDate || '',
                            toDate: a.toDate || '',
                            price: a.price ?? null,
                            documentUrl: a.documentUrl || '',
                            documentName: a.documentName || ''
                        };
                    });
                    await apiFetch(`${API}/tax-headers/${header._id}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ busAssignments: nextAssignments })
                    });
                    await fetchTaxHeaders();
                }
                await refreshHeaderEntriesEverywhere(header._id);
            } else {
                updateBusWiseDraft(header._id, {
                    feedback: { text: data.message || 'Failed to save entry.', type: 'error' }
                });
            }
        } catch (error) {
            console.error('Error saving bus-wise tax entry:', error);
            updateBusWiseDraft(header._id, {
                feedback: { text: 'Error saving entry.', type: 'error' }
            });
        } finally {
            setBusWiseSubmittingHeaderId('');
        }
    };

    const handleEditBusWiseEntry = (headerId, entry) => {
        updateBusWiseDraft(headerId, {
            editingEntryId: entry._id,
            values: { ...(entry.values || {}) },
            dueDate: entry.dueDate || '',
            fromDate: entry.fromDate || '',
            toDate: entry.toDate || entry.dueDate || '',
            price: entry.price !== undefined && entry.price !== null ? String(entry.price) : '',
            documentUrl: entry.documentUrl || '',
            documentName: entry.documentName || '',
            feedback: { text: '', type: '' }
        });
    };

    const handleDeleteBusWiseEntry = async (headerId, entryId) => {
        if (!window.confirm('Are you sure you want to delete this entry?')) return;
        try {
            const res = await apiFetch(`${API}/tax-headers/entries/${entryId}`, { method: 'DELETE' });
            if (res.ok) {
                if (busWiseDraftByHeader[headerId]?.editingEntryId === entryId) {
                    updateBusWiseDraft(headerId, { editingEntryId: null, values: {}, dueDate: undefined });
                }
                await refreshHeaderEntriesEverywhere(headerId);
            } else {
                alert('Failed to delete entry');
            }
        } catch (error) {
            console.error('Error deleting bus-wise entry:', error);
            alert('Error deleting entry');
        }
    };

    const handleToggleBusWiseCheck = (busKey) => {
        setCheckedBusWiseKeys((prev) =>
            prev.includes(busKey) ? prev.filter((k) => k !== busKey) : [...prev, busKey]
        );
    };

    const handleApplyFormsToBuses = async (targetBuses) => {
        const selectedHeaderIds = Object.keys(assignSelectedFormDueDates);
        if (targetBuses.length === 0) {
            setAssignFormsFeedback({ text: 'Please select at least one bus on the left.', type: 'error' });
            return;
        }
        if (selectedHeaderIds.length === 0) {
            setAssignFormsFeedback({ text: 'Please select at least one tax/due to apply.', type: 'error' });
            return;
        }

        const missingDueDateHeader = selectedHeaderIds
            .map((id) => taxHeaders.find((h) => String(h._id) === String(id)))
            .find((h) => {
                if (!h?.hasDueDate) return false;
                const meta = assignSelectedFormMeta[h._id] || {};
                const toOrDue = String(meta.toDate || assignSelectedFormDueDates[h._id] || '').trim();
                return !toOrDue;
            });
        if (missingDueDateHeader) {
            setAssignFormsFeedback({
                text: `Please set a To Date (Due Date) for "${missingDueDateHeader.taxName}".`,
                type: 'error'
            });
            return;
        }

        setAssignFormsSubmitting(true);
        setAssignFormsFeedback({ text: '', type: '' });
        try {
            const updates = selectedHeaderIds.map(async (headerId) => {
                const header = taxHeaders.find((h) => String(h._id) === String(headerId));
                if (!header) return;
                const meta = assignSelectedFormMeta[headerId] || {};
                const fromDateToSet = String(meta.fromDate || '').trim();
                const toDateToSet = String(meta.toDate || '').trim();
                const dueDateToSet = toDateToSet || assignSelectedFormDueDates[headerId] || '';
                const rawPriceToSet = meta.price !== undefined ? meta.price : (header.defaultAmount ?? '');
                const parsedPriceToSet = rawPriceToSet !== '' && rawPriceToSet !== null && rawPriceToSet !== undefined && Number.isFinite(Number(rawPriceToSet))
                    ? Number(rawPriceToSet)
                    : null;
                const documentUrlToSet = String(meta.documentUrl || '').trim();
                const documentNameToSet = String(meta.documentName || '').trim();

                const existingMap = new Map(
                    (Array.isArray(header.busAssignments) ? header.busAssignments : []).map((a) => [
                        String(a.busId && typeof a.busId === 'object' ? a.busId._id : a.busId),
                        {
                            busId: String(a.busId && typeof a.busId === 'object' ? a.busId._id : a.busId),
                            busNumber: a.busNumber,
                            dueDate: a.dueDate || '',
                            fromDate: a.fromDate || '',
                            toDate: a.toDate || '',
                            price: a.price ?? null,
                            documentUrl: a.documentUrl || '',
                            documentName: a.documentName || ''
                        }
                    ])
                );

                targetBuses.forEach((busItem) => {
                    const bId = String(busItem.busId || busItem.busKey);
                    if (!bId || !busItem.busNumber) return;
                    const existing = existingMap.get(bId);
                    existingMap.set(bId, {
                        busId: bId,
                        busNumber: busItem.busNumber,
                        dueDate: dueDateToSet || existing?.dueDate || '',
                        fromDate: fromDateToSet || existing?.fromDate || '',
                        toDate: toDateToSet || existing?.toDate || '',
                        price: parsedPriceToSet !== null ? parsedPriceToSet : (existing?.price ?? null),
                        documentUrl: documentUrlToSet || existing?.documentUrl || '',
                        documentName: documentNameToSet || existing?.documentName || ''
                    });
                });

                const res = await apiFetch(`${API}/tax-headers/${header._id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        busAssignments: Array.from(existingMap.values())
                    })
                });
                if (!res.ok) {
                    const err = await res.json().catch(() => ({}));
                    throw new Error(err.message || `Failed to apply ${header.taxName}`);
                }

                const fieldValues = assignSelectedFormFieldValues[header._id] || {};
                const hasFilledValues = Object.values(fieldValues).some(
                    (v) => v !== undefined && v !== null && String(v).trim() !== ''
                );
                if (hasFilledValues || fromDateToSet || toDateToSet || documentUrlToSet || parsedPriceToSet !== null) {
                    await Promise.all(
                        targetBuses.map(async (busItem) => {
                            const entryRes = await apiFetch(`${API}/tax-headers/${header._id}/entries`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    busId: busItem.busId || busItem.busKey || null,
                                    busNumber: busItem.busNumber || '',
                                    dueDate: dueDateToSet,
                                    fromDate: fromDateToSet,
                                    toDate: toDateToSet,
                                    price: parsedPriceToSet,
                                    documentUrl: documentUrlToSet,
                                    documentName: documentNameToSet,
                                    values: fieldValues
                                })
                            });
                            if (!entryRes.ok) {
                                const err = await entryRes.json().catch(() => ({}));
                                throw new Error(err.message || `Failed to save ${header.taxName} fields`);
                            }
                        })
                    );
                }
            });

            await Promise.all(updates);
            await fetchTaxHeaders();
            setAssignSelectedFormDueDates({});
            setAssignSelectedFormMeta({});
            setAssignSelectedFormFieldValues({});
            setCheckedBusWiseKeys([]);
            setAttachModalSingleBusKey('');
            setAssignFormsFeedback({
                text: `Applied ${selectedHeaderIds.length} tax/due(s) to ${targetBuses.length} bus(es).`,
                type: 'success'
            });
        } catch (error) {
            console.error('Error applying taxes & dues to buses:', error);
            setAssignFormsFeedback({ text: error.message || 'Failed to apply taxes & dues.', type: 'error' });
        } finally {
            setAssignFormsSubmitting(false);
        }
    };

    const handleDetachFormFromBus = async (header, busItem) => {
        if (!header?._id || !busItem) return;
        try {
            const nextAssignments = (Array.isArray(header.busAssignments) ? header.busAssignments : [])
                .filter((a) => {
                    const aId = String(a.busId && typeof a.busId === 'object' ? a.busId._id : a.busId);
                    return aId !== String(busItem.busId) && a.busNumber !== busItem.busNumber;
                })
                .map((a) => ({
                    busId: String(a.busId && typeof a.busId === 'object' ? a.busId._id : a.busId),
                    busNumber: a.busNumber,
                    dueDate: a.dueDate || '',
                    fromDate: a.fromDate || '',
                    toDate: a.toDate || '',
                    price: a.price ?? null,
                    documentUrl: a.documentUrl || '',
                    documentName: a.documentName || ''
                }));

            const res = await apiFetch(`${API}/tax-headers/${header._id}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ busAssignments: nextAssignments })
            });
            if (res.ok) {
                await fetchTaxHeaders();
            } else {
                const err = await res.json().catch(() => ({}));
                alert(err.message || 'Failed to remove tax/due from bus');
            }
        } catch (error) {
            console.error('Error removing tax/due from bus:', error);
            alert('Error removing tax/due from bus');
        }
    };

    const renderTaxFieldInput = (field, val, onChangeValue) => {
        if (field.type === 'textarea') {
            return (
                <textarea
                    rows="2"
                    required={field.required}
                    value={val}
                    onChange={(e) => onChangeValue(e.target.value)}
                    placeholder={`Enter ${field.label}`}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none resize-none"
                />
            );
        }
        if (field.type === 'select') {
            return (
                <select
                    required={field.required}
                    value={val}
                    onChange={(e) => onChangeValue(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                >
                    <option value="">Select {field.label}</option>
                    {(field.options || []).map((opt) => (
                        <option key={opt} value={opt}>{opt}</option>
                    ))}
                </select>
            );
        }
        return (
            <input
                type={field.type === 'number' ? 'number' : field.type === 'date' ? 'date' : 'text'}
                step={field.type === 'number' ? 'any' : undefined}
                required={field.required}
                value={val}
                onChange={(e) => onChangeValue(e.target.value)}
                placeholder={`Enter ${field.label}`}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
            />
        );
    };

    const getPaginatedData = (dataArray) => {
        if (!Array.isArray(dataArray)) return [];
        const startIndex = (currentPage - 1) * itemsPerPage;
        return dataArray.slice(startIndex, startIndex + itemsPerPage);
    };

    const renderPagination = (totalItems) => {
        const totalPages = Math.ceil(totalItems / itemsPerPage);
        if (totalPages <= 1) return null;
        return (
            <div className="flex items-center justify-between border-t border-slate-100 bg-white px-4 py-3 sm:px-6 rounded-b-xl mt-4">
                <div className="flex flex-1 justify-between sm:hidden">
                    <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="relative inline-flex items-center rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Previous</button>
                    <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="relative ml-3 inline-flex items-center rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">Next</button>
                </div>
                <div className="hidden sm:flex sm:flex-1 sm:items-center sm:justify-between">
                    <div>
                        <p className="text-sm text-slate-700">
                            Showing <span className="font-medium">{(currentPage - 1) * itemsPerPage + 1}</span> to <span className="font-medium">{Math.min(currentPage * itemsPerPage, totalItems)}</span> of <span className="font-medium">{totalItems}</span> results
                        </p>
                    </div>
                    <div>
                        <nav className="isolate inline-flex -space-x-px rounded-md shadow-sm" aria-label="Pagination">
                            <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="relative inline-flex items-center rounded-l-md px-2 py-2 text-slate-400 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 focus:z-20 focus:outline-offset-0 disabled:opacity-50">
                                <span className="sr-only">Previous</span>
                                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                            </button>
                            {[...Array(totalPages)].map((_, i) => (
                                <button key={i + 1} onClick={() => setCurrentPage(i + 1)} className={`relative inline-flex items-center px-4 py-2 text-sm font-semibold ${currentPage === i + 1 ? 'z-10 bg-blue-600 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600' : 'text-slate-900 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 focus:z-20 focus:outline-offset-0'}`}>
                                    {i + 1}
                                </button>
                            ))}
                            <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="relative inline-flex items-center rounded-r-md px-2 py-2 text-slate-400 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 focus:z-20 focus:outline-offset-0 disabled:opacity-50">
                                <span className="sr-only">Next</span>
                                <ChevronRight className="h-5 w-5" aria-hidden="true" />
                            </button>
                        </nav>
                    </div>
                </div>
            </div>
        );
    };

    return (
        <Layout>
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center mb-4 gap-3">
                <div className="hidden md:block">
                    <h2 className="text-xl font-bold text-slate-800 tracking-tight">
                        {activeTab === TABS.otherVehicles ? 'Vehicle Management' : 'Bus Management'}
                    </h2>
                    <p className="text-slate-500 text-xs mt-0.5">
                        {activeTab === TABS.otherVehicles ? 'Manage other vehicles in the fleet and their taxes.' : 'Manage buses, routes, and staff assignments.'}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
                    {(activeTab === TABS.buses || activeTab === TABS.otherVehicles || activeTab === TABS.mapping || activeTab === TABS.staffMapping) && (
                        <div className="relative flex-shrink-0 w-full sm:w-64">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                            <input
                                type="text"
                                placeholder="Search by bus number, model..."
                                value={searchQuery}
                                onChange={(e) => {
                                    setSearchQuery(e.target.value);
                                    setCurrentPage(1);
                                }}
                                className="w-full pl-9 pr-4 py-2 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 placeholder-slate-400 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all"
                            />
                        </div>
                    )}
                    {(activeTab === TABS.buses || activeTab === TABS.otherVehicles || activeTab === TABS.mapping || activeTab === TABS.staffMapping) && allowedCampuses.length > 1 && (
                        <div className="hidden md:flex items-center bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 shadow-sm">
                            <span className="text-[10px] font-medium text-slate-500 mr-2 uppercase">Campus</span>
                            <select
                                value={selectedCampusFilter}
                                onChange={(e) => setSelectedCampusFilter(e.target.value)}
                                className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer outline-none"
                            >
                                <option value="">All Campuses</option>
                                {allowedCampuses.map((campus) => (
                                    <option key={getCampusId(campus)} value={getCampusId(campus)}>{campus.name} ({campus.code})</option>
                                ))}
                            </select>
                        </div>
                    )}
                    {activeTab !== TABS.taxHeaders && (
                        <div className="hidden md:flex gap-2">
                            {activeTab === TABS.otherVehicles ? (
                                <button
                                    onClick={() => { setIsOtherVehicleMode(true); setFormData(f => ({ ...f, type: 'Car' })); setIsModalOpen(true); }}
                                    className="bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition-all hover:shadow-md active:scale-95 flex items-center group cursor-pointer"
                                >
                                    <Plus className="mr-1.5 group-hover:rotate-90 transition-transform" size={14} />
                                    Add New Vehicle
                                </button>
                            ) : (
                                <button
                                    onClick={() => { setIsOtherVehicleMode(false); setIsModalOpen(true); }}
                                    className="bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition-all hover:shadow-md active:scale-95 flex items-center group cursor-pointer"
                                >
                                    <Plus className="mr-1.5 group-hover:rotate-90 transition-transform" size={14} />
                                    Add New Bus
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>

            {/* Mobile Action Buttons (Shown by default below search bar) */}
            {activeTab !== TABS.taxHeaders && (
                <div className="grid grid-cols-1 gap-2 w-full md:hidden mb-3">
                    {activeTab === TABS.otherVehicles ? (
                        <button
                            onClick={() => { setIsOtherVehicleMode(true); setFormData(f => ({ ...f, type: 'Car' })); setIsModalOpen(true); }}
                            className="bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white px-3 py-2 rounded-xl text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                        >
                            <Plus size={14} className="shrink-0" />
                            <span className="truncate">Add Vehicle</span>
                        </button>
                    ) : (
                        <button
                            onClick={() => { setIsOtherVehicleMode(false); setIsModalOpen(true); }}
                            className="bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white px-3 py-2 rounded-xl text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer active:scale-95"
                        >
                            <Plus size={14} className="shrink-0" />
                            <span className="truncate">Add Bus</span>
                        </button>
                    )}
                </div>
            )}

            {/* Mobile 3-Tab Switcher + 3-Dot Menu Dropdown */}
            <div className="block md:hidden mb-4 relative" ref={mobileMenuRef}>
                <div className="flex items-center justify-between gap-1 w-full bg-slate-100 p-1 rounded-xl border border-slate-200 shadow-xs">
                    {/* Tab 1: Buses */}
                    <button
                        type="button"
                        onClick={() => setActiveTab(TABS.buses)}
                        className={`flex-1 flex items-center justify-center gap-1 py-2 px-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer truncate ${
                            activeTab === TABS.buses
                                ? 'bg-[var(--primary)] text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                        }`}
                    >
                        <Bus size={13} className="shrink-0" />
                        <span className="truncate">Buses ({buses.length})</span>
                    </button>

                    {/* Tab 2: Other Vehicles */}
                    <button
                        type="button"
                        onClick={() => setActiveTab(TABS.otherVehicles)}
                        className={`flex-1 flex items-center justify-center gap-1 py-2 px-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer truncate ${
                            activeTab === TABS.otherVehicles
                                ? 'bg-[var(--primary)] text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                        }`}
                    >
                        <Truck size={13} className="shrink-0" />
                        <span className="truncate">Other ({otherVehicles.length})</span>
                    </button>

                    {/* Tab 3: Staff Assignment */}
                    <button
                        type="button"
                        onClick={() => setActiveTab(TABS.staffMapping)}
                        className={`flex-1 flex items-center justify-center gap-1 py-2 px-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer truncate ${
                            activeTab === TABS.staffMapping
                                ? 'bg-[var(--primary)] text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                        }`}
                    >
                        <UserCheck size={13} className="shrink-0" />
                        <span className="truncate">Mapping</span>
                    </button>

                    {/* 3-Dot Menu Button */}
                    <button
                        type="button"
                        onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                        className={`p-2 rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0 ${
                            (activeTab === TABS.staff || activeTab === TABS.taxHeaders || isMobileMenuOpen)
                                ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-300'
                                : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50'
                        }`}
                        title="More Options"
                    >
                        <MoreVertical size={15} />
                    </button>
                </div>

                {/* 3-Dot Menu Dropdown */}
                {isMobileMenuOpen && (
                    <div className="absolute right-0 mt-1.5 w-60 bg-white rounded-2xl shadow-xl border border-slate-200 z-50 p-2 space-y-1 animate-in fade-in slide-in-from-top-2 duration-150">
                        <div className="px-2.5 py-1 text-[10px] font-black text-slate-400 uppercase tracking-wider">
                            More Tabs
                        </div>
                        <button
                            type="button"
                            onClick={() => {
                                setActiveTab(TABS.staff);
                                setIsMobileMenuOpen(false);
                            }}
                            className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-left transition-colors cursor-pointer ${
                                activeTab === TABS.staff ? 'bg-blue-50 text-blue-600' : 'text-slate-700 hover:bg-slate-50'
                            }`}
                        >
                            <Users size={14} className="shrink-0" />
                            <span>Staff Directory</span>
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setActiveTab(TABS.taxHeaders);
                                setIsMobileMenuOpen(false);
                            }}
                            className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-left transition-colors cursor-pointer ${
                                activeTab === TABS.taxHeaders ? 'bg-blue-50 text-blue-600' : 'text-slate-700 hover:bg-slate-50'
                            }`}
                        >
                            <FileText size={14} className="shrink-0" />
                            <span>Taxes & Dues</span>
                        </button>

                        {allowedCampuses.length > 1 && (
                            <>
                                <div className="my-1 border-t border-slate-100"></div>
                                <div className="px-2.5 py-1 text-[10px] font-black text-slate-400 uppercase tracking-wider">
                                    Filter
                                </div>
                                <div className="px-2.5 py-1">
                                    <label className="block text-[9px] font-black text-slate-400 uppercase mb-1">Campus</label>
                                    <select
                                        value={selectedCampusFilter}
                                        onChange={(e) => {
                                            setSelectedCampusFilter(e.target.value);
                                            setIsMobileMenuOpen(false);
                                        }}
                                        className="w-full text-xs font-bold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg p-1.5 outline-none cursor-pointer"
                                    >
                                        <option value="">All Campuses</option>
                                        {allowedCampuses.map((campus) => (
                                            <option key={getCampusId(campus)} value={getCampusId(campus)}>{campus.name} ({campus.code})</option>
                                        ))}
                                    </select>
                                </div>
                            </>
                        )}
                    </div>
                )}
            </div>

            {activeTab === TABS.staffMapping && (
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden mb-6">
                    <div className="px-3 py-2.5 border-b border-slate-100 bg-slate-50/50 flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div>
                            <h3 className="text-sm font-semibold text-slate-800">Assign driver and cleaner to each bus</h3>
                            <p className="text-xs text-slate-500 mt-0.5">Select driver and cleaner per bus. Set previous exit date and new entry date when changing, then click Save.</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                            <label className="text-xs font-bold text-slate-600">Filter:</label>
                            <select
                                value={staffAssignmentFilter}
                                onChange={(e) => setStaffAssignmentFilter(e.target.value)}
                                className="text-xs rounded-lg border border-slate-300 py-1.5 px-3 bg-white font-semibold text-slate-700 focus:ring-2 focus:ring-blue-500 focus:outline-none shadow-xs"
                            >
                                <option value="all">All Buses ({filteredBuses.length})</option>
                                <option value="unassigned">Unassigned Only ({filteredBuses.filter(b => !b.driverName || !b.attendantName).length})</option>
                                <option value="no_driver">Driver Unassigned ({filteredBuses.filter(b => !b.driverName).length})</option>
                                <option value="no_cleaner">Cleaner Unassigned ({filteredBuses.filter(b => !b.attendantName).length})</option>
                            </select>
                        </div>
                    </div>
                    {(driversLoading || cleanersLoading) ? (
                        <div className="py-12">
                            <Loader text="Loading staff data..." />
                        </div>
                    ) : buses.length === 0 ? (
                        <div className="p-12 text-center text-slate-500">No buses available. Add buses in the Buses tab first.</div>
                    ) : staffFilteredBuses.length === 0 ? (
                        <div className="p-12 text-center text-slate-500">
                            {staffAssignmentFilter === 'all'
                                ? 'No buses found matching the selected campus.'
                                : 'No buses found matching the selected unassigned filter.'}
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 font-bold tracking-wider">
                                        <th className="px-3 py-2 w-56">Bus Details</th>
                                        <th className="px-3 py-2">Assigned Driver</th>
                                        <th className="px-3 py-2">Assigned Cleaner</th>
                                        <th className="px-3 py-2 w-32">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {getPaginatedData(staffFilteredBuses).map((bus) => {
                                        const draft = staffDrafts[bus._id] || buildStaffDraft(bus);
                                        const hasChanges = hasStaffDraftChanges(bus);
                                        const driverChanged = normalizeStaffName(draft.driverName) !== normalizeStaffName(bus.driverName);
                                        const cleanerChanged = normalizeStaffName(draft.attendantName) !== normalizeStaffName(bus.attendantName);

                                        return (
                                            <React.Fragment key={bus._id}>
                                                <tr className="hover:bg-blue-50/30 transition-colors">
                                                    <td className="px-3 py-2">
                                                        <p className="font-bold text-slate-800">{bus.busNumber}</p>
                                                        <p className="text-xs text-slate-500">{bus.vehicleModel || bus.type}</p>
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <select
                                                            value={draft.driverName}
                                                            onChange={(e) => handleStaffDraftChange(bus._id, 'driverName', e.target.value)}
                                                            disabled={assigningStaffBusId === bus._id}
                                                            className="w-full max-w-xs text-xs rounded-md border border-slate-200 py-1.5 px-2.5 focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white font-medium text-slate-700"
                                                        >
                                                            <option value="">— Unassigned —</option>
                                                            {withCurrentStaffOption(drivers, draft.driverName).map((d) => (
                                                                <option key={d._id} value={d.employee_name}>{d.employee_name} ({d.emp_no})</option>
                                                            ))}
                                                        </select>
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <select
                                                            value={draft.attendantName}
                                                            onChange={(e) => handleStaffDraftChange(bus._id, 'attendantName', e.target.value)}
                                                            disabled={assigningStaffBusId === bus._id}
                                                            className="w-full max-w-xs text-xs rounded-md border border-slate-200 py-1.5 px-2.5 focus:ring-1 focus:ring-blue-500 focus:border-blue-500 outline-none bg-white font-medium text-slate-700"
                                                        >
                                                            <option value="">— Unassigned —</option>
                                                            {withCurrentStaffOption(cleaners, draft.attendantName).map((c) => (
                                                                <option key={c._id} value={c.employee_name}>{c.employee_name} ({c.emp_no})</option>
                                                            ))}
                                                        </select>
                                                    </td>
                                                    <td className="px-3 py-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => handleStaffSaveClick(bus)}
                                                            disabled={assigningStaffBusId === bus._id || !hasChanges}
                                                            className="px-3 py-1.5 rounded-md text-xs font-semibold bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] disabled:opacity-40 disabled:cursor-not-allowed transition-all whitespace-nowrap"
                                                        >
                                                            {assigningStaffBusId === bus._id ? 'Saving…' : 'Save'}
                                                        </button>
                                                    </td>
                                                </tr>
                                                {hasChanges && (
                                                    <tr className="bg-slate-50/80">
                                                        <td colSpan={4} className="px-4 pb-4 pt-0">
                                                            <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-4">
                                                                <div className="flex items-center justify-between gap-3">
                                                                    <p className="text-xs font-black text-slate-600 uppercase tracking-wide">Staff change details</p>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => handleDismissStaffChanges(bus)}
                                                                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                                                                        title="Close and discard changes"
                                                                        aria-label="Close staff change details"
                                                                    >
                                                                        <X size={16} />
                                                                    </button>
                                                                </div>
                                                                {driverChanged && (
                                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                                        {bus.driverName && (
                                                                            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
                                                                                <p className="text-xs font-semibold text-amber-800">Previous driver</p>
                                                                                <p className="text-sm font-bold text-slate-900">{bus.driverName}</p>
                                                                                <div>
                                                                                    <label className="block text-xs font-semibold text-slate-600 mb-1">Exit date</label>
                                                                                    <input
                                                                                        type="date"
                                                                                        value={draft.driverExitDate}
                                                                                        onChange={(e) => handleStaffDraftDateChange(bus._id, 'driverExitDate', e.target.value)}
                                                                                        className="w-full px-3 py-2 rounded-lg border border-amber-200 bg-white text-sm"
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        )}
                                                                        {draft.driverName ? (
                                                                            <div className="rounded-lg border border-blue-200 bg-blue-50 p-3 space-y-2">
                                                                                <p className="text-xs font-semibold text-blue-800">New driver</p>
                                                                                <p className="text-sm font-bold text-slate-900">{draft.driverName}</p>
                                                                                <div>
                                                                                    <label className="block text-xs font-semibold text-slate-600 mb-1">Entry date</label>
                                                                                    <input
                                                                                        type="date"
                                                                                        value={draft.driverEntryDate}
                                                                                        onChange={(e) => handleStaffDraftDateChange(bus._id, 'driverEntryDate', e.target.value)}
                                                                                        className="w-full px-3 py-2 rounded-lg border border-blue-200 bg-white text-sm"
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        ) : (
                                                                            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                                                                                <p className="text-sm text-slate-600">Driver will be unassigned.</p>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                )}
                                                                {cleanerChanged && (
                                                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                                                        {bus.attendantName && (
                                                                            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2">
                                                                                <p className="text-xs font-semibold text-amber-800">Previous cleaner</p>
                                                                                <p className="text-sm font-bold text-slate-900">{bus.attendantName}</p>
                                                                                <div>
                                                                                    <label className="block text-xs font-semibold text-slate-600 mb-1">Exit date</label>
                                                                                    <input
                                                                                        type="date"
                                                                                        value={draft.cleanerExitDate}
                                                                                        onChange={(e) => handleStaffDraftDateChange(bus._id, 'cleanerExitDate', e.target.value)}
                                                                                        className="w-full px-3 py-2 rounded-lg border border-amber-200 bg-white text-sm"
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        )}
                                                                        {draft.attendantName ? (
                                                                            <div className="rounded-lg border border-purple-200 bg-purple-50 p-3 space-y-2">
                                                                                <p className="text-xs font-semibold text-purple-800">New cleaner</p>
                                                                                <p className="text-sm font-bold text-slate-900">{draft.attendantName}</p>
                                                                                <div>
                                                                                    <label className="block text-xs font-semibold text-slate-600 mb-1">Entry date</label>
                                                                                    <input
                                                                                        type="date"
                                                                                        value={draft.cleanerEntryDate}
                                                                                        onChange={(e) => handleStaffDraftDateChange(bus._id, 'cleanerEntryDate', e.target.value)}
                                                                                        className="w-full px-3 py-2 rounded-lg border border-purple-200 bg-white text-sm"
                                                                                    />
                                                                                </div>
                                                                            </div>
                                                                        ) : (
                                                                            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                                                                                <p className="text-sm text-slate-600">Cleaner will be unassigned.</p>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </td>
                                                    </tr>
                                                )}
                                            </React.Fragment>
                                        );
                                    })}
                                </tbody>
                            </table>
                            {renderPagination(staffFilteredBuses.length)}
                        </div>
                    )}
                </div>
            )}

            {activeTab === TABS.staff && (
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden mb-6">
                    <div className="px-3 py-2 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                        <div>
                            <h3 className="text-sm font-semibold text-slate-800">Staff directory</h3>
                            <p className="text-xs text-slate-500 mt-0.5">List of all staff members from HRMS.</p>
                        </div>
                        <div className="bg-white p-0.5 rounded-lg border border-slate-200 flex items-center shadow-sm">
                            <button
                                onClick={() => setStaffSubTab('drivers')}
                                className={`px-3 py-1 text-[10px] font-bold rounded-md transition-all ${staffSubTab === 'drivers' ? 'bg-[var(--primary)] text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50'}`}
                            >
                                DRIVERS ({drivers.length})
                            </button>
                            <button
                                onClick={() => setStaffSubTab('cleaners')}
                                className={`px-3 py-1 text-[10px] font-bold rounded-md transition-all ${staffSubTab === 'cleaners' ? 'bg-[var(--primary)] text-white shadow-sm' : 'text-slate-500 hover:bg-slate-50'}`}
                            >
                                CLEANERS ({cleaners.length})
                            </button>
                        </div>
                    </div>
                    {(driversLoading || cleanersLoading) ? (
                        <div className="py-20 flex justify-center">
                            <Loader size={40} text="Loading staff data..." />
                        </div>
                    ) : (staffSubTab === 'drivers' ? drivers : cleaners).length === 0 ? (
                        <div className="p-12 text-center text-slate-500">No {staffSubTab} found in HRMS.</div>
                    ) : (
                        <div className="overflow-x-auto w-full">
                            <table className="w-full text-left border-collapse">
                                <thead>
                                    <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 font-bold tracking-wider">
                                        <th className="px-3 py-2">Employee Details</th>
                                        <th className="px-3 py-2">Employee ID</th>
                                        <th className="px-3 py-2">Phone Number</th>
                                        <th className="px-3 py-2">Status</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {getPaginatedData(staffSubTab === 'drivers' ? drivers : cleaners).map((staff) => (
                                        <tr key={staff._id} className="hover:bg-blue-50/30 transition-colors">
                                            <td className="px-3 py-2">
                            <div className="flex items-center">
                                                    <div className={`p-1.5 rounded-lg mr-3 ${staffSubTab === 'drivers' ? 'bg-blue-100 text-blue-600' : 'bg-amber-100 text-amber-600'}`}>
                                                        <User size={18} />
                                                    </div>
                                                    <div>
                                                        <p className="font-bold text-slate-800 text-sm">{staff.employee_name}</p>
                                                        <p className="text-[10px] text-slate-500 uppercase font-black">{staffSubTab === 'drivers' ? 'Driver' : 'Cleaner'}</p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-3 py-2 text-xs text-slate-600 font-medium">{staff.emp_no}</td>
                                            <td className="px-3 py-2 text-xs text-slate-600">{staff.phone_number || <span className="text-slate-400 italic text-xs">--</span>}</td>
                                            <td className="px-3 py-2">
                                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex w-fit items-center ${staff.is_active ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-red-50 text-red-700 border-red-100'}`}>
                                                    <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1.5 ${staff.is_active ? 'bg-emerald-500' : 'bg-red-500'}`}></span>
                                                    {staff.is_active ? 'Active' : 'Inactive'}
                                                </span>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                            {renderPagination((staffSubTab === 'drivers' ? drivers : cleaners).length)}
                        </div>
                    )}
                </div>
            )}

            {activeTab === TABS.taxHeaders && (
                <div className="space-y-4 mb-6">
                    {/* Sub-tabs inside Taxes & Dues */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="bg-white p-1 rounded-xl border border-slate-200 inline-flex items-center gap-1 shadow-xs">
                            <button
                                type="button"
                                onClick={() => setTaxesDuesSubTab('forms')}
                                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                    taxesDuesSubTab === 'forms'
                                        ? 'bg-[var(--primary)] text-white shadow-xs'
                                        : 'text-slate-600 hover:bg-slate-50'
                                }`}
                            >
                                All Taxes & Dues ({taxHeaders.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setTaxesDuesSubTab('busWise')}
                                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                                    taxesDuesSubTab === 'busWise'
                                        ? 'bg-[var(--primary)] text-white shadow-xs'
                                        : 'text-slate-600 hover:bg-slate-50'
                                }`}
                            >
                                Selected Buses & Attached Taxes ({busWiseRegistry.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => setTaxesDuesSubTab('notifications')}
                                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                                    taxesDuesSubTab === 'notifications'
                                        ? 'bg-[var(--primary)] text-white shadow-xs'
                                        : 'text-slate-600 hover:bg-slate-50'
                                }`}
                            >
                                <Bell size={13} />
                                Notification Service ({notifRecipients.length})
                            </button>
                        </div>
                    </div>

                    {taxesDuesSubTab === 'forms' && (
                        <div className="space-y-5">
                    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                        <div className="px-3 py-2.5 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                                <h3 className="text-sm font-semibold text-slate-800">Tax Headers Management</h3>
                                <p className="text-xs text-slate-500 mt-0.5">Create and manage reusable tax headers that can be applied to buses.</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
                                <button
                                    type="button"
                                    onClick={handleTriggerDueCheck}
                                    disabled={triggeringDueCheck}
                                    className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 shadow-xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                    title="Run due-date reminder notifications now"
                                >
                                    <Bell size={13} />
                                    {triggeringDueCheck ? 'Checking...' : 'Run Due Reminders'}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handleOpenTaxHeaderModal()}
                                    className="bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition-all hover:shadow-md active:scale-95 flex items-center group cursor-pointer"
                                >
                                    <Plus className="mr-1.5 group-hover:rotate-90 transition-transform" size={14} />
                                    Add Taxes & Dues
                                </button>
                            </div>
                        </div>
                        {dueCheckFeedback.text && (
                            <div className={`mx-3 mt-2.5 text-xs font-medium px-3 py-2 rounded-lg border ${
                                dueCheckFeedback.type === 'error'
                                    ? 'bg-red-50 text-red-700 border-red-200'
                                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            }`}>
                                {dueCheckFeedback.text}
                            </div>
                        )}
                        {taxHeadersLoading ? (
                            <div className="py-12">
                                <Loader text="Loading tax headers..." />
                            </div>
                        ) : taxHeaders.length === 0 ? (
                            <div className="p-12 text-center text-slate-500">
                                No tax headers created yet. Click "Add Tax Header" to create one.
                            </div>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 font-bold tracking-wider">
                                            <th className="px-3 py-2">Tax Name</th>
                                            <th className="px-3 py-2">Description</th>
                                            <th className="px-3 py-2">Tax Fields</th>
                                            <th className="px-3 py-2">Status</th>
                                            <th className="px-3 py-2 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                    {getPaginatedData(taxHeaders).map((header) => {
                                        const headerFields = Array.isArray(header.fields) ? header.fields : [];
                                        return (
                                            <tr key={header._id} className="hover:bg-blue-50/30 transition-colors">
                                                <td className="px-3 py-2">
                                                    <p className="font-bold text-slate-800 text-sm">{header.taxName}</p>
                                                    {(header.hasDueDate || header.dueNotification?.enabled) && (
                                                        <div className="flex flex-wrap gap-1 mt-1">
                                                            {header.hasDueDate && (
                                                                <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold">
                                                                    Due Date
                                                                </span>
                                                            )}
                                                            {header.dueNotification?.enabled && (
                                                                <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold inline-flex items-center gap-1">
                                                                    <Bell size={10} />
                                                                    {(header.dueNotification.remindBeforeDays || [7, 3, 1, 0]).map((d) => `${d}d`).join(', ')}
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2 text-xs text-slate-600">
                                                    {header.description || <span className="text-slate-400 italic text-xs">--</span>}
                                                </td>
                                                <td className="px-3 py-2">
                                                    {headerFields.length > 0 ? (
                                                        <div className="flex flex-wrap gap-1">
                                                            {headerFields.map((f) => (
                                                                <span
                                                                    key={f.key || f.label}
                                                                    className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold"
                                                                >
                                                                    {f.label} <span className="text-slate-400 font-normal">({f.type})</span>
                                                                </span>
                                                            ))}
                                                        </div>
                                                    ) : (
                                                        <span className="text-slate-400 italic text-xs">No custom fields</span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex w-fit items-center ${header.isActive ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-red-50 text-red-700 border-red-100'}`}>
                                                        <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1.5 ${header.isActive ? 'bg-emerald-500' : 'bg-red-500'}`}></span>
                                                        {header.isActive ? 'Active' : 'Inactive'}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <div className="flex items-center justify-end gap-1">
                                                        <button
                                                            onClick={() => handleOpenTaxHeaderModal(header)}
                                                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-all"
                                                            title="Edit Tax Header"
                                                        >
                                                            <Edit size={16} />
                                                        </button>
                                                        <button
                                                            onClick={() => handleDeleteTaxHeader(header._id)}
                                                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-all"
                                                            title="Delete Tax Header"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                    </tbody>
                                </table>
                                {renderPagination(taxHeaders.length)}
                            </div>
                        )}
                    </div>
                        </div>
                    )}

                    {taxesDuesSubTab === 'busWise' && (() => {
                        const filteredBusesList = busWiseRegistry.filter((item) => {
                            if (busWiseFilterMode === 'attached' && item.attachedForms.length === 0) return false;
                            const q = busWiseSearch.toLowerCase();
                            if (!q) return true;
                            return (
                                (item.busNumber || '').toLowerCase().includes(q) ||
                                (item.busRecord?.routeId?.routeName || '').toLowerCase().includes(q) ||
                                (item.busRecord?.campus?.name || '').toLowerCase().includes(q) ||
                                item.attachedForms.some(({ header }) => (header.taxName || '').toLowerCase().includes(q))
                            );
                        });

                        return (
                            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                                <div className="px-3 py-2.5 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div>
                                        <h3 className="text-sm font-semibold text-slate-800">Selected Buses & Attached Taxes</h3>
                                        <p className="text-xs text-slate-500 mt-0.5">
                                            View all buses and manage the taxes &amp; dues attached to each bus.
                                        </p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setAttachModalSingleBusKey('');
                                            setAttachFormsBusSearch('');
                                            setAssignFormsFeedback({ text: '', type: '' });
                                            setIsAttachFormsModalOpen(true);
                                        }}
                                        className="bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition-all hover:shadow-md active:scale-95 flex items-center self-start sm:self-auto group cursor-pointer shrink-0"
                                    >
                                        <Plus className="mr-1.5 group-hover:rotate-90 transition-transform" size={14} />
                                        Attach Taxes &amp; Dues
                                    </button>
                                </div>

                                <div className="px-3 py-2.5 border-b border-slate-100 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div className="relative w-full sm:w-72">
                                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                        <input
                                            type="text"
                                            value={busWiseSearch}
                                            onChange={(e) => setBusWiseSearch(e.target.value)}
                                            placeholder="Search bus number, route, tax..."
                                            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white"
                                        />
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                        <button
                                            type="button"
                                            onClick={() => setBusWiseFilterMode('all')}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                                                busWiseFilterMode === 'all'
                                                    ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                            }`}
                                        >
                                            All Buses ({busWiseRegistry.length})
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => setBusWiseFilterMode('attached')}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer transition-colors ${
                                                busWiseFilterMode === 'attached'
                                                    ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                                                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                            }`}
                                        >
                                            With Taxes ({busWiseAssignedCount})
                                        </button>
                                    </div>
                                </div>

                                {busWiseRegistry.length === 0 ? (
                                    <div className="p-12 text-center text-slate-500 text-xs">
                                        No buses found.
                                    </div>
                                ) : filteredBusesList.length === 0 ? (
                                    <div className="p-12 text-center text-slate-500 text-xs">
                                        No buses match the current search or filter.
                                    </div>
                                ) : (
                                    <div className="overflow-x-auto">
                                        <table className="w-full text-left border-collapse">
                                            <thead>
                                                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 font-bold tracking-wider">
                                                    <th className="px-3 py-2.5 whitespace-nowrap">Bus Number</th>
                                                    <th className="px-3 py-2.5 whitespace-nowrap">Route / Campus</th>
                                                    <th className="px-3 py-2.5">Attached Taxes & Due Dates</th>
                                                    <th className="px-3 py-2.5 whitespace-nowrap">Taxes Count</th>
                                                    <th className="px-3 py-2.5 text-right whitespace-nowrap">Actions</th>
                                                </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100">
                                                {getPaginatedData(filteredBusesList).map((busItem) => (
                                                    <tr
                                                        key={busItem.busKey}
                                                        onClick={() => {
                                                            if (busItem.attachedForms.length > 0) {
                                                                setSelectedBusWiseId(busItem.busKey);
                                                                setBusFormsModalBusKey(busItem.busKey);
                                                                fetchBusWiseEntries(busItem.attachedForms);
                                                            } else {
                                                                setAttachModalSingleBusKey(busItem.busKey);
                                                                setCheckedBusWiseKeys([busItem.busKey]);
                                                                setAttachFormsBusSearch('');
                                                                setAssignFormsFeedback({ text: '', type: '' });
                                                                setIsAttachFormsModalOpen(true);
                                                            }
                                                        }}
                                                        className="hover:bg-blue-50/40 transition-colors align-middle cursor-pointer"
                                                    >
                                                        <td className="px-3 py-2.5 whitespace-nowrap">
                                                            <div className="flex items-center gap-2">
                                                                <Bus size={14} className="text-[var(--primary)] shrink-0" />
                                                                <span className="font-bold text-slate-800 text-sm">{busItem.busNumber}</span>
                                                            </div>
                                                        </td>
                                                        <td className="px-3 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                                                            {[busItem.busRecord?.routeId?.routeName, busItem.busRecord?.campus?.name].filter(Boolean).join(' • ') || (
                                                                <span className="text-slate-400 italic text-xs">--</span>
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-2.5">
                                                            {busItem.attachedForms.length > 0 ? (
                                                                <div className="flex flex-wrap gap-1.5">
                                                                    {busItem.attachedForms.map(({ header, assignment }) => {
                                                                        const endDateVal = assignment.toDate || assignment.dueDate;
                                                                        const status = getTaxDueStatus(endDateVal);
                                                                        const dateLabel = assignment.fromDate && endDateVal
                                                                            ? `${assignment.fromDate} → ${endDateVal}`
                                                                            : (endDateVal || assignment.fromDate || '');
                                                                        const displayPrice = assignment.price ?? header.defaultAmount;
                                                                        return (
                                                                            <span
                                                                                key={header._id}
                                                                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold whitespace-nowrap ${status.chipClass}`}
                                                                            >
                                                                                <span>{header.taxName}</span>
                                                                                {displayPrice !== null && displayPrice !== undefined && Number(displayPrice) > 0 && (
                                                                                    <span className="px-1.5 py-0.2 rounded bg-white/70 text-slate-800 font-bold">
                                                                                        ₹{Number(displayPrice).toLocaleString('en-IN')}
                                                                                    </span>
                                                                                )}
                                                                                {dateLabel && (
                                                                                    <span className="opacity-80 font-medium">
                                                                                        {dateLabel}{status.tag ? ` (${status.tag})` : ''}
                                                                                    </span>
                                                                                )}
                                                                            </span>
                                                                        );
                                                                    })}
                                                                </div>
                                                            ) : (
                                                                <span className="text-slate-400 italic text-xs">--</span>
                                                            )}
                                                        </td>
                                                        <td className="px-3 py-2.5 whitespace-nowrap">
                                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                                busItem.attachedForms.length > 0
                                                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                    : 'bg-slate-100 text-slate-500 border-slate-200'
                                                            }`}>
                                                                {busItem.attachedForms.length} {busItem.attachedForms.length === 1 ? 'Tax' : 'Taxes'}
                                                            </span>
                                                        </td>
                                                        <td className="px-3 py-2 text-right whitespace-nowrap">
                                                            <div className="flex items-center justify-end">
                                                                <button
                                                                    type="button"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        if (busItem.attachedForms.length > 0) {
                                                                            setSelectedBusWiseId(busItem.busKey);
                                                                            setBusFormsModalBusKey(busItem.busKey);
                                                                            fetchBusWiseEntries(busItem.attachedForms);
                                                                        } else {
                                                                            setAttachModalSingleBusKey(busItem.busKey);
                                                                            setCheckedBusWiseKeys([busItem.busKey]);
                                                                            setAttachFormsBusSearch('');
                                                                            setAssignFormsFeedback({ text: '', type: '' });
                                                                            setIsAttachFormsModalOpen(true);
                                                                        }
                                                                    }}
                                                                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-all cursor-pointer"
                                                                    title={busItem.attachedForms.length > 0 ? `Edit Taxes & Dues for ${busItem.busNumber}` : `Attach Taxes & Dues to ${busItem.busNumber}`}
                                                                >
                                                                    <Edit size={16} />
                                                                </button>
                                                            </div>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                        {renderPagination(filteredBusesList.length)}
                                    </div>
                                )}
                            </div>
                        );
                    })()}

                    {taxesDuesSubTab === 'notifications' && (() => {
                        const selectedIds = new Set(notifRecipients.map((r) => String(r.userId)));
                        const q = notifUserSearch.trim().toLowerCase();
                        const filteredUsers = notifUsers.filter((u) => {
                            if (!q) return true;
                            const name = (u.employee_name || u.name || u.username || '').toLowerCase();
                            const empNo = (u.emp_no || '').toLowerCase();
                            const email = (u.email || '').toLowerCase();
                            const phone = (u.phone || '').toLowerCase();
                            const rolesStr = Array.isArray(u.roles) ? u.roles.join(' ').toLowerCase() : '';
                            return name.includes(q) || empNo.includes(q) || email.includes(q) || phone.includes(q) || rolesStr.includes(q);
                        });

                        return (
                            <div className="space-y-4">
                                <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                                    <div className="px-4 py-3 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                        <div>
                                            <h3 className="text-sm font-semibold text-slate-800">Notification Service — Recipients</h3>
                                            <p className="text-xs text-slate-500 mt-0.5">
                                                Select users from User Management. Tax due-date reminders will be sent only to these selected recipients.
                                            </p>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                                            <button
                                                type="button"
                                                onClick={handleTriggerDueCheck}
                                                disabled={triggeringDueCheck}
                                                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 shadow-xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                                            >
                                                <Bell size={13} />
                                                {triggeringDueCheck ? 'Checking...' : 'Run Due Reminders'}
                                            </button>
                                            <button
                                                type="button"
                                                onClick={handleSaveNotifRecipients}
                                                disabled={savingNotifConfig}
                                                className="bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-sm transition-all cursor-pointer disabled:opacity-50"
                                            >
                                                {savingNotifConfig ? 'Saving...' : `Save Recipients (${notifRecipients.length})`}
                                            </button>
                                        </div>
                                    </div>

                                    {dueCheckFeedback.text && (
                                        <div className={`mx-4 mt-3 text-xs font-medium px-3 py-2 rounded-lg border ${
                                            dueCheckFeedback.type === 'error'
                                                ? 'bg-red-50 text-red-700 border-red-200'
                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        }`}>
                                            {dueCheckFeedback.text}
                                        </div>
                                    )}

                                    {notifConfigFeedback.text && (
                                        <div className={`mx-4 mt-3 text-xs font-medium px-3 py-2 rounded-lg border ${
                                            notifConfigFeedback.type === 'error'
                                                ? 'bg-red-50 text-red-700 border-red-200'
                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                        }`}>
                                            {notifConfigFeedback.text}
                                        </div>
                                    )}

                                    <div className="px-4 py-2.5 border-b border-slate-100 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                        <div className="relative w-full sm:w-80">
                                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                                            <input
                                                type="text"
                                                value={notifUserSearch}
                                                onChange={(e) => setNotifUserSearch(e.target.value)}
                                                placeholder="Search user by name, emp no, email, role..."
                                                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white"
                                            />
                                        </div>
                                        <div className="text-xs text-slate-500 font-medium">
                                            Selected: <span className="font-bold text-slate-800">{notifRecipients.length}</span> user(s)
                                        </div>
                                    </div>

                                    {notifUsersLoading || notifConfigLoading ? (
                                        <div className="py-10">
                                            <Loader text="Loading User Management recipients..." />
                                        </div>
                                    ) : filteredUsers.length === 0 ? (
                                        <div className="p-10 text-center text-xs text-slate-500">
                                            No users found matching your search.
                                        </div>
                                    ) : (
                                        <div className="overflow-x-auto max-h-96 overflow-y-auto">
                                            <table className="w-full text-left border-collapse">
                                                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 font-bold tracking-wider z-10">
                                                    <tr>
                                                        <th className="px-4 py-2.5 w-10">Select</th>
                                                        <th className="px-3 py-2.5">User</th>
                                                        <th className="px-3 py-2.5">Roles</th>
                                                        <th className="px-3 py-2.5">Email</th>
                                                        <th className="px-3 py-2.5">Phone</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100">
                                                    {filteredUsers.map((u) => {
                                                        const uid = String(u._id);
                                                        const checked = selectedIds.has(uid);
                                                        const displayName = u.employee_name || u.name || u.username || 'Unnamed';
                                                        return (
                                                            <tr
                                                                key={uid}
                                                                onClick={() => toggleNotifRecipient(u)}
                                                                className={`cursor-pointer transition-colors ${
                                                                    checked ? 'bg-blue-50/50 hover:bg-blue-50/80' : 'hover:bg-slate-50'
                                                                }`}
                                                            >
                                                                <td className="px-4 py-2.5">
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={checked}
                                                                        onChange={() => {}}
                                                                        className="w-4 h-4 rounded border-slate-300 text-[var(--primary)] focus:ring-[var(--primary)] cursor-pointer"
                                                                    />
                                                                </td>
                                                                <td className="px-3 py-2.5">
                                                                    <p className="text-xs font-bold text-slate-800">{displayName}</p>
                                                                    {u.emp_no && (
                                                                        <p className="text-[10px] text-slate-400 font-medium">{u.emp_no}</p>
                                                                    )}
                                                                </td>
                                                                <td className="px-3 py-2.5">
                                                                    <div className="flex flex-wrap gap-1">
                                                                        {(Array.isArray(u.roles) ? u.roles : []).map((role) => (
                                                                            <span
                                                                                key={role}
                                                                                className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold uppercase"
                                                                            >
                                                                                {role}
                                                                            </span>
                                                                        ))}
                                                                    </div>
                                                                </td>
                                                                <td className="px-3 py-2.5 text-xs text-slate-700">
                                                                    {u.email || <span className="text-slate-400 italic">No email</span>}
                                                                </td>
                                                                <td className="px-3 py-2.5 text-xs text-slate-700">
                                                                    {u.phone || <span className="text-slate-400 italic">No phone</span>}
                                                                </td>
                                                            </tr>
                                                        );
                                                    })}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>

                                {/* Recent Notification Delivery Logs */}
                                <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                                    <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50/50 flex items-center justify-between">
                                        <h4 className="text-xs font-semibold text-slate-800">Recent Reminder Logs</h4>
                                        <button
                                            type="button"
                                            onClick={fetchNotifConfigAndLogs}
                                            className="text-[11px] font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                                        >
                                            Refresh
                                        </button>
                                    </div>
                                    {notifLogs.length === 0 ? (
                                        <div className="p-6 text-center text-xs text-slate-400 italic">
                                            No due-date reminder logs yet.
                                        </div>
                                    ) : (
                                        <div className="overflow-x-auto max-h-64 overflow-y-auto">
                                            <table className="w-full text-left border-collapse">
                                                <thead className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 font-bold">
                                                    <tr>
                                                        <th className="px-3 py-2">Sent At</th>
                                                        <th className="px-3 py-2">Tax / Component</th>
                                                        <th className="px-3 py-2">Bus</th>
                                                        <th className="px-3 py-2">Due Date</th>
                                                        <th className="px-3 py-2">Channel</th>
                                                        <th className="px-3 py-2">Recipients</th>
                                                        <th className="px-3 py-2">Status</th>
                                                    </tr>
                                                </thead>
                                                <tbody className="divide-y divide-slate-100 text-xs">
                                                    {notifLogs.map((log) => (
                                                        <tr key={log._id} className="hover:bg-slate-50">
                                                            <td className="px-3 py-2 text-slate-500 whitespace-nowrap">
                                                                {log.sentAt ? new Date(log.sentAt).toLocaleString() : '--'}
                                                            </td>
                                                            <td className="px-3 py-2 font-semibold text-slate-800">{log.taxName}</td>
                                                            <td className="px-3 py-2 font-semibold text-slate-700 whitespace-nowrap">{log.busNumber}</td>
                                                            <td className="px-3 py-2 whitespace-nowrap">{log.dueDate}</td>
                                                            <td className="px-3 py-2 uppercase text-[10px] font-bold">{log.channel}</td>
                                                            <td className="px-3 py-2 text-slate-600">
                                                                {Array.isArray(log.recipients) && log.recipients.length > 0
                                                                    ? log.recipients.join(', ')
                                                                    : <span className="text-slate-400 italic">--</span>}
                                                            </td>
                                                            <td className="px-3 py-2 whitespace-nowrap">
                                                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                                                    log.status === 'sent'
                                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                                        : log.status === 'failed'
                                                                            ? 'bg-red-50 text-red-700 border-red-200'
                                                                            : 'bg-amber-50 text-amber-700 border-amber-200'
                                                                }`}>
                                                                    {log.status}
                                                                </span>
                                                                {log.error && (
                                                                    <p className="text-[10px] text-slate-500 mt-0.5">{log.error}</p>
                                                                )}
                                                            </td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    )}
                                </div>
                            </div>
                        );
                    })()}
                </div>
            )}

            {activeTab === TABS.otherVehicles && (
                <>
                    {loading ? (
                        <div className="py-20 flex justify-center">
                            <Loader size={40} text="Loading vehicle data..." />
                        </div>
                    ) : otherVehicles.length === 0 ? (
                        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col items-center justify-center py-20 px-4 text-center">
                            <div className="bg-slate-50 p-6 rounded-full mb-6">
                                <Truck size={48} className="text-slate-400" />
                            </div>
                            <h3 className="text-xl font-bold text-slate-800 mb-2">No Vehicles Found</h3>
                            <p className="text-slate-500 max-w-md mx-auto mb-8">
                                There are no other vehicles in the fleet. Click Add Vehicle to register a car or van.
                            </p>
                            <button onClick={() => { setIsOtherVehicleMode(true); setFormData(f => ({ ...f, type: 'Car' })); setIsModalOpen(true); }} className="flex items-center text-blue-600 font-semibold hover:text-blue-800 hover:bg-blue-50 px-4 py-2 rounded-lg transition-all">
                                <Plus size={20} className="mr-2" />
                                Add your first vehicle
                            </button>
                        </div>
                    ) : otherVehicles.filter(v => !selectedCampusFilter || campusIdsMatch(getCampusId(v.campus), selectedCampusFilter)).length === 0 ? (
                        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col items-center justify-center py-20 px-4 text-center">
                            <div className="bg-slate-50 p-6 rounded-full mb-6">
                                <Truck size={48} className="text-slate-400" />
                            </div>
                            <h3 className="text-xl font-bold text-slate-800 mb-2">No Vehicles Found</h3>
                            <p className="text-slate-500 max-w-md mx-auto">
                                There are no other vehicles matching the selected campus.
                            </p>
                        </div>
                    ) : (
                        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden w-full">
                            <div className="overflow-x-auto w-full">
                                <table className="w-full text-left border-collapse">
                                    <thead>
                                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 font-bold tracking-wider">
                                            <th className="px-3 py-2 w-56">Vehicle Details</th>
                                            <th className="px-3 py-2">Model</th>
                                            <th className="px-3 py-2">Reg. Date</th>
                                            <th className="px-3 py-2">Capacity</th>
                                            <th className="px-3 py-2">Driver</th>
                                            <th className="px-3 py-2">Attendant</th>
                                            <th className="px-3 py-2">Status</th>
                                            <th className="px-3 py-2">Taxes Config</th>
                                            <th className="px-3 py-2 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {getPaginatedData(otherVehicles.filter(v => !selectedCampusFilter || campusIdsMatch(getCampusId(v.campus), selectedCampusFilter))).map((vehicle) => (
                                            <tr
                                                key={vehicle._id}
                                                onClick={() => navigate(`/other-vehicles/${vehicle._id}`)}
                                                className="hover:bg-blue-50/30 transition-colors cursor-pointer group"
                                            >
                                                <td className="px-3 py-2">
                                                    <div>
                                                        <p className="font-bold text-slate-800 text-sm">{vehicle.vehicleNumber}</p>
                                                        <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wide">{vehicle.type}</p>
                                                        {vehicle.campus && (
                                                            <div className="mt-1">
                                                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100">
                                                                    {vehicle.campus.name || vehicle.campus}
                                                                </span>
                                                            </div>
                                                        )}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2 text-xs text-slate-600">
                                                    {vehicle.vehicleModel || <span className="text-slate-400 italic text-xs">--</span>}
                                                </td>
                                                <td className="px-3 py-2 text-xs text-slate-600 whitespace-nowrap">
                                                    {vehicle.registrationDate
                                                        ? new Date(vehicle.registrationDate).toLocaleDateString()
                                                        : <span className="text-slate-400 italic text-xs">--</span>}
                                                </td>
                                                <td className="px-3 py-2 text-xs text-slate-600 font-medium">
                                <div className="flex items-center">
                                                        <Armchair size={14} className="text-slate-400 mr-2" />
                                                        {vehicle.capacity}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2 text-xs text-slate-600">
                                                    {vehicle.driverName || <span className="text-slate-400 italic text-xs">--</span>}
                                                </td>
                                                <td className="px-3 py-2 text-xs text-slate-600">
                                                    {vehicle.attendantName || <span className="text-slate-400 italic text-xs">--</span>}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex w-fit items-center ${
                                                        vehicle.status === 'Active' ? 'bg-emerald-50 text-emerald-700 border-emerald-100' :
                                                        vehicle.status === 'In Maintenance' ? 'bg-amber-50 text-amber-700 border-amber-100' :
                                                        vehicle.status === 'Inactive' ? 'bg-slate-50 text-slate-600 border-slate-200' :
                                                        'bg-red-50 text-red-700 border-red-100'
                                                        }`}>
                                                        <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1.5 ${
                                                            vehicle.status === 'Active' ? 'bg-emerald-500' :
                                                            vehicle.status === 'In Maintenance' ? 'bg-amber-500' :
                                                            vehicle.status === 'Inactive' ? 'bg-slate-400' :
                                                            'bg-red-500'
                                                        }`}></span>
                                                        {vehicle.status}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2">
                                                    <button
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            setIsOtherVehicleMode(true);
                                                            handleOpenTaxesModal(vehicle);
                                                        }}
                                                        className="px-3 py-1.5 bg-purple-50 text-purple-700 border border-purple-200 rounded-lg text-xs font-semibold hover:bg-purple-100 transition-all flex items-center gap-1"
                                                        title="Manage Taxes"
                                                    >
                                                        <span className="bg-purple-600 text-white rounded-full w-5 h-5 flex items-center justify-center text-[10px] font-bold">
                                                            {(vehicle.taxes && vehicle.taxes.length) || 0}
                                                        </span>
                                                        Taxes
                                                    </button>
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                                                        <button
                                                            onClick={(e) => {
                                                                setIsOtherVehicleMode(true);
                                                                handleEdit(vehicle, e);
                                                            }}
                                                            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-all"
                                                            title="Edit Vehicle"
                                                        >
                                                            <Edit size={16} />
                                                        </button>
                                                        <button
                                                            onClick={(e) => handleDelete(vehicle._id, e)}
                                                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-all"
                                                            title="Delete Vehicle"
                                                        >
                                                            <Trash2 size={16} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                                {renderPagination(otherVehicles.filter(v => !selectedCampusFilter || campusIdsMatch(getCampusId(v.campus), selectedCampusFilter)).length)}
                            </div>
                        </div>
                    )}
                </>
            )}

            {activeTab === TABS.buses && (
                <>
                    {loading ? (
                        <div className="py-20 flex justify-center">
                            <Loader size={40} text="Loading fleet data..." />
                        </div>
                    ) : buses.length === 0 ? (
                        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col items-center justify-center py-20 px-4 text-center">
                            <div className="bg-slate-50 p-6 rounded-full mb-6">
                                <Bus size={48} className="text-slate-400" />
                            </div>
                            <h3 className="text-xl font-bold text-slate-800 mb-2">No Buses Found</h3>
                            <p className="text-slate-500 max-w-md mx-auto mb-8">
                                It looks like you haven't added any buses to the fleet yet. Start by adding a bus to manage transport.
                            </p>
                            <button onClick={() => setIsModalOpen(true)} className="flex items-center text-blue-600 font-semibold hover:text-blue-800 hover:bg-blue-50 px-4 py-2 rounded-lg transition-all">
                                <Plus size={20} className="mr-2" />
                                Add your first bus
                            </button>
                        </div>
                    ) : filteredBuses.length === 0 ? (
                        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col items-center justify-center py-20 px-4 text-center">
                            <div className="bg-slate-50 p-6 rounded-full mb-6">
                                <Bus size={48} className="text-slate-400" />
                            </div>
                            <h3 className="text-xl font-bold text-slate-800 mb-2">No Buses Found</h3>
                            <p className="text-slate-500 max-w-md mx-auto">
                                There are no buses matching the selected campus.
                            </p>
                        </div>
                    ) : (
                        <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden w-full">
                            {/* Mobile View Cards */}
                            <div className="block md:hidden space-y-3 p-3 bg-slate-50/50">
                                {getPaginatedData(filteredBuses).map((bus) => (
                                    <div 
                                        key={bus._id}
                                        onClick={() => navigate(`/buses/${bus._id}`)}
                                        className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-sm space-y-3 cursor-pointer hover:border-blue-300 transition-colors"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <p className="font-black text-slate-900 text-base">{bus.busNumber}</p>
                                                <p className="text-xs text-slate-500 font-medium">{bus.type}{bus.vehicleModel ? ` • ${bus.vehicleModel}` : ''}</p>
                                                {bus.campus && (
                                                    <span className="inline-flex items-center mt-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100">
                                                        {bus.campus.name || bus.campus}
                                                    </span>
                                                )}
                                            </div>
                                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border flex items-center shrink-0 ${
                                                bus.status === 'Active' ? 'bg-emerald-50 text-emerald-700 border-emerald-100' :
                                                bus.status === 'In Maintenance' ? 'bg-amber-50 text-amber-700 border-amber-100' :
                                                'bg-red-50 text-red-700 border-red-100'
                                            }`}>
                                                <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1.5 ${
                                                    bus.status === 'Active' ? 'bg-emerald-500' :
                                                    bus.status === 'In Maintenance' ? 'bg-amber-500' :
                                                    'bg-red-500'
                                                }`} />
                                                {bus.status}
                                            </span>
                                        </div>

                                        <div className="grid grid-cols-2 gap-2 text-xs border-t border-b border-slate-100 py-2">
                                            <div>
                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Capacity</span>
                                                <span className="font-semibold text-slate-700 flex items-center gap-1 mt-0.5">
                                                    <Armchair size={13} className="text-slate-400" /> {bus.capacity} Seats
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Route</span>
                                                <span className="font-semibold text-slate-700 truncate block mt-0.5">
                                                    {bus.assignedRouteId ? (
                                                        routes.find(r => r.routeId === bus.assignedRouteId)?.routeName || bus.assignedRouteId
                                                    ) : '— Unassigned —'}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Driver</span>
                                                <span className="font-semibold text-slate-700 truncate block mt-0.5">{bus.driverName || '—'}</span>
                                            </div>
                                            <div>
                                                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Cleaner</span>
                                                <span className="font-semibold text-slate-700 truncate block mt-0.5">{bus.attendantName || '—'}</span>
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
                                            <button
                                                onClick={(e) => { e.stopPropagation(); handleOpenTaxesModal(bus); }}
                                                className="px-2.5 py-1 bg-purple-50 text-purple-700 border border-purple-200 rounded-lg text-xs font-semibold hover:bg-purple-100 transition-all flex items-center gap-1"
                                            >
                                                <span className="bg-purple-600 text-white rounded-full w-4 h-4 flex items-center justify-center text-[9px] font-bold">
                                                    {(bus.taxes && bus.taxes.length) || 0}
                                                </span>
                                                Taxes Config
                                            </button>
                                            <div className="flex items-center gap-2">
                                                <button
                                                    onClick={(e) => handleEdit(bus, e)}
                                                    className="px-3 py-1 text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200 rounded-lg hover:bg-blue-100 transition-colors flex items-center gap-1"
                                                >
                                                    <Edit size={13} /> Edit
                                                </button>
                                                <button
                                                    onClick={(e) => handleDelete(bus._id, e)}
                                                    className="px-3 py-1 text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-100 transition-colors flex items-center gap-1"
                                                >
                                                    <Trash2 size={13} /> Delete
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Desktop View Table */}
                            <div className="hidden md:block overflow-x-auto w-full">
                                <table className="w-full text-left border-collapse min-w-[700px]">
                                    <thead>
                                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 font-bold tracking-wider">
                                            <th className="px-3 py-2 w-44">Bus Details</th>
                                            <th className="px-3 py-2">Model</th>
                                            <th className="px-3 py-2">Reg. Date</th>
                                            <th className="px-3 py-2">Capacity</th>
                                            <th className="px-3 py-2">Driver</th>
                                            <th className="px-3 py-2">Attendant</th>
                                            <th className="px-3 py-2">Status</th>
                                            <th className="px-3 py-2">Route</th>
                                            <th className="px-3 py-2 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {getPaginatedData(filteredBuses).map((bus) => (
                                            <tr
                                                key={bus._id}
                                                onClick={() => navigate(`/buses/${bus._id}`)}
                                                className="hover:bg-blue-50/30 transition-colors cursor-pointer group"
                                            >
                                                <td className="px-3 py-2">
                                                    <div>
                                                        <div className="flex items-center gap-1.5">
                                                            <p className="font-bold text-slate-800 text-sm">{bus.busNumber}</p>
                                                        </div>
                                                        <div className="flex items-center gap-2 mt-0.5">
                                                            <p className="text-[10px] text-slate-500 font-medium uppercase tracking-wide">{bus.type}</p>
                                                            {bus.campus && (
                                                                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-100 whitespace-nowrap">
                                                                    {bus.campus.name || bus.campus}
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2 text-xs text-slate-600">
                                                    {bus.vehicleModel || <span className="text-slate-400 italic text-xs">--</span>}
                                                </td>
                                                <td className="px-3 py-2 text-xs text-slate-600 whitespace-nowrap">
                                                    {bus.registrationDate
                                                        ? new Date(bus.registrationDate).toLocaleDateString()
                                                        : <span className="text-slate-400 italic text-xs">--</span>}
                                                </td>
                                                <td className="px-3 py-2 text-xs text-slate-600 font-medium">
                                <div className="flex items-center">
                                                        <Armchair size={14} className="text-slate-400 mr-2" />
                                                        {bus.capacity}
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2 text-xs text-slate-600">
                                                    {bus.driverName || <span className="text-slate-400 italic text-xs">--</span>}
                                                </td>
                                                <td className="px-3 py-2 text-xs text-slate-600">
                                                    {bus.attendantName || <span className="text-slate-400 italic text-xs">--</span>}
                                                </td>
                                                <td className="px-3 py-2">
                                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border flex w-fit items-center ${
                                                        bus.status === 'Active' ? 'bg-emerald-50 text-emerald-700 border-emerald-100' :
                                                        bus.status === 'In Maintenance' ? 'bg-amber-50 text-amber-700 border-amber-100' :
                                                        bus.status === 'Inactive' ? 'bg-red-50 text-red-700 border-red-100' :
                                                        'bg-red-50 text-red-700 border-red-100'
                                                    }`}>
                                                        <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1.5 ${
                                                            bus.status === 'Active' ? 'bg-emerald-500' :
                                                            bus.status === 'In Maintenance' ? 'bg-amber-500' :
                                                            'bg-red-500'
                                                        }`} />
                                                        {bus.status}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2">
                                                    {bus.assignedRouteId ? (
                                                        <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-100">
                                                            <MapPin size={12} className="mr-1.5" />
                                                            {routes.find(r => r.routeId === bus.assignedRouteId)?.routeName || bus.assignedRouteId}
                                                        </span>
                                                    ) : (
                                                        <span className="text-slate-400 italic text-xs">--</span>
                                                    )}
                                                </td>
                                                <td className="px-3 py-2 text-right">
                                                    <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                                                        <button
                                                            onClick={(e) => handleEdit(bus, e)}
                                                            className="p-1 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-all"
                                                            title="Edit Bus"
                                                        >
                                                            <Edit size={14} />
                                                        </button>
                                                        <button
                                                            onClick={(e) => handleDelete(bus._id, e)}
                                                            className="p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-all"
                                                            title="Delete Bus"
                                                        >
                                                            <Trash2 size={14} />
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                            {renderPagination(filteredBuses.length)}
                        </div>
                    )}
                </>
            )}

            <Modal isOpen={isModalOpen} onClose={handleCloseModal} title={editingId ? (isOtherVehicleMode ? "Edit Vehicle Details" : "Edit Bus Details") : (isOtherVehicleMode ? "Add New Vehicle" : "Add New Bus")}>
                <form onSubmit={handleSubmit} className="space-y-5">
                    <div>
                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">{isOtherVehicleMode ? "Vehicle Number" : "Bus Number"}</label>
                        <input type="text" name="busNumber" required value={formData.busNumber} onChange={handleChange} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all" placeholder="e.g. KA-01-F-1234" />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                        <div>
                            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Capacity</label>
                            <input type="number" name="capacity" required value={formData.capacity} onChange={handleChange} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all" placeholder="e.g. 40" />
                        </div>
                        <div>
                            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Type</label>
                            <select name="type" value={formData.type} onChange={handleChange} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all bg-white">
                                {isOtherVehicleMode ? (
                                    <>
                                        <option value="Car">Car</option>
                                        <option value="Van">Van</option>
                                        <option value="SUV">SUV</option>
                                        <option value="Other">Other</option>
                                    </>
                                ) : (
                                    <>
                                        <option value="Standard">Standard</option>
                                        <option value="Mini-bus">Mini-bus</option>
                                        <option value="Van">Van</option>
                                    </>
                                )}
                            </select>
                        </div>
                    </div>
                    {isOtherVehicleMode && (
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Driver Name</label>
                                <input type="text" name="driverName" value={formData.driverName || ''} onChange={handleChange} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all" placeholder="e.g. Ramesh" />
                            </div>
                            <div>
                                <label className="block text-sm font-semibold text-slate-700 mb-1.5">Attendant Name</label>
                                <input type="text" name="attendantName" value={formData.attendantName || ''} onChange={handleChange} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all" placeholder="e.g. Suresh" />
                            </div>
                        </div>
                    )}
                    <div>
                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">Vehicle Model</label>
                        <input type="text" name="vehicleModel" value={formData.vehicleModel} onChange={handleChange} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all" placeholder="e.g. Ashok Leyland Viking" />
                    </div>
                    <div>
                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">Date of Registration</label>
                        <input type="date" name="registrationDate" value={formData.registrationDate} onChange={handleChange} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all" />
                    </div>
                    <div>
                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">Campus</label>
                        <select name="campus" value={formData.campus} onChange={handleChange} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all bg-white">
                            <option value="">Select Campus</option>
                            {allowedCampuses.map((c) => (
                                <option key={getCampusId(c)} value={getCampusId(c)}>{c.name} ({c.code})</option>
                            ))}
                        </select>
                    </div>
                    <div>
                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">Status</label>
                        <select name="status" value={formData.status} onChange={handleChange} className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition-all bg-white">
                            <option value="Active">Active</option>
                            <option value="Inactive">Inactive</option>
                            <option value="In Maintenance">In Maintenance</option>
                            <option value="Retired">Retired</option>
                        </select>
                    </div>
                    {!isOtherVehicleMode && (
                        <div className="flex items-center gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                            <input
                                type="checkbox"
                                id="hasFuelSensor"
                                name="hasFuelSensor"
                                checked={formData.hasFuelSensor}
                                onChange={handleChange}
                                className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500 border-slate-300 cursor-pointer"
                            />
                            <label htmlFor="hasFuelSensor" className="text-sm font-semibold text-slate-700 cursor-pointer select-none">
                                Fuel Sensor Installed
                            </label>
                        </div>
                    )}
                    <button type="submit" className="w-full bg-[var(--primary)] text-white font-bold py-3.5 rounded-xl hover:bg-[var(--primary-hover)] transition-colors shadow-lg shadow-blue-200 mt-4">
                        {editingId ? (isOtherVehicleMode ? 'Update Vehicle Details' : 'Update Bus Details') : (isOtherVehicleMode ? 'Create Vehicle' : 'Create Bus')}
                    </button>
                </form>
            </Modal>

             <Modal isOpen={isTaxesModalOpen} onClose={handleCloseTaxesModal} title={selectedBusForTaxes ? `Manage Taxes - ${selectedBusForTaxes.vehicleNumber || selectedBusForTaxes.busNumber}` : "Manage Taxes"} maxWidth="max-w-4xl">
                 <div className="space-y-6">
                     {/* Expired taxes banner — checks both saved data and live input values */}
                     {(() => {
                         const today = new Date();
                         today.setHours(0, 0, 0, 0);

                         const isDateExpired = (dateVal) => {
                             if (!dateVal) return false;
                             const d = new Date(dateVal);
                             d.setHours(0, 0, 0, 0);
                             return d < today;
                         };

                         // Collect expired taxes: prefer live taxValues input, fall back to saved endDate
                         const expiredNames = new Set();
                         (selectedBusForTaxes?.taxes || []).forEach(tax => {
                             const liveDate = taxValues[tax.taxHeader]?.endDate;
                             const checkDate = liveDate || tax.endDate;
                             if (isDateExpired(checkDate)) expiredNames.add(tax.taxHeader);
                         });

                         if (expiredNames.size === 0) return null;
                         const expiredList = [...expiredNames];
                         return (
                             <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3">
                                 <AlertTriangle size={18} className="text-red-500 flex-shrink-0 mt-0.5" />
                                 <div>
                                     <p className="text-sm font-bold text-red-800">
                                         {expiredList.length} expired tax{expiredList.length > 1 ? 'es' : ''} detected
                                     </p>
                                     <p className="text-xs text-red-600 mt-0.5">
                                         {expiredList.join(', ')} — please update the end date{expiredList.length > 1 ? 's' : ''}.
                                     </p>
                                 </div>
                             </div>
                         );
                     })()}
                     {/* Taxes Table - Direct Edit Format */}
                     <div className="border-b border-slate-200 pb-6">
                         <h3 className="text-sm font-bold text-slate-800 mb-4 uppercase tracking-wide">
                             Edit Taxes for {selectedBusForTaxes?.busNumber || 'Selected Bus'}
                         </h3>
                         <div>
                             <table className="w-full text-left border-collapse">
                                 <thead>
                                     <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-bold tracking-wider">
                                         <th className="px-4 py-3">Tax Header</th>
                                         <th className="px-4 py-3">Amount</th>
                                         <th className="px-4 py-3">End Date</th>
                                         <th className="px-4 py-3 text-right">Actions</th>
                                     </tr>
                                 </thead>
                                 <tbody className="divide-y divide-slate-100">
                                     {taxHeaders.map((header) => {
                                         const taxHeaderName = header.taxName;

                                         // Check if this tax exists on the bus (for determining update vs add)
                                         const taxExistsOnBus = selectedBusForTaxes?.taxes.some(tax =>
                                             tax.taxHeader.toLowerCase() === taxHeaderName.toLowerCase()
                                         ) || false;

                                         // Find the tax ID if it exists on the bus
                                         const existingTax = selectedBusForTaxes?.taxes.find(tax =>
                                             tax.taxHeader.toLowerCase() === taxHeaderName.toLowerCase()
                                         );

                                         // For saved taxes: use taxValues (live input). For un-added: start empty so user must fill in.
                                         const currentValues = taxValues[taxHeaderName] || (taxExistsOnBus
                                             ? {
                                                 amount: existingTax.amount.toString(),
                                                 endDate: existingTax.endDate ? new Date(existingTax.endDate).toISOString().slice(0, 10) : ''
                                               }
                                             : { amount: '', endDate: '' }
                                         );
                                         
                                         // Check if the current end date is expired
                                         const isRowExpired = (() => {
                                             if (!currentValues.endDate) return false;
                                             const d = new Date(currentValues.endDate);
                                             d.setHours(0, 0, 0, 0);
                                             const today = new Date();
                                             today.setHours(0, 0, 0, 0);
                                             return d < today;
                                         })();

                                         return (
                                             <tr key={taxHeaderName} className={`transition-colors ${isRowExpired ? 'bg-red-50/40 hover:bg-red-50/60' : taxExistsOnBus ? 'hover:bg-blue-50/30' : 'bg-slate-50/30 hover:bg-slate-50/60'}`}>
                                                 <td className="px-4 py-3 text-sm font-medium text-slate-800">
                                                     <div className="flex items-center gap-2">
                                                         {taxHeaderName}
                                                         {isRowExpired && (
                                                             <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700">
                                                                 EXPIRED
                                                             </span>
                                                         )}
                                                         {!taxExistsOnBus && (
                                                             <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-500">
                                                                 Not added
                                                             </span>
                                                         )}
                                                     </div>
                                                 </td>
                                                 <td className="px-4 py-3">
                                                     <input
                                                         type="number"
                                                         step="0.01"
                                                         value={currentValues.amount || ''}
                                                         placeholder={taxExistsOnBus ? '' : 'Enter amount'}
                                                         onChange={(e) => {
                                                             setTaxValues(prev => ({
                                                                 ...prev,
                                                                 [taxHeaderName]: {
                                                                     ...prev[taxHeaderName],
                                                                     amount: e.target.value
                                                                 }
                                                             }));
                                                         }}
                                                         className={`w-full px-3 py-2 rounded-lg border text-sm ${!taxExistsOnBus && !currentValues.amount ? 'border-slate-200 bg-slate-50 placeholder-slate-400' : 'border-slate-300 bg-white'}`}
                                                     />
                                                 </td>
                                                 <td className="px-4 py-3">
                                                     <input
                                                         type="date"
                                                         value={currentValues.endDate || ''}
                                                         onChange={(e) => {
                                                             setTaxValues(prev => ({
                                                                 ...prev,
                                                                 [taxHeaderName]: {
                                                                     ...prev[taxHeaderName],
                                                                     endDate: e.target.value
                                                                 }
                                                             }));
                                                         }}
                                                         className={`w-full px-3 py-2 rounded-lg border text-sm ${isRowExpired ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-300 bg-white'}`}
                                                     />
                                                     {isRowExpired && (
                                                         <p className="text-[10px] text-red-600 mt-1 font-medium">Date has expired — please update</p>
                                                     )}
                                                 </td>
                                                 <td className="px-4 py-3 text-right">
                                                     <div className="flex space-x-2">
                                                         <button
                                                             onClick={() => {
                                                                 // Validate before save
                                                                 if (!currentValues.amount || currentValues.amount === '' || isNaN(parseFloat(currentValues.amount))) {
                                                                     alert('Please enter an amount before saving.');
                                                                     return;
                                                                 }
                                                                 if (!currentValues.endDate) {
                                                                     alert('Please select an end date before saving.');
                                                                     return;
                                                                 }
                                                                 const taxData = {
                                                                     taxHeader: taxHeaderName,
                                                                     amount: parseFloat(currentValues.amount),
                                                                     endDate: currentValues.endDate
                                                                 };
                                                                 if (existingTax) {
                                                                     handleUpdateTaxInTable(existingTax._id, taxData);
                                                                 } else {
                                                                     handleAddTaxInTable(taxData);
                                                                 }
                                                             }}
                                                             disabled={!taxExistsOnBus && (!currentValues.amount || !currentValues.endDate)}
                                                             className="flex-1 px-3 py-1.5 bg-purple-600 text-white text-sm font-semibold rounded-lg hover:bg-purple-700 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                                                         >
                                                             {taxExistsOnBus ? 'Update' : 'Add'}
                                                         </button>
                                                         <button
                                                             onClick={async () => {
                                                                 setTaxHistoryData(null);
                                                                 setIsTaxHistoryModalOpen(true);
                                                                 setTaxHistoryLoading(true);
                                                                 try {
                                                                     const isOther = otherVehicles.some(v => v._id === selectedBusForTaxes._id);
                                                                     const baseUrl = isOther ? `${API}/other-vehicles/${selectedBusForTaxes._id}/taxes/history` : `${API}/buses/${selectedBusForTaxes._id}/taxes/history`;
                                                                     const res = await apiFetch(
                                                                         `${baseUrl}?taxHeader=${encodeURIComponent(taxHeaderName)}`
                                                                     );
                                                                     const data = await res.json();
                                                                     setTaxHistoryData(data);
                                                                 } catch (e) {
                                                                     console.error('Error fetching tax history', e);
                                                                 } finally {
                                                                     setTaxHistoryLoading(false);
                                                                 }
                                                             }}
                                                             className="flex-1 px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold rounded-lg hover:bg-slate-300"
                                                         >
                                                             History
                                                         </button>
                                                     </div>
                                                 </td>
                                             </tr>
                                         );
                                     })}
                                 </tbody>
                             </table>
                         </div>
                     </div>
                 </div>
             </Modal>

            <Modal isOpen={isTaxHeaderModalOpen} onClose={handleCloseTaxHeaderModal} title={editingTaxHeaderId ? "Edit Tax Header" : "Add New Tax Header"} maxWidth="max-w-2xl">
                <form onSubmit={(e) => { e.preventDefault(); handleAddOrUpdateTaxHeader(); }} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="sm:col-span-2">
                            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Tax Name *</label>
                            <input
                                type="text"
                                value={newTaxHeader.taxName}
                                onChange={(e) => setNewTaxHeader({ ...newTaxHeader, taxName: e.target.value })}
                                placeholder="e.g., GST, Vehicle Tax, Insurance, Road Tax"
                                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none transition-all"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Default Price (₹)</label>
                            <input
                                type="number"
                                min="0"
                                step="any"
                                value={newTaxHeader.defaultAmount}
                                onChange={(e) => setNewTaxHeader({ ...newTaxHeader, defaultAmount: e.target.value })}
                                placeholder="e.g., 12500"
                                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none transition-all"
                            />
                        </div>
                    </div>
                    <div>
                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">Description</label>
                        <textarea
                            value={newTaxHeader.description}
                            onChange={(e) => setNewTaxHeader({ ...newTaxHeader, description: e.target.value })}
                            placeholder="Optional description for this tax header"
                            rows="2"
                            className="w-full px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none transition-all resize-none"
                        />
                    </div>

                    {/* From - To Date Selection */}
                    <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-2.5">
                        <div>
                            <label className="block text-sm font-semibold text-slate-800">From - To Dates</label>
                            <p className="text-[11px] text-slate-500">Dates selected here will be pre-filled when attaching this tax in Select Taxes &amp; Dues.</p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">From Date</label>
                                <input
                                    type="date"
                                    value={newTaxHeader.fromDate || ''}
                                    onChange={(e) => setNewTaxHeader((prev) => ({ ...prev, fromDate: e.target.value }))}
                                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-slate-700 mb-1">To Date</label>
                                <input
                                    type="date"
                                    value={newTaxHeader.toDate || ''}
                                    onChange={(e) => setNewTaxHeader((prev) => ({ ...prev, toDate: e.target.value }))}
                                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Due Date & Notification Settings */}
                    <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-3">
                        <div className="flex items-start justify-between gap-3">
                            <div>
                                <label htmlFor="hasDueDateHeader" className="block text-sm font-semibold text-slate-800 cursor-pointer">
                                    Has Due Date
                                </label>
                                <p className="text-[11px] text-slate-500">
                                    When enabled, buses attached to this component will require a due date.
                                </p>
                            </div>
                            <input
                                type="checkbox"
                                id="hasDueDateHeader"
                                checked={Boolean(newTaxHeader.hasDueDate)}
                                onChange={(e) => {
                                    const checked = e.target.checked;
                                    setNewTaxHeader((prev) => ({
                                        ...prev,
                                        hasDueDate: checked,
                                        dueNotification: {
                                            ...prev.dueNotification,
                                            enabled: checked ? prev.dueNotification?.enabled : false
                                        }
                                    }));
                                }}
                                className="w-4 h-4 mt-0.5 rounded border-slate-300 text-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)] cursor-pointer"
                            />
                        </div>

                        {newTaxHeader.hasDueDate && (
                            <div className="pt-3 border-t border-slate-200 space-y-3">
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <label htmlFor="enableDueNotif" className="flex items-center gap-1.5 text-sm font-semibold text-slate-800 cursor-pointer">
                                            <Bell size={14} className="text-[var(--primary)]" />
                                            Enable Due Date Notifications
                                        </label>
                                        <p className="text-[11px] text-slate-500">
                                            Automatically send reminders before the bus due date (runs daily at 9:00 AM IST).
                                        </p>
                                    </div>
                                    <input
                                        type="checkbox"
                                        id="enableDueNotif"
                                        checked={Boolean(newTaxHeader.dueNotification?.enabled)}
                                        onChange={(e) =>
                                            setNewTaxHeader((prev) => ({
                                                ...prev,
                                                dueNotification: {
                                                    ...prev.dueNotification,
                                                    enabled: e.target.checked
                                                }
                                            }))
                                        }
                                        className="w-4 h-4 mt-0.5 rounded border-slate-300 text-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)] cursor-pointer"
                                    />
                                </div>

                                {newTaxHeader.dueNotification?.enabled && (
                                    <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-3">
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                Remind Before Due Date (days, comma-separated)
                                            </label>
                                            <input
                                                type="text"
                                                value={newTaxHeader.dueNotification?.remindBeforeDaysText ?? '7, 3, 1, 0'}
                                                onChange={(e) =>
                                                    setNewTaxHeader((prev) => ({
                                                        ...prev,
                                                        dueNotification: {
                                                            ...prev.dueNotification,
                                                            remindBeforeDaysText: e.target.value
                                                        }
                                                    }))
                                                }
                                                placeholder="e.g. 30, 15, 7, 3, 1, 0"
                                                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                            />
                                            <p className="text-[10px] text-slate-400 mt-1">
                                                0 = on the due date itself. Example: 7, 3, 1, 0
                                            </p>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-4">
                                            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={Boolean(newTaxHeader.dueNotification?.emailEnabled)}
                                                    onChange={(e) =>
                                                        setNewTaxHeader((prev) => ({
                                                            ...prev,
                                                            dueNotification: {
                                                                ...prev.dueNotification,
                                                                emailEnabled: e.target.checked
                                                            }
                                                        }))
                                                    }
                                                    className="w-3.5 h-3.5 rounded border-slate-300 text-[var(--primary)]"
                                                />
                                                <Mail size={12} className="text-slate-500" />
                                                Email (Brevo)
                                            </label>

                                            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={Boolean(newTaxHeader.dueNotification?.smsEnabled)}
                                                    onChange={(e) =>
                                                        setNewTaxHeader((prev) => ({
                                                            ...prev,
                                                            dueNotification: {
                                                                ...prev.dueNotification,
                                                                smsEnabled: e.target.checked
                                                            }
                                                        }))
                                                    }
                                                    className="w-3.5 h-3.5 rounded border-slate-300 text-[var(--primary)]"
                                                />
                                                SMS (BulkSMS)
                                            </label>

                                            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                                                <input
                                                    type="checkbox"
                                                    checked={Boolean(newTaxHeader.dueNotification?.notifyOverdue)}
                                                    onChange={(e) =>
                                                        setNewTaxHeader((prev) => ({
                                                            ...prev,
                                                            dueNotification: {
                                                                ...prev.dueNotification,
                                                                notifyOverdue: e.target.checked
                                                            }
                                                        }))
                                                    }
                                                    className="w-3.5 h-3.5 rounded border-slate-300 text-[var(--primary)]"
                                                />
                                                Also notify if overdue
                                            </label>
                                        </div>

                                        <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5">
                                            Reminders are sent to the recipients selected in the <span className="font-semibold text-slate-800">Notification Service</span> tab.
                                        </p>

                                        {newTaxHeader.dueNotification?.emailEnabled && (
                                            <div>
                                                <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                    Additional Recipient Emails (comma-separated)
                                                </label>
                                                <input
                                                    type="text"
                                                    value={newTaxHeader.dueNotification?.recipientEmailsText ?? ''}
                                                    onChange={(e) =>
                                                        setNewTaxHeader((prev) => ({
                                                            ...prev,
                                                            dueNotification: {
                                                                ...prev.dueNotification,
                                                                recipientEmailsText: e.target.value
                                                            }
                                                        }))
                                                    }
                                                    placeholder="e.g. transport@pydah.edu.in, accounts@pydah.edu.in"
                                                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                                />
                                            </div>
                                        )}

                                        {newTaxHeader.dueNotification?.smsEnabled && (
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                                <div>
                                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                        SMS Template (DLT)
                                                    </label>
                                                    <select
                                                        value={newTaxHeader.dueNotification?.smsTemplateId ?? ''}
                                                        onChange={(e) =>
                                                            setNewTaxHeader((prev) => ({
                                                                ...prev,
                                                                dueNotification: {
                                                                    ...prev.dueNotification,
                                                                    smsTemplateId: e.target.value
                                                                }
                                                            }))
                                                        }
                                                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                                    >
                                                        <option value="">Select SMS Template</option>
                                                        {smsTemplates.map((tpl) => (
                                                            <option key={tpl._id} value={tpl._id}>
                                                                {tpl.name} ({tpl.dltTemplateId})
                                                            </option>
                                                        ))}
                                                    </select>
                                                </div>
                                                <div>
                                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                        Additional Phones (comma-separated)
                                                    </label>
                                                    <input
                                                        type="text"
                                                        value={newTaxHeader.dueNotification?.recipientPhonesText ?? ''}
                                                        onChange={(e) =>
                                                            setNewTaxHeader((prev) => ({
                                                                ...prev,
                                                                dueNotification: {
                                                                    ...prev.dueNotification,
                                                                    recipientPhonesText: e.target.value
                                                                }
                                                            }))
                                                        }
                                                        placeholder="e.g. 9876543210"
                                                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                                    />
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>

                    <div className="flex items-center">
                        <input
                            type="checkbox"
                            id="isActiveHeader"
                            checked={newTaxHeader.isActive}
                            onChange={(e) => setNewTaxHeader({ ...newTaxHeader, isActive: e.target.checked })}
                            className="w-4 h-4 rounded border-slate-300 text-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]"
                        />
                        <label htmlFor="isActiveHeader" className="ml-2 text-sm font-medium text-slate-700">
                            Active
                        </label>
                    </div>
                    <button
                        type="submit"
                        className="w-full bg-[var(--primary)] text-white font-bold py-3.5 rounded-xl hover:bg-[var(--primary-hover)] transition-colors shadow-lg shadow-blue-200 mt-2 cursor-pointer"
                    >
                        {editingTaxHeaderId ? 'Update Tax Header' : 'Create Tax Header'}
                    </button>
                </form>
            </Modal>

            {/* Attach Forms to Buses Modal */}
            <Modal
                isOpen={isAttachFormsModalOpen}
                onClose={() => {
                    setIsAttachFormsModalOpen(false);
                    setAttachModalSingleBusKey('');
                    setAssignFormsFeedback({ text: '', type: '' });
                }}
                title="Attach Taxes & Dues to Bus"
                maxWidth="max-w-3xl"
            >
                {(() => {
                    const isSingleBusMode = Boolean(attachModalSingleBusKey);
                    const singleBusItem = isSingleBusMode
                        ? busWiseRegistry.find((item) => item.busKey === attachModalSingleBusKey) || null
                        : null;
                    const filteredModalBuses = isSingleBusMode
                        ? (singleBusItem ? [singleBusItem] : [])
                        : busWiseRegistry.filter((item) => {
                            const q = attachFormsBusSearch.trim().toLowerCase();
                            if (!q) return true;
                            return (
                                (item.busNumber || '').toLowerCase().includes(q) ||
                                (item.busRecord?.routeId?.routeName || '').toLowerCase().includes(q) ||
                                (item.busRecord?.campus?.name || '').toLowerCase().includes(q)
                            );
                        });
                    const selectedBusKey = isSingleBusMode
                        ? (singleBusItem?.busKey || '')
                        : (checkedBusWiseKeys[0] || '');
                    const selectedBusItem = busWiseRegistry.find((item) => item.busKey === selectedBusKey) || null;
                    const checkedBuses = selectedBusItem ? [selectedBusItem] : [];
                    const selectedFormCount = Object.keys(assignSelectedFormDueDates).length;

                    return (
                        <div className="space-y-4">
                            {/* Step 1: Select Bus (one at a time) */}
                            <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h4 className="text-xs font-bold text-slate-800">
                                            1. {isSingleBusMode ? 'Selected Bus' : 'Select Bus'} {selectedBusItem ? `(${selectedBusItem.busNumber})` : ''}
                                        </h4>
                                        {!isSingleBusMode && (
                                            <p className="text-[11px] text-slate-500">Choose one bus at a time.</p>
                                        )}
                                    </div>
                                    {!isSingleBusMode && selectedBusItem && (
                                        <button
                                            type="button"
                                            onClick={() => setCheckedBusWiseKeys([])}
                                            className="px-2 py-1 rounded-md bg-white border border-red-200 hover:bg-red-50 text-red-600 text-[11px] font-semibold cursor-pointer"
                                        >
                                            Clear
                                        </button>
                                    )}
                                </div>

                                {!isSingleBusMode && (
                                    <div className="relative">
                                        <Search size={13} className="absolute left-2.5 top-2.5 text-slate-400 pointer-events-none" />
                                        <input
                                            type="text"
                                            value={attachFormsBusSearch}
                                            onChange={(e) => setAttachFormsBusSearch(e.target.value)}
                                            placeholder="Search bus number, route, campus..."
                                            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                        />
                                    </div>
                                )}

                                <div className={`grid gap-1.5 ${isSingleBusMode ? 'grid-cols-1' : 'grid-cols-1 sm:grid-cols-2 max-h-48 overflow-y-auto pr-1'}`}>
                                    {filteredModalBuses.map((busItem) => {
                                        const isSelected = selectedBusKey === busItem.busKey;
                                        return (
                                            <button
                                                type="button"
                                                key={busItem.busKey}
                                                onClick={() => {
                                                    if (!isSingleBusMode) setCheckedBusWiseKeys([busItem.busKey]);
                                                }}
                                                className={`w-full text-left flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                                                    isSingleBusMode ? 'cursor-default' : 'cursor-pointer'
                                                } ${
                                                    isSelected ? 'bg-blue-50 border-[var(--primary)] ring-1 ring-[var(--primary)]' : 'bg-white border-slate-200 hover:bg-slate-50'
                                                }`}
                                            >
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <Bus size={13} className={isSelected ? 'text-[var(--primary)] shrink-0' : 'text-slate-400 shrink-0'} />
                                                    <span className={`font-bold truncate ${isSelected ? 'text-[var(--primary)]' : 'text-slate-800'}`}>{busItem.busNumber}</span>
                                                </div>
                                                <span className="text-[10px] font-semibold text-slate-500 shrink-0">
                                                    {busItem.attachedForms.length} {busItem.attachedForms.length === 1 ? 'tax/due' : 'taxes & dues'}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Step 2: Select Forms */}
                            <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h4 className="text-xs font-bold text-slate-800">
                                            2. Select Taxes &amp; Dues ({selectedFormCount} selected)
                                        </h4>
                                        <p className="text-[11px] text-slate-500">Pick forms and fill their configured fields for the selected bus.</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            const allChecked = taxHeaders.length > 0 && taxHeaders.every((h) => Object.prototype.hasOwnProperty.call(assignSelectedFormDueDates, h._id));
                                            if (allChecked) {
                                                setAssignSelectedFormDueDates({});
                                                setAssignSelectedFormMeta({});
                                                setAssignSelectedFormFieldValues({});
                                            } else {
                                                const nextMap = {};
                                                const nextMeta = {};
                                                taxHeaders.forEach((h) => {
                                                    const existingDue = assignSelectedFormDueDates[h._id];
                                                    nextMap[h._id] = existingDue || h.toDate || '';
                                                    nextMeta[h._id] = {
                                                        ...(assignSelectedFormMeta[h._id] || {}),
                                                        fromDate: assignSelectedFormMeta[h._id]?.fromDate || h.fromDate || '',
                                                        toDate: assignSelectedFormMeta[h._id]?.toDate || h.toDate || ''
                                                    };
                                                });
                                                setAssignSelectedFormDueDates(nextMap);
                                                setAssignSelectedFormMeta(nextMeta);
                                            }
                                        }}
                                        disabled={taxHeaders.length === 0}
                                        className="px-2 py-1 rounded-md bg-white border border-blue-200 hover:bg-blue-50 text-[var(--primary)] text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                                    >
                                        {taxHeaders.length > 0 && taxHeaders.every((h) => Object.prototype.hasOwnProperty.call(assignSelectedFormDueDates, h._id))
                                            ? 'Uncheck All'
                                            : 'Select All'}
                                    </button>
                                </div>

                                {taxHeaders.length === 0 ? (
                                    <p className="text-xs text-slate-400 italic py-2">No taxes &amp; dues created yet.</p>
                                ) : (
                                    <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                                        {taxHeaders.map((header) => {
                                            const isFormChecked = Object.prototype.hasOwnProperty.call(assignSelectedFormDueDates, header._id);
                                            const headerFields = Array.isArray(header.fields) ? header.fields : [];
                                            const fieldVals = assignSelectedFormFieldValues[header._id] || {};
                                            const meta = assignSelectedFormMeta[header._id] || {};
                                            const isUploading = uploadingTaxHeaderId === header._id;
                                            return (
                                                <div
                                                    key={header._id}
                                                    className={`px-3 py-2.5 rounded-lg border text-xs space-y-2.5 transition-colors ${
                                                        isFormChecked ? 'bg-white border-[var(--primary)] shadow-xs' : 'bg-white/80 border-slate-200'
                                                    }`}
                                                >
                                                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                                                        <input
                                                            type="checkbox"
                                                            checked={isFormChecked}
                                                            onChange={() => {
                                                                setAssignSelectedFormDueDates((prev) => {
                                                                    const next = { ...prev };
                                                                    if (Object.prototype.hasOwnProperty.call(next, header._id)) {
                                                                        delete next[header._id];
                                                                    } else {
                                                                        next[header._id] = header.toDate || '';
                                                                    }
                                                                    return next;
                                                                });
                                                                if (isFormChecked) {
                                                                    setAssignSelectedFormFieldValues((prev) => {
                                                                        const next = { ...prev };
                                                                        delete next[header._id];
                                                                        return next;
                                                                    });
                                                                    setAssignSelectedFormMeta((prev) => {
                                                                        const next = { ...prev };
                                                                        delete next[header._id];
                                                                        return next;
                                                                    });
                                                                } else {
                                                                    setAssignSelectedFormMeta((prev) => ({
                                                                        ...prev,
                                                                        [header._id]: {
                                                                            ...(prev[header._id] || {}),
                                                                            fromDate: prev[header._id]?.fromDate || header.fromDate || '',
                                                                            toDate: prev[header._id]?.toDate || header.toDate || '',
                                                                            price: prev[header._id]?.price ?? (header.defaultAmount ? String(header.defaultAmount) : '')
                                                                        }
                                                                    }));
                                                                }
                                                            }}
                                                            className="w-3.5 h-3.5 rounded border-slate-300 text-[var(--primary)] focus:ring-[var(--primary)]"
                                                        />
                                                        <span>{header.taxName}</span>
                                                        {header.hasDueDate && (
                                                            <span className="ml-auto px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-semibold">
                                                                Due Date Required
                                                            </span>
                                                        )}
                                                    </label>

                                                    {isFormChecked && (
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100">
                                                            <div>
                                                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                                                    From Date
                                                                </label>
                                                                <input
                                                                    type="date"
                                                                    value={meta.fromDate || ''}
                                                                    onChange={(e) =>
                                                                        setAssignSelectedFormMeta((prev) => ({
                                                                            ...prev,
                                                                            [header._id]: {
                                                                                ...(prev[header._id] || {}),
                                                                                fromDate: e.target.value
                                                                            }
                                                                        }))
                                                                    }
                                                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                                                    {header.hasDueDate ? (
                                                                        <>To Date (Due Date) <span className="text-red-500">*</span></>
                                                                    ) : 'To Date'}
                                                                </label>
                                                                <input
                                                                    type="date"
                                                                    required={Boolean(header.hasDueDate)}
                                                                    value={meta.toDate || assignSelectedFormDueDates[header._id] || ''}
                                                                    onChange={(e) => {
                                                                        const val = e.target.value;
                                                                        setAssignSelectedFormDueDates((prev) => ({
                                                                            ...prev,
                                                                            [header._id]: val
                                                                        }));
                                                                        setAssignSelectedFormMeta((prev) => ({
                                                                            ...prev,
                                                                            [header._id]: {
                                                                                ...(prev[header._id] || {}),
                                                                                toDate: val
                                                                            }
                                                                        }));
                                                                    }}
                                                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                                                    Price (₹)
                                                                </label>
                                                                <input
                                                                    type="number"
                                                                    min="0"
                                                                    step="any"
                                                                    value={meta.price ?? ''}
                                                                    onChange={(e) =>
                                                                        setAssignSelectedFormMeta((prev) => ({
                                                                            ...prev,
                                                                            [header._id]: {
                                                                                ...(prev[header._id] || {}),
                                                                                price: e.target.value
                                                                            }
                                                                        }))
                                                                    }
                                                                    placeholder="e.g., 12500"
                                                                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                                                />
                                                            </div>
                                                            <div>
                                                                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                                                    Upload File
                                                                </label>
                                                                <div className="flex items-center gap-1.5">
                                                                    <label className="flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-dashed border-slate-300 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-xs font-medium text-slate-700 cursor-pointer truncate">
                                                                        <Upload size={13} className="shrink-0 text-slate-500" />
                                                                        <span className="truncate">
                                                                            {isUploading ? 'Uploading...' : (meta.documentName || 'Choose file')}
                                                                        </span>
                                                                        <input
                                                                            type="file"
                                                                            className="hidden"
                                                                            disabled={isUploading}
                                                                            onChange={async (e) => {
                                                                                const file = e.target.files?.[0];
                                                                                if (!file) return;
                                                                                setUploadingTaxHeaderId(header._id);
                                                                                try {
                                                                                    const uploaded = await handleUploadTaxDocument(file);
                                                                                    setAssignSelectedFormMeta((prev) => ({
                                                                                        ...prev,
                                                                                        [header._id]: {
                                                                                            ...(prev[header._id] || {}),
                                                                                            documentUrl: uploaded.url,
                                                                                            documentName: uploaded.name
                                                                                        }
                                                                                    }));
                                                                                } catch (err) {
                                                                                    setAssignFormsFeedback({ text: err.message || 'File upload failed', type: 'error' });
                                                                                } finally {
                                                                                    setUploadingTaxHeaderId('');
                                                                                    e.target.value = '';
                                                                                }
                                                                            }}
                                                                        />
                                                                    </label>
                                                                    {meta.documentUrl && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() =>
                                                                                setAssignSelectedFormMeta((prev) => ({
                                                                                    ...prev,
                                                                                    [header._id]: {
                                                                                        ...(prev[header._id] || {}),
                                                                                        documentUrl: '',
                                                                                        documentName: ''
                                                                                    }
                                                                                }))
                                                                            }
                                                                            className="p-1.5 rounded-lg border border-slate-200 text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                                                            title="Remove file"
                                                                        >
                                                                            <X size={13} />
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    )}

                                                    {isFormChecked && headerFields.length > 0 && (
                                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                                                            {headerFields.map((field) => {
                                                                const val = fieldVals[field.key] ?? '';
                                                                return (
                                                                    <div key={field.key} className={field.type === 'textarea' ? 'sm:col-span-2' : ''}>
                                                                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                                                                            {field.label} {field.required && <span className="text-red-500">*</span>}
                                                                        </label>
                                                                        {renderTaxFieldInput(field, val, (nextVal) =>
                                                                            setAssignSelectedFormFieldValues((prev) => ({
                                                                                ...prev,
                                                                                [header._id]: {
                                                                                    ...(prev[header._id] || {}),
                                                                                    [field.key]: nextVal
                                                                                }
                                                                            }))
                                                                        )}
                                                                    </div>
                                                                );
                                                            })}
                                                        </div>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                            </div>

                            {assignFormsFeedback.text && (
                                <div className={`text-xs font-medium px-3 py-2 rounded-lg border ${
                                    assignFormsFeedback.type === 'error'
                                        ? 'bg-red-50 text-red-700 border-red-200'
                                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                }`}>
                                    {assignFormsFeedback.text}
                                </div>
                            )}

                            <div className="flex items-center justify-end gap-2 pt-1">
                                <button
                                    type="button"
                                    onClick={() => setIsAttachFormsModalOpen(false)}
                                    className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                                >
                                    Close
                                </button>
                                <button
                                    type="button"
                                    disabled={assignFormsSubmitting || selectedFormCount === 0 || checkedBuses.length === 0}
                                    onClick={async () => {
                                        await handleApplyFormsToBuses(checkedBuses);
                                        setIsAttachFormsModalOpen(false);
                                    }}
                                    className="bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white px-4 py-2 rounded-lg text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                                >
                                    {assignFormsSubmitting
                                        ? 'Applying...'
                                        : `Apply ${selectedFormCount || ''} Tax${selectedFormCount === 1 ? '' : 'es'} to ${selectedBusItem ? selectedBusItem.busNumber : 'Bus'}`}
                                </button>
                            </div>
                        </div>
                    );
                })()}
            </Modal>

            {/* Bus Attached Forms & Entries Modal */}
            <Modal
                isOpen={Boolean(busFormsModalBusKey)}
                onClose={() => setBusFormsModalBusKey('')}
                title={(() => {
                    const item = busWiseRegistry.find((b) => b.busKey === busFormsModalBusKey);
                    return item ? `${item.busNumber} — Attached Taxes & Dues` : 'Attached Taxes & Dues';
                })()}
                maxWidth="max-w-3xl"
            >
                {(() => {
                    const modalBusItem = busWiseRegistry.find((b) => b.busKey === busFormsModalBusKey);
                    if (!modalBusItem) return null;

                    return (
                        <div className="space-y-4">
                            {busWiseEntriesLoading && (
                                <div className="py-4">
                                    <Loader text="Loading attached tax entries..." />
                                </div>
                            )}

                            {modalBusItem.attachedForms.length === 0 ? (
                                <div className="py-8 text-center text-xs text-slate-500">
                                    No taxes &amp; dues attached to this bus.
                                </div>
                            ) : (
                                modalBusItem.attachedForms.map(({ header, assignment }, formIdx) => {
                                    const headerFields = Array.isArray(header.fields) ? header.fields : [];
                                    const draft = busWiseDraftByHeader[header._id] || {
                                        values: {},
                                        dueDate: undefined,
                                        fromDate: undefined,
                                        toDate: undefined,
                                        price: undefined,
                                        documentUrl: undefined,
                                        documentName: undefined,
                                        editingEntryId: null,
                                        feedback: { text: '', type: '' }
                                    };
                                    const effectiveFromDate = draft.fromDate !== undefined ? draft.fromDate : (assignment.fromDate || '');
                                    const effectiveToDate = draft.toDate !== undefined ? draft.toDate : (assignment.toDate || assignment.dueDate || '');
                                    const effectiveDueDate = draft.dueDate !== undefined ? draft.dueDate : (effectiveToDate || assignment.dueDate || '');
                                    const effectivePrice = draft.price !== undefined
                                        ? draft.price
                                        : (assignment.price !== undefined && assignment.price !== null
                                            ? String(assignment.price)
                                            : (header.defaultAmount ? String(header.defaultAmount) : ''));
                                    const effectiveDocUrl = draft.documentUrl !== undefined ? draft.documentUrl : (assignment.documentUrl || '');
                                    const effectiveDocName = draft.documentName !== undefined ? draft.documentName : (assignment.documentName || '');
                                    const allHeaderEntries = Array.isArray(busWiseEntriesByHeader[header._id])
                                        ? busWiseEntriesByHeader[header._id]
                                        : [];
                                    const busEntries = allHeaderEntries.filter(
                                        (entry) =>
                                            (entry.busId && String(entry.busId) === String(modalBusItem.busId)) ||
                                            (entry.busNumber && entry.busNumber === modalBusItem.busNumber)
                                    );
                                    const isSubmitting = busWiseSubmittingHeaderId === header._id;
                                    const isUploadingBusDoc = uploadingTaxHeaderId === `buswise-${header._id}`;

                                    return (
                                        <div key={header._id} className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50/40">
                                            <div className="px-4 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    {modalBusItem.attachedForms.length > 1 && (
                                                        <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-700 text-[10px] font-bold">
                                                            Tax {formIdx + 1} of {modalBusItem.attachedForms.length}
                                                        </span>
                                                    )}
                                                    <h5 className="text-xs font-bold text-slate-800">{header.taxName}</h5>
                                                    {(assignment.price !== null && assignment.price !== undefined && Number(assignment.price) > 0) || (header.defaultAmount > 0) ? (
                                                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                                            ₹{Number(assignment.price ?? header.defaultAmount).toLocaleString('en-IN')}
                                                        </span>
                                                    ) : null}
                                                    {(assignment.fromDate || assignment.toDate || assignment.dueDate) && (
                                                        <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold">
                                                            {assignment.fromDate && (assignment.toDate || assignment.dueDate)
                                                                ? `${assignment.fromDate} → ${assignment.toDate || assignment.dueDate}`
                                                                : `Due Date: ${assignment.toDate || assignment.dueDate}`}
                                                        </span>
                                                    )}
                                                    {assignment.documentUrl && (
                                                        <a
                                                            href={resolveUploadUrl(assignment.documentUrl)}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-semibold hover:bg-slate-200"
                                                        >
                                                            {assignment.documentName || 'View File'}
                                                        </a>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                                        header.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                                                    }`}>
                                                        {header.isActive ? 'Active' : 'Inactive'}
                                                    </span>
                                                    <button
                                                        type="button"
                                                        onClick={() => handleDetachFormFromBus(header, modalBusItem)}
                                                        className="px-2 py-0.5 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 text-[10px] font-semibold cursor-pointer transition-colors"
                                                        title={`Detach ${header.taxName} from ${modalBusItem.busNumber}`}
                                                    >
                                                        Detach
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="p-4 space-y-4">
                                                <form
                                                    onSubmit={(e) => {
                                                        e.preventDefault();
                                                        handleSubmitBusWiseEntry(header, assignment, modalBusItem);
                                                    }}
                                                    className="space-y-3"
                                                >
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                                                        <div>
                                                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                                From Date
                                                            </label>
                                                            <input
                                                                type="date"
                                                                value={effectiveFromDate}
                                                                onChange={(e) => updateBusWiseDraft(header._id, { fromDate: e.target.value })}
                                                                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                                {header.hasDueDate ? (
                                                                    <>To Date (Due Date) <span className="text-red-500">*</span></>
                                                                ) : 'To Date'}
                                                            </label>
                                                            <input
                                                                type="date"
                                                                required={Boolean(header.hasDueDate)}
                                                                value={effectiveToDate || effectiveDueDate}
                                                                onChange={(e) => updateBusWiseDraft(header._id, { toDate: e.target.value, dueDate: e.target.value })}
                                                                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                                Price (₹)
                                                            </label>
                                                            <input
                                                                type="number"
                                                                min="0"
                                                                step="any"
                                                                value={effectivePrice}
                                                                onChange={(e) => updateBusWiseDraft(header._id, { price: e.target.value })}
                                                                placeholder="e.g., 12500"
                                                                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-[var(--primary)] focus:border-transparent outline-none"
                                                            />
                                                        </div>
                                                        <div>
                                                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                                Upload File
                                                            </label>
                                                            <div className="flex items-center gap-1.5">
                                                                <label className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-slate-300 bg-white hover:bg-blue-50 hover:border-blue-300 text-xs font-medium text-slate-700 cursor-pointer truncate">
                                                                    <Upload size={13} className="shrink-0 text-slate-500" />
                                                                    <span className="truncate">
                                                                        {isUploadingBusDoc ? 'Uploading...' : (effectiveDocName || 'Choose file')}
                                                                    </span>
                                                                    <input
                                                                        type="file"
                                                                        className="hidden"
                                                                        disabled={isUploadingBusDoc}
                                                                        onChange={async (e) => {
                                                                            const file = e.target.files?.[0];
                                                                            if (!file) return;
                                                                            setUploadingTaxHeaderId(`buswise-${header._id}`);
                                                                            try {
                                                                                const uploaded = await handleUploadTaxDocument(file);
                                                                                updateBusWiseDraft(header._id, {
                                                                                    documentUrl: uploaded.url,
                                                                                    documentName: uploaded.name
                                                                                });
                                                                            } catch (err) {
                                                                                updateBusWiseDraft(header._id, {
                                                                                    feedback: { text: err.message || 'File upload failed', type: 'error' }
                                                                                });
                                                                            } finally {
                                                                                setUploadingTaxHeaderId('');
                                                                                e.target.value = '';
                                                                            }
                                                                        }}
                                                                    />
                                                                </label>
                                                                {effectiveDocUrl && (
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => updateBusWiseDraft(header._id, { documentUrl: '', documentName: '' })}
                                                                        className="p-2 rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                                                        title="Remove file"
                                                                    >
                                                                        <X size={13} />
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </div>

                                                    {headerFields.length > 0 && (
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                        {headerFields.map((field) => {
                                                            const val = draft.values?.[field.key] ?? '';
                                                            return (
                                                                <div key={field.key} className={field.type === 'textarea' ? 'sm:col-span-2' : ''}>
                                                                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                                        {field.label} {field.required && <span className="text-red-500">*</span>}
                                                                    </label>
                                                                    {renderTaxFieldInput(field, val, (nextVal) =>
                                                                        updateBusWiseDraft(header._id, (prevDraft) => ({
                                                                            ...prevDraft,
                                                                            values: { ...(prevDraft.values || {}), [field.key]: nextVal }
                                                                        }))
                                                                    )}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                    )}

                                                    {draft.feedback?.text && (
                                                        <div className={`text-xs font-medium px-3 py-2 rounded-lg border ${
                                                            draft.feedback.type === 'error'
                                                                ? 'bg-red-50 text-red-700 border-red-200'
                                                                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                        }`}>
                                                            {draft.feedback.text}
                                                        </div>
                                                    )}

                                                    <div className="flex items-center gap-2">
                                                        <button
                                                            type="submit"
                                                            disabled={isSubmitting}
                                                            className="bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                                                        >
                                                            {isSubmitting ? 'Saving...' : draft.editingEntryId ? 'Update Entry' : 'Save Entry'}
                                                        </button>
                                                        {(draft.editingEntryId || Object.keys(draft.values || {}).length > 0 || draft.dueDate !== undefined || draft.fromDate !== undefined || draft.toDate !== undefined || draft.price !== undefined || draft.documentUrl !== undefined) && (
                                                            <button
                                                                type="button"
                                                                onClick={() => updateBusWiseDraft(header._id, {
                                                                    values: {},
                                                                    dueDate: undefined,
                                                                    fromDate: undefined,
                                                                    toDate: undefined,
                                                                    price: undefined,
                                                                    documentUrl: undefined,
                                                                    documentName: undefined,
                                                                    editingEntryId: null,
                                                                    feedback: { text: '', type: '' }
                                                                })}
                                                                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-600 hover:bg-slate-50 text-xs font-semibold transition-colors cursor-pointer"
                                                            >
                                                                {draft.editingEntryId ? 'Cancel Edit' : 'Clear'}
                                                            </button>
                                                        )}
                                                    </div>
                                                </form>

                                                {busEntries.length > 0 && (
                                                    <div className="overflow-x-auto border border-slate-200 rounded-lg bg-white">
                                                        <table className="w-full text-left border-collapse">
                                                            <thead>
                                                                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] uppercase text-slate-500 font-bold tracking-wider">
                                                                    <th className="px-3 py-2">From Date</th>
                                                                    <th className="px-3 py-2">To / Due Date</th>
                                                                    <th className="px-3 py-2">Price (₹)</th>
                                                                    <th className="px-3 py-2">File</th>
                                                                    {headerFields.map((field) => (
                                                                        <th key={field.key} className="px-3 py-2">{field.label}</th>
                                                                    ))}
                                                                    <th className="px-3 py-2">Saved On</th>
                                                                    <th className="px-3 py-2 text-right">Actions</th>
                                                                </tr>
                                                            </thead>
                                                            <tbody className="divide-y divide-slate-100">
                                                                {busEntries.map((entry) => (
                                                                    <tr key={entry._id} className="hover:bg-blue-50/30 transition-colors">
                                                                        <td className="px-3 py-2 text-xs text-slate-600 whitespace-nowrap">
                                                                            {entry.fromDate || <span className="text-slate-400">--</span>}
                                                                        </td>
                                                                        <td className="px-3 py-2 text-xs text-slate-600 whitespace-nowrap">
                                                                            {entry.toDate || entry.dueDate || <span className="text-slate-400">--</span>}
                                                                        </td>
                                                                        <td className="px-3 py-2 text-xs font-semibold text-slate-800 whitespace-nowrap">
                                                                            {entry.price !== null && entry.price !== undefined
                                                                                ? `₹${Number(entry.price).toLocaleString('en-IN')}`
                                                                                : <span className="text-slate-400 font-normal">--</span>}
                                                                        </td>
                                                                        <td className="px-3 py-2 text-xs whitespace-nowrap">
                                                                            {entry.documentUrl ? (
                                                                                <a
                                                                                    href={resolveUploadUrl(entry.documentUrl)}
                                                                                    target="_blank"
                                                                                    rel="noopener noreferrer"
                                                                                    className="text-blue-600 hover:underline font-medium"
                                                                                >
                                                                                    {entry.documentName || 'View File'}
                                                                                </a>
                                                                            ) : <span className="text-slate-400">--</span>}
                                                                        </td>
                                                                        {headerFields.map((field) => {
                                                                            const cellVal = entry.values?.[field.key];
                                                                            const hasVal = cellVal !== undefined && cellVal !== null && String(cellVal) !== '';
                                                                            return (
                                                                                <td key={field.key} className="px-3 py-2 text-xs text-slate-700 font-medium">
                                                                                    {hasVal ? String(cellVal) : <span className="text-slate-400">--</span>}
                                                                                </td>
                                                                            );
                                                                        })}
                                                                        <td className="px-3 py-2 text-[11px] text-slate-500 whitespace-nowrap">
                                                                            {entry.createdAt ? new Date(entry.createdAt).toLocaleDateString() : '--'}
                                                                        </td>
                                                                        <td className="px-3 py-2 text-right whitespace-nowrap">
                                                                            <div className="flex items-center justify-end gap-1">
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleEditBusWiseEntry(header._id, entry)}
                                                                                    className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-md transition-all"
                                                                                    title="Edit Entry"
                                                                                >
                                                                                    <Edit size={14} />
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => handleDeleteBusWiseEntry(header._id, entry._id)}
                                                                                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-md transition-all"
                                                                                    title="Delete Entry"
                                                                                >
                                                                                    <Trash2 size={14} />
                                                                                </button>
                                                                            </div>
                                                                        </td>
                                                                    </tr>
                                                                ))}
                                                            </tbody>
                                                        </table>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })
                            )}
                        </div>
                    );
                })()}
            </Modal>
            
            {/* Tax History Modal */}
            <Modal isOpen={isTaxHistoryModalOpen} onClose={() => {
                setIsTaxHistoryModalOpen(false);
                setTaxHistoryData(null);
            }} title={taxHistoryData ? `Tax History — ${taxHistoryData.history?.[0]?.taxHeader || ''}` : 'Tax History'} maxWidth="max-w-2xl">
                <div className="space-y-5">
                    {taxHistoryLoading ? (
                        <div className="py-10 text-center text-slate-500 text-sm">Loading history...</div>
                    ) : !taxHistoryData || taxHistoryData.history?.length === 0 ? (
                        <div className="py-10 text-center text-slate-400 text-sm">No history recorded yet. Changes made from now on will appear here.</div>
                    ) : (
                        <>
                            {/* Stats summary cards */}
                            {taxHistoryData.stats?.map(stat => (
                                <div key={stat.taxHeader} className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                    <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 text-center">
                                        <p className="text-2xl font-extrabold text-blue-700">{stat.timesAdded}</p>
                                        <p className="text-xs text-blue-600 mt-0.5 font-medium">Times Added</p>
                                    </div>
                                    <div className="bg-purple-50 border border-purple-100 rounded-xl p-3 text-center">
                                        <p className="text-2xl font-extrabold text-purple-700">{stat.totalUpdates}</p>
                                        <p className="text-xs text-purple-600 mt-0.5 font-medium">Times Updated</p>
                                    </div>
                                    <div className="bg-red-50 border border-red-100 rounded-xl p-3 text-center">
                                        <p className="text-2xl font-extrabold text-red-700">{stat.timesExpiredOnSave}</p>
                                        <p className="text-xs text-red-600 mt-0.5 font-medium">Saved While Expired</p>
                                    </div>
                                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
                                        <p className="text-2xl font-extrabold text-slate-700">{stat.timesDeleted}</p>
                                        <p className="text-xs text-slate-500 mt-0.5 font-medium">Times Deleted</p>
                                    </div>
                                </div>
                            ))}

                            {/* Timeline */}
                            <div>
                                <p className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3">Change Timeline</p>
                                <div className="relative">
                                    {/* vertical line */}
                                    <div className="absolute left-4 top-0 bottom-0 w-px bg-slate-200" />
                                    <div className="space-y-4 pl-10">
                                        {taxHistoryData.history.map((h, i) => {
                                            const actionColor = h.action === 'added'
                                                ? 'bg-green-100 text-green-700 border-green-200'
                                                : h.action === 'deleted'
                                                ? 'bg-red-100 text-red-700 border-red-200'
                                                : 'bg-blue-100 text-blue-700 border-blue-200';
                                            const dotColor = h.action === 'added'
                                                ? 'bg-green-500'
                                                : h.action === 'deleted'
                                                ? 'bg-red-500'
                                                : 'bg-blue-500';
                                            const actionLabel = h.action === 'added' ? 'Added' : h.action === 'deleted' ? 'Deleted' : 'Updated';
                                            const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';
                                            const fmtDateTime = (d) => d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

                                            return (
                                                <div key={h._id || i} className="relative">
                                                    {/* dot */}
                                                    <div className={`absolute -left-6 top-2 w-3 h-3 rounded-full border-2 border-white ${dotColor}`} />
                                                    <div className={`rounded-xl border p-3.5 ${h.wasExpiredAtAction ? 'bg-red-50 border-red-200' : 'bg-white border-slate-200'}`}>
                                                        <div className="flex items-center gap-2 mb-2 flex-wrap">
                                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${actionColor}`}>
                                                                {actionLabel}
                                                            </span>
                                                            {h.wasExpiredAtAction && (
                                                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-red-700 border border-red-200">
                                                                    Was Expired
                                                                </span>
                                                            )}
                                                            <span className="text-[10px] text-slate-400 ml-auto">{fmtDateTime(h.actionAt)}</span>
                                                        </div>
                                                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600">
                                                            <div>
                                                                <span className="font-semibold text-slate-700">Amount: </span>
                                                                ₹{h.amount?.toFixed(2) ?? '—'}
                                                                {h.action === 'updated' && h.previousAmount != null && h.previousAmount !== h.amount && (
                                                                    <span className="text-slate-400 ml-1">(was ₹{h.previousAmount.toFixed(2)})</span>
                                                                )}
                                                            </div>
                                                            <div>
                                                                <span className="font-semibold text-slate-700">End Date: </span>
                                                                {fmtDate(h.endDate)}
                                                                {h.action === 'updated' && h.previousEndDate && fmtDate(h.previousEndDate) !== fmtDate(h.endDate) && (
                                                                    <span className="text-slate-400 ml-1">(was {fmtDate(h.previousEndDate)})</span>
                                                                )}
                                                            </div>
                                                            {h.changedBy && (
                                                                <div className="col-span-2">
                                                                    <span className="font-semibold text-slate-700">By: </span>{h.changedBy}
                                                                </div>
                                                            )}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </Modal>

        </Layout>
    );
};

export default BusManagement;
