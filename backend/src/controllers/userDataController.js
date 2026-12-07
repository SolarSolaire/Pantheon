/**
 * User Library, Ratings, Reviews & Profile Controller
 */

const db = require("../config/db");
const statisticsService = require("../services/statisticsService");
const bcrypt = require("bcrypt");

// Validates and normalizes a TMDB ID into a numeric string
function getMovieId(value) {
  const movieId = String(value ?? "");
  return /^\d+$/.test(movieId) ? movieId : null;
}

// Validates and sanitizes incoming movie metadata payload against the expected TMDB ID
function getMovieData(value, movieId) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  if (
    String(value.id) !== movieId ||
    typeof value.title !== "string" ||
    !value.title.trim()
  ) {
    return null;
  }
  return {
    id: Number(movieId),
    title: value.title.trim(),
    media_type:
      typeof value.media_type === "string" ? value.media_type : "movie",
    overview: typeof value.overview === "string" ? value.overview : "",
    release_date:
      typeof value.release_date === "string" ? value.release_date : "",
    poster_path:
      typeof value.poster_path === "string" ? value.poster_path : null,
    production_company:
      typeof value.production_company === "string"
        ? value.production_company
        : null,
    runtime: typeof value.runtime === "number" ? value.runtime : 0,
  };
}

/**
 * Inserts or updates a title record in the local catalog, preserving existing
 * non-empty fields when incoming metadata is partial.
 */
async function upsertTitle(movieData, client = db) {
  // STRICTLY enforce that it is a YYYY-MM-DD date, otherwise pass NULL
  const releaseDate =
    typeof movieData.release_date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(movieData.release_date)
      ? movieData.release_date
      : null;

  const result = await client.query(
    `INSERT INTO titles (
       tmdb_id, name, media_type, overview, release_date, poster_path,
       production_company, runtime, updated_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
     ON CONFLICT (tmdb_id)
     DO UPDATE SET name = EXCLUDED.name,
                   media_type = EXCLUDED.media_type,
                   overview = COALESCE(NULLIF(EXCLUDED.overview, ''), titles.overview),
                   -- Since JavaScript now passes NULL, EXCLUDED.release_date is NULL and this is safe
                   release_date = COALESCE(EXCLUDED.release_date, titles.release_date),
                   poster_path = COALESCE(EXCLUDED.poster_path, titles.poster_path),
                   production_company = COALESCE(EXCLUDED.production_company, titles.production_company),
                   runtime = CASE WHEN EXCLUDED.runtime > 0 THEN EXCLUDED.runtime ELSE titles.runtime END,
                   updated_at = CURRENT_TIMESTAMP
     RETURNING title_id`,
    [
      movieData.id,
      movieData.title,
      movieData.media_type,
      movieData.overview || null,
      releaseDate, // This is now guaranteed to be a valid date string or exactly NULL
      movieData.poster_path,
      movieData.production_company,
      movieData.runtime,
    ],
  );
  return result.rows[0].title_id;
}

// Fetches all watchlist and watched titles for a user joined with catalog metadata
async function getUserTitles(userId) {
  const result = await db.query(
    `SELECT titles.tmdb_id AS id, titles.name AS title,
            titles.media_type, titles.overview,
            titles.release_date::text AS release_date, titles.poster_path,
            user_titles.in_watchlist, user_titles.watched,
            user_titles.watched_at, user_titles.added_at
     FROM user_titles
     JOIN titles USING (title_id)
     WHERE user_titles.user_id = $1
     ORDER BY user_titles.added_at, titles.tmdb_id`,
    [userId],
  );
  return result.rows;
}

// Shared error boundary for database-backed route handlers
async function handleDatabaseError(res, message, operation) {
  try {
    await operation();
  } catch (error) {
    console.error(message, error);
    if (!res.headersSent) res.status(500).json({ message });
  }
}

exports.getStatistics = (req, res) =>
  handleDatabaseError(res, "Could not load user statistics.", async () => {
    res.json({
      statistics: await statisticsService.getStatistics(req.user.user_id),
    });
  });

