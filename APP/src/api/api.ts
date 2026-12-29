import axios from 'axios';
import type { AxiosResponse } from 'axios';
import * as FileSystem from 'expo-file-system';
import type { FileSystemDownloadResult } from 'expo-file-system';
import type {
  RawProject,
  RawCategory,
  RawCalculationResult,
  RawEstimationReport,
  RawLeafDetail,
  RawUser,
  RawSubscription,
  RawUsage,
  RawPlan,
  Project,
  Category,
  LeafDetail,
  CalculationResult,
  EstimationReport,
  User,
  Subscription,
  Usage,
  Plan,
  CalculateRequest,
  SaveLeafRequest,
  CreateProjectRequest,
  AIQuestion,
  AIExpertResponse,
  AIFAQResponse,
} from './types';
import {
  mapProjectFromAPI,
  mapProjectsFromAPI,
  mapCategoriesFromAPI,
  mapLeafDetailFromAPI,
  mapCalculationResultFromAPI,
  mapEstimationFromAPI,
  mapUserFromAPI,
  mapSubscriptionFromAPI,
  mapUsageFromAPI,
  mapPlansFromAPI,
  mapPlanFromAPI,
} from './mappers';
import {
  createApiError,
  deriveLanguageHeader,
  extractErrorPayload,
  redactQueryFromPath,
  unwrapResponseEnvelope,
} from './httpHelpers';
import type { ApiError } from './httpHelpers';
import { authService } from '~/services/authService';
import { logger } from '~/utils/errorHandler';
import { APP_CONFIG, STORAGE_KEYS } from '~/constants/config';
import { storage } from '~/utils/storage';
import { detectBaseUrl } from '~/utils/network';
import { showGlobalFeedback } from '~/context/FeedbackContext';

export type { ApiError } from './httpHelpers';

// Re-export authApi from its new location to maintain compatibility
export { authApi } from './authApi';

// ─── Base URL Resolution ──────────────────────────────────────────────────────
// Single source of truth: EXPO_PUBLIC_API_URL (via ~/utils/network). There is
// no probing, no LAN candidate list, and no runtime override — the env value is
// inlined at build time and always includes the /api suffix.
const getBaseUrl = (): Promise<string> => detectBaseUrl();

// Read the stored language preference for the backend `x-lang` header.
// Defaults to 'en' on any storage/read failure (explicit catch, never blank).
const readLanguageHeader = async (): Promise<'ar' | 'en'> => {
    try {
        const storedLanguage = await storage.getItem(STORAGE_KEYS.USER_LANGUAGE);
        return deriveLanguageHeader(storedLanguage);
    } catch (err) {
        if (__DEV__) {
            console.warn('[API] Failed to read stored language; defaulting x-lang to en', err);
        }
        return 'en';
    }
};

// ─── FormData uploads via fetch (axios fails in RN bridgeless mode) ──────────
// React Native's New Architecture (always-on in Expo Go) breaks axios's XHR
// FormData uploads when the body contains a file:// URI — the request hangs
// and surfaces as a generic "Network Error". The native fetch API handles
// this case correctly, so we route FormData POST/PUT through fetch and keep
// the same response-envelope unwrapping the axios interceptor uses.
export async function uploadFormData<T = unknown>(
    method: 'POST' | 'PUT' | 'PATCH',
    url: string,
    formData: FormData,
): Promise<T> {
    const baseUrl = await getBaseUrl();
    const fullUrl = `${baseUrl}${url.startsWith('/') ? url : `/${url}`}`;
    const token = await authService.getValidToken();
    const language = await readLanguageHeader();

    const headers: Record<string, string> = { Accept: 'application/json', 'x-lang': language };
    if (token) headers.Authorization = `Bearer ${token}`;
    // IMPORTANT: never set Content-Type manually — fetch adds the correct
    // multipart/form-data boundary automatically.

    if (__DEV__) console.log(`[API] [${method}] (fetch) → ${redactQueryFromPath(url)}`);

    // React Native's fetch accepts an RN FormData instance as the request body
    // (same contract as XMLHttpRequest.send). Cast only the body field to bridge
    // the DOM/RN lib type mismatch without introducing `any`.
    const init: Omit<RequestInit, 'body'> & { body: FormData } = { method, headers, body: formData };
    const res = await fetch(fullUrl, init);

    // Read once, parse defensively.
    const text = await res.text();
    let parsed: unknown = null;
    try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }

    if (!res.ok) {
        const errorPayload = extractErrorPayload(parsed);
        const errMsg =
            errorPayload.message ||
            `Request failed with status ${res.status}`;
        if (__DEV__) {
            logger.error('API', `FAILURE [${method}] ${redactQueryFromPath(url)} | Status: ${res.status}`);
        }
        throw createApiError({
            status: res.status,
            message: errMsg,
            code: errorPayload.code,
            data: parsed,
            hasResponse: true,
        });
    }

    // Mirror the axios response interceptor's envelope unwrapping:
    // unwrap ONLY { success: true, data }.
    return unwrapResponseEnvelope(parsed) as T;
}



