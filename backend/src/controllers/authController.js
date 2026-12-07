/**
 * Authentication & Account Management Controller
 */

const authService = require("../services/authService");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");
const db = require("../config/db");

// Signs a 24-hour JWT embedding user identity and active session ID
function createAuthToken(user, sessionId) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("Authentication is not configured.");
  return jwt.sign(
    { user_id: user.user_id, username: user.username, session_id: sessionId },
    secret,
    { expiresIn: "24h" },
  );
}

// Persists a database session and sends back the signed JWT alongside user data
async function createSessionResponse(res, user, status = 200) {
  const session = await authService.createSession(user.user_id);
  const token = createAuthToken(user, session.session_id);
  res
    .status(status)
    .json({ message: "Authenticated successfully.", user, token });
}

class AuthController {
  // Validates credentials, creates a new user account, and initializes an active session
  async register(req, res) {
    const { username, password } = req.body || {};
    if (
      typeof username !== "string" ||
      !username.trim() ||
      username.trim().length > 40 ||
      typeof password !== "string" ||
      password.length < 8
    ) {
      return res.status(400).json({
        error:
          "Use a username of 1–40 characters and a password of at least 8 characters.",
      });
    }

    try {
      const user = await authService.registerUser(username.trim(), password);
      await createSessionResponse(res, user, 201);
    } catch (error) {
      console.error("Could not register user:", error);
      res.status(error.message === "Username already taken" ? 409 : 500).json({
        error:
          error.message === "Username already taken"
            ? error.message
            : "Registration failed.",
      });
    }
  }

  // Verifies user credentials and issues a new session token
  async login(req, res) {
    const { username, password } = req.body || {};
    if (typeof username !== "string" || typeof password !== "string") {
      return res
        .status(400)
        .json({ error: "Username and password are required." });
    }

    try {
      const user = await authService.authenticateUser(username, password);
      await createSessionResponse(res, user);
    } catch (error) {
      if (error.message === "Invalid username or password") {
        return res.status(401).json({ error: error.message });
      }
      console.error("Could not log in user:", error);
      res.status(500).json({ error: "Login failed." });
    }
  }

  // Revokes the current session so the associated JWT can no longer authenticate
  async logout(req, res) {
    try {
      await authService.logout(req.user.session_id);
      res.json({ message: "Logged out successfully." });
    } catch (error) {
      console.error("Could not revoke user session:", error);
      res.status(500).json({ error: "Logout failed." });
    }
  }

  async getProfile(req, res) {
    try {
      const user = await authService.getProfile(req.user.user_id);
      if (!user) return res.status(404).json({ message: "User not found." });
      res.json({ user });
    } catch (error) {
      console.error("Could not load user profile:", error);
      res.status(500).json({ message: "Could not load user profile." });
    }
  }

  async updateProfile(req, res) {
    const username = req.body?.username;
    if (
      typeof username !== "string" ||
      !username.trim() ||
      username.trim().length > 40
    ) {
      return res
        .status(400)
        .json({ message: "Username must be between 1 and 40 characters." });
    }
    try {
      const user = await authService.updateProfile(
        req.user.user_id,
        username.trim(),
      );
      if (!user) return res.status(404).json({ message: "User not found." });
      res.json({ user });
    } catch (error) {
      if (error.message === "Username already taken") {
        return res.status(409).json({ message: error.message });
      }
      console.error("Could not update user profile:", error);
      res.status(500).json({ message: "Could not update user profile." });
    }
  }

  // Verifies the user's existing password hash before storing a newly salted bcrypt hash
  async updatePassword(req, res) {
    const { currentPassword, newPassword } = req.body || {};

    if (!currentPassword || !newPassword) {
      return res
        .status(400)
        .json({ message: "Current and new passwords are required." });
    }

    if (newPassword.length < 8) {
      return res
        .status(400)
        .json({ message: "New password must be at least 8 characters." });
    }

    try {
      const result = await db.query(
        "SELECT password FROM users WHERE user_id = $1",
        [req.user.user_id],
      );

      if (result.rowCount === 0) {
        return res.status(404).json({ message: "User not found." });
      }

      const isValid = await bcrypt.compare(
        currentPassword,
        result.rows[0].password,
      );
      if (!isValid) {
        return res.status(401).json({ message: "Incorrect current password." });
      }

      const hashedNewPassword = await bcrypt.hash(newPassword, 10);

      await db.query("UPDATE users SET password = $1 WHERE user_id = $2", [
        hashedNewPassword,
        req.user.user_id,
      ]);

      res.json({ message: "Password updated successfully." });
    } catch (error) {
      console.error("Could not update password:", error);
      res.status(500).json({ message: "Could not update password." });
    }
  }

  // Atomically deletes all user sessions, feedback, library entries, and the user record in a transaction
  async deleteAccount(req, res) {
    let client;
    let transactionStarted = false;

    try {
      client = await db.pool.connect();
      await client.query("BEGIN");
      transactionStarted = true;

      const userId = req.user.user_id;

      await client.query("DELETE FROM auth_sessions WHERE user_id = $1", [
        userId,
      ]);
      await client.query("DELETE FROM user_feedback WHERE user_id = $1", [
        userId,
      ]);
      await client.query("DELETE FROM user_titles WHERE user_id = $1", [
        userId,
      ]);

      await client.query("DELETE FROM users WHERE user_id = $1", [userId]);

      await client.query("COMMIT");
      transactionStarted = false;

      res.status(204).end();
    } catch (error) {
      if (transactionStarted && client) {
        await client.query("ROLLBACK");
      }
      console.error("Error deleting account:", error);
      res
        .status(500)
        .json({ message: "Internal server error while deleting account." });
    } finally {
      if (client) {
        client.release();
      }
    }
  }
}

module.exports = new AuthController();
