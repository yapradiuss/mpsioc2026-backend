/**
 * AIBox MySQL Configuration
 * 
 * MySQL connection pool for the mpsaicron database
 * Used for vehicle counting and AI detection data
 */
import mysql, { Pool, PoolOptions } from 'mysql2/promise';
import dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// Get MySQL database configuration for AIBox
const getAiboxMySQLConfig = (): PoolOptions => {
  const config: PoolOptions = {
    host: process.env.AIBOXDB_HOST || 'localhost',
    port: parseInt(process.env.AIBOXDB_PORT || '3306', 10),
    database: process.env.AIBOXDB_DATABASE || 'mpsaicron',
    user: process.env.AIBOXDB_USER || 'root',
    password: process.env.AIBOXDB_PASSWORD || '',
    connectTimeout: 30000,
    connectionLimit: 10,
  };

  return config;
};

// Create MySQL connection pool for AIBox
const aiboxMysqlPool = mysql.createPool(getAiboxMySQLConfig());

// Test AIBox MySQL connection
aiboxMysqlPool.getConnection()
  .then((connection) => {
    const config = getAiboxMySQLConfig();
    console.log(`✅ Connected to AIBox MySQL database: ${config.database}@${config.host}:${config.port} as ${config.user}`);
    connection.release();
  })
  .catch((err: any) => {
    const config = getAiboxMySQLConfig();
    console.error('❌ Error connecting to AIBox MySQL database:', err.message);
    console.error('   Connection details:', {
      host: config.host,
      port: config.port,
      database: config.database,
      user: config.user,
    });
  });

// Helper function to execute queries for AIBox
export const aiboxMysqlQuery = async (text: string, params?: any[]) => {
  const start = Date.now();
  try {
    const [rows, fields] = await aiboxMysqlPool.execute(text, params);
    const duration = Date.now() - start;
    console.log('Executed AIBox MySQL query', { text: text.substring(0, 100), duration, rows: Array.isArray(rows) ? rows.length : 0 });
    return { rows, fields };
  } catch (error) {
    console.error('AIBox MySQL query error', { text, error });
    throw error;
  }
};

// Helper function to get a connection from the AIBox pool
export const getAiboxMySQLConnection = async () => {
  return await aiboxMysqlPool.getConnection();
};

// Export the pool
export { aiboxMysqlPool };
export default aiboxMysqlPool;