// ─── Axios Instance ───────────────────────────────────────────────────────────

const api = axios.create({
    timeout: APP_CONFIG.API_TIMEOUT_MS,
    headers: {
        'Accept': 'application/json',
    },
});

// ─── Token Refresh Queue ──────────────────────────────────────────────────────
let isRefreshing = false;
let refreshSubscribers: ((token: string) => void)[] = [];

const subscribeTokenRefresh = (cb: (token: string) => void) => {
    refreshSubscribers.push(cb);
};

const onTokenRefreshed = (token: string) => {
    refreshSubscribers.map((cb) => cb(token));
    refreshSubscribers = [];
};

api.interceptors.request.use(async (config) => {
    // 1. Ensure baseURL is ALWAYS present (single-source env value).
    if (!api.defaults.baseURL) {
        api.defaults.baseURL = await getBaseUrl();
    }
    config.baseURL = api.defaults.baseURL;

    // 2. MANDATORY: ALWAYS fetch the latest accessToken from storage BEFORE every request.
    const token = await authService.getValidToken();
    const language = await readLanguageHeader();

    if (token) {
        const authHeader = `Bearer ${token}`;
        // FORCE HEADER OVERWRITE: set it on config.headers so this specific
        // request uses the fresh token.
        if (config.headers && typeof config.headers.set === 'function') {
            config.headers.set('Authorization', authHeader);
        } else if (config.headers) {
            (config.headers as unknown as Record<string, unknown>).Authorization = authHeader;
        }
    } else {
        // Clean up Authorization header for public requests
        if (config.headers) {
            if (typeof config.headers.delete === 'function') {
                config.headers.delete('Authorization');
            } else {
                (config.headers as unknown as Record<string, unknown>).Authorization = undefined;
            }
        }
    }

    // 3. Language header — backend picks localized error messages from x-lang.
    if (config.headers && typeof config.headers.set === 'function') {
        config.headers.set('x-lang', language);
    } else if (config.headers) {
        (config.headers as unknown as Record<string, unknown>)['x-lang'] = language;
    }

    // 4. Handle Content-Type
    const isFormData = config.data instanceof FormData || (config.data && typeof config.data.append === 'function');

    if (isFormData) {
        // For FormData, we MUST NOT set Content-Type manually so Axios/Browser can add the boundary.
        if (config.headers && typeof config.headers.delete === 'function') {
            config.headers.delete('Content-Type');
        } else if (config.headers) {
            const headers = config.headers as unknown as Record<string, unknown>;
            delete headers['Content-Type'];
            delete headers['content-type'];
        }
    } else if (config.data && !config.headers?.['Content-Type'] && !config.headers?.['content-type']) {
        // For JSON requests, add the header if data is present
        if (config.headers && typeof config.headers.set === 'function') {
            config.headers.set('Content-Type', 'application/json');
        } else if (config.headers) {
            (config.headers as unknown as Record<string, unknown>)['Content-Type'] = 'application/json';
        }
    }

    // Never log headers or tokens; log method + path only, without query strings.
    if (__DEV__) {
        console.log(`[API] [${config.method?.toUpperCase()}] → ${redactQueryFromPath(config.url)}`);
    }
    return config;
}, (error) => Promise.reject(error));

