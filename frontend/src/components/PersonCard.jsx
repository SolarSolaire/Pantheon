/**
 * Cast & Crew Person Card with Lazy-Loaded Biographical & Credit Details
 */

import React, { useEffect, useState } from "react";
import { fetchPersonDetails } from "../api/tmdb";

// Calculates current age or age at death from ISO YYYY-MM-DD strings
function getAge(birthday, deathday) {
  const birth = new Date(`${birthday}T00:00:00`);
  const end = deathday ? new Date(`${deathday}T00:00:00`) : new Date();
  if (Number.isNaN(birth.getTime()) || Number.isNaN(end.getTime())) return null;
  let age = end.getFullYear() - birth.getFullYear();
  const hadBirthday =
    end.getMonth() > birth.getMonth() ||
    (end.getMonth() === birth.getMonth() && end.getDate() >= birth.getDate());
  if (!hadBirthday) age -= 1;
  return age < 0 ? null : age;
}

const CREDIT_LABELS = {
  Acting: "Actor",
  Directing: "Director",
  Writing: "Writer",
  Production: "Producer",
};

// Formats birth date alongside current age or age at death
function getBornLabel(person) {
  const birth = new Date(`${person.birthday}T00:00:00`);
  if (!person.birthday || Number.isNaN(birth.getTime())) return "";

  const date = birth.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const age = getAge(person.birthday, person.deathday);
  const ageLabel =
    age === null ? "" : person.deathday ? ` (died at ${age})` : ` (age ${age})`;
  return `Born: ${date}${ageLabel}`;
}

// Formats department credit counts sorted from highest to lowest
function getCreditsLabel(creditCounts = {}) {
  const parts = Object.entries(creditCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([department, count]) => `${count} ${CREDIT_LABELS[department]}`);
  return parts.length ? `Credits: ${parts.join(", ")}` : "";
}

/**
 * Displays a person's portrait and known-for titles, lazy-fetching full
 * biographical and credit summary facts on first hover or keyboard focus.
 */
export default function PersonCard({ person }) {
  const [requested, setRequested] = useState(false);
  const [details, setDetails] = useState({ status: "idle", facts: [] });

  // Fetches biographical details once triggered by hover/focus, aborting on unmount
  useEffect(() => {
    if (!requested) return undefined;

    const controller = new AbortController();
    setDetails({ status: "loading", facts: [] });
    fetchPersonDetails(person.id, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const facts = [
          getBornLabel(result),
          result.place_of_birth || "",
          getCreditsLabel(result.credit_counts),
          result.latest_film
            ? `Latest film: ${result.latest_film.title} (${result.latest_film.year})`
            : "",
        ].filter(Boolean);
        setDetails({ status: "loaded", facts });
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.error(
            `Could not load details for person ${person.id}:`,
            error,
          );
          setDetails({ status: "error", facts: [] });
        }
      });
    return () => controller.abort();
  }, [requested, person.id]);

  const knownFor = (person.known_for || [])
    .map((title) => title.title || title.name)
    .filter(Boolean)
    .join(", ");

  return (
    <article
      className="person-card"
      tabIndex={0}
      onMouseEnter={() => setRequested(true)}
      onFocus={() => setRequested(true)}
      aria-label={person.name}
    >
      {person.profile_path ? (
        <img
          src={`https://image.tmdb.org/t/p/w500${person.profile_path}`}
          alt=""
          loading="lazy"
          onError={(event) => {
            // Hides broken image so the underlying placeholder element shows through
            event.currentTarget.hidden = true;
          }}
        />
      ) : null}
      <div className="person-card-placeholder">Photo unavailable</div>
      <div className="person-card-overlay">
        <div className="person-card-name">{person.name}</div>
        <ul className="person-card-facts">
          {details.status === "error" && <li>Details unavailable.</li>}
          {details.status === "loading" && <li>Loading...</li>}
          {details.facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
          {knownFor && (
            <li>
              <span className="person-card-known-for">
                Known for: {knownFor}
              </span>
            </li>
          )}
        </ul>
      </div>
    </article>
  );
}
