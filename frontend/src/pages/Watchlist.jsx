/**
 * User Watchlist Page (Saved Titles Grid with Soft Removal & In-Place Undo)
 */

import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bookmark } from "lucide-react";
import { isAuthenticated } from "../utils/auth";
import { fetchUserProfile, logoutUser } from "../api/userData";
import useUserRatings from "../hooks/useUserRatings";
import useUserWatchlist from "../hooks/useUserWatchlist";
import MovieGrid from "../components/MovieGrid";
import Navbar from "../components/Navbar";

const watchlistStyles = {
  container: {
    maxWidth: "1400px",
    margin: "0 auto",
    padding: "40px clamp(20px, 5vw, 72px)",
  },
  title: {
    fontSize: "1.8rem",
    fontWeight: "800",
    margin: "0 0 24px 0",
    color: "#f5f3ef",
  },
  statusMessage: {
    textAlign: "center",
    padding: "18px",
    color: "#aaa7b2",
    backgroundColor: "#19181e",
    borderRadius: "10px",
    border: "1px solid #2b2931",
    marginBottom: "20px",
  },
  errorMessage: {
    color: "#ffb4b4",
    backgroundColor: "#2e1a1c",
    borderColor: "#6a3338",
  },
  emptyState: {
    textAlign: "center",
    padding: "64px 20px",
    backgroundColor: "#19181e",
    borderRadius: "12px",
    border: "1px solid #2b2931",
  },
  emptyTitle: {
    fontSize: "1.15rem",
    color: "#f5f3ef",
    margin: "16px 0 6px 0",
  },
  emptySubtitle: {
    fontSize: "0.9rem",
    color: "#aaa7b2",
    margin: "0 0 20px 0",
  },
  primaryButton: {
    backgroundColor: "#f4c96b",
    color: "#17140d",
    border: "none",
    padding: "10px 20px",
    borderRadius: "9px",
    fontSize: "0.9rem",
    cursor: "pointer",
    fontWeight: "800",
  },
};

/**
 * Renders the signed-in user's saved watchlist titles, preserving grid positions
 * when movies are removed so users can undo accidental removals in place.
 */
