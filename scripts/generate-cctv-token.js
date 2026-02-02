/**
 * CCTV token generator – try multiple formats to match getDeviceImg.php
 *
 * cctv-getimage.php decrypt: token (hex) → hex2bin → AES-128-CTR decrypt → binaryToString → username
 * Production getDeviceImg.php may differ (e.g. no binaryToString, or different key).
 */

const crypto = require('crypto');

const RAW_KEY = 'AmySlyHsc';
const IV_STR = '1234567891011121';

// AES-128 needs 16-byte key; try zero-pad (PHP OpenSSL often pads short keys)
const KEY_ZEROPAD = Buffer.alloc(16);
Buffer.from(RAW_KEY, 'utf8').copy(KEY_ZEROPAD);

const IV = Buffer.from(IV_STR, 'utf8');
const ALGORITHM = 'aes-128-ctr';

function stringToBinary(str) {
  const parts = [];
  for (let i = 0; i < str.length; i++) {
    parts.push(str.charCodeAt(i).toString(2).padStart(8, '0'));
  }
  return parts.join(' ');
}

function encrypt(plaintext, key) {
  const cipher = crypto.createCipheriv(ALGORITHM, key, IV);
  return Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]).toString('hex');
}

/**
 * Format 1: username → space-separated 8-bit binary string → encrypt → hex (matches cctv-getimage.php)
 */
function generateTokenBinary(username) {
  return encrypt(stringToBinary(username), KEY_ZEROPAD);
}

/**
 * Format 2: username → raw UTF-8 → encrypt → hex (in case API does not use binaryToString)
 */
function generateTokenPlain(username) {
  return encrypt(username, KEY_ZEROPAD);
}

/**
 * Format 3: same as Format 1 but key = first 16 bytes of raw key (no pad)
 */
function generateTokenBinaryRawKey(username) {
  const key = Buffer.from(RAW_KEY.padEnd(16, '\0').slice(0, 16), 'utf8');
  const cipher = crypto.createCipheriv(ALGORITHM, key, IV);
  const plain = stringToBinary(username);
  return Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]).toString('hex');
}

// CLI
const username = process.argv[2];
if (username) {
  console.log('Username:', username);
  console.log('');
  console.log('Try these tokens in CCTV_API_TOKEN_SITE_BELOW (one may work with getDeviceImg.php):');
  console.log('');
  console.log('1. Binary encoding (matches cctv-getimage.php):');
  console.log(generateTokenBinary(username));
  console.log('');
  console.log('2. Plain UTF-8 encoding:');
  console.log(generateTokenPlain(username));
  console.log('');
  console.log('3. Binary + raw key padEnd:');
  console.log(generateTokenBinaryRawKey(username));
  process.exit(0);
}

module.exports = { generateTokenBinary, generateTokenPlain, generateTokenBinaryRawKey, stringToBinary };
