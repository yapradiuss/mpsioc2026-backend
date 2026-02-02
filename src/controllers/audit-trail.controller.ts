/**
 * Audit Trail Controller
 * 
 * IMPORTANT: This audit trail system is completely independent and isolated.
 * - Uses dedicated database: mpsepangiocdb
 * - Uses dedicated table: audit_trail
 * - Uses SEPARATE MySQL connection (NOT the mpod user)
 * - No dependencies on other systems (mpod, osd, etc.)
 * - Standalone routes: /api/audit-trail
 * 
 * This system tracks user activities and page views for the MPSepang IOC dashboard.
 */
import { Request, Response } from 'express';
import { auditMysqlQuery } from '../config/mysql-audit';

/**
 * Create an audit log entry
 * POST /api/audit-trail
 */
/**
 * Get the real client IP address from various headers
 * Handles proxies, load balancers, and direct connections
 */
const getClientIp = (req: Request, providedIp?: string): string => {
  // If a valid IP was provided by the frontend (e.g., from ipify), use it
  if (providedIp && providedIp !== 'unknown' && !providedIp.includes('127.0.0.1') && !providedIp.includes('::1')) {
    return providedIp;
  }

  // Check various headers in order of priority
  const forwardedFor = req.headers['x-forwarded-for'];
  if (forwardedFor) {
    // X-Forwarded-For can contain multiple IPs, the first one is the client
    const ips = Array.isArray(forwardedFor) ? forwardedFor[0] : forwardedFor;
    const clientIp = ips.split(',')[0].trim();
    if (clientIp && clientIp !== '127.0.0.1' && clientIp !== '::1') {
      return clientIp;
    }
  }

  // X-Real-IP (commonly used by Nginx)
  const realIp = req.headers['x-real-ip'];
  if (realIp) {
    const ip = Array.isArray(realIp) ? realIp[0] : realIp;
    if (ip && ip !== '127.0.0.1' && ip !== '::1') {
      return ip;
    }
  }

  // CF-Connecting-IP (Cloudflare)
  const cfIp = req.headers['cf-connecting-ip'];
  if (cfIp) {
    const ip = Array.isArray(cfIp) ? cfIp[0] : cfIp;
    if (ip && ip !== '127.0.0.1' && ip !== '::1') {
      return ip;
    }
  }

  // True-Client-IP (Akamai, Cloudflare Enterprise)
  const trueClientIp = req.headers['true-client-ip'];
  if (trueClientIp) {
    const ip = Array.isArray(trueClientIp) ? trueClientIp[0] : trueClientIp;
    if (ip && ip !== '127.0.0.1' && ip !== '::1') {
      return ip;
    }
  }

  // Express req.ip (respects trust proxy setting)
  if (req.ip && req.ip !== '127.0.0.1' && req.ip !== '::1' && req.ip !== '::ffff:127.0.0.1') {
    return req.ip;
  }

  // Direct socket connection
  const socketIp = req.socket.remoteAddress;
  if (socketIp) {
    // Remove IPv6 prefix if present
    const cleanIp = socketIp.replace('::ffff:', '');
    if (cleanIp && cleanIp !== '127.0.0.1' && cleanIp !== '::1') {
      return cleanIp;
    }
  }

  // If all else fails, return what we have or 'unknown'
  return req.ip || req.socket.remoteAddress || 'unknown';
};

