/**
 * CCTV Snapshot Cron Job
 * Pre-fetches CCTV snapshots at regular intervals and saves them as files
 * 
 * Frequency: Every 10 minutes (configurable via CCTV_CRON_INTERVAL env var)
 * Storage: public/cctv-snapshots/ folder as .jpg files
 */

import axios from 'axios';
import FormData from 'form-data';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { getSiteBelowToken } from '../services/cctv-token.service';

dotenv.config();

// Configuration
const CCTV_API_URL = process.env.CCTV_API_URL || 'http://101.99.81.53/APIClient/getDeviceImg.php';
const CCTV_API_TOKEN = process.env.CCTV_API_TOKEN || '';
const CCTV_API_TOKEN_15 = process.env.CCTV_API_TOKEN_15 || '';
const CCTV_API_TOKEN_SITE_BELOW = process.env.CCTV_API_TOKEN_SITE_BELOW || '';
const CCTV_API_TIMEOUT = parseInt(process.env.CCTV_API_TIMEOUT || '60000', 10);
const CCTV_CRON_INTERVAL = parseInt(process.env.CCTV_CRON_INTERVAL || '600000', 10); // Default: 10 minutes
const CCTV_CRON_ENABLED = process.env.CCTV_CRON_ENABLED !== 'false'; // Default: enabled

// Snapshot storage directory
const SNAPSHOT_DIR = path.join(__dirname, '../../public/cctv-snapshots');
const METADATA_FILE = path.join(SNAPSHOT_DIR, 'metadata.json');

// Site Below devices (Taman Tasek 1–3, Traffik Light MDEC/Dell/TM) – use #cctvtoken username token
const DEVICES_SITE_BELOW = [
  'c8155800024a', 'c81558000249', 'c8155800024d', 'c8155800024c', 'c8155800024e', 'c8155800024f',
];

// Device IDs that need CCTV_API_TOKEN_15
const DEVICES_NEEDING_TOKEN_15 = [
  'c8155800002f', 'c81558000137', 'c81558000086', 'c8155800004c', 'c81559000094',
  'c81558000035', 'c815580000d1', 'c81558000139', 'c81558000084', 'c81558000031',
  'c815580000ac', 'c81558000051', 'c815580000d9', 'c81558000180', 'c8155800016c',
];

// All CCTV device IDs (from the frontend device list)
// Site Below (Taman Tasek 1–3, Traffik Light MDEC/Dell/TM): use default token first; if images fail, add their IDs to DEVICES_NEEDING_TOKEN_15 to try CCTV_API_TOKEN_15
const ALL_DEVICE_IDS = [
  'c8155800002f', 'c81558000137', 'c81558000086', 'c8155800004c', 'c81559000094',
  'c81558000035', 'c815580000d1', 'c81558000139', 'c81558000084', 'c81558000031',
  'c815580000ac', 'c81558000051', 'c815580000d9', 'c81558000180', 'c8155800016c',
  'c81559000091', 'c81558000122', 'c8155900008e', 'c8155900008f', 'c815580001e1',
  'c81559000093', 'c815050004f6', 'c815050004f9', 'c815050004f5', 'c815050004de',
  // Site Below (test token)
  'c8155800024a', 'c81558000249', 'c8155800024d', 'c8155800024c', 'c8155800024e', 'c8155800024f',
];

// Metadata for tracking timestamps
interface SnapshotMetadata {
  lastUpdated: number;
  devices: Record<string, { timestamp: number; success: boolean }>;
}

let snapshotMetadata: SnapshotMetadata = {
  lastUpdated: 0,
  devices: {},
};

/** Token fetched from APIClient for Site Below; set at start of each fetch run. */
let siteBelowTokenFromApi: string | null = null;

/**
 * Ensure the snapshot directory exists
 */
const ensureDirectoryExists = (): void => {
  if (!fs.existsSync(SNAPSHOT_DIR)) {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
    console.log(`[CCTV Cron] Created snapshot directory: ${SNAPSHOT_DIR}`);
  }
};

