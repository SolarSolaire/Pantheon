/**
 * Client-Side Authentication Session Helper
 */

// Checks whether a JWT session token is present in localStorage
export function isAuthenticated() {
  return Boolean(localStorage.getItem("pantheon_token"));
}