api.interceptors.response.use(
    (response) => {
        // Unwrap ONLY the PFE { success: true, data } envelope.
        // Any other payload (raw row, array, error body) passes through.
        return unwrapResponseEnvelope(response.data) as unknown as AxiosResponse;
    },
    async (error) => {
        const originalRequest = error.config;

        // 1. Detect Auth Failure
        let dataObj: unknown = error.response?.data;
        if (typeof dataObj === 'string') {
            try {
                dataObj = JSON.parse(dataObj);
            } catch {
                // Non-JSON error body — keep the raw string; field extraction below falls back.
            }
        }

        const errorPayload = extractErrorPayload(dataObj);
        const errorCode = errorPayload.code;
        const is401 = error.response?.status === 401;
        if (is401 && originalRequest && !originalRequest._retry) {
            
            if (isRefreshing) {
                return new Promise((resolve) => {
                    subscribeTokenRefresh((token) => {
                        // CLEAN REBUILD: Reconstruct request to avoid Axios internal corruption
                        const retryConfig = {
                            ...originalRequest,
                            _retry: true,
                            baseURL: api.defaults.baseURL // Explicitly restore baseURL
                        };

                        // Inject the fresh token directly into the retried request
                        const authHeader = `Bearer ${token}`;
                        if (retryConfig.headers && typeof retryConfig.headers.set === 'function') {
                            retryConfig.headers.set('Authorization', authHeader);
                        } else {
                            retryConfig.headers = {
                                ...(retryConfig.headers || {}),
                                'Authorization': authHeader
                            };
                        }

                        resolve(api(retryConfig));
                    });
                });
            }

            originalRequest._retry = true;
            isRefreshing = true;
            
            return new Promise((resolve, reject) => {
                logger.info('API', `Auth failure (${error.response?.status}). Refreshing token...`);
                
                authService.refreshToken()
                    .then((newToken) => {
                        isRefreshing = false;
                        if (newToken) {
                            onTokenRefreshed(newToken);
                            
                            // CLEAN REBUILD: 
                            // Re-executing via api(config) will trigger the request interceptor,
                            // which will fetch the new token from storage and set the baseURL.
                            const retryConfig = {
                                ...originalRequest,
                                _retry: true,
                                baseURL: api.defaults.baseURL // Force consistency
                            };

                            // Use the fresh token for the immediate retry as well
                            const authHeader = `Bearer ${newToken}`;
                            if (retryConfig.headers && typeof retryConfig.headers.set === 'function') {
                                retryConfig.headers.set('Authorization', authHeader);
                            } else {
                                retryConfig.headers = {
                                    ...(retryConfig.headers || {}),
                                    'Authorization': authHeader
                                };
                            }

                            resolve(api(retryConfig));
                        } else {
                            throw new Error('Refresh failed - no token returned');
                        }
                    })
                    .catch(async (refreshError) => {
                        isRefreshing = false;
                        logger.error('API', 'Refresh flow failed definitively');
                        await authService.handleInvalidToken();
                        reject(error);
                    });
            });
        }

        // 2. Handle Non-Auth Errors
        const status: number | 'Network Error' = error.response?.status ?? 'Network Error';
        const method = originalRequest?.method?.toUpperCase() || 'UNKNOWN';
        const rawUrl = originalRequest?.url || 'unknown';
        const url = redactQueryFromPath(originalRequest?.url) || 'unknown';

        let errorMessage =
            errorPayload.message ||
            (typeof error.message === 'string' ? error.message : '') ||
            'Unknown network error';
        if (error.message === 'Network Error') {
            errorMessage = 'Could not reach the server. Please check your internet connection.';
            // Single-source env URL: there is no cached host/override to invalidate
            // and no probe to retry — the next request uses EXPO_PUBLIC_API_URL.
        }

        const apiError: ApiError = createApiError({
            status,
            message: errorMessage,
            code: errorCode,
            data: dataObj,
            hasResponse: Boolean(error.response),
        });
        const isSubscriptionError = apiError.isSubscriptionError;

        // ─── Global Smart Feedback Injection ───
        // Subscription-related endpoints handle their errors locally in useSubscription.
        // We must NOT show a global popup for expected 4xx on these endpoints,
        // otherwise free-plan users see error popups every time they log in.
        const isSubscriptionEndpoint = rawUrl.includes('/subscriptions/') || rawUrl.includes('/projects');
        const isSilentSubscriptionError = isSubscriptionError && isSubscriptionEndpoint;

        if (status === 404) {
            console.log(`[API] 404 Not Found (Expected for new items): [${method}] ${url}`);
        } else if (isSilentSubscriptionError) {
            console.log(`[API] Subscription error on ${url} — handled silently by caller`);
        } else {
            logger.error('API', `FAILURE [${method}] ${url} | Status: ${status}`);
        }

        if (!isSilentSubscriptionError) {
            if (isSubscriptionError) {
                // User-initiated action that requires subscription (e.g. create project, calculate)
                showGlobalFeedback({
                    title: 'Subscription Required',
                    message: errorMessage || 'This feature is only available for premium subscribers.',
                    type: 'subscription',
                    primaryText: 'View Plans'
                });
            } else if (status === 'Network Error') {
                showGlobalFeedback({
                    title: 'Connection Issue',
                    message: 'Please check your internet connection and try again.',
                    type: 'network',
                    primaryText: 'Retry'
                });
            } else if (status === 401) {
                // Refresh flow handled most cases, but if we are here, it failed definitively
                showGlobalFeedback({
                    title: 'Session Expired',
                    message: 'Your session has ended. Please log in again.',
                    type: 'error',
                    primaryText: 'Login'
                });
            } else if (status === 400) {
                showGlobalFeedback({
                    title: 'Invalid Request',
                    message: errorMessage || 'Please check your input and try again.',
                    type: 'warning',
                    primaryText: 'OK'
                });
            } else if (status === 404) {
                // 404 is expected for new accounts / empty data — do NOT show popup
                console.log(`[API] 404 suppressed for ${url}`);
            } else if (status >= 500) {
                showGlobalFeedback({
                    title: 'Server Error',
                    message: 'Something went wrong on our end. We are looking into it.',
                    type: 'error',
                    primaryText: 'OK'
                });
            } else {
                // Fallback for other errors (403 forbidden for role check, etc)
                showGlobalFeedback({
                    title: 'Action Failed',
                    message: errorMessage || `An error occurred (Status: ${status})`,
                    type: 'error',
                    primaryText: 'OK'
                });
            }
        }

        return Promise.reject(apiError);
    }
);



