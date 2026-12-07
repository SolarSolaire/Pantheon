/**
 * Public People & Cast Routes (TMDB Proxy)
 */

const express = require("express");
const tmdbService = require("../services/tmdbService");

const router = express.Router();

// Fetches trending actors and crew from TMDB (defaults to 502 on upstream failure)
router.get("/trending", async (req, res) => {
  try {
    const data = await tmdbService.getTrendingPeople();
    res.json({ results: data.results || [] });
  } catch (error) {
    console.error("TMDB trending people request failed:", error.message);
    res.status(error.status || 502).json({
      message: error.message || "TMDB is temporarily unavailable.",
    });
  }
});

// Validates numeric TMDB person ID before fetching biography and credits
router.get("/:personId", async (req, res) => {
  const { personId } = req.params;
  if (!/^\d+$/.test(personId)) {
    return res.status(400).json({ message: "A valid person ID is required." });
  }
  try {
    res.json({ person: await tmdbService.getPersonProfile(personId) });
  } catch (error) {
    console.error(
      `TMDB details request failed for person ${personId}:`,
      error.message,
    );
    res.status(error.status || 502).json({
      message: error.message || "TMDB is temporarily unavailable.",
    });
  }
});

module.exports = router;