exports.getRatings = (req, res) =>
  handleDatabaseError(res, "Could not load user ratings.", async () => {
    const result = await db.query(
      `SELECT titles.tmdb_id AS movie_id, user_feedback.rating
       FROM user_feedback
       JOIN titles USING (title_id)
       WHERE user_feedback.user_id = $1 AND user_feedback.rating IS NOT NULL`,
      [req.user.user_id],
    );
    const ratings = Object.fromEntries(
      result.rows.map(({ movie_id, rating }) => [movie_id, Number(rating)]),
    );
    res.json({ ratings });
  });

// Upserts a 1-10 user rating and automatically marks the title as watched
exports.saveRating = (req, res) => {
  const movieId = getMovieId(req.params.movieId);
  const rating = Number(req.body?.rating);
  const movieData = req.body?.movie
    ? getMovieData(req.body.movie, movieId)
    : null;

  if (!movieId)
    return res.status(400).json({ message: "A valid movie ID is required." });
  if (!Number.isFinite(rating) || rating < 1 || rating > 10) {
    return res
      .status(400)
      .json({ message: "Ratings must be between 1 and 10." });
  }
  if (req.body?.movie && !movieData) {
    return res
      .status(400)
      .json({ message: "Valid movie details are required to save a rating." });
  }

  return handleDatabaseError(res, "Could not save user rating.", async () => {
    let titleId;

    if (movieData) {
      titleId = await upsertTitle(movieData);
    } else {
      // Fall back to a placeholder title row if rating is submitted without movie metadata
      const existingTitle = await db.query(
        "SELECT title_id FROM titles WHERE tmdb_id = $1",
        [movieId],
      );
      titleId = existingTitle.rows[0]?.title_id;
      if (!titleId) {
        titleId = await upsertTitle({
          id: Number(movieId),
          title: `Movie ${movieId}`,
          media_type: "movie",
          overview: "",
          release_date: "",
          poster_path: null,
          production_company: null,
          runtime: 0,
        });
      }
    }

    await db.query(
      `INSERT INTO user_feedback (user_id, title_id, rating)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_id, title_id)
       DO UPDATE SET rating = EXCLUDED.rating, updated_at = CURRENT_TIMESTAMP`,
      [req.user.user_id, titleId, rating],
    );

    await db.query(
      `INSERT INTO user_titles (
         user_id, title_id, in_watchlist, watched, watched_at
       )
       VALUES ($1, $2, FALSE, TRUE, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id, title_id)
       DO UPDATE SET watched = TRUE,
                     watched_at = COALESCE(
                       user_titles.watched_at,
                       CURRENT_TIMESTAMP
                     )`,
      [req.user.user_id, titleId],
    );

    res.json({ rating });
  });
};

// Nullifies the rating if a review exists, or deletes the feedback row entirely if empty
exports.clearRating = (req, res) => {
  const movieId = getMovieId(req.params.movieId);
  if (!movieId)
    return res.status(400).json({ message: "A valid movie ID is required." });

  return handleDatabaseError(res, "Could not clear user rating.", async () => {
    const reviewedTitle = await db.query(
      `UPDATE user_feedback
       SET rating = NULL,
           updated_at = CURRENT_TIMESTAMP
       FROM titles
       WHERE user_feedback.title_id = titles.title_id
         AND user_feedback.user_id = $1
         AND titles.tmdb_id = $2
         AND user_feedback.review_text IS NOT NULL
       RETURNING user_feedback.feedback_id`,
      [req.user.user_id, movieId],
    );
    if (reviewedTitle.rowCount === 0) {
      await db.query(
        `DELETE FROM user_feedback
       USING titles
       WHERE user_feedback.title_id = titles.title_id
         AND user_feedback.user_id = $1
         AND titles.tmdb_id = $2
         AND user_feedback.review_text IS NULL
        RETURNING user_feedback.feedback_id`,
        [req.user.user_id, movieId],
      );
    }
    res.status(204).end();
  });
};

