const express = require('express');
const tmdbService = require('../services/tmdbService');

const router = express.Router();

router.get('/trending', async (req, res) => {
  try {
    const data = await tmdbService.getTrendingPeople();
    res.json({ results: data.results || [] });
  } catch (error) {
    console.error('TMDB trending people request failed:', error.message);
    res.status(error.status || 502).json({
      message: error.message || 'TMDB is temporarily unavailable.'
    });
  }
});

router.get('/:personId', async (req, res) => {
  const { personId } = req.params;
  if (!/^\d+$/.test(personId)) {
    return res.status(400).json({ message: 'A valid person ID is required.' });
  }
  try {
    res.json({ person: await tmdbService.getPersonDetails(personId) });
  } catch (error) {
    console.error(`TMDB details request failed for person ${personId}:`, error.message);
    res.status(error.status || 502).json({
      message: error.message || 'TMDB is temporarily unavailable.'
    });
  }
});

module.exports = router;