export default function Watchlist() {
  const navigate = useNavigate();
  // Read from localStorage instantly on the very first render
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const cachedUser = localStorage.getItem("pantheon_user");
      return cachedUser ? JSON.parse(cachedUser) : null;
    } catch (error) {
      return null;
    }
  });

  const [search, setSearch] = useState("");
  // Holds titles removed during the current session so their card slot remains visible with an Undo option
  const [removedMovies, setRemovedMovies] = useState({});
  // Locks initial display order so removed and restored cards stay in their original grid positions
  const [movieOrder, setMovieOrder] = useState([]);
  const {
    userRatings,
    ratingsError,
    ratingActionErrors,
    handleSaveRating,
    handleClearRating,
  } = useUserRatings();
  const {
    userTitles,
    reviewedMovieIds,
    markMovieReviewed,
    watchlistError: error,
    titleActionErrors,
    watchlistLoading,
    handleToggleWatchlist,
    handleToggleWatched,
  } = useUserWatchlist();

  const currentMovies = [
    ...userTitles.filter((movie) => movie.in_watchlist),
    ...Object.values(removedMovies),
  ];

  // Authentication and user loading effect
  useEffect(() => {
    const redirectIfSignedOut = () => {
      if (!isAuthenticated()) {
        navigate("/login", { replace: true });
        return false;
      }
      return true;
    };

    const loadUser = async () => {
      if (redirectIfSignedOut()) {
        try {
          const profile = await fetchUserProfile();
          setCurrentUser(profile);
          // Keep the cache fresh so the next refresh is instant
          localStorage.setItem("pantheon_user", JSON.stringify(profile));
        } catch (error) {
          console.error("Failed to load user profile:", error);
        }
      }
    };

    loadUser();

    window.addEventListener("storage", redirectIfSignedOut);
    window.addEventListener("focus", redirectIfSignedOut);
    return () => {
      window.removeEventListener("storage", redirectIfSignedOut);
      window.removeEventListener("focus", redirectIfSignedOut);
    };
  }, [navigate]);

  // Appends newly added watchlist IDs to the stable ordering list without reshuffling existing cards
  useEffect(() => {
    setMovieOrder((previous) => {
      const knownIds = new Set(previous);
      const next = [...previous];
      const moviesToOrder = [
        ...userTitles.filter((movie) => movie.in_watchlist),
        ...Object.values(removedMovies),
      ];
      moviesToOrder.forEach((movie) => {
        const id = String(movie.id);
        if (!knownIds.has(id)) {
          knownIds.add(id);
          next.push(id);
        }
      });
      return next.length === previous.length ? previous : next;
    });
  }, [userTitles, removedMovies]);

  const orderById = new Map(movieOrder.map((id, index) => [id, index]));
  const movies = [...currentMovies].sort(
    (first, second) =>
      (orderById.get(String(first.id)) ?? Number.MAX_SAFE_INTEGER) -
      (orderById.get(String(second.id)) ?? Number.MAX_SAFE_INTEGER),
  );

  // Removes a movie from the server watchlist and records it locally so an Undo overlay can be shown
  async function removeFromWatchlist(movie, options) {
    const updated = await handleToggleWatchlist(movie, options);
    if (updated) {
      setRemovedMovies((previous) => ({
        ...previous,
        [String(movie.id)]: movie,
      }));
    }
    return updated;
  }

  // Re-adds a soft-removed movie to the watchlist and clears its removed placeholder state
  async function undoRemoval(movie, options) {
    const updated = await handleToggleWatchlist(movie, options);
    if (updated) {
      setRemovedMovies((previous) => {
        const next = { ...previous };
        delete next[String(movie.id)];
        return next;
      });
    }
    return updated;
  }

  function handleSearchSubmit(event) {
    event.preventDefault();
    const query = search.trim();
    navigate(query ? `/search?query=${encodeURIComponent(query)}` : "/search");
  }

  async function handleAuthAction() {
    try {
      await logoutUser();
    } catch (error) {
      console.error("Could not revoke user session:", error);
    }
    navigate("/login", { replace: true });
  }

  return (
    <div>
      <Navbar
        // Pass the fetched user's name (or username) to the Navbar
        userName={currentUser?.name || currentUser?.username}
        searchProps={{
          value: search,
          onChange: setSearch,
          onSubmit: handleSearchSubmit,
        }}
        actions={[
          { label: "Home", onClick: () => navigate("/home") },
          { label: "Watchlist", onClick: () => navigate("/watchlist") },
          { label: "Watched", onClick: () => navigate("/watched") },
          { label: "Reviews", onClick: () => navigate("/reviews") },
          { label: "Account", onClick: () => navigate("/profile") },
          { label: "Logout", onClick: handleAuthAction },
        ]}
      />

      <main style={watchlistStyles.container}>
        <h1 style={watchlistStyles.title}>My Watchlist</h1>
        {error && (
          <div
            style={{
              ...watchlistStyles.statusMessage,
              ...watchlistStyles.errorMessage,
            }}
          >
            {error}
          </div>
        )}
        {ratingsError && (
          <div
            style={{
              ...watchlistStyles.statusMessage,
              ...watchlistStyles.errorMessage,
            }}
          >
            {ratingsError}
          </div>
        )}

        {!error && watchlistLoading && (
          <div style={watchlistStyles.statusMessage}>Loading watchlist...</div>
        )}

        {!error && !watchlistLoading && movies.length === 0 && (
          <div style={watchlistStyles.emptyState}>
            <Bookmark size={44} color="#f4c96b" />
            <h2 style={watchlistStyles.emptyTitle}>Your watchlist is empty</h2>
            <p style={watchlistStyles.emptySubtitle}>
              Add movies from Home or Search and they will appear here.
            </p>
            <button
              type="button"
              onClick={() => navigate("/home")}
              style={watchlistStyles.primaryButton}
            >
              Browse movies
            </button>
          </div>
        )}

        {!watchlistLoading && movies.length > 0 && (
          <MovieGrid
            movies={movies}
            userRatings={userRatings}
            userTitles={userTitles}
            titleActionErrors={titleActionErrors}
            ratingActionErrors={ratingActionErrors}
            reviewedMovieIds={reviewedMovieIds}
            onReviewSaved={markMovieReviewed}
            onToggleWatched={handleToggleWatched}
            onSaveRating={handleSaveRating}
            onClearRating={handleClearRating}
            onRemove={removeFromWatchlist}
            removedMovieIds={Object.keys(removedMovies)}
            onUndoRemoval={undoRemoval}
          />
        )}
      </main>
    </div>
  );
}
