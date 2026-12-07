/**
 * TMDB API Client, Caching & Filtering Service
 */

const axios = require("axios");

const TMDB_API_URL = "https://api.themoviedb.org/3";

// Custom error preserving intended HTTP status codes (e.g., 502 upstream, 503 missing key)
class TmdbServiceError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "TmdbServiceError";
    this.status = status;
  }
}

// Executes async tasks over an array using a fixed worker pool to cap outbound concurrency
async function mapWithConcurrency(values, concurrency, callback) {
  const results = new Array(values.length);
  let nextIndex = 0;
  const workerCount = Math.min(concurrency, values.length);

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (nextIndex < values.length) {
        const index = nextIndex;
        nextIndex += 1;
        results[index] = await callback(values[index]);
      }
    }),
  );

  return results;
}

class TMDBService {
  constructor() {
    this.searchDetailsCache = new Map();
    this.personDetailsCache = new Map();
  }

  getApiKey() {
    const apiKey = process.env.TMDB_API_KEY;
    if (!apiKey) {
      throw new TmdbServiceError("TMDB is not configured on the server.", 503);
    }
    return apiKey;
  }

  // Base GET wrapper attaching API key, language, and a 10s timeout
  async request(path, params = {}, language = "en-US") {
    try {
      const response = await axios.get(`${TMDB_API_URL}${path}`, {
        params: {
          ...params,
          language,
          api_key: this.getApiKey(),
        },
        headers: { Accept: "application/json" },
        timeout: 10000,
      });
      return response.data;
    } catch (error) {
      if (error instanceof TmdbServiceError) throw error;
      const status = error.response?.status;
      throw new TmdbServiceError(
        status
          ? `TMDB request failed: ${status}`
          : "TMDB is temporarily unavailable.",
        502,
      );
    }
  }

  // Searches movies and filters out shorts (< 40 min), posterless entries, and non-US theatrical releases
  async searchTitles(query, page = 1) {
    const searchResults = await this.request("/search/movie", {
      query,
      page,
      region: "US",
      include_adult: false,
    });
    const candidates = (searchResults.results || []).filter(
      (movie) =>
        typeof movie.poster_path === "string" && movie.poster_path.trim(),
    );
    const details = await mapWithConcurrency(candidates, 4, (movie) =>
      this.getSearchDetails(movie.id),
    );
    const results = candidates.filter((movie, index) => {
      const movieDetails = details[index];
      // TMDB release types 2 and 3 correspond to limited and wide theatrical releases
      const hasUSTheatricalRelease =
        movieDetails.release_dates?.results?.some(
          (country) =>
            country.iso_3166_1 === "US" &&
            country.release_dates?.some(
              (release) =>
                [2, 3].includes(release.type) && Boolean(release.release_date),
            ),
        ) || false;

      return (
        Number.isFinite(movieDetails.runtime) &&
        movieDetails.runtime >= 40 &&
        hasUSTheatricalRelease
      );
    });

    return { ...searchResults, results };
  }

  async getTitleDetails(tmdbId, params = {}) {
    return this.request(`/movie/${tmdbId}`, params);
  }

  async getMoviePageDetails(tmdbId) {
    return this.getTitleDetails(tmdbId, {
      append_to_response: "credits,videos",
    });
  }

  // LRU-bounded cache (max 500) storing in-flight promises to deduplicate concurrent detail lookups
  async getSearchDetails(tmdbId) {
    const cachedDetails = this.searchDetailsCache.get(tmdbId);
    if (cachedDetails) {
      this.searchDetailsCache.delete(tmdbId);
      this.searchDetailsCache.set(tmdbId, cachedDetails);
      return cachedDetails;
    }

    const detailsPromise = this.getTitleDetails(tmdbId, {
      append_to_response: "release_dates",
    });
    this.searchDetailsCache.set(tmdbId, detailsPromise);
    if (this.searchDetailsCache.size > 500) {
      this.searchDetailsCache.delete(
        this.searchDetailsCache.keys().next().value,
      );
    }

    try {
      return await detailsPromise;
    } catch (error) {
      if (this.searchDetailsCache.get(tmdbId) === detailsPromise) {
        this.searchDetailsCache.delete(tmdbId);
      }
      throw error;
    }
  }

  async getTrendingTitles(page = 1) {
    return this.request("/trending/movie/week", { page });
  }