// ─── PDF Export (binary download via expo-file-system) ───────────────────────

export interface ExportPdfResult {
    uri: string;
    filename: string;
}

/**
 * Downloads the server-generated project report (raw application/pdf binary)
 * to the app's document directory. Rejects with ApiError on non-2xx responses
 * and wraps transport failures as an ApiError with status 'Network Error'.
 */
export async function exportProjectPdf(id: string): Promise<ExportPdfResult> {
    const baseUrl = await getBaseUrl();
    const token = await authService.getValidToken();
    const language = await readLanguageHeader();
    const directory = FileSystem.documentDirectory;
    if (!directory) {
        throw new Error('Device document directory is unavailable');
    }

    const filename = `project-${id}.pdf`;
    const url = `${baseUrl}/projects/${encodeURIComponent(id)}/export`;
    const headers: Record<string, string> = { 'x-lang': language };
    if (token) headers.Authorization = `Bearer ${token}`;

    let result: FileSystemDownloadResult;
    try {
        result = await FileSystem.downloadAsync(url, directory + filename, { headers });
    } catch (err: unknown) {
        const message =
            err instanceof Error && err.message
                ? err.message
                : 'Could not download the exported report.';
        throw createApiError({ status: 'Network Error', message, hasResponse: false });
    }

    if (result.status < 200 || result.status >= 300) {
        let message = `Export failed with status ${result.status}`;
        let code: string | undefined;
        try {
            const bodyText = await FileSystem.readAsStringAsync(result.uri);
            const payload = extractErrorPayload(JSON.parse(bodyText));
            if (payload.message) message = payload.message;
            code = payload.code;
        } catch (parseErr) {
            if (__DEV__) console.warn('[API] Could not parse export error body:', parseErr);
        } finally {
            try {
                await FileSystem.deleteAsync(result.uri, { idempotent: true });
            } catch (cleanupErr) {
                if (__DEV__) console.warn('[API] Could not remove failed export file:', cleanupErr);
            }
        }
        throw createApiError({
            status: result.status,
            message,
            code,
            hasResponse: true,
        });
    }

    return { uri: result.uri, filename };
}

