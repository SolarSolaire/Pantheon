// backend/src/config/db.js
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
const { Pool } = require('pg');

const connectionString = (process.env.DATABASE_URL || '').split('?')[0];

const pool = new Pool({
  connectionString,
  max: 1, 
  idleTimeoutMillis: 1000, 
  connectionTimeoutMillis: 2000, 
  ssl: { rejectUnauthorized: false }
});

pool.on('connect', () => {
  console.log('⚡ Connected to Aiven PostgreSQL Database');
});

// Custom wrapper: If Aiven is full, wait 500ms and try again automatically (up to 5 times)
const queryWithRetry = async (text, params, retries = 5) => {
  for (let i = 0; i < retries; i++) {
    try {
      return await pool.query(text, params);
    } catch (err) {
      if (err.message.includes('SUPERUSER')) {
        console.log(`⏳ Database full! Vercel is waiting 500ms to try again... (Attempt ${i + 1}/${retries})`);
        // Pause execution for 500ms before looping again
        await new Promise(resolve => setTimeout(resolve, 500));
        continue; 
      }
      throw err; // If it's a normal SQL error, throw it immediately
    }
  }
  // One last try that will actually throw the error if it fails 5 times
  return pool.query(text, params);
};

module.exports = {
  // Export the retry wrapper instead of the raw pool.query
  query: queryWithRetry,
  pool
};