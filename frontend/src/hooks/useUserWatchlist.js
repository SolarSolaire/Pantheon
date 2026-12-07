/**
 * React Hook for User Watchlist, Watched Status & Reviewed Title State
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchMovieDetails } from "../api/tmdb";
import {
  addMovieToUserWatchlist,
  ensureLegacyUserDataMigrated,
  fetchUserReviews,
  fetchUserTitles,
  removeMovieFromUserWatchlist,
  setUserTitleWatched,
} from "../api/userData";

// Upserts a title's watchlist/watched flags, removing untracked entries and sorting chronologically by added_at
function mergeUserTitleStatus(userTitles, movie, status) {
  const titleId = String(status.id ?? movie.id);
  const existingIndex = userTitles.findIndex(
    (item) => String(item.id) === titleId,
  );
  const existingTitle = userTitles[existingIndex];
  if (!status.in_watchlist && !status.watched) {
    return userTitles.filter((item) => String(item.id) !== titleId);
  }

  const updatedTitle = {
    ...(existingTitle || movie),
    id: status.id ?? movie.id,
    media_type: existingTitle?.media_type || movie.media_type || "movie",
    in_watchlist: status.in_watchlist,
    watched: status.watched,
    watched_at: status.watched_at ?? null,
    added_at: status.added_at ?? existingTitle?.added_at ?? null,
  };
  const nextTitles = [...userTitles];
  if (existingIndex === -1) {
    nextTitles.push(updatedTitle);
  } else {
    nextTitles[existingIndex] = updatedTitle;
  }
  return nextTitles.sort((left, right) => {
    const addedAtDifference =
      (Date.parse(left.added_at || "") || 0) -
      (Date.parse(right.added_at || "") || 0);
    return addedAtDifference || Number(left.id) - Number(right.id);
  });
}

// Updates a single tracking dimension ("watchlist" or "watched") while preserving the other field's state
function mergeTitleField(userTitles, movie, status, field) {
  const current = userTitles.find(
    (item) => String(item.id) === String(movie.id),
  );
  return mergeUserTitleStatus(userTitles, movie, {
    id: movie.id,
    in_watchlist:
      field === "watchlist"
        ? status.in_watchlist
        : Boolean(current?.in_watchlist),
    watched: field === "watched" ? status.watched : Boolean(current?.watched),
    watched_at: field === "watched" ? status.watched_at : current?.watched_at,
    added_at:
      field === "watchlist"
        ? status.added_at
        : current?.in_watchlist
          ? current.added_at
          : (status.added_at ?? current?.added_at),
  });
}

/**
 * Manages user watchlist, watched history, and reviewed movie IDs with
 * optimistic UI updates, per-title request serialization, and rollback on failure.
 */
