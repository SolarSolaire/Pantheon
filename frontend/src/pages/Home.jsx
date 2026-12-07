/**
 * Authenticated Home Discovery Page (Trending, Upcoming, Now Playing, People & Recent Reviews)
 */

import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { isAuthenticated } from "../utils/auth";
import {
  fetchRecentReviews,
  fetchUserProfile,
  logoutUser,
} from "../api/userData";
import useUserRatings from "../hooks/useUserRatings";
import useUserWatchlist from "../hooks/useUserWatchlist";
import MovieCarousel from "../components/MovieCarousel";
import PersonCard from "../components/PersonCard";
import Navbar from "../components/Navbar";
import RecentReviews from "../components/RecentReviews";
import {
  fetchNowPlayingMovies,
  fetchTrendingMovies,
  fetchTrendingPeople,
  fetchUpcomingMovies,
  searchMovies,
} from "../api/tmdb";
import styles from "../styles.jsx";
import "./Home.css";

// Configuration driving the main movie discovery carousels
const HOME_SECTIONS = [
  { key: "trending", title: "Trending", fetchMovies: fetchTrendingMovies },
  { key: "upcoming", title: "Upcoming", fetchMovies: fetchUpcomingMovies },
  {
    key: "nowPlaying",
    title: "Now Playing",
    fetchMovies: fetchNowPlayingMovies,
  },
];

// Normalizes Axios/backend TMDB proxy errors into user-friendly alert messages
function getTmdbErrorMessage(error, fallback) {
  if (error.response?.data?.message) return error.response.data.message;
  if (error.response?.status)
    return `TMDB request failed: ${error.response.status}`;
  return error.message || fallback;
}

/**
 * Main landing page for signed-in users, rendering live search autocomplete,
 * discovery movie and people carousels, user tracking actions, and recent reviews.
 */
