const express = require('express');
const userDataController = require('../controllers/userDataController');
const requireAuth = require('../middleware/requireAuth');

const router = express.Router();

router.get('/public/:username', userDataController.getPublicProfile);
router.use(requireAuth);
router.get('/statistics', userDataController.getStatistics);
router.get('/ratings', userDataController.getRatings);
router.put('/ratings/:movieId', userDataController.saveRating);
router.delete('/ratings/:movieId', userDataController.clearRating);
router.get('/titles', userDataController.getUserTitles);
router.get('/watchlist', userDataController.getWatchlist);
router.post('/watchlist', userDataController.addWatchlistMovie);
router.put('/titles/:movieId/watched', userDataController.setUserTitleWatched);
router.delete('/watchlist/:movieId', userDataController.removeWatchlistMovie);
router.get('/reviews', userDataController.getReviews);
router.get('/reviews/recent', userDataController.getRecentReviews);
router.get('/reviews/:movieId', userDataController.getReview);
router.put('/reviews/:movieId', userDataController.saveReview);
router.delete('/reviews/:movieId', userDataController.deleteReview);
router.get('/movies/:movieId/all-reviews', userDataController.getAllMovieReviews);

module.exports = router;
