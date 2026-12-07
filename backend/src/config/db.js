/**
 * PostgreSQL Connection Pool & Retry Wrapper (Aiven)
 */

const path = require("path");
// Load .env from two levels up regardless of execution directory
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
const { Pool } = require("pg");

// Strip URL query params so explicit SSL configuration below takes precedence
const connectionString = (process.env.DATABASE_URL || "").split("?")[0];
const isProduction =
  process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);

// Configure pool with strict connection limits and short idle timeouts to avoid exhausting Aiven slots
const pool = new Pool({
  connectionString,
  ssl: { rejectUnauthorized: false },
  max: isProduction ? 1 : 2,
  idleTimeoutMillis: 2000,
  connectionTimeoutMillis: 8000,
});

pool.on("connect", () => {
  console.log("⚡ Connected to Aiven PostgreSQL Database");
});

pool.on("error", (err) => {
  console.error("Unexpected PostgreSQL pool error:", err);
});

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Executes a query with linear backoff retries specifically for PostgreSQL
 * connection slot exhaustion (error 53300).
 */
async function queryWithRetry(text, params, retries = 3) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await pool.query(text, params);
    } catch (error) {
      const isConnectionSlotError =
        error?.code === "53300" ||
        /remaining connection slots are reserved/i.test(error?.message || "");

      if (!isConnectionSlotError || attempt >= retries) {
        throw error;
      }

      await sleep(150 * (attempt + 1));
    }
  }
}

async function closePool() {
  try {
    await pool.end();
  } catch {
    // Ignore errors during shutdown
  }
}

// Gracefully drain database connections on process termination or nodemon restart
process.once("SIGUSR2", async () => {
  await closePool();
  process.kill(process.pid, "SIGUSR2");
});

process.once("SIGINT", async () => {
  await closePool();
  process.exit(0);
});

process.once("SIGTERM", async () => {
  await closePool();
  process.exit(0);
});

module.exports = {
  query: queryWithRetry,
  pool,
};
