/**
 * User Watch & Rating Statistics Service
 */

const db = require("../config/db");

class StatisticsService {
  // Counts total titles marked as watched by the user
  async calculateMoviesWatched(userId) {
    const result = await db.query(
      "SELECT COUNT(*)::integer AS count FROM user_titles WHERE user_id = $1 AND watched",
      [userId],
    );
    return result.rows[0].count;
  }

  // Computes the user's mean rating rounded to 1 decimal place (returns null if unrated)
  async calculateAverageRating(userId) {
    const result = await db.query(
      "SELECT AVG(rating)::numeric(3, 1) AS average FROM user_feedback WHERE user_id = $1 AND rating IS NOT NULL",
      [userId],
    );
    return result.rows[0].average == null
      ? null
      : Number(result.rows[0].average);
  }

  // Aggregates total rated count along with lowest and highest rating bounds
  async getRatingSummary(userId) {
    const result = await db.query(
      `SELECT COUNT(*)::integer AS count,
              MIN(rating)::numeric(3, 1) AS lowest,
              MAX(rating)::numeric(3, 1) AS highest
       FROM user_feedback
       WHERE user_id = $1 AND rating IS NOT NULL`,
      [userId],
    );
    const summary = result.rows[0];
    return {
      count: summary.count,
      lowest: summary.lowest == null ? null : Number(summary.lowest),
      highest: summary.highest == null ? null : Number(summary.highest),
    };
  }

  // Sums runtimes (in minutes) across all watched titles, defaulting to 0
  async calculateTotalWatchTime(userId) {
    const result = await db.query(
      `SELECT SUM(titles.runtime)::integer AS total_minutes
       FROM user_titles
       JOIN titles USING (title_id)
       WHERE user_titles.user_id = $1 AND user_titles.watched = TRUE`,
      [userId],
    );
    return result.rows[0].total_minutes || 0;
  }

  // Compiles all profile watch, rating, and review metrics into a single payload
  async getStatistics(userId) {
    const moviesWatched = await this.calculateMoviesWatched(userId);
    const averageRating = await this.calculateAverageRating(userId);
    const ratingSummary = await this.getRatingSummary(userId);

    const reviewCount = await db.query(
      "SELECT COUNT(*)::integer AS count FROM user_feedback WHERE user_id = $1 AND review_text IS NOT NULL",
      [userId],
    );

    const totalWatchTimeMinutes = await this.calculateTotalWatchTime(userId);

    return {
      moviesWatched,
      averageRating,
      ratings: ratingSummary,
      reviews: reviewCount.rows[0].count,
      totalWatchTimeMinutes,
    };
  }
}

module.exports = new StatisticsService();
