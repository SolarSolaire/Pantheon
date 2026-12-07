/**
 * Movie Grid Container Component
 */

import React from "react";
import MovieCard from "./MovieCard";
import styles from "../styles.jsx";

// Shared empty Set fallback to avoid allocating a new instance on every render
const EMPTY_REVIEWED_MOVIE_IDS = new Set();

/**
 * Renders a collection of MovieCards inside a configurable grid container,
 * mapping each movie to its user-specific watchlist, watched, rating, and review states.
 */
export default function MovieGrid({
  movies,
  userRatings = {},
  userTitles = [],
  titleActionErrors = {},
  ratingActionErrors = {},
  reviewedMovieIds = EMPTY_REVIEWED_MOVIE_IDS,
  onSelect,
  onToggleWatchlist,
  onToggleWatched,
  onSaveRating,
  onClearRating,
  onReviewSaved,
  onRemove,
  removedMovieIds = [],
  onUndoRemoval,
  gridStyle,
  gridRef,
}) {
  return (
    <div ref={gridRef} style={{ ...styles.shared.grid, ...gridStyle }}>
      {movies.map((movie, index) => {
        // Normalize IDs to strings to handle mixed numeric/string TMDB identifiers
        const userTitle = userTitles.find(
          (item) => String(item.id) === String(movie.id),
        );
        return (
          <MovieCard
            // Combine ID and index so duplicate TMDB IDs in upstream feeds never collide
            key={`${movie.id}-${index}`}
            movie={movie}
            userRating={userRatings[movie.id]}
            hasReview={reviewedMovieIds.has(String(movie.id))}
            isInWatchlist={Boolean(userTitle?.in_watchlist)}
            isWatched={Boolean(userTitle?.watched)}
            titleActionErrors={titleActionErrors[movie.id]}
            ratingActionError={ratingActionErrors[movie.id]}
            onSelect={onSelect}
            onToggleWatchlist={onToggleWatchlist}
            onToggleWatched={onToggleWatched}
            onSaveRating={onSaveRating}
            onClearRating={onClearRating}
            onReviewSaved={onReviewSaved}
            onRemove={onRemove}
            isRemoved={removedMovieIds.includes(String(movie.id))}
            onUndoRemoval={onUndoRemoval}
          />
        );
      })}
    </div>
  );
}
