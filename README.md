# Pantheon

Movie Rating and Tracking Web Application

Pantheon is a full-stack web application for discovering movies, maintaining a personal watchlist and viewing log, rating titles on a 10-point scale, and writing community reviews.

---

## Features

* **Movie Discovery & Search:** Browse Trending, Upcoming, and Now Playing carousels alongside Trending People, or search the catalog with live autocomplete suggestions, genre filters, and sorting options.
* **Watchlist & Viewing Log:** Track movies across dedicated Watchlist and Watched views with optimistic UI updates and in-place undo support.
* **Ratings & Reviews:** Rate films out of 10 stars, write or edit long-form reviews, and browse recent community reviews across movie detail pages and the home feed.
* **Cast, Crew & Movie Details:** Inspect runtimes, global TMDB scores, release dates, production companies, genres, and collapsible cast and crew credits.
* **User Profiles & Statistics:** View personal and public member profiles with aggregate metrics for movies watched, titles rated, average rating, reviews written, watchlist size, and total watch time.

---

## Tech Stack

* **Frontend:** React (Vite), React Router, Axios, Lucide React
* **Backend:** Node.js, Express, JWT Authentication
* **Database:** PostgreSQL
* **External API:** The Movie Database (TMDB)

---

## Project Structure

```text
pantheon/
├── frontend/
│   ├── src/
│   │   ├── api/          # Axios client, TMDB proxy requests, and user data endpoints
│   │   ├── components/   # Reusable UI components (Navbar, MovieCarousel, MovieGrid, ReviewComposerDialog, etc.)
│   │   ├── hooks/        # Optimistic state management hooks (useUserRatings, useUserWatchlist)
│   │   ├── pages/        # Route-level views (Home, Search, MovieDetails, Watchlist, Watched, Reviews, Profile, PublicProfile, Login, NewAccount)
│   │   ├── utils/        # Authentication session helpers
│   │   ├── App.jsx       # Route definitions and ProtectedRoute guards
│   │   ├── main.jsx      # React DOM entry point and GlobalStyles mount
│   │   └── styles.jsx    # Shared dark-mode theme tokens and global CSS rules
│   └── package.json
└── backend/              # Express REST API, auth controllers, and PostgreSQL queries