export const createAuditLog = async (req: Request, res: Response) => {
  try {
    const {
      user_id,
      user_name,
      user_email,
      action,
      category,
      resource,
      description,
      ip_address,
      user_agent,
      status = 'SUCCESS',
      metadata,
    } = req.body;

    // Validate required fields
    if (!action || !category) {
      return res.status(400).json({
        success: false,
        message: 'Action and category are required fields',
      });
    }

    // Get the real client IP address
    const clientIp = getClientIp(req, ip_address);
    // Get user agent from request if not provided
    const clientUserAgent = user_agent || req.get('user-agent') || 'unknown';

    const insertQuery = `
      INSERT INTO audit_trail (
        user_id,
        user_name,
        user_email,
        action,
        category,
        resource,
        description,
        ip_address,
        user_agent,
        status,
        metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    const metadataJson = metadata ? JSON.stringify(metadata) : null;

    const result = await auditMysqlQuery(insertQuery, [
      user_id || null,
      user_name || null,
      user_email || null,
      action,
      category,
      resource || null,
      description || null,
      clientIp,
      clientUserAgent,
      status,
      metadataJson,
    ]);

    const insertResult = result.rows as any;
    const logId = insertResult.insertId;

    res.status(201).json({
      success: true,
      message: 'Audit log created successfully',
      data: {
        id: logId,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error: any) {
    console.error('Error creating audit log:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create audit log',
      error: error.message,
    });
  }
};

/**
 * Get audit logs with filtering and pagination
 * GET /api/audit-trail
 */
export const getAuditLogs = async (req: Request, res: Response) => {
  try {
    const {
      page = '1',
      limit = '50',
      search,
      action,
      category,
      status,
      user_email,
      start_date,
      end_date,
    } = req.query;

    const pageNum = parseInt(page as string, 10);
    const limitNum = parseInt(limit as string, 10);
    const offset = (pageNum - 1) * limitNum;

    // Build WHERE clause
    const conditions: string[] = [];
    const params: any[] = [];

    if (search) {
      conditions.push(`(
        user_name LIKE ? OR
        user_email LIKE ? OR
        resource LIKE ? OR
        description LIKE ? OR
        ip_address LIKE ?
      )`);
      const searchPattern = `%${search}%`;
      params.push(searchPattern, searchPattern, searchPattern, searchPattern, searchPattern);
    }

    if (action) {
      conditions.push('action = ?');
      params.push(action);
    }

    if (category) {
      conditions.push('category = ?');
      params.push(category);
    }

    if (status) {
      conditions.push('status = ?');
      params.push(status);
    }

    if (user_email) {
      conditions.push('user_email = ?');
      params.push(user_email);
    }

    if (start_date) {
      conditions.push('timestamp >= ?');
      params.push(start_date);
    }

    if (end_date) {
      conditions.push('timestamp <= ?');
      params.push(end_date);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Get total count
    const countQuery = `SELECT COUNT(*) as total FROM audit_trail ${whereClause}`;
    const countResult = await auditMysqlQuery(countQuery, params);
    const total = (countResult.rows as any[])[0]?.total || 0;

    // Get logs
    const logsQuery = `
      SELECT 
        id,
        timestamp,
        user_id,
        user_name,
        user_email,
        action,
        category,
        resource,
        description,
        ip_address,
        user_agent,
        status,
        metadata
      FROM audit_trail
      ${whereClause}
      ORDER BY timestamp DESC
      LIMIT ? OFFSET ?
    `;

    const logsParams = [...params, limitNum, offset];
    const logsResult = await auditMysqlQuery(logsQuery, logsParams);
    const logs = Array.isArray(logsResult.rows) ? logsResult.rows : [];

    // Parse metadata JSON if present
    const parsedLogs = logs.map((log: any) => ({
      ...log,
      metadata: log.metadata ? JSON.parse(log.metadata) : null,
    }));

    res.json({
      success: true,
      data: parsedLogs,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error: any) {
    console.error('Error fetching audit logs:', error);
    
    // Check for common database errors
    if (error.code === 'ER_NO_SUCH_TABLE') {
      return res.status(500).json({
        success: false,
        message: 'Audit trail table does not exist. Please create it first.',
        error: error.message,
        hint: 'Run: mysql -u root -p mpsepangiocdb < src/routes/audit-trail/create-audit-table.sql',
      });
    }
    
    if (error.code === 'ER_BAD_DB_ERROR') {
      return res.status(500).json({
        success: false,
        message: 'Database does not exist. Please create the database first.',
        error: error.message,
        hint: 'Run: mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS mpsepangiocdb;"',
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Failed to fetch audit logs',
      error: error.message,
      code: error.code,
    });
  }
};

/**
 * Get audit log statistics
 * GET /api/audit-trail/stats
 */
export const getAuditStats = async (req: Request, res: Response) => {
  try {
    const statsQuery = `
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN status = 'SUCCESS' THEN 1 ELSE 0 END) as success,
        SUM(CASE WHEN status = 'FAILED' THEN 1 ELSE 0 END) as failed,
        SUM(CASE WHEN category = 'SECURITY' THEN 1 ELSE 0 END) as security
      FROM audit_trail
    `;

    const result = await auditMysqlQuery(statsQuery);
    const statsRow = Array.isArray(result.rows) && result.rows.length > 0 ? result.rows[0] as any : null;

    res.json({
      success: true,
      data: {
        total: statsRow ? parseInt(String(statsRow.total || '0'), 10) : 0,
        success: statsRow ? parseInt(String(statsRow.success || '0'), 10) : 0,
        failed: statsRow ? parseInt(String(statsRow.failed || '0'), 10) : 0,
        security: statsRow ? parseInt(String(statsRow.security || '0'), 10) : 0,
      },
    });
  } catch (error: any) {
    console.error('Error fetching audit stats:', error);
    
    // Check for common database errors
    if (error.code === 'ER_NO_SUCH_TABLE') {
      return res.status(500).json({
        success: false,
        message: 'Audit trail table does not exist. Please create it first.',
        error: error.message,
        hint: 'Run: mysql -u root -p mpsepangiocdb < src/routes/audit-trail/create-audit-table.sql',
      });
    }
    
    if (error.code === 'ER_BAD_DB_ERROR') {
      return res.status(500).json({
        success: false,
        message: 'Database does not exist. Please create the database first.',
        error: error.message,
        hint: 'Run: mysql -u root -p -e "CREATE DATABASE IF NOT EXISTS mpsepangiocdb;"',
      });
    }
    
    res.status(500).json({
      success: false,
      message: 'Failed to fetch audit stats',
      error: error.message,
      code: error.code,
    });
  }
};

/**
 * Get a single audit log by ID
 * GET /api/audit-trail/:id
 */
export const getAuditLogById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const query = `
      SELECT 
        id,
        timestamp,
        user_id,
        user_name,
        user_email,
        action,
        category,
        resource,
        description,
        ip_address,
        user_agent,
        status,
        metadata
      FROM audit_trail
      WHERE id = ?
    `;

    const result = await auditMysqlQuery(query, [id]);
    const logs = Array.isArray(result.rows) ? result.rows : [];

    if (logs.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Audit log not found',
      });
    }

    const log = logs[0] as any;
    log.metadata = log.metadata ? JSON.parse(log.metadata) : null;

    res.json({
      success: true,
      data: log,
    });
  } catch (error: any) {
    console.error('Error fetching audit log:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch audit log',
      error: error.message,
    });
  }
};

