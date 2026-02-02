import { Request, Response } from 'express';
import { getDeviceStreetlight } from '../services/loranet.service';

// In-memory cache for streetlight data (from Loranet API)
interface CacheEntry {
  data: any;
  timestamp: number;
}

const cache = new Map<string, CacheEntry>();
const CACHE_TTL = 15 * 60 * 1000; // 15 minutes

/**
 * Get cached data or fetch from Loranet API (loranet folder / loranetApi logic)
 */
const getCachedOrFetch = async (cacheKey: string, fetchFn: () => Promise<any>): Promise<any> => {
  const now = Date.now();
  const cached = cache.get(cacheKey);
  if (cached && (now - cached.timestamp) < CACHE_TTL) {
    console.log(`[CACHE HIT] Streetlight ${cacheKey}`);
    return cached.data;
  }
  console.log(`[CACHE MISS] Fetching streetlight data from Loranet API for ${cacheKey}`);
  const data = await fetchFn();
  cache.set(cacheKey, { data, timestamp: now });
  return data;
};

/**
 * Get all streetlight data
 * GET /api/loranet/streetlight
 * Uses Loranet API (loranet folder / get_device_streetlight_loranet_v2)
 */
export const getAllStreetlights = async (req: Request, res: Response) => {
  try {
    const { page, limit } = req.query;
    
    // Use cache key that fetches all data
    const cacheKey = 'all_streetlights_complete';
    
    const result = await getCachedOrFetch(cacheKey, async () => {
      const apiResult = await getDeviceStreetlight();
      if (!apiResult.success) {
        throw new Error(apiResult.error || 'Loranet API request failed');
      }
      const allData = apiResult.data || [];
      console.log(`[LORANET API] Retrieved ${allData.length} streetlight records`);
      return {
        data: allData,
        total: allData.length,
      };
    });

    // Apply client-side pagination if requested
    let responseData = result.data;
    let responseTotal = result.total;
    
    if (page && limit) {
      const pageNum = parseInt(page as string, 10);
      const limitNum = parseInt(limit as string, 10);
      const offset = (pageNum - 1) * limitNum;
      
      responseData = result.data.slice(offset, offset + limitNum);
      
      res.json({
        success: true,
        message: 'Streetlight data retrieved successfully',
        total_records: responseTotal,
        data: responseData,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total: responseTotal,
          totalPages: Math.ceil(responseTotal / limitNum),
        },
      });
    } else {
      // Return all data if no pagination requested
      res.json({
        success: true,
        message: 'Streetlight data retrieved successfully',
        total_records: responseTotal,
        data: responseData,
      });
    }
  } catch (error: any) {
    console.error('Error getting streetlight data:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
      message: error.message || 'Failed to retrieve streetlight data from Loranet API',
    });
  }
};

/**
 * Get specific streetlight by device ID
 * GET /api/loranet/streetlight/:deviceId
 */
export const getStreetlightById = async (req: Request, res: Response) => {
  try {
    const { deviceId } = req.params;
    
    const cacheKey = `streetlight_${deviceId}`;
    
    const result = await getCachedOrFetch(cacheKey, async () => {
      const apiResult = await getDeviceStreetlight();
      if (!apiResult.success) return null;
      const list = apiResult.data || [];
      const device = list.find((d: any) => (d.device_id || '').toString() === deviceId);
      return device || null;
    });

    if (!result) {
      return res.status(404).json({
        success: false,
        error: 'Streetlight not found',
      });
    }

    res.json({
      success: true,
      data: result,
    });
  } catch (error: any) {
    console.error('Error getting streetlight:', error);
    
    // Check if it's a 404 from the API
    if (error.message?.includes('404') || error.message?.includes('not found')) {
      return res.status(404).json({
        success: false,
        error: 'Streetlight not found',
      });
    }
    
    res.status(500).json({
      success: false,
      error: 'Internal server error',
      message: error.message || 'Failed to retrieve streetlight from Loranet API',
    });
  }
};

/**
 * Get streetlights by power status (ON/OFF)
 * GET /api/loranet/streetlight/status/:status
 * Fetches ALL streetlights with the specified status
 */
export const getStreetlightsByStatus = async (req: Request, res: Response) => {
  try {
    const { status } = req.params;
    const statusUpper = status.toUpperCase();
    
    if (statusUpper !== 'ON' && statusUpper !== 'OFF') {
      return res.status(400).json({
        success: false,
        error: 'Invalid status. Must be ON or OFF',
      });
    }

    const cacheKey = `streetlights_status_${statusUpper}`;
    
    const result = await getCachedOrFetch(cacheKey, async () => {
      const apiResult = await getDeviceStreetlight();
      if (!apiResult.success) return [];
      const list = apiResult.data || [];
      const filtered = list.filter(
        (d: any) => (d.status_power || '').toString().toUpperCase() === statusUpper
      );
      console.log(`[LORANET API] Retrieved ${filtered.length} streetlights with status ${statusUpper}`);
      return filtered;
    });

    res.json({
      success: true,
      total_records: result.length,
      data: result,
    });
  } catch (error: any) {
    console.error('Error filtering streetlights by status:', error);
    res.status(500).json({
      success: false,
      error: 'Internal server error',
      message: error.message || 'Failed to retrieve streetlights from Loranet API',
    });
  }
};

/**
 * Clear cache for streetlight data
 * POST /api/loranet/streetlight/cache/clear
 */
export const clearCache = async (req: Request, res: Response) => {
  try {
    const { deviceId } = req.body;
    
    if (deviceId) {
      cache.delete(`streetlight_${deviceId}`);
      res.json({
        success: true,
        message: `Cache cleared for device ${deviceId}`,
      });
    } else {
      cache.clear();
      res.json({
        success: true,
        message: 'All streetlight cache cleared',
      });
    }
  } catch (error: any) {
    console.error('Error clearing cache:', error);
    res.status(500).json({
      success: false,
      message: 'Error clearing cache',
      error: error.message,
    });
  }
};