/**
 * Load metadata from file
 */
const loadMetadata = (): void => {
  try {
    if (fs.existsSync(METADATA_FILE)) {
      const data = fs.readFileSync(METADATA_FILE, 'utf-8');
      snapshotMetadata = JSON.parse(data);
    }
  } catch (error) {
    console.log('[CCTV Cron] Could not load metadata, starting fresh');
    snapshotMetadata = { lastUpdated: 0, devices: {} };
  }
};

/**
 * Save metadata to file
 */
const saveMetadata = (): void => {
  try {
    fs.writeFileSync(METADATA_FILE, JSON.stringify(snapshotMetadata, null, 2));
  } catch (error) {
    console.error('[CCTV Cron] Failed to save metadata:', error);
  }
};

/**
 * Get the appropriate token for a device ID. For Site Below uses token from APIClient API when fetched.
 */
const getTokenForDevice = (deviceId: string): string => {
  const normalizedDeviceId = String(deviceId).trim().toLowerCase();
  if (DEVICES_SITE_BELOW.includes(normalizedDeviceId)) {
    if (siteBelowTokenFromApi) return siteBelowTokenFromApi;
    if (CCTV_API_TOKEN_SITE_BELOW) return CCTV_API_TOKEN_SITE_BELOW;
  }
  if (DEVICES_NEEDING_TOKEN_15.includes(normalizedDeviceId)) {
    return CCTV_API_TOKEN_15 || CCTV_API_TOKEN;
  }
  return CCTV_API_TOKEN;
};

/**
 * Save base64 image to file
 */
const saveImageToFile = (deviceId: string, base64Data: string): boolean => {
  try {
    // Remove data URL prefix if present
    const base64Image = base64Data.replace(/^data:image\/\w+;base64,/, '');
    const imageBuffer = Buffer.from(base64Image, 'base64');
    const filePath = path.join(SNAPSHOT_DIR, `${deviceId}.jpg`);
    
    fs.writeFileSync(filePath, imageBuffer);
    return true;
  } catch (error) {
    console.error(`[CCTV Cron] Failed to save image for ${deviceId}:`, error);
    return false;
  }
};

/**
 * Fetch snapshot for a single device and save to file
 */
const fetchSnapshot = async (deviceId: string): Promise<{ success: boolean; error?: string }> => {
  try {
    const token = getTokenForDevice(deviceId);
    
    if (!token) {
      return { success: false, error: 'No token available' };
    }

    const formData = new FormData();
    formData.append('devid', String(deviceId).trim());
    formData.append('token', String(token).trim());

    const headers = formData.getHeaders();

    const response = await axios.post(CCTV_API_URL, formData, {
      headers: headers,
      responseType: 'json',
      maxContentLength: Infinity,
      maxBodyLength: Infinity,
      timeout: CCTV_API_TIMEOUT,
    });

    const responseData = response.data;

    if (responseData.picBase64) {
      const base64Image = responseData.picBase64.startsWith('data:')
        ? responseData.picBase64
        : `data:image/jpeg;base64,${responseData.picBase64}`;

      // Save to file
      const saved = saveImageToFile(deviceId, base64Image);
      
      if (saved) {
        // Update metadata
        snapshotMetadata.devices[deviceId] = {
          timestamp: Date.now(),
          success: true,
        };
        return { success: true };
      } else {
        return { success: false, error: 'Failed to save image file' };
      }
    } else {
      return { success: false, error: responseData.msg || 'No image data received' };
    }
  } catch (error: any) {
    return { success: false, error: error.message || 'Failed to fetch snapshot' };
  }
};

/**
 * Fetch snapshots for all devices in parallel (with concurrency limit)
 */
