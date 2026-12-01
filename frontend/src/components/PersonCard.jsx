import React, { useEffect, useState } from "react";
import { fetchPersonDetails } from "../api/tmdb";

export default function PersonCard({ person }) {
  const [requested, setRequested] = useState(false);
  const [details, setDetails] = useState({ status: "idle", biography: "" });

  useEffect(() => {
    if (!requested) return undefined;

    const controller = new AbortController();
    setDetails({ status: "loading", biography: "" });
    fetchPersonDetails(person.id, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setDetails({ status: "loaded", biography: result.biography || "" });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          console.error(`Could not load details for person ${person.id}:`, error);
          setDetails({ status: "error", biography: "" });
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
            event.currentTarget.hidden = true;
          }}
        />
      ) : null}
      <div className="person-card-placeholder">Photo unavailable</div>
      <div className="person-card-overlay">
        <div className="person-card-name">{person.name}</div>
        <div className="person-card-description">
          {details.status === "error"
            ? "Biography unavailable."
            : details.status !== "loaded"
              ? "Loading biography..."
              : details.biography || "No biography available."}
        </div>
        {knownFor && <div className="person-card-known-for">Known for: {knownFor}</div>}
      </div>
    </article>
  );
}