exports.getWatchlist = (req, res) =>
  handleDatabaseError(res, "Could not load watchlist.", async () => {
    const movies = (await getUserTitles(req.user.user_id)).filter(
      (movie) => movie.in_watchlist,
    );
    res.json({ movies });
  });

exports.getUserTitles = (req, res) =>
  handleDatabaseError(res, "Could not load tracked titles.", async () => {
    res.json({ titles: await getUserTitles(req.user.user_id) });
  });

// Adds a title to the user's watchlist while preserving any existing watched state
exports.addWatchlistMovie = (req, res) => {
  const movieId = getMovieId(req.body?.id);
  const movieData = getMovieData(req.body, movieId);
  if (!movieData)
    return res
      .status(400)
      .json({ message: "A valid movie with an ID and title is required." });

  return handleDatabaseError(
    res,
    "Could not add movie to watchlist.",
    async () => {
      const titleId = await upsertTitle(movieData);
      const updatedTitle = await db.query(
        `INSERT INTO user_titles (user_id, title_id, in_watchlist)
       VALUES ($1, $2, TRUE)
       ON CONFLICT (user_id, title_id)
       DO UPDATE SET in_watchlist = TRUE,
                     added_at = CASE
                       WHEN NOT user_titles.in_watchlist THEN CURRENT_TIMESTAMP
                       ELSE user_titles.added_at
                     END
       RETURNING watched, watched_at, added_at`,
        [req.user.user_id, titleId],
      );
      const status = updatedTitle.rows[0];
      if (!status)
        throw new Error("Could not read the updated watchlist status.");
      res.json({
        id: Number(movieId),
        in_watchlist: true,
        watched: status.watched,
        watched_at: status.watched_at,
        added_at: status.added_at,
      });
    },
  );
};

// Toggles watched status; removes untracked rows when unmarked and not on the watchlist
exports.setUserTitleWatched = (req, res) => {
  const movieId = getMovieId(req.params.movieId);
  if (!movieId)
    return res.status(400).json({ message: "A valid movie ID is required." });
  if (typeof req.body?.watched !== "boolean") {
    return res
      .status(400)
      .json({ message: "Watched status must be true or false." });
  }
  const movieData = getMovieData(req.body.movie, movieId);
  if (!movieData) {
    return res
      .status(400)
      .json({ message: "Valid movie details are required." });
  }

  return handleDatabaseError(
    res,
    "Could not mark movie as watched.",
    async () => {
      let status = {
        watched: false,
        in_watchlist: false,
        watched_at: null,
        added_at: null,
      };

      if (req.body.watched) {
        const titleId = await upsertTitle(movieData);
        const updatedTitle = await db.query(
          `INSERT INTO user_titles (
           user_id, title_id, in_watchlist, watched, watched_at
         )
         VALUES ($1, $2, FALSE, TRUE, CURRENT_TIMESTAMP)
         ON CONFLICT (user_id, title_id)
         DO UPDATE SET watched = TRUE,
                       watched_at = COALESCE(
                         user_titles.watched_at,
                         CURRENT_TIMESTAMP
                       )
         RETURNING watched, in_watchlist, watched_at, added_at`,
          [req.user.user_id, titleId],
        );
        status = updatedTitle.rows[0];
        if (!status)
          throw new Error("Could not read the updated watched status.");
      } else {
        const title = await db.query(
          "SELECT title_id FROM titles WHERE tmdb_id = $1",
          [movieId],
        );
        if (title.rows[0]) {
          await db.query(
            `DELETE FROM user_titles
           WHERE user_id = $1 AND title_id = $2
             AND NOT in_watchlist AND watched`,
            [req.user.user_id, title.rows[0].title_id],
          );
          const updatedTitle = await db.query(
            `UPDATE user_titles
           SET watched = FALSE, watched_at = NULL
           WHERE user_id = $1 AND title_id = $2 AND in_watchlist
           RETURNING watched, in_watchlist, watched_at, added_at`,
            [req.user.user_id, title.rows[0].title_id],
          );
          if (updatedTitle.rows[0]) status = updatedTitle.rows[0];
        }
      }
      res.json({
        id: Number(movieId),
        in_watchlist: Boolean(status.in_watchlist),
        watched: Boolean(status.watched),
        watched_at: status.watched_at ?? null,
        added_at: status.added_at ?? null,
      });
    },
  );
};

