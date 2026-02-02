/**
 * Human Counting Controller
 *
 * Fetches human counting data from the mpsaicron database.
 * Discovers table/column names at runtime and supports dynamic locations.
 */
import { Request, Response } from 'express';
import { aiboxMysqlQuery } from '../../config/mysql-aibox';
import { getCached, setCached } from '../../lib/response-cache';
import { getLast7DaysRange, getDateStringsBetween, normalizeDateFromDb } from '../../lib/date-utils';

const CACHE_KEY_PREFIX = 'human-counting:last7:';
const CACHE_KEY_SCHEMA = 'human-counting:schema';
const CACHE_TTL_MS = 90 * 1000; // 90 seconds
const SCHEMA_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

// Fallback locations if DB has no channels
const FALLBACK_LOCATIONS = [
  { id: 'C01', name: 'C01 - IOC Tengah' },
  { id: 'C02', name: 'C02 - IOC Pintu Depan' },
  { id: 'C03', name: 'C03 - IOC Kiri' },
  { id: 'C04', name: 'C04 - IOC Belakang' },
  { id: 'C05', name: 'C05 - IOC Luar' },
  { id: 'C06', name: 'C06 - IOC Server' },
];

type ResolvedSchema = {
  tableName: string;
  dateCol: string;
  channelCol: string;
  /** Optional: human_capture has one row per person, so we use COUNT(*) when null */
  countCol: string | null;
};

const POSSIBLE_TABLES = ['human_capture', 'human', 'human_counting', 'human_count', 'person_count'];
const DATE_COL_CANDIDATES = ['capture_time', 'created_at', 'date', 'timestamp', 'capture_date', 'created'];
const CHANNEL_COL_CANDIDATES = ['channel_name', 'channel', 'location', 'camera_id', 'camera_name', 'name', 'channel_id'];
const COUNT_COL_CANDIDATES = ['human_count', 'count', 'total', 'in_count', 'person_count', 'total_count'];

function inferColumns(describeRows: any[]): ResolvedSchema | null {
  const colNames = (describeRows || []).map((r: any) => (r.Field || r.field || '').toLowerCase()).filter(Boolean);
  if (!colNames.length) return null;

  const dateCol = DATE_COL_CANDIDATES.find((c) => colNames.includes(c.toLowerCase()))
    || colNames.find((c) => c.includes('time') || c.includes('date'));
  const channelCol = CHANNEL_COL_CANDIDATES.find((c) => colNames.includes(c.toLowerCase()))
    || colNames.find((c) => c.includes('channel') || c.includes('location') || c.includes('camera') || c === 'name');
  const countCol = COUNT_COL_CANDIDATES.find((c) => colNames.includes(c.toLowerCase()))
    || colNames.find((c) => c.includes('count') || c.includes('total')) || null;

  if (!dateCol || !channelCol) return null;
  return { tableName: 'human_capture', dateCol, channelCol, countCol };
}

async function resolveSchema(): Promise<ResolvedSchema | null> {
  const cached = getCached<ResolvedSchema>(CACHE_KEY_SCHEMA);
  if (cached) return cached;

  for (const tableName of POSSIBLE_TABLES) {
    try {
      const result = await aiboxMysqlQuery(`DESCRIBE \`${tableName}\``);
      const rows = Array.isArray(result.rows) ? (result.rows as any[]) : [];
      const schema = inferColumns(rows);
      if (schema) {
        schema.tableName = tableName;
        setCached(CACHE_KEY_SCHEMA, schema, SCHEMA_CACHE_TTL_MS);
        return schema;
      }
    } catch {
      continue;
    }
  }
  return null;
}

function safeId(name: string): string {
  return String(name || '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'L';
}

/**
 * Get locations (from DB or fallback)
 * GET /api/human-counting/locations
 */
export const getHumanCountingLocations = async (req: Request, res: Response) => {
  try {
    const schema = await resolveSchema();
    if (!schema) {
      return res.json({ success: true, data: { locations: FALLBACK_LOCATIONS } });
    }
    const { startDateStr, endDateStr } = getLast7DaysRange();
    try {
      const q = `SELECT DISTINCT TRIM(\`${schema.channelCol}\`) as ch FROM \`${schema.tableName}\` WHERE DATE(\`${schema.dateCol}\`) BETWEEN ? AND ? ORDER BY ch`;
      const result = await aiboxMysqlQuery(q, [startDateStr, endDateStr]);
      const rows = Array.isArray(result.rows) ? (result.rows as any[]) : [];
      const locations = rows.map((r: any) => {
        const name = String(r.ch ?? '').trim() || 'Unknown';
        return { id: safeId(name), name };
      });
      if (locations.length) {
        return res.json({ success: true, data: { locations } });
      }
    } catch {
      // ignore
    }
    res.json({ success: true, data: { locations: FALLBACK_LOCATIONS } });
  } catch (error: any) {
    console.error('Error fetching human counting locations:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch human counting locations',
      error: error.message,
    });
  }
};

