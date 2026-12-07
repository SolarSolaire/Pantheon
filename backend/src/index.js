/**
 * Local Express Server Bootstrap & Database Health Check
 */

require("dotenv").config();
const express = require("express");
const cors = require("cors");
const db = require("./config/db");
const initializeDatabase = require("./config/initDb");

const authRoutes = require("./routes/authRoutes");
const movieRoutes = require("./routes/movieRoutes");
const peopleRoutes = require("./routes/peopleRoutes");
const userDataRoutes = require("./routes/userDataRoutes");

const app = express();

// Reflect the request origin to support local credentialed frontend requests
app.use(
  cors({
    origin: true,
    credentials: true,
  }),
);

app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// health check & db ping endpoint
app.get("/api/health", async (req, res) => {
  try {
    const dbResult = await db.query("SELECT NOW()");
    res.json({
      status: "ok",
      message: "Pantheon API server is running.",
      dbTime: dbResult.rows[0].now,
    });
  } catch (err) {
    console.error("Database connection test failed:", err);
    res.status(500).json({
      status: "error",
      message: "API server is running, but database connection failed.",
      error: err.message,
    });
  }
});

// mock routes
app.use("/api/auth", authRoutes);
app.use("/api/movies", movieRoutes);
app.use("/api/people", peopleRoutes);
app.use("/api/user-data", userDataRoutes);

const PORT = process.env.PORT || 5001;

// Ensures database tables/migrations and connectivity are ready before accepting HTTP traffic
async function startServer() {
  try {
    await initializeDatabase();
    const result = await db.query("SELECT NOW()");
    console.log("PostgreSQL connection verified:", result.rows[0].now);
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Backend startup failed:", error.message);
    process.exitCode = 1;
    await db.pool.end();
  }
}

startServer();