// Removes a title from the watchlist, deleting the row if it is not also marked as watched
exports.removeWatchlistMovie = (req, res) => {
  const movieId = getMovieId(req.params.movieId);
  if (!movieId)
    return res.status(400).json({ message: "A valid movie ID is required." });

  return handleDatabaseError(
    res,
    "Could not remove movie from watchlist.",
    async () => {
      await db.query(
        `DELETE FROM user_titles
       USING titles
       WHERE user_titles.title_id = titles.title_id
         AND user_titles.user_id = $1
         AND titles.tmdb_id = $2
         AND user_titles.in_watchlist
         AND NOT user_titles.watched`,
        [req.user.user_id, movieId],
      );
      const updatedTitle = await db.query(
        `UPDATE user_titles
       SET in_watchlist = FALSE
       FROM titles
       WHERE user_titles.title_id = titles.title_id
         AND user_titles.user_id = $1
         AND titles.tmdb_id = $2
         AND user_titles.in_watchlist
         AND user_titles.watched
       RETURNING watched_at, added_at`,
        [req.user.user_id, movieId],
      );
      const status = updatedTitle.rows[0];
      res.json({
        id: Number(movieId),
        in_watchlist: false,
        watched: Boolean(status),
        watched_at: status?.watched_at ?? null,
        added_at: status?.added_at ?? null,
      });
    },
  );
};

function getReviewText(value) {
  if (typeof value !== "string") return null;
  const reviewText = value.trim();
  return reviewText && reviewText.length <= 5000 ? reviewText : null;
}

function getReviewMovieData(value, movieId) {
  return getMovieData(value, movieId);
}

// Loads a single user's review and associated movie snapshot for a given TMDB ID
async function getReviewByMovie(userId, movieId) {
  const result = await db.query(
    `SELECT user_feedback.feedback_id AS review_id,
            titles.tmdb_id AS movie_id, user_feedback.review_text,
            jsonb_build_object(
              'id', titles.tmdb_id,
              'title', titles.name,
              'media_type', titles.media_type,
              'overview', titles.overview,
              'release_date', titles.release_date,
              'poster_path', titles.poster_path,
              'production_company', titles.production_company
            ) AS movie_data,
            user_feedback.review_created_at AS created_at,
            user_feedback.review_updated_at AS updated_at,
            user_feedback.rating AS user_rating
     FROM user_feedback
     JOIN titles USING (title_id)
     WHERE user_feedback.user_id = $1 AND titles.tmdb_id = $2
       AND user_feedback.review_text IS NOT NULL`,
    [userId, movieId],
  );
  const review = result.rows[0];
  if (!review) return null;
  return {
    ...review,
    user_rating: review.user_rating == null ? null : Number(review.user_rating),
  };
}

exports.getAllMovieReviews = (req, res) => {
  const movieId = getMovieId(req.params.movieId);
  if (!movieId)
    return res.status(400).json({ message: "A valid movie ID is required." });

  return handleDatabaseError(res, "Could not load movie reviews.", async () => {
    const result = await db.query(
      `SELECT user_feedback.feedback_id AS review_id,
              users.username,
              user_feedback.review_text,
              user_feedback.review_created_at AS created_at,
              user_feedback.rating AS user_rating
       FROM user_feedback
       JOIN users USING (user_id)
       JOIN titles USING (title_id)
       WHERE titles.tmdb_id = $1 AND user_feedback.review_text IS NOT NULL
       ORDER BY user_feedback.review_created_at DESC`,
      [movieId],
    );
    res.json({ reviews: result.rows });
  });
};

