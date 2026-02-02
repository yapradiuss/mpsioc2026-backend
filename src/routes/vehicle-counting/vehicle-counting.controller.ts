/**
 * Vehicle Counting Controller
 * 
 * Fetches vehicle counting data from the mpsaicron database
 * for the 6 CCTV cameras in Cyberjaya
 */
import { Request, Response } from 'express';
import { aiboxMysqlQuery } from '../../config/mysql-aibox';
import { getCached, setCached } from '../../lib/response-cache';
import { getLast7DaysRange, getDateStringsBetween, normalizeDateFromDb } from '../../lib/date-utils';

const CACHE_KEY_PREFIX = 'vehicle-counting:last7:';
const CACHE_TTL_MS = 90 * 1000; // 90 seconds

// Camera locations mapping
const CAMERA_LOCATIONS = [
  { id: 'C01', name: 'APEC Bomba', code: 'C01-APEC Bomba' },
  { id: 'C02', name: 'Hospital Cyberjaya', code: 'C02-Hospital Cyberjaya' },
  { id: 'C03', name: 'Persiaran Semarak Api', code: 'C03-Persiaran Semarak Api' },
  { id: 'C04', name: 'Radius Cyberjaya', code: 'C04-Radius Cyberjaya' },
  { id: 'C05', name: 'Setia Eco Glades', code: 'C05-Setia Eco Glades' },
  { id: 'C06', name: 'Station MRT Cyberjaya', code: 'C06-Station MRT Cyberjaya' },
];

/**
 * Get vehicle counting data for the last 7 days
 * GET /api/vehicle-counting/last-7-days
 */
export const getVehicleCountingLast7Days = async (req: Request, res: Response) => {
  try {
    // Last 7 days in local time (same range as human counting)
    const { startDateStr, endDateStr, startDate, endDate } = getLast7DaysRange();

    const cacheKey = `${CACHE_KEY_PREFIX}${startDateStr}:${endDateStr}`;
    const cached = getCached<{ chartData: any[]; cameras: typeof CAMERA_LOCATIONS; dateRange: any }>(cacheKey);
    if (cached) {
      return res.json({
        success: true,
        data: cached,
      });
    }

    // vehicle_capture: one row per vehicle, no vehicle_count column. Use channel_num (1-6) → C01-C06.
    const query = `
      SELECT 
        DATE(capture_time) as date,
        channel_num,
        channel_name,
        COUNT(*) as total_count
      FROM vehicle_capture
      WHERE DATE(capture_time) BETWEEN ? AND ?
      GROUP BY DATE(capture_time), channel_num, channel_name
      ORDER BY date ASC, channel_num ASC
    `;

    try {
      const result = await aiboxMysqlQuery(query, [startDateStr, endDateStr]);
      const rows = Array.isArray(result.rows) ? result.rows as any[] : [];

      // Exactly 7 days (startDate..endDate). Each day starts at 0; only overwrite with DB value when row date is in this set.
      const sevenDays = getDateStringsBetween(startDate, endDate);
      const sevenDaysSet = new Set(sevenDays);
      const dateMap = new Map<string, Record<string, number>>();
      sevenDays.forEach((dateStr) => {
        const cameraData: Record<string, number> = {};
        CAMERA_LOCATIONS.forEach(cam => { cameraData[cam.id] = 0; });
        dateMap.set(dateStr, cameraData);
      });

      // Map channel_num "1"-"6" to C01-C06
      rows.forEach((row) => {
        const dateStr = normalizeDateFromDb(row.date);
        if (!dateStr || !sevenDaysSet.has(dateStr)) return;
        const num = parseInt(String(row.channel_num || '0'), 10);
        if (num < 1 || num > 6) return;
        const cameraId = 'C' + String(num).padStart(2, '0');
        const count = parseInt(String(row.total_count || '0'), 10) || 0;
        const dayData = dateMap.get(dateStr)!;
        dayData[cameraId] = count;
      });

      // Same order as sevenDays (chronological). Each day: value from DB or 0.
      const chartData = sevenDays.map((date) => {
        const cameras = dateMap.get(date) || {};
        return {
          date,
          C01: Number(cameras.C01) || 0,
          C02: Number(cameras.C02) || 0,
          C03: Number(cameras.C03) || 0,
          C04: Number(cameras.C04) || 0,
          C05: Number(cameras.C05) || 0,
          C06: Number(cameras.C06) || 0,
        };
      });

      const payload = {
        chartData,
        cameras: CAMERA_LOCATIONS,
        dateRange: { start: startDateStr, end: endDateStr },
      };
      setCached(cacheKey, payload, CACHE_TTL_MS);

      res.json({
        success: true,
        data: payload,
      });
    } catch (dbError: any) {
      // If table doesn't exist, return mock data for development
      console.error('Database query error:', dbError.message);
      
      // No record in DB = 0. When DB fails, return all zeros (same rule as real data).
      const sevenDays = getDateStringsBetween(startDate, endDate);
      const mockChartData = sevenDays.map((dateStr) => ({
        date: dateStr,
        C01: 0, C02: 0, C03: 0, C04: 0, C05: 0, C06: 0,
      }));

      res.json({
        success: true,
        data: {
          chartData: mockChartData,
          cameras: CAMERA_LOCATIONS,
          dateRange: {
            start: startDateStr,
            end: endDateStr,
          },
          isMockData: true,
        },
        message: 'Using mock data - database table may not exist yet',
      });
    }
  } catch (error: any) {
    console.error('Error fetching vehicle counting data:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch vehicle counting data',
      error: error.message,
    });
  }
};

