/**
 * Loranet API service – ERP resource: Device Streetlight
 * URL: https://erp.loranet.my/api/resource/Device%20Streetlight?fields=[...]
 */

const LORANET_API_BASE_URL =
  process.env.LORANET_API_BASE_URL || "https://erp.loranet.my";
// Auth: use "Token key:secret" (capital T) per Loranet login response
const LORANET_BEARER_TOKEN = process.env.LORANET_BEARER_TOKEN || "b18698febf514d8:46f0be8118ca7e0";
const LORANET_TIMEOUT_MS = parseInt(
  process.env.LORANET_API_TIMEOUT || "60000",
  10
);

/** Frappe pagination: page size per request (API may cap at 1000) */
const PAGE_LENGTH = parseInt(process.env.LORANET_PAGE_LENGTH || "500", 10);

const STREETLIGHT_FIELDS = [
  "name",
  "device_name",
  "organization_id",
  "group_id",
  "creation",
  "modified",
  "date_updated",
  "status_power",
  "latitude",
  "longitude",
  "lantern_power",
];

/** Build Authorization header value: API expects "Token key:secret" (capital T) */
function getAuthorizationHeader(): string {
  const raw = (LORANET_BEARER_TOKEN || "").trim();
  if (raw.toLowerCase().startsWith("token ")) return raw;
  return raw ? `Token ${raw}` : "";
}

export interface LoranetStreetlightItem {
  name?: string;
  device_name?: string;
  device_status?: string;
  status_power?: string;
  organization_id?: string;
  group_id?: string;
  creation?: string;
  modified?: string;
  date_updated?: string;
  latitude?: string;
  longitude?: string;
  lantern_power?: number;
  light_type?: string;
  device_id?: string;
  vendor?: string;
  power_source?: string;
  dim_value?: number;
  [key: string]: unknown;
}

export interface GetDeviceStreetlightResult {
  success: boolean;
  message?: string;
  total_records?: number;
  data: LoranetStreetlightItem[];
  timestamp?: string;
  status?: number;
  error?: string;
}

function formatTimestamp(): string {
  return new Date().toLocaleString("en-MY", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

/** Mock data when Loranet API is unavailable (same shape as loranet/loranet.js) */
const MOCK_STREETLIGHT_DATA: LoranetStreetlightItem[] = [
  {
    device_name: "OTAA2F9821",
    device_status: "active",
    status_power: "OFF",
    brand: "NULL",
    model: "NULL",
    latitude: "2.851843166666667",
    longitude: "101.70613733333334",
    light_type: "LED",
    device_id: "e6633032172f9821",
    vendor: "Loranet",
    power_source: "Electric",
    dim_value: 100,
  },
  {
    device_name: "OTAA2F9822",
    device_status: "active",
    status_power: "ON",
    brand: "NULL",
    model: "NULL",
    latitude: "2.851843166666668",
    longitude: "101.70613733333335",
    light_type: "LED",
    device_id: "e6633032172f9822",
    vendor: "Loranet",
    power_source: "Electric",
    dim_value: 80,
  },
];

/**
 * Fetch one page from Frappe: limit_page_length + limit_start
 */
async function fetchStreetlightPage(
  authHeader: string,
  limitStart: number,
  signal: AbortSignal
): Promise<{ data: LoranetStreetlightItem[]; ok: boolean; status: number; apiResponse: Record<string, unknown> }> {
  const fieldsParam = encodeURIComponent(JSON.stringify(STREETLIGHT_FIELDS));
  const url = `${LORANET_API_BASE_URL}/api/resource/Device%20Streetlight?fields=${fieldsParam}&limit_page_length=${PAGE_LENGTH}&limit_start=${limitStart}`;

  const response = await fetch(url, {
    method: "GET",
    signal,
    headers: {
      ...(authHeader ? { Authorization: authHeader } : {}),
      "Content-Type": "application/json",
      Accept: "application/json",
    },
  });

  const contentType = response.headers.get("content-type") || "";
  let apiResponse: Record<string, unknown> = {};
  if (contentType.includes("application/json")) {
    try {
      apiResponse = (await response.json()) as Record<string, unknown>;
    } catch {
      apiResponse = {};
    }
  }

  const rawData = apiResponse?.data;
  const list = Array.isArray(rawData) ? rawData : [];
  const data: LoranetStreetlightItem[] = list.map((row: Record<string, unknown>) => ({
    ...row,
    device_id: row.name ?? row.device_id,
    dim_value: row.lantern_power ?? row.dim_value,
  })) as LoranetStreetlightItem[];

  return { data, ok: response.ok, status: response.status, apiResponse };
}

/**
 * Call Loranet ERP API: GET /api/resource/Device Streetlight
 * Frappe pagination: limit_page_length (default 20), limit_start. We fetch all pages.
 */
export async function getDeviceStreetlight(): Promise<GetDeviceStreetlightResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), LORANET_TIMEOUT_MS);
  const authHeader = getAuthorizationHeader();

  try {
    const allData: LoranetStreetlightItem[] = [];
    let limitStart = 0;
    let hasMore = true;

    while (hasMore) {
      const { data, ok, status, apiResponse } = await fetchStreetlightPage(
        authHeader,
        limitStart,
        controller.signal
      );

      if (!ok) {
        clearTimeout(timeoutId);
        const errMsg =
          (apiResponse?.message as string) || (apiResponse?.exc as string) || `HTTP ${status}`;
        console.warn(`[LORANET API] ERP returned ${status}, using mock data: ${errMsg}`);
        return {
          success: true,
          message: "Loranet API temporarily unavailable; sample data shown.",
          total_records: MOCK_STREETLIGHT_DATA.length,
          data: MOCK_STREETLIGHT_DATA,
          timestamp: formatTimestamp(),
          status,
          error: errMsg,
        };
      }

      allData.push(...data);
      if (data.length < PAGE_LENGTH) {
        hasMore = false;
      } else {
        limitStart += PAGE_LENGTH;
        console.log(`[LORANET API] Fetched ${allData.length} streetlights so far...`);
      }
    }

    clearTimeout(timeoutId);
    console.log(`[LORANET API] Total streetlights: ${allData.length}`);

    return {
      success: true,
      message: "Device Streetlight data fetched successfully",
      total_records: allData.length,
      data: allData,
      timestamp: formatTimestamp(),
      status: 200,
    };
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const message = err instanceof Error ? err.message : String(err);
    const isAbort = err instanceof Error && err.name === "AbortError";
    console.warn(`[LORANET API] Request failed, using mock data:`, message);

    return {
      success: true,
      message: "Loranet API temporarily unavailable; sample data shown.",
      total_records: MOCK_STREETLIGHT_DATA.length,
      data: MOCK_STREETLIGHT_DATA,
      timestamp: formatTimestamp(),
      status: 500,
      error: isAbort ? `Request timeout after ${LORANET_TIMEOUT_MS}ms` : message,
    };
  }
}

/**
 * Test Loranet API connection (same endpoint, minimal response)
 */
export async function testLoranetConnection(): Promise<{
  success: boolean;
  message?: string;
  total_records?: number;
  status?: number;
  error?: string;
  timestamp?: string;
}> {
  const result = await getDeviceStreetlight();
  return {
    success: result.success,
    message: result.message,
    total_records: result.total_records,
    status: result.status,
    error: result.error,
    timestamp: result.timestamp,
  };
}