exports.getReviews = (req, res) =>
  handleDatabaseError(res, "Could not load reviews.", async () => {
    const result = await db.query(
      `SELECT user_feedback.feedback_id AS review_id,
              titles.tmdb_id AS movie_id, user_feedback.review_text,
              jsonb_build_object(
                'id', titles.tmdb_id,
                'title', titles.name,
                'media_type', titles.media_type,
                'overview', titles.overview,
                'release_date', titles.release_date,
                'poster_path', titles.poster_path,
                'production_company', titles.production_company
              ) AS movie_data,
              user_feedback.review_created_at AS created_at,
              user_feedback.review_updated_at AS updated_at,
              user_feedback.rating AS user_rating
       FROM user_feedback
       JOIN titles USING (title_id)
       WHERE user_feedback.user_id = $1 AND user_feedback.review_text IS NOT NULL
       ORDER BY user_feedback.review_updated_at DESC, user_feedback.feedback_id DESC`,
      [req.user.user_id],
    );
    res.json({
      reviews: result.rows.map((review) => ({
        ...review,
        movie_data: review.movie_data || {
          id: Number(review.movie_id),
          title: "Movie details unavailable",
        },
        user_rating:
          review.user_rating == null ? null : Number(review.user_rating),
      })),
    });
  });

// Returns the 8 most recent community reviews for the home feed
exports.getRecentReviews = (req, res) =>
  handleDatabaseError(res, "Could not load recent reviews.", async () => {
    const result = await db.query(
      `SELECT user_feedback.feedback_id AS review_id,
              users.username,
              titles.tmdb_id AS movie_id, user_feedback.review_text,
              jsonb_build_object(
                'id', titles.tmdb_id,
                'title', titles.name,
                'media_type', titles.media_type,
                'overview', titles.overview,
                'release_date', titles.release_date,
                'poster_path', titles.poster_path,
                'production_company', titles.production_company
              ) AS movie_data,
              user_feedback.review_created_at AS created_at,
              user_feedback.rating AS user_rating
       FROM user_feedback
       JOIN users USING (user_id)
       JOIN titles USING (title_id)
       WHERE user_feedback.review_text IS NOT NULL
       ORDER BY user_feedback.review_created_at DESC, user_feedback.feedback_id DESC
       LIMIT 8`,
    );
    res.json({
      reviews: result.rows.map((review) => ({
        ...review,
        movie_data: review.movie_data || {
          id: Number(review.movie_id),
          title: "Movie details unavailable",
        },
        user_rating:
          review.user_rating == null ? null : Number(review.user_rating),
      })),
    });
  });

exports.getReview = (req, res) => {
  const movieId = getMovieId(req.params.movieId);
  if (!movieId)
    return res.status(400).json({ message: "A valid movie ID is required." });

  return handleDatabaseError(res, "Could not load review.", async () => {
    res.json({ review: await getReviewByMovie(req.user.user_id, movieId) });
  });
};

