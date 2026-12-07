/**
 * Express Application Entry Point & Route Configuration
 */

// server.js
const express = require("express");
const cors = require("cors");

const authRoutes = require("./src/routes/authRoutes");
const movieRoutes = require("./src/routes/movieRoutes");
const userDataRoutes = require("./src/routes/userDataRoutes");
const peopleRoutes = require("./src/routes/peopleRoutes");

const app = express();

// Restrict cross-origin requests to the configured frontend domain while allowing credentials
const FRONTEND_URL =
  process.env.FRONTEND_URL || "https://pantheon-movies.vercel.app";

app.use(cors({ origin: FRONTEND_URL, credentials: true }));
app.use(express.json());

// Mount all routes to expose them to Vercel
app.use("/api/auth", authRoutes);
app.use("/api/movies", movieRoutes);
app.use("/api/user-data", userDataRoutes);
app.use("/api/people", peopleRoutes);

// Health-check endpoint for verifying API availability
app.get("/", (req, res) => {
  res.json({ message: "Pantheon API is running!" });
});

// Export the configured app instance for serverless execution (e.g., Vercel)
module.exports = app;