/**
 * Get human counting data for the last 7 days
 * GET /api/human-counting/last-7-days
 */
export const getHumanCountingLast7Days = async (req: Request, res: Response) => {
  try {
    const { startDateStr, endDateStr, startDate, endDate } = getLast7DaysRange();
    const cacheKey = `${CACHE_KEY_PREFIX}${startDateStr}:${endDateStr}`;
    const cached = getCached<{ chartData: any[]; locations: Array<{ id: string; name: string }>; dateRange: any }>(cacheKey);
    if (cached) {
      return res.json({ success: true, data: cached });
    }

    const schema = await resolveSchema();
    if (!schema) {
      return sendMockLast7Days(res, startDateStr, endDateStr, cacheKey);
    }

    try {
      // human_capture: one row per person, no count column → use COUNT(*). Else use SUM(countCol).
      const countExpr = schema.countCol
        ? `SUM(COALESCE(\`${schema.countCol}\`, 0))`
        : 'COUNT(*)';
      const query = `
        SELECT 
          DATE(\`${schema.dateCol}\`) as date,
          TRIM(\`${schema.channelCol}\`) as channel_name,
          ${countExpr} as total_count
        FROM \`${schema.tableName}\`
        WHERE DATE(\`${schema.dateCol}\`) BETWEEN ? AND ?
        GROUP BY DATE(\`${schema.dateCol}\`), TRIM(\`${schema.channelCol}\`)
        ORDER BY date ASC, channel_name ASC
      `;
      const result = await aiboxMysqlQuery(query, [startDateStr, endDateStr]);
      const rows = Array.isArray(result.rows) ? (result.rows as any[]) : [];

      const channelToId = new Map<string, string>();
      const idToName = new Map<string, string>();
      rows.forEach((row: any) => {
        const ch = String(row.channel_name ?? '').trim();
        if (ch && !channelToId.has(ch)) {
          const id = safeId(ch);
          channelToId.set(ch, id);
          idToName.set(id, ch);
        }
      });
      const locations = Array.from(idToName.entries()).map(([id, name]) => ({ id, name }));
      if (!locations.length) {
        locations.push(...FALLBACK_LOCATIONS);
        FALLBACK_LOCATIONS.forEach((loc) => {
          channelToId.set(loc.name, loc.id);
          idToName.set(loc.id, loc.name);
        });
      }

      // Exactly 7 days (startDate..endDate). Each day starts at 0; only overwrite with DB value when row date is in this set.
      const sevenDays = getDateStringsBetween(startDate, endDate);
      const sevenDaysSet = new Set(sevenDays);
      const dateMap = new Map<string, Record<string, number>>();
      sevenDays.forEach((dateStr) => {
        const rec: Record<string, number> = {};
        locations.forEach((loc) => { rec[loc.id] = 0; });
        dateMap.set(dateStr, rec);
      });

      rows.forEach((row: any) => {
        const dateStr = normalizeDateFromDb(row.date);
        if (!dateStr || !sevenDaysSet.has(dateStr)) return; // only use rows whose date is one of our 7 days
        const ch = String(row.channel_name ?? '').trim();
        const id = channelToId.get(ch);
        const count = parseInt(String(row.total_count ?? '0'), 10) || 0;
        if (id != null) {
          const dayData = dateMap.get(dateStr)!;
          dayData[id] = count;
        }
      });

      // Same order as sevenDays (chronological). Each day: value from DB or 0.
      const chartData = sevenDays.map((date) => {
        const rec = dateMap.get(date) || {} as Record<string, number>;
        const row: Record<string, string | number> = { date };
        locations.forEach((loc) => {
          row[loc.id] = Number(rec[loc.id]) || 0;
        });
        return row;
      });

      const payload = {
        chartData,
        locations,
        dateRange: { start: startDateStr, end: endDateStr },
      };
      setCached(cacheKey, payload, CACHE_TTL_MS);
      res.json({ success: true, data: payload });
    } catch (dbError: any) {
      console.error('Human counting query error:', dbError.message);
      sendMockLast7Days(res, startDateStr, endDateStr, cacheKey);
    }
  } catch (error: any) {
    console.error('Error fetching human counting data:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch human counting data',
      error: error.message,
    });
  }
};