// Saves or updates a review within a transaction; enforces that a rating already exists
exports.saveReview = (req, res) => {
  const movieId = getMovieId(req.params.movieId);
  const reviewText = getReviewText(req.body?.review_text);
  const movieData = getReviewMovieData(req.body?.movie, movieId);
  if (!movieId)
    return res.status(400).json({ message: "A valid movie ID is required." });
  if (!reviewText) {
    return res.status(400).json({
      message: "Reviews must contain 1 to 5000 non-whitespace characters.",
    });
  }
  if (!movieData) {
    return res
      .status(400)
      .json({ message: "Valid movie details are required for a review." });
  }

  return handleDatabaseError(res, "Could not save review.", async () => {
    const client = await db.pool.connect();
    let transactionStarted = false;
    try {
      await client.query("BEGIN");
      transactionStarted = true;
      const titleId = await upsertTitle(movieData, client);
      // Lock the feedback row to prevent race conditions if the rating is cleared mid-submit
      const ratingResult = await client.query(
        `SELECT rating
         FROM user_feedback
         WHERE user_id = $1 AND title_id = $2
         FOR UPDATE`,
        [req.user.user_id, titleId],
      );
      if (ratingResult.rows[0]?.rating == null) {
        await client.query("ROLLBACK");
        transactionStarted = false;
        return res.status(400).json({
          message: "Rate this movie before submitting a review.",
        });
      }
      await client.query(
        `UPDATE user_feedback 
         SET review_text = $3,
             review_created_at = COALESCE(review_created_at, CURRENT_TIMESTAMP),
             review_updated_at = CURRENT_TIMESTAMP,
             updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $1 AND title_id = $2`,
        [req.user.user_id, titleId, reviewText],
      );
      await client.query("COMMIT");
      transactionStarted = false;
    } catch (error) {
      if (transactionStarted) await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    res.json({ review: await getReviewByMovie(req.user.user_id, movieId) });
  });
};

// Deletes the feedback row if unrated, or clears only the review columns if a rating remains
exports.deleteReview = (req, res) => {
  const movieId = getMovieId(req.params.movieId);
  if (!movieId)
    return res.status(400).json({ message: "A valid movie ID is required." });

  return handleDatabaseError(res, "Could not delete review.", async () => {
    await db.query(
      `DELETE FROM user_feedback
       USING titles
       WHERE user_feedback.title_id = titles.title_id
         AND user_feedback.user_id = $1
         AND titles.tmdb_id = $2
         AND user_feedback.rating IS NULL`,
      [req.user.user_id, movieId],
    );
    await db.query(
      `UPDATE user_feedback
       SET review_text = NULL,
           review_created_at = NULL,
           review_updated_at = NULL,
           updated_at = CURRENT_TIMESTAMP
       FROM titles
       WHERE user_feedback.title_id = titles.title_id
         AND user_feedback.user_id = $1
         AND titles.tmdb_id = $2
         AND user_feedback.rating IS NOT NULL`,
      [req.user.user_id, movieId],
    );
    res.status(204).end();
  });
};

exports.updatePassword = (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return res
      .status(400)
      .json({ message: "Current and new passwords are required." });
  }

  if (newPassword.length < 8) {
    return res
      .status(400)
      .json({ message: "New password must be at least 8 characters." });
  }

  return handleDatabaseError(res, "Could not update password.", async () => {
    const result = await db.query(
      "SELECT password FROM users WHERE user_id = $1",
      [req.user.user_id],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ message: "User not found." });
    }

    const isValid = await bcrypt.compare(
      currentPassword,
      result.rows[0].password,
    );
    if (!isValid) {
      return res.status(401).json({ message: "Incorrect current password." });
    }

    const hashedNewPassword = await bcrypt.hash(newPassword, 10);

    await db.query(
      "UPDATE users SET password = $1, updated_at = CURRENT_TIMESTAMP WHERE user_id = $2",
      [hashedNewPassword, req.user.user_id],
    );

    res.json({ message: "Password updated successfully." });
  });
};

// Loads case-insensitive public profile details and aggregate watch/rating stats
exports.getPublicProfile = async (req, res) => {
  const { username } = req.params;

  try {
    const userResult = await db.query(
      "SELECT user_id, username, created_at FROM users WHERE LOWER(username) = LOWER($1)",
      [username],
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ message: "User not found" });
    }

    const userId = userResult.rows[0].user_id;

    const statsResult = await db.query(
      `
      SELECT 
        (SELECT COUNT(*) FROM user_titles WHERE user_id = $1 AND watched = true) AS movies_watched,
        (SELECT COALESCE(SUM(runtime), 0) FROM user_titles JOIN titles USING (title_id) WHERE user_titles.user_id = $1 AND user_titles.watched = true) AS total_runtime_minutes,
        (SELECT ROUND(AVG(rating), 1) FROM user_feedback WHERE user_id = $1) AS average_rating
    `,
      [userId],
    );

    const stats = statsResult.rows[0];
    const totalHours = Math.floor(
      (parseInt(stats.total_runtime_minutes) || 0) / 60,
    );

    res.json({
      username: userResult.rows[0].username,
      created_at: userResult.rows[0].created_at,
      movies_watched: parseInt(stats.movies_watched) || 0,
      total_watch_time_hours: totalHours,
      average_rating: stats.average_rating || null,
    });
  } catch (error) {
    console.error("Error fetching public profile:", error);
    res.status(500).json({ message: "Internal server error" });
  }
};
