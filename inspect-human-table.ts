/**
 * Inspect mpsaicron database for human counting table structure.
 * Run: npx ts-node inspect-human-table.ts
 */
import dotenv from 'dotenv';
dotenv.config();

import { aiboxMysqlQuery } from './src/config/mysql-aibox';

async function inspect() {
  const db = process.env.AIBOXDB_DATABASE || 'mpsaicron';
  console.log(`\n🔍 Inspecting database: ${db}\n`);

  try {
    // 1. List tables
    const tablesResult = await aiboxMysqlQuery(`SHOW TABLES`);
    const tables = Array.isArray(tablesResult.rows) ? (tablesResult.rows as any[]) : [];
    const tableNames = tables.map((t) => Object.values(t)[0] as string).filter(Boolean);
    console.log('Tables:', tableNames.join(', ') || '(none)');

    // Find human-related table (prefer human_capture)
    const humanTable = tableNames.find((n) => n.toLowerCase() === 'human_capture')
      || tableNames.find((n) => n.toLowerCase() === 'human' || n.toLowerCase().includes('human'))
      || 'human_capture';
    console.log(`\nUsing table: ${humanTable}\n`);

    // 2. DESCRIBE table
    const describeResult = await aiboxMysqlQuery(`DESCRIBE \`${humanTable}\``);
    const cols = Array.isArray(describeResult.rows) ? (describeResult.rows as any[]) : [];
    console.log('Structure (DESCRIBE):');
    cols.forEach((c: any) => {
      console.log(`   ${c.Field}  ${c.Type}  ${c.Null}  ${c.Key}  ${c.Default || ''}`);
    });

    // 3. Sample rows
    const sampleResult = await aiboxMysqlQuery(`SELECT * FROM \`${humanTable}\` LIMIT 2`);
    const sampleRows = Array.isArray(sampleResult.rows) ? (sampleResult.rows as any[]) : [];
    console.log('\nSample rows (column names and values):');
    sampleRows.forEach((row: any, i) => {
      console.log(`   Row ${i + 1}:`, JSON.stringify(row, null, 2));
    });

    // 4. Distinct channel/location-like column values (if we can guess column name)
    const colNames = cols.map((c: any) => (c.Field || '').toLowerCase());
    const dateCol = colNames.find((c) => c.includes('time') || c.includes('date') || c === 'created_at') || cols[0]?.Field;
    const channelCol = colNames.find((c) => c.includes('channel') || c.includes('location') || c.includes('camera') || c.includes('name')) || cols[1]?.Field;
    const countCol = colNames.find((c) => c.includes('count') || c.includes('total') || c === 'in_count' || c === 'human_count') || cols[2]?.Field;

    console.log('\nInferred columns:');
    console.log('   date/time:', dateCol || '(none)');
    console.log('   channel/location:', channelCol || '(none)');
    console.log('   count:', countCol || '(none)');

    if (channelCol && dateCol) {
      const distinctResult = await aiboxMysqlQuery(
        `SELECT DISTINCT \`${channelCol}\` as ch FROM \`${humanTable}\` LIMIT 20`
      );
      const distinctCh = Array.isArray(distinctResult.rows) ? (distinctResult.rows as any[]) : [];
      console.log('\nDistinct channel/location values:', distinctCh.map((r: any) => r.ch));
    }

    console.log('\n✅ Done.\n');
    process.exit(0);
  } catch (err: any) {
    console.error('Error:', err.message);
    process.exit(1);
  }
}

inspect();
