/**
 * People Routes Integration Tests (Trending, Details & Error Handling)
 */

const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const tmdbService = require("../src/services/tmdbService");
const peopleRoutes = require("../src/routes/peopleRoutes");

test("people routes return trending results, details, and explicit errors", async (t) => {
  const originalRequest = tmdbService.request;
  const calls = [];
  // Stub tmdbService.request to record outbound calls and simulate success/502 responses
  tmdbService.request = async (path, params) => {
    calls.push({ path, params });
    if (path === "/person/42") return { id: 42, biography: "An actor." };
    if (path === "/person/99") {
      const error = new Error("TMDB is temporarily unavailable.");
      error.status = 502;
      throw error;
    }
    return { results: [{ id: 42, name: "Example" }] };
  };
  // Spin up an ephemeral Express server on an OS-assigned port
  const app = express();
  app.use("/api/people", peopleRoutes);
  const server = await new Promise((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  // Restore original service method and close server regardless of test outcome
  t.after(() => {
    tmdbService.request = originalRequest;
    server.close();
  });
  const base = `http://127.0.0.1:${server.address().port}/api/people`;

  // Verify trending endpoint delegates to TMDB with page 1
  const trending = await fetch(`${base}/trending`);
  assert.deepEqual(await trending.json(), {
    results: [{ id: 42, name: "Example" }],
  });
  assert.deepEqual(calls[0], {
    path: "/trending/person/week",
    params: { page: 1 },
  });

  // Verify valid numeric ID returns person profile details
  const details = await fetch(`${base}/42`);
  assert.deepEqual(await details.json(), {
    person: { id: 42, biography: "An actor." },
  });
  assert.equal(calls[1].path, "/person/42");

  // Verify non-numeric IDs fail fast with 400 without hitting TMDB
  const invalid = await fetch(`${base}/invalid`);
  assert.equal(invalid.status, 400);
  assert.equal(calls.length, 2);

  // Verify upstream TMDB errors propagate as 502 responses
  const failure = await fetch(`${base}/99`);
  assert.equal(failure.status, 502);
  assert.deepEqual(await failure.json(), {
    message: "TMDB is temporarily unavailable.",
  });
});