  // Fetches 4 pages of trending people and ranks them by major English-language credits and bio completeness
  async getTrendingPeople(page = 1) {
    const trending = await this.request("/trending/person/week", { page });
    const extraPages = await Promise.all(
      [page + 1, page + 2, page + 3].map((nextPage) =>
        this.request("/trending/person/week", { page: nextPage }).catch(() => ({
          results: [],
        })),
      ),
    );
    const people = [trending, ...extraPages].flatMap(
      (data) => data.results || [],
    );
    const details = await mapWithConcurrency(people, 5, (person) =>
      this.getCachedPersonDetails(person.id).catch(() => null),
    );

    const usCredits = (person) =>
      (person.known_for || []).filter(
        (title) => title.original_language === "en",
      );
    const ranked = people
      .map((person, index) => ({ person, index, details: details[index] }))
      .filter(({ person }) =>
        usCredits(person).some((title) => title.vote_count >= 1000),
      )
      .map(({ person, index, details: info }) => {
        const hasBiography = Boolean(info?.biography?.trim());
        const credits = usCredits(person);
        const majorUSReleases = credits.filter(
          (title) => title.vote_count >= 5000,
        ).length;
        return {
          person: { ...person, known_for: credits },
          index,
          score: majorUSReleases * 5 + (hasBiography ? 2 : 0),
        };
      });
    ranked.sort((a, b) => b.score - a.score || a.index - b.index);

    return { ...trending, results: ranked.map(({ person }) => person) };
  }

  // 24-hour TTL cache (max 500 entries) for person detail requests; evicts failed promises
  async getCachedPersonDetails(personId) {
    const cached = this.personDetailsCache.get(personId);
    if (cached && cached.expiresAt > Date.now()) return cached.promise;

    const promise = this.getPersonDetails(personId);
    this.personDetailsCache.set(personId, {
      promise,
      expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    });
    if (this.personDetailsCache.size > 500) {
      this.personDetailsCache.delete(
        this.personDetailsCache.keys().next().value,
      );
    }
    promise.catch(() => {
      if (this.personDetailsCache.get(personId)?.promise === promise) {
        this.personDetailsCache.delete(personId);
      }
    });
    return promise;
  }

  async getPersonDetails(personId) {
    return this.request(`/person/${personId}`);
  }

  // Aggregates person bio, deduplicated credit counts by department, and most recent released film
  async getPersonProfile(personId) {
    const [person, credits] = await Promise.all([
      this.getPersonDetails(personId),
      this.request(`/person/${personId}/movie_credits`),
    ]);
    const allCredits = [
      ...(credits.cast || []),
      ...(credits.crew || []).filter((credit) => credit.job === "Director"),
    ];
    // Deduplicate movie IDs per department so multi-role credits aren't double-counted
    const countByDepartment = (credits, getDepartment) => {
      const idsByDepartment = {};
      credits.forEach((credit) => {
        const department = getDepartment(credit);
        (idsByDepartment[department] ||= new Set()).add(credit.id);
      });
      return idsByDepartment;
    };
    const idsByDepartment = countByDepartment(
      [
        ...(credits.cast || []).map((credit) => ({
          ...credit,
          department: "Acting",
        })),
        ...(credits.crew || []),
      ],
      (credit) => credit.department,
    );
    const creditCounts = Object.fromEntries(
      ["Acting", "Directing", "Writing", "Production"]
        .filter((department) => idsByDepartment[department]?.size)
        .map((department) => [department, idsByDepartment[department].size]),
    );
    const today = new Date().toISOString().slice(0, 10);
    const latestFilm = allCredits
      .filter(
        (credit) =>
          credit.release_date &&
          credit.release_date <= today &&
          credit.original_language === "en" &&
          credit.vote_count >= 10,
      )
      .sort((a, b) => b.release_date.localeCompare(a.release_date))[0];

    return {
      ...person,
      credit_counts: creditCounts,
      latest_film: latestFilm
        ? { title: latestFilm.title, year: latestFilm.release_date.slice(0, 4) }
        : null,
    };
  }

  async getPopularTitles(page = 1) {
    return this.request("/movie/popular", { page });
  }

  // Queries upcoming US English theatrical feature releases using Eastern Time for today's date
  async getUpcomingTitles(page = 1) {
    const dateParts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      })
        .formatToParts(new Date())
        .map(({ type, value }) => [type, value]),
    );
    const today = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
    return this.request("/discover/movie", {
      page,
      with_origin_country: "US",
      with_original_language: "en",
      region: "US",
      "primary_release_date.gte": today,
      with_release_type: "3|2",
      "with_runtime.gte": 40,
      sort_by: "popularity.desc",
      include_adult: false,
    });
  }

  async getNowPlayingTitles(page = 1) {
    return this.request("/movie/now_playing", { page });
  }

  async getProductionCompany(tmdbId) {
    const details = await this.getTitleDetails(tmdbId);
    return details.production_companies?.[0]?.name || null;
  }
}

module.exports = new TMDBService();