export default function useUserWatchlist() {
  const [userTitles, setUserTitles] = useState([]);
  const [reviewedMovieIds, setReviewedMovieIds] = useState(() => new Set());
  const [watchlistError, setWatchlistError] = useState("");
  const [titleActionErrors, setTitleActionErrors] = useState({});
  const [watchlistLoading, setWatchlistLoading] = useState(true);
  // Guards against duplicate concurrent toggles on the same movie ID
  const pendingWatchlistIds = useRef(new Set());
  const pendingWatchedIds = useRef(new Set());
  // Chains watchlist and watched mutations sequentially per movie to prevent race conditions
  const titleRequests = useRef(new Map());

  const setTitleActionError = useCallback((movieId, action, message) => {
    setTitleActionErrors((previous) => {
      const errors = { ...previous[movieId] };
      if (message) errors[action] = message;
      else delete errors[action];
      const next = { ...previous };
      if (Object.keys(errors).length) next[movieId] = errors;
      else delete next[movieId];
      return next;
    });
  }, []);

  // Appends an async operation to a per-movie promise chain and cleans up when settled
  const queueTitleRequest = useCallback(async (movieId, request) => {
    const previous = titleRequests.current.get(movieId) || Promise.resolve();
    const result = previous.then(request);
    const settled = result.then(
      () => undefined,
      () => undefined,
    );
    titleRequests.current.set(movieId, settled);
    try {
      return await result;
    } finally {
      if (titleRequests.current.get(movieId) === settled) {
        titleRequests.current.delete(movieId);
      }
    }
  }, []);

  // Runs legacy localStorage migration, then loads user titles and reviewed movie IDs in parallel
  useEffect(() => {
    const controller = new AbortController();
    const migration = ensureLegacyUserDataMigrated();
    migration
      .then(() => fetchUserTitles(controller.signal))
      .then(setUserTitles)
      .catch((error) => {
        if (!controller.signal.aborted) {
          setWatchlistError(error.message || "Could not load your watchlist.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setWatchlistLoading(false);
      });
    migration
      .then(() => fetchUserReviews(controller.signal))
      .then((reviews) => {
        if (!controller.signal.aborted) {
          setReviewedMovieIds(
            new Set(reviews.map((review) => String(review.movie_id))),
          );
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.error("Could not load reviewed movie statuses:", error);
        }
      });

    return () => controller.abort();
  }, []);

  // Optimistically toggles watchlist membership, validates server response, and rolls back on error
  const handleToggleWatchlist = useCallback(
    async (movie, options = {}) => {
      const movieId = String(movie.id);
      if (pendingWatchlistIds.current.has(movieId)) return false;
      pendingWatchlistIds.current.add(movieId);
      setTitleActionError(movieId, "watchlist", "");

      const previousTitle = userTitles.find(
        (item) => String(item.id) === movieId,
      );
      const shouldAddToWatchlist = !previousTitle?.in_watchlist;
      const optimisticStatus = {
        id: movie.id,
        in_watchlist: shouldAddToWatchlist,
        watched: Boolean(previousTitle?.watched),
        watched_at: previousTitle?.watched_at ?? null,
        added_at: shouldAddToWatchlist
          ? new Date().toISOString()
          : (previousTitle?.added_at ?? null),
      };

      setUserTitles((currentTitles) =>
        mergeTitleField(currentTitles, movie, optimisticStatus, "watchlist"),
      );
      setWatchlistError("");

      try {
        const updatedStatus = await queueTitleRequest(movieId, () =>
          shouldAddToWatchlist
            ? addMovieToUserWatchlist(movie)
            : removeMovieFromUserWatchlist(movie.id),
        );
        if (
          updatedStatus?.id == null ||
          String(updatedStatus.id) !== movieId ||
          typeof updatedStatus.in_watchlist !== "boolean" ||
          typeof updatedStatus.watched !== "boolean" ||
          updatedStatus.in_watchlist !== shouldAddToWatchlist
        ) {
          throw new Error("The server returned an invalid watchlist status.");
        }

        setUserTitles((currentTitles) =>
          mergeTitleField(currentTitles, movie, updatedStatus, "watchlist"),
        );
        return true;
      } catch (error) {
        setUserTitles((currentTitles) =>
          mergeTitleField(
            currentTitles,
            previousTitle || movie,
            {
              in_watchlist: Boolean(previousTitle?.in_watchlist),
              added_at: previousTitle?.added_at ?? null,
            },
            "watchlist",
          ),
        );
        const message = error.response?.data?.message || error.message;
        if (options.inline) {
          setTitleActionError(
            movieId,
            "watchlist",
            `Watchlist: ${message || "Could not update."}`,
          );
        } else {
          setWatchlistError(message || "Could not update your watchlist.");
        }
        return false;
      } finally {
        pendingWatchlistIds.current.delete(movieId);
      }
    },
    [userTitles, queueTitleRequest, setTitleActionError],
  );

  // Optimistically toggles watched status, backfilling missing runtime from TMDB so watch-time stats stay accurate
  const handleToggleWatched = useCallback(
    async (movie, options = {}) => {
      const movieId = String(movie.id);
      if (pendingWatchedIds.current.has(movieId)) return false;
      pendingWatchedIds.current.add(movieId);
      setTitleActionError(movieId, "watched", "");
      const previousTitle = userTitles.find(
        (item) => String(item.id) === movieId,
      );
      const shouldMarkWatched = !previousTitle?.watched;
      const optimisticStatus = {
        watched: shouldMarkWatched,
        watched_at: shouldMarkWatched ? new Date().toISOString() : null,
        added_at: previousTitle?.added_at ?? new Date().toISOString(),
      };
      setUserTitles((currentTitles) =>
        mergeTitleField(currentTitles, movie, optimisticStatus, "watched"),
      );
      setWatchlistError("");

      try {
        const updatedStatus = await queueTitleRequest(movieId, async () => {
          const moviePayload = { ...movie };
          // List endpoints omit runtime; fetch full details when marking watched so profile totals include it
          if (
            shouldMarkWatched &&
            (typeof moviePayload.runtime !== "number" ||
              moviePayload.runtime === 0)
          ) {
            try {
              const fullDetails = await fetchMovieDetails(movie.id);
              moviePayload.runtime = fullDetails.runtime || 0;
            } catch (error) {
              console.error(
                "Could not fetch missing runtime for stats:",
                error,
              );
              moviePayload.runtime = 0;
            }
          }
          return setUserTitleWatched(moviePayload, shouldMarkWatched);
        });
        if (
          updatedStatus?.id == null ||
          String(updatedStatus.id) !== movieId ||
          typeof updatedStatus.in_watchlist !== "boolean" ||
          typeof updatedStatus.watched !== "boolean" ||
          updatedStatus.watched !== shouldMarkWatched
        ) {
          throw new Error("The server returned an invalid watched status.");
        }

        setUserTitles((currentTitles) =>
          mergeTitleField(currentTitles, movie, updatedStatus, "watched"),
        );
        setWatchlistError("");
        return true;
      } catch (error) {
        setUserTitles((currentTitles) =>
          mergeTitleField(
            currentTitles,
            previousTitle || movie,
            {
              watched: Boolean(previousTitle?.watched),
              watched_at: previousTitle?.watched_at ?? null,
              added_at: previousTitle?.added_at ?? null,
            },
            "watched",
          ),
        );
        const message = error.response?.data?.message || error.message;
        if (options.inline) {
          setTitleActionError(
            movieId,
            "watched",
            `Watched: ${message || "Could not update."}`,
          );
        } else {
          setWatchlistError(message || "Could not update watched status.");
        }
        return false;
      } finally {
        pendingWatchedIds.current.delete(movieId);
      }
    },
    [userTitles, queueTitleRequest, setTitleActionError],
  );

  const markMovieReviewed = useCallback((movieId) => {
    setReviewedMovieIds((previous) => {
      const updated = new Set(previous);
      updated.add(String(movieId));
      return updated;
    });
  }, []);
  const unmarkMovieReviewed = useCallback((movieId) => {
    setReviewedMovieIds((previous) => {
      const updated = new Set(previous);
      updated.delete(String(movieId));
      return updated;
    });
  }, []);

  return {
    userTitles,
    reviewedMovieIds,
    markMovieReviewed,
    unmarkMovieReviewed,
    watchlistError,
    titleActionErrors,
    watchlistLoading,
    handleToggleWatchlist,
    handleToggleWatched,
  };
}
