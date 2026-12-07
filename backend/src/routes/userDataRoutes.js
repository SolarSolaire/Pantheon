/**
 * User Library, Ratings, Reviews & Profile Routes
 */

const express = require('express');
const userDataController = require('../controllers/userDataController');
const requireAuth = require('../middleware/requireAuth');

const router = express.Router();

// Publicly accessible user profile stats (defined before auth middleware)
router.get('/public/:username', userDataController.getPublicProfile);

// Require a valid Bearer JWT for all subsequent user data routes
router.use(requireAuth);

// User watch and rating statistics
router.get('/statistics', userDataController.getStatistics);

// Per-movie user ratings (1-10)
router.get('/ratings', userDataController.getRatings);
router.put('/ratings/:movieId', userDataController.saveRating);
router.delete('/ratings/:movieId', userDataController.clearRating);

// Watchlist and watched title tracking
router.get('/titles', userDataController.getUserTitles);
router.get('/watchlist', userDataController.getWatchlist);
router.post('/watchlist', userDataController.addWatchlistMovie);
router.put('/titles/:movieId/watched', userDataController.setUserTitleWatched);
router.delete('/watchlist/:movieId', userDataController.removeWatchlistMovie);

// User and community movie reviews (note: /reviews/recent must precede /reviews/:movieId)
router.get('/reviews', userDataController.getReviews);
router.get('/reviews/recent', userDataController.getRecentReviews);
router.get('/reviews/:movieId', userDataController.getReview);
router.put('/reviews/:movieId', userDataController.saveReview);
router.delete('/reviews/:movieId', userDataController.deleteReview);
router.get('/movies/:movieId/all-reviews', userDataController.getAllMovieReviews);

module.exports = router;