/**
 * Get total vehicle count summary
 * GET /api/vehicle-counting/summary
 */
export const getVehicleCountingSummary = async (req: Request, res: Response) => {
  try {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - 6);
    
    const startDateStr = startDate.toISOString().split('T')[0];
    const endDateStr = endDate.toISOString().split('T')[0];

    try {
      // vehicle_capture: COUNT(*) per channel_num (1-6) → C01-C06
      const summaryQuery = `
        SELECT 
          channel_num,
          channel_name,
          COUNT(*) as total_count,
          COUNT(*) / 7.0 as avg_count
        FROM vehicle_capture
        WHERE DATE(capture_time) BETWEEN ? AND ?
        GROUP BY channel_num, channel_name
        ORDER BY channel_num ASC
      `;

      const result = await aiboxMysqlQuery(summaryQuery, [startDateStr, endDateStr]);
      const rows = Array.isArray(result.rows) ? result.rows as any[] : [];

      const summary = CAMERA_LOCATIONS.map(cam => {
        const num = parseInt(cam.id.replace(/^C0?/, ''), 10);
        const row = rows.find((r) => parseInt(String(r.channel_num || '0'), 10) === num);
        return {
          ...cam,
          totalCount: row ? parseInt(String(row.total_count || '0')) : 0,
          avgCount: row ? Math.round(parseFloat(String(row.avg_count || '0'))) : 0,
        };
      });

      const grandTotal = summary.reduce((sum, cam) => sum + cam.totalCount, 0);

      res.json({
        success: true,
        data: {
          summary,
          grandTotal,
          dateRange: {
            start: startDateStr,
            end: endDateStr,
          },
        },
      });
    } catch (dbError: any) {
      // Return mock summary data
      const mockSummary = CAMERA_LOCATIONS.map(cam => ({
        ...cam,
        totalCount: Math.floor(Math.random() * 3000) + 1500,
        avgCount: Math.floor(Math.random() * 400) + 200,
      }));

      const grandTotal = mockSummary.reduce((sum, cam) => sum + cam.totalCount, 0);

      res.json({
        success: true,
        data: {
          summary: mockSummary,
          grandTotal,
          dateRange: {
            start: startDateStr,
            end: endDateStr,
          },
          isMockData: true,
        },
        message: 'Using mock data',
      });
    }
  } catch (error: any) {
    console.error('Error fetching vehicle counting summary:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch vehicle counting summary',
      error: error.message,
    });
  }
};

/**
 * Get database structure info (for debugging)
 * GET /api/vehicle-counting/structure
 */
export const getVehicleCountingStructure = async (req: Request, res: Response) => {
  try {
    // Get list of tables in the database
    const tablesQuery = `SHOW TABLES`;
    const tablesResult = await aiboxMysqlQuery(tablesQuery);
    const tables = Array.isArray(tablesResult.rows) ? tablesResult.rows : [];

    res.json({
      success: true,
      data: {
        tables,
        cameras: CAMERA_LOCATIONS,
      },
    });
  } catch (error: any) {
    console.error('Error fetching database structure:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch database structure',
      error: error.message,
    });
  }
};