const fetchAllSnapshots = async (): Promise<void> => {
  if (!CCTV_CRON_ENABLED) {
    console.log('[CCTV Cron] Cron job is disabled');
    return;
  }

  ensureDirectoryExists();

  // Fetch token from APIClient for Site Below devices (used by getTokenForDevice during this run)
  const hasSiteBelow = ALL_DEVICE_IDS.some(id => DEVICES_SITE_BELOW.includes(id.toLowerCase()));
  siteBelowTokenFromApi = hasSiteBelow ? await getSiteBelowToken() : null;
  if (hasSiteBelow && siteBelowTokenFromApi) {
    console.log('[CCTV Cron] Site Below token fetched from APIClient');
  }

  const startTime = Date.now();
  console.log(`[CCTV Cron] Starting snapshot fetch for ${ALL_DEVICE_IDS.length} devices...`);

  const CONCURRENCY_LIMIT = 5; // Process 5 devices at a time
  let successCount = 0;
  let errorCount = 0;

  // Process in batches
  for (let i = 0; i < ALL_DEVICE_IDS.length; i += CONCURRENCY_LIMIT) {
    const batch = ALL_DEVICE_IDS.slice(i, i + CONCURRENCY_LIMIT);
    
    const results = await Promise.allSettled(
      batch.map(deviceId => fetchSnapshot(deviceId))
    );

    results.forEach((result, index) => {
      const deviceId = batch[index];
      if (result.status === 'fulfilled' && result.value.success) {
        successCount++;
        console.log(`[CCTV Cron] ✓ ${deviceId} - Saved to file`);
      } else {
        errorCount++;
        const error = result.status === 'fulfilled' 
          ? result.value.error 
          : result.reason?.message || 'Unknown error';
        console.log(`[CCTV Cron] ✗ ${deviceId} - ${error}`);
        
        // Update metadata for failed device
        snapshotMetadata.devices[deviceId] = {
          timestamp: Date.now(),
          success: false,
        };
      }
    });

    // Small delay between batches to avoid overwhelming the API
    if (i + CONCURRENCY_LIMIT < ALL_DEVICE_IDS.length) {
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }

  // Update and save metadata
  snapshotMetadata.lastUpdated = Date.now();
  saveMetadata();

  const duration = Date.now() - startTime;
  console.log(`[CCTV Cron] Completed: ${successCount} success, ${errorCount} errors in ${duration}ms`);
  console.log(`[CCTV Cron] Snapshots saved to: ${SNAPSHOT_DIR}`);
};

/**
 * Get snapshot metadata (for API endpoint)
 */
export const getSnapshotMetadata = (): SnapshotMetadata => {
  return snapshotMetadata;
};

/**
 * Get all device IDs
 */
export const getAllDeviceIds = (): string[] => {
  return ALL_DEVICE_IDS;
};

/**
 * Start the cron job
 */
export const startCCTVSnapshotCron = (): void => {
  if (!CCTV_CRON_ENABLED) {
    console.log('[CCTV Cron] Cron job is disabled. Set CCTV_CRON_ENABLED=true to enable.');
    return;
  }

  // Ensure directory exists and load existing metadata
  ensureDirectoryExists();
  loadMetadata();

  console.log(`[CCTV Cron] Starting cron job with interval: ${CCTV_CRON_INTERVAL}ms (${CCTV_CRON_INTERVAL / 60000} minutes)`);
  console.log(`[CCTV Cron] Snapshots will be saved to: ${SNAPSHOT_DIR}`);
  
  // Fetch immediately on start
  fetchAllSnapshots();

  // Then fetch at regular intervals
  setInterval(() => {
    fetchAllSnapshots();
  }, CCTV_CRON_INTERVAL);
};

/**
 * Manual trigger (for testing or API endpoint)
 */
export const triggerSnapshotFetch = async (): Promise<{ success: boolean; message: string }> => {
  try {
    await fetchAllSnapshots();
    return { success: true, message: 'Snapshot fetch triggered successfully' };
  } catch (error: any) {
    return { success: false, message: error.message || 'Failed to trigger snapshot fetch' };
  }
};