// ─── Shared APIs ──────────────────────────────────────────────────────────────

export const usersApi = {
    getProfile: async (): Promise<User> => {
        const raw: RawUser = await api.get('/me');
        return mapUserFromAPI(raw);
    },
};

export const chatApi = {
    getRecommendedQuestions: (location: string): Promise<{ questions: AIQuestion[] }> =>
        api.post('/ai/questions', { display_location: location }),
    sendMessage: (message: string): Promise<AIExpertResponse> =>
        api.post('/ai/expert', { user_message: message }),
    getFAQAnswer: (questionId: number, language: string = 'en'): Promise<AIFAQResponse> =>
        api.post(`/ai/faq/${questionId}`, { language }),
};

export const estimationApi = {
    // ── Categories ────────────────────────────────────────────────────────────
    getCategories: async (): Promise<Category[]> => {
        const raw: RawCategory[] = await api.get('/categories');
        return mapCategoriesFromAPI(raw);
    },
    getCategoryChildren: async (id: string): Promise<Category[]> => {
        const raw: RawCategory[] = await api.get(`/categories/${id}/children`);
        return mapCategoriesFromAPI(raw);
    },
    getCategoryLeaf: async (id: string): Promise<LeafDetail> => {
        const raw: RawLeafDetail = await api.get(`/categories/${id}/leaf`);
        return mapLeafDetailFromAPI(raw);
    },

    // ── Projects ──────────────────────────────────────────────────────────────
    listProjects: async (): Promise<Project[]> => {
        const raw: RawProject[] = await api.get('/projects');
        return mapProjectsFromAPI(raw);
    },

    // NOTE: uploadProjectImage removed — server handles image upload via multer
    // directly in POST /projects. Use createProject with FormData instead.

    getProject: async (id: string): Promise<Project> => {
        const raw: RawProject = await api.get(`/projects/${id}`);
        return mapProjectFromAPI(raw);
    },

    createProject: async (data: CreateProjectRequest | FormData): Promise<Project> => {
        let raw: RawProject;
        if (data instanceof FormData) {
            // Use fetch (not axios) — axios's XHR layer hangs on file:// URIs
            // when RN's New Architecture / Bridgeless mode is enabled.
            raw = await uploadFormData<RawProject>('POST', '/projects', data);
        } else {
            raw = await api.post('/projects', data);
        }
        return mapProjectFromAPI(raw);
    },

    // ── Estimation ────────────────────────────────────────────────────────────
    getProjectEstimation: async (id: string): Promise<EstimationReport | null> => {
        try {
            const raw: RawEstimationReport = await api.get(`/projects/${id}/estimation`);
            return mapEstimationFromAPI(raw);
        } catch (err: unknown) {
            // Missing estimation (404) is a valid "not calculated yet" state.
            // Every other failure (network, 403 subscription, 500) propagates.
            if (
                typeof err === 'object' &&
                err !== null &&
                'status' in err &&
                (err as { status?: unknown }).status === 404
            ) {
                return null;
            }
            throw err;
        }
    },

    // ── Calculation ───────────────────────────────────────────────────────────
    calculatePreview: async (data: CalculateRequest): Promise<CalculationResult> => {
        const raw: RawCalculationResult = await api.post('/calculate', data);
        return mapCalculationResultFromAPI(raw);
    },

    // ── Leaf operations (payloads stay snake_case to match backend schema) ───
    saveLeaf: (data: SaveLeafRequest): Promise<unknown> =>
        api.post('/estimation/save-leaf', data),
    deleteLeaf: (projectDetailsId: string): Promise<unknown> =>
        api.delete('/estimation/leaf', { data: { project_details_id: projectDetailsId } }),

    // ── Export ─────────────────────────────────────────────────────────────
    exportProjectPdf,
    /**
     * @deprecated Use exportProjectPdf(id) to download the PDF to device
     * storage. Kept as a thin compat wrapper so existing screens compile
     * until they are rewired to the binary download.
     */
    exportProject: async (id: string): Promise<{ success: boolean; message?: string }> => {
        const { filename } = await exportProjectPdf(id);
        return { success: true, message: filename };
    },
};

