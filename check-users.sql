-- Check users in the database
-- Run this with: mysql -u root -p mpsepangiocdb < check-users.sql
-- Or connect to MySQL and run the queries manually

USE mpsepangiocdb;

-- Show all users (without password hash for security)
SELECT 
    id,
    username,
    email,
    full_name,
    role,
    status,
    created_at,
    last_login
FROM users
ORDER BY id;

-- Count total users
SELECT COUNT(*) as total_users FROM users;

-- Show users by role
SELECT 
    role,
    COUNT(*) as count,
    GROUP_CONCAT(username SEPARATOR ', ') as usernames
FROM users
GROUP BY role;

-- Show active users only
SELECT 
    id,
    username,
    email,
    full_name,
    role,
    last_login
FROM users
WHERE status = 'active'
ORDER BY username;
