/**
 * Public Movie Catalog & Search Routes (TMDB Proxy)
 */

const express = require("express");
const router = express.Router();
const movieController = require("../controllers/movieController");

// Paginated movie discovery feeds
router.get("/trending", movieController.getTrendingMovies);
router.get("/popular", movieController.getPopularMovies);
router.get("/upcoming", movieController.getUpcomingMovies);
router.get("/now-playing", movieController.getNowPlayingMovies);

// Individual movie metadata and production company lookups
router.get("/details/:movieId", movieController.getMovieDetails);
router.get(
  "/details/:movieId/production-company",
  movieController.getMovieProductionCompany,
);

// Title keyword search
router.get("/search", movieController.searchMovies);

module.exports = router;