// ─── Settings API ─────────────────────────────────────────────────────────────

/** Payload accepted by PATCH /me (PFE has no user PATCH /settings). */
export interface UpdateProfilePayload {
    name?: string;
    currentPassword?: string;
    newPassword?: string;
}

/**
 * Legacy caller compatibility: the settings screen still passes `language`
 * until it is rewired; it is NOT part of the PATCH /me contract and is
 * explicitly stripped before sending.
 */
export interface UpdateProfileInput extends UpdateProfilePayload {
    /** @deprecated Language is stored locally (LanguageContext); not sent to PATCH /me. */
    language?: 'en' | 'ar';
}

export const settingsApi = {
    /**
     * Update the signed-in user's profile:
     * PATCH /me with { name?, currentPassword?, newPassword? }.
     * Returns the updated profile mapped to the clean User model.
     */
    updateProfile: async (data: UpdateProfileInput): Promise<User> => {
        const payload: UpdateProfilePayload = {};
        if (data.name !== undefined) payload.name = data.name;
        if (data.currentPassword !== undefined) payload.currentPassword = data.currentPassword;
        if (data.newPassword !== undefined) payload.newPassword = data.newPassword;
        const raw: RawUser = await api.patch('/me', payload);
        return mapUserFromAPI(raw);
    },
};

// ─── Subscription APIs ────────────────────────────────────────────────────────

export const subscriptionApi = {
    getMine: async (): Promise<Subscription> => {
        const raw: RawSubscription = await api.get('/subscriptions/me');
        return mapSubscriptionFromAPI(raw);
    },
    getUsage: async (): Promise<Usage> => {
        const raw: RawUsage = await api.get('/subscriptions/me/usage');
        return mapUsageFromAPI(raw);
    },
    create: async (planId: string): Promise<unknown> => {
        try {
            return await api.post('/subscriptions', { planId });
        } catch (err: unknown) {
            const status =
                typeof err === 'object' && err !== null && 'status' in err
                    ? (err as { status?: unknown }).status
                    : undefined;
            if (status === 409) {
                console.log("[SubscriptionAPI] 409 Conflict: Subscription exists, returning existing subscription.");
                return await subscriptionApi.getMine();
            }
            throw err;
        }
    },
    switchPlan: (planId: string): Promise<unknown> =>
        api.patch('/subscriptions/switch', { newPlanId: planId }),
    confirmSwitchPlan: (confirmationToken: string): Promise<unknown> =>
        api.post('/subscriptions/switch/confirm', { confirmationToken }),
};

// ─── Plans APIs ───────────────────────────────────────────────────────────────

export const plansApi = {
    getAll: async (): Promise<Plan[]> => {
        const raw: RawPlan[] = await api.get('/plans');
        return mapPlansFromAPI(raw);
    },
    getFeatures: async (id: string): Promise<unknown> => {
        return api.get(`/plans/${id}`);
    },
};

export default api;
