/**
 * User Login Page Component
 */

import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Film, Lock, User, ArrowRight } from "lucide-react";
import api from "../api/axios";
import styles from "../styles.jsx";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();

  // Authenticates credentials, persists the JWT and user profile in localStorage, and navigates to /home
  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const res = await api.post("/auth/login", { username, password });

      localStorage.setItem("pantheon_token", res.data.token);

      // Fall back to the submitted username if the API response omits a user object
      const userToCache = res.data.user || { username: username };
      localStorage.setItem("pantheon_user", JSON.stringify(userToCache));

      navigate("/home");
    } catch (err) {
      setError(err.response?.data?.error || "Login failed.");
    }
  };

  const handleNewAccount = () => {
    navigate("/newaccount");
  };

  return (
    <div style={styles.auth.authPage}>
      <div style={styles.auth.authCard}>
        {/* Left branding showcase panel */}
        <div style={styles.auth.authBrandSide}>
          <div style={styles.auth.authBrandContent}>
            <div style={styles.auth.authLogoRow}>
              <Film size={36} color="#f4c96b" />
              <span style={styles.auth.authLogoText}>PANTHEON</span>
            </div>
            <h1 style={styles.auth.authBrandTitle}>Movie Tracker</h1>
            <p style={styles.auth.authBrandSubtitle}>
              Enter the gateway to log, rate, and discover your personal
              collection of cinema.
            </p>
          </div>
        </div>

        {/* Right sign-in form panel */}
        <div style={styles.auth.authFormSide}>
          <div style={styles.auth.authFormHeader}>
            <h2 style={styles.auth.authFormTitle}>Welcome Back</h2>
            <p style={styles.auth.authFormSubtitle}>
              Sign in to your account to continue
            </p>
          </div>

          {error && <div style={styles.auth.authErrorBanner}>{error}</div>}

          <form onSubmit={handleLogin} style={styles.auth.authForm}>
            <div style={styles.auth.authInputGroup}>
              <User
                size={18}
                color="#85818d"
                style={styles.auth.authInputIcon}
              />
              <input
                type="text"
                placeholder="Username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                style={styles.auth.authInput}
                required
              />
            </div>

            <div style={styles.auth.authInputGroup}>
              <Lock
                size={18}
                color="#85818d"
                style={styles.auth.authInputIcon}
              />
              <input
                type="password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                style={styles.auth.authInput}
                required
              />
            </div>

            <button type="submit" style={styles.auth.authPrimaryButton}>
              Log In <ArrowRight size={18} />
            </button>
          </form>

          <div style={styles.auth.loginActionRow}>
            <button
              type="button"
              style={styles.auth.newAccountButton}
              onClick={handleNewAccount}
            >
              New to Pantheon?
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
