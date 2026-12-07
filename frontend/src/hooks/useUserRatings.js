/**
 * React Hook for Optimistic Movie Rating State, Request Serialization & Rollback
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearUserRating,
  ensureLegacyUserDataMigrated,
  fetchUserRatings,
  saveUserRating,
} from "../api/userData";

/**
 * Manages user movie ratings with optimistic UI updates, per-movie sequential request
 * chaining, version-based conflict resolution, and rollback on API failure.
 */
export default function useUserRatings() {
  const [userRatings, setUserRatings] = useState({});
  const [ratingsError, setRatingsError] = useState("");
  const [ratingActionErrors, setRatingActionErrors] = useState({});
  // Tracks the last server-confirmed ratings for rollback if a subsequent mutation fails
  const confirmedRatings = useRef({});
  // Chains outbound save/clear promises per movieId to prevent out-of-order writes
  const ratingRequests = useRef(new Map());
  // Monotonic per-movie version counter used to ignore stale responses and preserve in-flight edits
  const ratingVersions = useRef(new Map());

  // Runs any pending legacy localStorage migration before loading initial server ratings
  useEffect(() => {
    const controller = new AbortController();
    try {
      ensureLegacyUserDataMigrated()
        .then(() => fetchUserRatings(controller.signal))
        .then((ratings) => {
          if (!controller.signal.aborted) {
            // Avoid overwriting ratings the user already modified locally while the initial fetch was in flight
            const unchangedRatings = { ...ratings };
            for (const movieId of ratingVersions.current.keys()) {
              delete unchangedRatings[movieId];
            }
            confirmedRatings.current = {
              ...confirmedRatings.current,
              ...unchangedRatings,
            };
            setUserRatings((current) => {
              const next = { ...ratings };
              for (const movieId of ratingVersions.current.keys()) {
                if (Object.prototype.hasOwnProperty.call(current, movieId))
                  next[movieId] = current[movieId];
                else delete next[movieId];
              }
              return next;
            });
          }
        })
        .catch((error) => {
          if (!controller.signal.aborted) {
            setRatingsError(error.message || "Could not load your ratings.");
          }
        });
    } catch (error) {
      setRatingsError(error.message || "Could not load your ratings.");
    }
    return () => controller.abort();
  }, []);

  // Optimistically updates a movie's rating (or clears it when rating === null) and queues the API call
  const updateRating = useCallback(async (movie, rating, options = {}) => {
    const movieId = String(movie.id);
    const version = (ratingVersions.current.get(movieId) || 0) + 1;
    ratingVersions.current.set(movieId, version);
    setRatingActionErrors((previous) => {
      const next = { ...previous };
      delete next[movieId];
      return next;
    });
    setUserRatings((previous) => {
      const next = { ...previous };
      if (rating === null) delete next[movieId];
      else next[movieId] = rating;
      return next;
    });
    setRatingsError("");

    // Append to the per-movie promise queue so rapid changes settle sequentially
    const previousRequest =
      ratingRequests.current.get(movieId) || Promise.resolve();
    const request = previousRequest.then(() =>
      rating === null
        ? clearUserRating(movie.id)
        : saveUserRating(movie.id, rating, movie),
    );
    const settled = request.then(
      () => undefined,
      () => undefined,
    );
    ratingRequests.current.set(movieId, settled);
    try {
      await request;
      if (rating === null) delete confirmedRatings.current[movieId];
      else confirmedRatings.current[movieId] = rating;
      if (ratingVersions.current.get(movieId) === version) setRatingsError("");
      return true;
    } catch (error) {
      // Revert to the last confirmed server value only if no newer edit superseded this request
      if (ratingVersions.current.get(movieId) === version) {
        setUserRatings((previous) => {
          const next = { ...previous };
          if (
            Object.prototype.hasOwnProperty.call(
              confirmedRatings.current,
              movieId,
            )
          ) {
            next[movieId] = confirmedRatings.current[movieId];
          } else {
            delete next[movieId];
          }
          return next;
        });
      }
      const message =
        error.response?.data?.message ||
        error.message ||
        (rating === null
          ? "Could not clear your rating."
          : "Could not save your rating.");
      if (options.inline) {
        if (ratingVersions.current.get(movieId) === version) {
          setRatingActionErrors((previous) => ({
            ...previous,
            [movieId]: `Rating: ${message}`,
          }));
        }
      } else {
        setRatingsError(message);
      }
      return false;
    } finally {
      if (ratingRequests.current.get(movieId) === settled) {
        ratingRequests.current.delete(movieId);
      }
    }
  }, []);

  const handleSaveRating = useCallback(
    (movie, rating, options) => updateRating(movie, rating, options),
    [updateRating],
  );
  const handleClearRating = useCallback(
    (movie, options) => updateRating(movie, null, options),
    [updateRating],
  );
  return {
    userRatings,
    ratingsError,
    ratingActionErrors,
    handleSaveRating,
    handleClearRating,
  };
}