export default function Home() {
  const navigate = useNavigate();
  // Hydrate initial user state from localStorage so the navbar renders immediately
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const cachedUser = localStorage.getItem("pantheon_user");
      return cachedUser ? JSON.parse(cachedUser) : null;
    } catch (error) {
      return null;
    }
  });

  const [movieSections, setMovieSections] = useState(() =>
    Object.fromEntries(
      HOME_SECTIONS.map(({ key }) => [
        key,
        { movies: [], loading: true, error: "" },
      ]),
    ),
  );
  const [peopleSection, setPeopleSection] = useState({
    people: [],
    loading: true,
    error: "",
  });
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
    watchlistError,
    titleActionErrors,
    handleToggleWatchlist,
    handleToggleWatched,
  } = useUserWatchlist();
  const [search, setSearch] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionsError, setSuggestionsError] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [recentReviews, setRecentReviews] = useState([]);
  const [recentReviewsLoading, setRecentReviewsLoading] = useState(true);
  const [recentReviewsError, setRecentReviewsError] = useState("");
  const [recentReviewsHidden, setRecentReviewsHidden] = useState(true);

  // Verifies auth session on mount, tab focus, and cross-tab storage changes, refreshing profile data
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

  // Revokes server session and clears local auth storage before redirecting to login
  async function handleAuthAction() {
    try {
      await logoutUser();
      localStorage.removeItem("pantheon_user");
      localStorage.removeItem("pantheon_token");
    } catch (error) {
      console.error("Could not revoke user session:", error);
    }
    navigate("/login", { replace: true });
  }

  // Fetches trending people and all movie discovery sections independently in parallel
  useEffect(() => {
    const controller = new AbortController();

    fetchTrendingPeople(controller.signal)
      .then((people) => {
        if (!controller.signal.aborted) {
          setPeopleSection({ people, loading: false, error: "" });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setPeopleSection({
            people: [],
            loading: false,
            error: getTmdbErrorMessage(
              error,
              "Failed to load trending people.",
            ),
          });
        }
      });

    HOME_SECTIONS.forEach(async ({ key, fetchMovies }) => {
      try {
        const movies = await fetchMovies(controller.signal);
        if (!controller.signal.aborted) {
          setMovieSections((previous) => ({
            ...previous,
            [key]: { movies, loading: false, error: "" },
          }));
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setMovieSections((previous) => ({
            ...previous,
            [key]: {
              movies: [],
              loading: false,
              error: getTmdbErrorMessage(err, "Failed to load movies."),
            },
          }));
        }
      }
    });
    return () => controller.abort();
  }, []);

  // Loads the community recent-reviews feed for the right-hand sidebar
  useEffect(() => {
    const controller = new AbortController();
    fetchRecentReviews(controller.signal)
      .then(setRecentReviews)
      .catch((error) => {
        if (!controller.signal.aborted) {
          setRecentReviewsError(
            error.response?.data?.message ||
              error.message ||
              "Could not load recent reviews.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setRecentReviewsLoading(false);
      });
    return () => controller.abort();
  }, []);

  // Debounces navbar search queries by 250ms and aborts stale in-flight requests
  useEffect(() => {
    const query = search.trim();
    if (!query) {
      setSuggestions([]);
      setSuggestionsLoading(false);
      setSuggestionsError("");
      return undefined;
    }
    const controller = new AbortController();
    setSuggestions([]);
    setSuggestionsLoading(true);
    setSuggestionsError("");
    const timeout = setTimeout(async () => {
      try {
        const results = await searchMovies(query, controller.signal);
        setSuggestions(results.slice(0, 6));
      } catch (err) {
        if (!controller.signal.aborted) {
          setSuggestions([]);
          setSuggestionsError(
            getTmdbErrorMessage(err, "Could not load suggestions."),
          );
        }
      } finally {
        if (!controller.signal.aborted) setSuggestionsLoading(false);
      }
    }, 250);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [search]);

  function navigateToSearch(query) {
    const normalizedQuery = query.trim();
    navigate(
      normalizedQuery
        ? `/search?query=${encodeURIComponent(normalizedQuery)}`
        : "/search",
    );
  }

  function handleSearchSubmit(event) {
    event.preventDefault();
    navigateToSearch(search);
  }

  function handleSuggestionSelect(movie) {
    setDropdownOpen(false);
    navigate(`/movies/${movie.id}`);
  }

  const recentReviewsCollapsed = recentReviewsHidden;

  return (
    <div>
      <Navbar
        userName={currentUser?.name || currentUser?.username}
        searchProps={{
          value: search,
          onChange: (value) => {
            setSearch(value);
            setDropdownOpen(Boolean(value));
          },
          onSubmit: handleSearchSubmit,
          dropdownOpen,
          suggestions,
          suggestionsLoading,
          suggestionsError,
          onSuggestionSelect: handleSuggestionSelect,
          onFocus: () => setDropdownOpen(true),
          onKeyDown: (event) => {
            if (event.key === "Escape") setDropdownOpen(false);
          },
          onClear: () => setDropdownOpen(false),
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

      <main
        style={{
          ...styles.shared.container,
          maxWidth: "none",
          margin: 0,
          paddingRight: 0,
        }}
      >
        {watchlistError && (
          <div
            style={{
              ...styles.home.statusMessage,
              ...styles.home.errorMessage,
            }}
          >
            {watchlistError}
          </div>
        )}
        {ratingsError && (
          <div
            style={{
              ...styles.home.statusMessage,
              ...styles.home.errorMessage,
            }}
          >
            {ratingsError}
          </div>
        )}

        <div
          className={`home-content-layout${
            recentReviewsCollapsed ? " is-review-panel-collapsed" : ""
          }`}
        >
          <div className="home-movie-sections">
            {HOME_SECTIONS.map(({ key, title }) => {
              const section = movieSections[key];
              return (
                <section key={key} style={styles.home.movieSection}>
                  <h2 style={styles.home.sectionTitle}>{title}</h2>
                  {section.loading && (
                    <div style={styles.home.statusMessage}>
                      Loading {title.toLowerCase()} movies...
                    </div>
                  )}
                  {!section.loading && section.error && (
                    <div
                      style={{
                        ...styles.home.statusMessage,
                        ...styles.home.errorMessage,
                      }}
                    >
                      {section.error}
                    </div>
                  )}
                  {!section.loading &&
                    !section.error &&
                    section.movies.length > 0 && (
                      <MovieCarousel
                        label={title}
                        movies={section.movies}
                        reviewPanelOpen={!recentReviewsHidden}
                        userRatings={userRatings}
                        userTitles={userTitles}
                        titleActionErrors={titleActionErrors}
                        ratingActionErrors={ratingActionErrors}
                        reviewedMovieIds={reviewedMovieIds}
                        onReviewSaved={markMovieReviewed}
                        onToggleWatchlist={handleToggleWatchlist}
                        onToggleWatched={handleToggleWatched}
                        onSaveRating={handleSaveRating}
                        onClearRating={handleClearRating}
                      />
                    )}
                  {!section.loading &&
                    !section.error &&
                    section.movies.length === 0 && (
                      <div style={styles.home.statusMessage}>
                        No movies available.
                      </div>
                    )}
                </section>
              );
            })}
            <section style={styles.home.movieSection}>
              <h2 style={styles.home.sectionTitle}>Trending People</h2>
              {peopleSection.loading && (
                <div style={styles.home.statusMessage}>
                  Loading trending people...
                </div>
              )}
              {!peopleSection.loading && peopleSection.error && (
                <div
                  style={{
                    ...styles.home.statusMessage,
                    ...styles.home.errorMessage,
                  }}
                >
                  {peopleSection.error}
                </div>
              )}
              {!peopleSection.loading &&
                !peopleSection.error &&
                (peopleSection.people.length > 0 ? (
                  <MovieCarousel
                    label="Trending people"
                    reviewPanelOpen={!recentReviewsHidden}
                  >
                    {peopleSection.people.map((person, index) => (
                      <PersonCard
                        key={`${person.id}-${index}`}
                        person={person}
                      />
                    ))}
                  </MovieCarousel>
                ) : (
                  <div style={styles.home.statusMessage}>
                    No trending people available.
                  </div>
                ))}
            </section>
          </div>
          <RecentReviews
            reviews={recentReviews}
            loading={recentReviewsLoading}
            error={recentReviewsError}
            collapsed={recentReviewsCollapsed}
            onToggle={() => setRecentReviewsHidden(!recentReviewsCollapsed)}
          />
        </div>
      </main>
    </div>
  );
}
