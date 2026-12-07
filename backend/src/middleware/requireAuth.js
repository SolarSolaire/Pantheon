/**
 * JWT Authentication Middleware
 */

const jwt = require("jsonwebtoken");

/**
 * Verifies the Bearer JWT from the Authorization header, validates required
 * user/session claims, and attaches the decoded payload to req.user.
 */
module.exports = async function requireAuth(req, res, next) {
  const authorization = req.get("authorization") || "";
  const [scheme, token] = authorization.split(" ");

  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ message: "Authentication is required." });
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return res
      .status(503)
      .json({ message: "Authentication is not configured." });
  }

  let claims;
  try {
    claims = jwt.verify(token, secret);
  } catch {
    return res
      .status(401)
      .json({ message: "The authentication token is invalid or expired." });
  }

  // Ensure token payload contains a valid UUID user_id and a session_id string
  if (
    !claims ||
    typeof claims.user_id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      claims.user_id,
    ) ||
    typeof claims.session_id !== "string"
  ) {
    return res
      .status(401)
      .json({ message: "The authentication token is invalid." });
  }

  req.user = claims;
  return next();
};
