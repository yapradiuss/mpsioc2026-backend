/**
 * Fetches CCTV API token from APIClient (http://101.99.81.53/APIClient).
 * Used for Site Below devices; token is cached and refreshed before expiry.
 */

import axios from 'axios';
import dotenv from 'dotenv';

dotenv.config();

const CCTV_TOKEN_API_URL = process.env.CCTV_TOKEN_API_URL || 'http://101.99.81.53/APIClient/getToken.php';
const CCTV_API_USERNAME = process.env.CCTV_API_USERNAME || process.env.username || '';
const CCTV_API_PASSWORD = process.env.CCTV_API_PASSWORD || process.env.password || '';
const CCTV_TOKEN_CACHE_TTL_MS = parseInt(process.env.CCTV_TOKEN_CACHE_TTL_MS || '300000', 10); // 5 min default

let cachedToken: string | null = null;
let cacheExpiry = 0;

/**
 * Fetch token from APIClient (POST with username/password).
 * Response may be: { token: "..." } or { data: { token: "..." } } or { access_token: "..." }
 */
async function fetchTokenFromApi(): Promise<string | null> {
  if (!CCTV_TOKEN_API_URL || !CCTV_API_USERNAME || !CCTV_API_PASSWORD) {
    console.warn('[CCTV Token] Missing CCTV_TOKEN_API_URL, CCTV_API_USERNAME or CCTV_API_PASSWORD');
    return null;
  }
  try {
    const response = await axios.post(
      CCTV_TOKEN_API_URL,
      new URLSearchParams({
        username: CCTV_API_USERNAME,
        password: CCTV_API_PASSWORD,
      }).toString(),
      {
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        timeout: 15000,
        responseType: 'json',
        maxRedirects: 2,
        validateStatus: (s) => s >= 200 && s < 300,
      }
    );
    const data = response.data;
    const token =
      (typeof data === 'object' && data !== null && (data.token ?? data.access_token)) ||
      (data?.data && (data.data.token ?? data.data.access_token)) ||
      null;
    if (token && typeof token === 'string') {
      return token.trim();
    }
    console.warn('[CCTV Token] No token in response:', typeof data === 'object' ? JSON.stringify(data).slice(0, 200) : data);
    return null;
  } catch (err: any) {
    console.error('[CCTV Token] Failed to fetch token:', err.message);
    return null;
  }
}

/**
 * Get token for Site Below devices. Uses cache; refetches when expired.
 */
export async function getSiteBelowToken(): Promise<string | null> {
  const now = Date.now();
  if (cachedToken && now < cacheExpiry) {
    return cachedToken;
  }
  const token = await fetchTokenFromApi();
  if (token) {
    cachedToken = token;
    cacheExpiry = now + CCTV_TOKEN_CACHE_TTL_MS;
  }
  return token;
}

/**
 * Clear cached token (e.g. after 401 from getDeviceImg).
 */
export function clearSiteBelowTokenCache(): void {
  cachedToken = null;
  cacheExpiry = 0;
}
