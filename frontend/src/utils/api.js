export const API_BASE = import.meta.env.VITE_API_URL || '';

const clearStoredSession = () => {
    try {
        localStorage.removeItem('adminInfo');
        localStorage.removeItem('isSSO');
        localStorage.removeItem('crmUrl');
    } catch {
        // ignore storage errors
    }
};

const isJwtExpired = (token) => {
    try {
        const parts = String(token).split('.');
        if (parts.length !== 3) return false;
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
        const json = decodeURIComponent(
            atob(base64)
                .split('')
                .map((c) => `%${(`00${c.charCodeAt(0).toString(16)}`).slice(-2)}`)
                .join('')
        );
        const payload = JSON.parse(json);
        return typeof payload.exp === 'number' && payload.exp * 1000 <= Date.now();
    } catch {
        return true;
    }
};

export const getAuthHeaders = (extraHeaders = {}) => {
    const headers = { ...extraHeaders };
    try {
        const adminInfo = JSON.parse(localStorage.getItem('adminInfo') || '{}');
        if (adminInfo.token) {
            if (isJwtExpired(adminInfo.token)) {
                clearStoredSession();
            } else {
                headers.Authorization = `Bearer ${adminInfo.token}`;
            }
        }
    } catch {
        // ignore invalid localStorage
    }
    return headers;
};

let isRedirectingToLogin = false;

/** Authenticated fetch — attaches Bearer token from login when present and clears stale sessions on 401. */
export const apiFetch = async (url, options = {}) => {
    const headers = getAuthHeaders(options.headers || {});
    if (
        options.body &&
        typeof options.body === 'string' &&
        !headers['Content-Type'] &&
        !headers['content-type']
    ) {
        headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(url, { ...options, headers });

    if (res.status === 401 && headers.Authorization) {
        clearStoredSession();
        if (typeof window !== 'undefined' && !isRedirectingToLogin) {
            const p = window.location.pathname;
            if (p !== '/login' && p !== '/' && !p.startsWith('/verify')) {
                isRedirectingToLogin = true;
                window.location.replace('/login');
            }
        }
    }

    return res;
};

export const isAuthenticated = () => {
    try {
        const adminInfo = JSON.parse(localStorage.getItem('adminInfo') || '{}');
        if (!adminInfo.token) return false;
        if (isJwtExpired(adminInfo.token)) {
            clearStoredSession();
            return false;
        }
        return true;
    } catch {
        return false;
    }
};

export const isSSOUser = () => {
    try {
        const adminInfo = JSON.parse(localStorage.getItem('adminInfo') || '{}');
        const isSSO = Boolean(
            adminInfo.isSSO === true ||
            adminInfo.isSSO === 'true' ||
            localStorage.getItem('isSSO') === 'true'
        );
        return Boolean(adminInfo.token) && isSSO;
    } catch {
        return false;
    }
};
