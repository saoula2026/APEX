import axios from 'axios';
import type { RawUser, User } from './types';
import { mapUserFromAPI } from './mappers';
import {
    createApiError,
    deriveLanguageHeader,
    extractErrorPayload,
    redactQueryFromPath,
} from './httpHelpers';
import { detectBaseUrl } from '~/utils/network';
import { storage } from '~/utils/storage';
import { STORAGE_KEYS } from '~/constants/config';

/**
 * A clean axios instance for auth-related calls (login, refresh, etc.)
 * This instance DOES NOT have auth retry interceptors to avoid infinite loops.
 */
const authClient = axios.create({
    timeout: 10000,
    headers: {
        'Content-Type': 'application/json',
    },
});

// ─── Base URL Resolution ──────────────────────────────────────────────────────
// Shared with api.ts via the network utility — both axios instances always
// agree on the single-source env host.
const getAuthBaseUrl = (): Promise<string> => detectBaseUrl();

// Read the stored language preference for the backend `x-lang` header.
// Defaults to 'en' on any storage/read failure (explicit catch, never blank).
const readLanguageHeader = async (): Promise<'ar' | 'en'> => {
    try {
        const storedLanguage = await storage.getItem(STORAGE_KEYS.USER_LANGUAGE);
        return deriveLanguageHeader(storedLanguage);
    } catch (err) {
        if (__DEV__) {
            console.warn('[AuthAPI] Failed to read stored language; defaulting x-lang to en', err);
        }
        return 'en';
    }
};

// ─── Request Interceptor: baseURL + x-lang before every request ──────────────
authClient.interceptors.request.use(async (config) => {
    if (!config.baseURL) {
        config.baseURL = await getAuthBaseUrl();
    }

    const language = await readLanguageHeader();
    if (config.headers && typeof config.headers.set === 'function') {
        config.headers.set('x-lang', language);
    } else if (config.headers) {
        (config.headers as unknown as Record<string, unknown>)['x-lang'] = language;
    }

    // Never log the full URL: verify-reset-token carries a token in the query.
    if (__DEV__) {
        console.log(`[AuthAPI] [${config.method?.toUpperCase()}] → ${redactQueryFromPath(config.url)}`);
    }
    return config;
});

// ─── Response Interceptor: shape errors as ApiError ──────────────────────────
authClient.interceptors.response.use(
    (response) => {
        return response;
    },
    (error) => {
        const status: number | 'Network Error' = error.response?.status ?? 'Network Error';
        const body: unknown = error.response?.data;
        const fields = extractErrorPayload(body);
        let errorMessage =
            fields.message ||
            (typeof error.message === 'string' ? error.message : '') ||
            'Unknown Auth Error';

        if (error.message === 'Network Error') {
            errorMessage = 'Could not reach the authentication server. Please check your internet connection.';
        }

        const apiError = createApiError({
            status,
            message: errorMessage,
            code: fields.code,
            data: body,
            hasResponse: Boolean(error.response),
        });

        if (__DEV__) {
            console.error(`[AuthAPI] ERROR: ${status} | ${errorMessage}`);
        }

        return Promise.reject(apiError);
    },
);

/** Backend auth payload (after envelope unwrap): user is snake_case. */
interface RawAuthResponse {
    user: RawUser;
    accessToken: string;
    refreshToken: string;
}

/** PFE success envelope: { success: true, data }. */
interface ApiEnvelope<T> {
    success: boolean;
    data: T;
}

export interface AuthSession {
    user: User;
    accessToken: string;
    refreshToken: string;
}

export interface RefreshTokenResponse {
    accessToken: string;
}

export interface AuthMessageResponse {
    message: string;
}

export const authApi = {
    login: async (credentials: { email: string; password: string }): Promise<AuthSession> => {
        const res = await authClient.post<ApiEnvelope<RawAuthResponse>>('/login', credentials);
        const raw = res.data.data;
        return {
            user: mapUserFromAPI(raw.user),
            accessToken: raw.accessToken,
            refreshToken: raw.refreshToken,
        };
    },

    register: async (userData: { name: string; email: string; password: string }): Promise<AuthSession> => {
        // PFE registerSchema accepts { name, email, password } only; no client role.
        const payload = { name: userData.name, email: userData.email, password: userData.password };
        const res = await authClient.post<ApiEnvelope<RawAuthResponse>>('/register', payload);
        const raw = res.data.data;
        return {
            user: mapUserFromAPI(raw.user),
            accessToken: raw.accessToken,
            refreshToken: raw.refreshToken,
        };
    },

    // PFE refresh returns only a new accessToken (no rotation of refreshToken).
    refreshToken: (token: string): Promise<RefreshTokenResponse> =>
        authClient
            .put<ApiEnvelope<RefreshTokenResponse>>('/refresh', { refreshToken: token })
            .then((res) => res.data.data),

    forgotPassword: (email: string): Promise<AuthMessageResponse> =>
        authClient
            .post<ApiEnvelope<AuthMessageResponse>>('/forgot-password', { email })
            .then((res) => res.data.data),

    verifyOtp: (email: string, token: string): Promise<AuthMessageResponse> =>
        authClient
            .get<ApiEnvelope<AuthMessageResponse>>(
                `/verify-reset-token?token=${encodeURIComponent(token)}`,
            )
            .then((res) => res.data.data),

    resetPassword: (data: { token: string; password: string }): Promise<AuthMessageResponse> =>
        authClient
            .post<ApiEnvelope<AuthMessageResponse>>('/reset-password', {
                token: data.token,
                newPassword: data.password,
            })
            .then((res) => res.data.data),
};
