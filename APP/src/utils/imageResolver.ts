/**
 * Image URL Resolver — Centralized image URL normalization.
 *
 * Handles ALL possible image field names from the backend:
 *   image_url | imageUrl | image | imagePath → resolved URL
 *
 * Rules:
 *   1. If URL is falsy → return FALLBACK_IMAGE
 *   2. If URL starts with http:// or https:// → return as-is (already absolute)
 *   3. Otherwise → prepend the server root (relative path from backend)
 *
 * The server root is derived from the shared single-source env base URL
 * (EXPO_PUBLIC_API_URL), stripping the trailing /api segment, so images and
 * API calls always target the same host.
 */
import { getCachedBaseUrl } from '~/utils/network';

/**
 * High-quality construction fallback image.
 * Used when no image is provided or image fails to load.
 */
export const FALLBACK_IMAGE = 'https://images.unsplash.com/photo-1541888946425-d81bb19480c5?q=80&w=600&auto=format&fit=crop';

/**
 * Resolves a potentially relative image URL to an absolute URL.
 *
 * @param url - The raw image URL from the project data (may be relative, absolute, or null)
 * @returns A fully resolved image URL, or the FALLBACK_IMAGE if url is invalid
 */
export function resolveImageUrl(url?: string | null): string {
  // 1. No URL provided → fallback
  if (!url || typeof url !== 'string' || url.trim() === '') {
    return FALLBACK_IMAGE;
  }

  const trimmed = url.trim();

  // 2. Already absolute URL → return unchanged
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }

  // 3. Relative path → resolve against the server root.
  try {
    // getCachedBaseUrl() throws when EXPO_PUBLIC_API_URL is unset; callers
    // include render paths, so fall back to the raw path instead of crashing.
    // Strip /api suffix because image paths are relative to the server root.
    const baseUrl = getCachedBaseUrl().replace(/\/api\/?$/, '');
    return trimmed.startsWith('/')
      ? `${baseUrl}${trimmed}`
      : `${baseUrl}/${trimmed}`;
  } catch (err) {
    if (__DEV__) {
      console.warn('[imageResolver] Base URL unavailable; returning raw image path:', err);
    }
    return trimmed;
  }
}

/**
 * Extracts the image URL from any shape of project data.
 * Normalizes all possible field names to a single value.
 *
 * @param data - Raw or mapped project data (may contain imageUrl, image_url, image, imagePath)
 * @returns The best available image URL string, or null if none found
 */
export function extractImageUrl(data: Partial<Record<string, unknown>> | null | undefined): string | null {
  if (!data) return null;
  const candidates = [data.imageUrl, data.image_url, data.image, data.imagePath];
  const found = candidates.find((value): value is string => typeof value === 'string' && value !== '');
  return found ?? null;
}
