/**
 * Script to check users in the database
 * Run: ts-node check-users.ts
 */
import { auditMysqlQuery } from './src/config/mysql-audit';

async function checkUsers() {
  try {
    console.log('🔍 Checking users in database...\n');
    
    const result = await auditMysqlQuery(
      `SELECT 
        id,
        username,
        email,
        full_name,
        role,
        status,
        created_at,
        last_login
      FROM users
      ORDER BY id`
    );

    const users = Array.isArray(result.rows) ? result.rows : [];
    
    if (users.length === 0) {
      console.log('❌ No users found in the database.');
      console.log('\n💡 To create a superadmin user, run:');
      console.log('   npm run create-superadmin');
      return;
    }

    console.log(`✅ Found ${users.length} user(s):\n`);
    console.log('─'.repeat(100));
    console.log(
      'ID'.padEnd(5) +
      'Username'.padEnd(20) +
      'Email'.padEnd(30) +
      'Full Name'.padEnd(25) +
      'Role'.padEnd(15) +
      'Status'.padEnd(10) +
      'Last Login'
    );
    console.log('─'.repeat(100));

    users.forEach((user: any) => {
      const lastLogin = user.last_login 
        ? new Date(user.last_login).toLocaleString() 
        : 'Never';
      
      console.log(
        String(user.id).padEnd(5) +
        (user.username || '').padEnd(20) +
        (user.email || '').padEnd(30) +
        (user.full_name || '').padEnd(25) +
        (user.role || '').padEnd(15) +
        (user.status || '').padEnd(10) +
        lastLogin
      );
    });

    console.log('─'.repeat(100));
    console.log('\n📝 Note: Passwords are hashed and cannot be displayed.');
    console.log('   To reset a password, use the user management API or create a new user.\n');

  } catch (error: any) {
    console.error('❌ Error checking users:', error.message);
    console.error('\n💡 Troubleshooting:');
    console.error('   1. Make sure MariaDB/MySQL is running');
    console.error('   2. Check .env file has correct MARIADB_* settings');
    console.error('   3. Ensure the users table exists (run create-user-tables.sql if needed)');
    process.exit(1);
  } finally {
    process.exit(0);
  }
}

checkUsers();
