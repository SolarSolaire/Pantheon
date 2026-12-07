/**
 * Frontend Movie & People API Client Functions
 */

import api from "./axios";

// Base helper for paginated movie list endpoints with AbortSignal cancellation support
async function fetchMovies(endpoint, signal, params) {
  const { data } = await api.get(`/movies/${endpoint}`, {
    params,
    signal,
  });
  return data.results || [];
}

// Fetches page 1 plus up to 4 deduplicated titles from page 2 (24 items total) to fill carousel rows
async function fetchMoviesWithFourMore(endpoint, signal) {
  const [movies, nextPage] = await Promise.all([
    fetchMovies(endpoint, signal, { page: 1 }),
    fetchMovies(endpoint, signal, { page: 2 }),
  ]);
  const movieIds = new Set(movies.map((movie) => movie.id));
  const additionalMovies = nextPage
    .filter((movie) => !movieIds.has(movie.id))
    .slice(0, 4);
  return [...movies, ...additionalMovies];
}

export async function fetchTrendingMovies(signal) {
  return fetchMoviesWithFourMore("trending", signal);
}

export async function fetchTrendingPeople(signal) {
  const { data } = await api.get("/people/trending", { signal });
  return data.results || [];
}

export async function fetchPersonDetails(personId, signal) {
  const { data } = await api.get(`/people/${personId}`, { signal });
  return data.person;
}

export async function fetchPopularMovies(signal) {
  return fetchMovies("popular", signal);
}

export async function fetchUpcomingMovies(signal) {
  return fetchMoviesWithFourMore("upcoming", signal);
}

export async function fetchNowPlayingMovies(signal) {
  return fetchMoviesWithFourMore("now-playing", signal);
}

export async function fetchMovieProductionCompany(movieId, signal) {
  const { data } = await api.get(
    `/movies/details/${movieId}/production-company`,
    { signal },
  );
  return data.productionCompany;
}

export async function fetchMovieDetails(movieId, signal) {
  const { data } = await api.get(`/movies/details/${movieId}`, { signal });
  return data.movie;
}

export async function searchMovies(query, signal) {
  return fetchMovies("search", signal, { query });
}