function sendMockLast7Days(
  res: Response,
  startDateStr: string,
  endDateStr: string,
  cacheKey: string
) {
  const { startDate, endDate } = getLast7DaysRange();
  const sevenDays = getDateStringsBetween(startDate, endDate);
  // No record in DB = 0. When DB fails, return all zeros (same rule as real data).
  const chartData: Record<string, string | number>[] = sevenDays.map((dateStr) => {
    const row: Record<string, string | number> = { date: dateStr };
    FALLBACK_LOCATIONS.forEach((loc) => { row[loc.id] = 0; });
    return row;
  });
  const payload = {
    chartData,
    locations: FALLBACK_LOCATIONS,
    dateRange: { start: startDateStr, end: endDateStr },
    isMockData: true,
  };
  setCached(cacheKey, payload, CACHE_TTL_MS);
  res.json({
    success: true,
    data: payload,
    message: 'Using mock data - check table/columns in mpsaicron (human_capture: capture_time, channel_name, human_count).',
  });
}

/**
 * Get total human count summary
 * GET /api/human-counting/summary
 */
export const getHumanCountingSummary = async (req: Request, res: Response) => {
  try {
    const { startDateStr, endDateStr } = getLast7DaysRange();

    const schema = await resolveSchema();
    if (!schema) {
      const mockSummary = FALLBACK_LOCATIONS.map((loc) => ({
        ...loc,
        totalCount: Math.floor(Math.random() * 2000) + 500,
        avgCount: Math.floor(Math.random() * 250) + 50,
      }));
      return res.json({
        success: true,
        data: {
          summary: mockSummary,
          grandTotal: mockSummary.reduce((s, l) => s + l.totalCount, 0),
          dateRange: { start: startDateStr, end: endDateStr },
          isMockData: true,
        },
      });
    }

    try {
      const sumExpr = schema.countCol
        ? `SUM(COALESCE(\`${schema.countCol}\`, 0))`
        : 'COUNT(*)';
      const avgExpr = schema.countCol
        ? `AVG(COALESCE(\`${schema.countCol}\`, 0))`
        : 'COUNT(*) / 7.0';
      const summaryQuery = `
        SELECT 
          TRIM(\`${schema.channelCol}\`) as channel_name,
          ${sumExpr} as total_count,
          ${avgExpr} as avg_count
        FROM \`${schema.tableName}\`
        WHERE DATE(\`${schema.dateCol}\`) BETWEEN ? AND ?
        GROUP BY TRIM(\`${schema.channelCol}\`)
        ORDER BY channel_name ASC
      `;
      const result = await aiboxMysqlQuery(summaryQuery, [startDateStr, endDateStr]);
      const rows = Array.isArray(result.rows) ? (result.rows as any[]) : [];
      const summary = rows.map((r: any) => ({
        id: safeId(String(r.channel_name ?? '')),
        name: String(r.channel_name ?? '').trim() || 'Unknown',
        totalCount: parseInt(String(r.total_count ?? '0'), 10) || 0,
        avgCount: Math.round(parseFloat(String(r.avg_count ?? '0'))),
      }));
      const grandTotal = summary.reduce((s, l) => s + l.totalCount, 0);
      res.json({
        success: true,
        data: {
          summary,
          grandTotal,
          dateRange: { start: startDateStr, end: endDateStr },
        },
      });
    } catch (dbError: any) {
      const mockSummary = FALLBACK_LOCATIONS.map((loc) => ({
        ...loc,
        totalCount: Math.floor(Math.random() * 2000) + 500,
        avgCount: Math.floor(Math.random() * 250) + 50,
      }));
      res.json({
        success: true,
        data: {
          summary: mockSummary,
          grandTotal: mockSummary.reduce((s, l) => s + l.totalCount, 0),
          dateRange: { start: startDateStr, end: endDateStr },
          isMockData: true,
        },
      });
    }
  } catch (error: any) {
    console.error('Error fetching human counting summary:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch human counting summary',
      error: error.message,
    });
  }
};

/**
 * Get database structure (for debugging)
 * GET /api/human-counting/structure
 */
export const getHumanCountingStructure = async (req: Request, res: Response) => {
  try {
    const tables: string[] = [];
    for (const tableName of POSSIBLE_TABLES) {
      try {
        const result = await aiboxMysqlQuery(`DESCRIBE \`${tableName}\``);
        const rows = Array.isArray(result.rows) ? result.rows : [];
        const schema = inferColumns(rows as any[]);
        return res.json({
          success: true,
          data: {
            tableName,
            tableStructure: rows,
            inferred: schema ? { dateCol: schema.dateCol, channelCol: schema.channelCol, countCol: schema.countCol } : null,
            fallbackLocations: FALLBACK_LOCATIONS,
          },
        });
      } catch {
        continue;
      }
    }
    const showTables = await aiboxMysqlQuery('SHOW TABLES');
    const list = Array.isArray(showTables.rows) ? (showTables.rows as any[]) : [];
    list.forEach((r: any) => tables.push(String(Object.values(r)[0] ?? '')));
    res.json({
      success: true,
      data: {
        tableName: null,
        message: 'Table "human_capture" (or human, human_counting, etc.) not found.',
        availableTables: tables,
        fallbackLocations: FALLBACK_LOCATIONS,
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
