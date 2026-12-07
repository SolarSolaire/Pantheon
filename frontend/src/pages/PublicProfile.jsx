/**
 * Public User Profile Page (Read-Only Viewing Statistics & Member Overview)
 */

import React, { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { UserRound, Clock, Film, Star, ArrowLeft } from "lucide-react";
import { logoutUser } from "../api/userData";
import api from "../api/axios";
import Navbar from "../components/Navbar";

const styles = {
  container: {
    maxWidth: "1100px",
    margin: "0 auto",
    padding: "40px clamp(20px, 5vw, 72px)",
    color: "#f5f3ef",
  },
  header: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    marginBottom: "48px",
    textAlign: "center",
  },
  backButton: {
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
    marginBottom: "24px",
    padding: "9px 13px",
    border: "1px solid #44414b",
    borderRadius: "8px",
    backgroundColor: "#242229",
    color: "#f0edf4",
    font: "inherit",
    cursor: "pointer",
    alignSelf: "flex-start",
  },
  avatar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    width: "96px",
    height: "96px",
    backgroundColor: "#242229",
    borderRadius: "50%",
    marginBottom: "16px",
    color: "#f4c96b",
    border: "2px solid #393740",
  },
  username: {
    margin: "0 0 8px",
    fontSize: "2.5rem",
    fontWeight: 800,
  },
  subtitle: {
    margin: 0,
    color: "#aaa7b2",
    fontSize: "1rem",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
    gap: "16px",
  },
  statCard: {
    display: "flex",
    flexDirection: "column",
    gap: "12px",
    padding: "24px",
    border: "1px solid #2b2931",
    borderRadius: "10px",
    backgroundColor: "#19181e",
    transition: "transform 0.2s ease, border-color 0.2s ease",
  },
  statHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    color: "#aaa7b2",
  },
  statLabel: {
    fontSize: "0.95rem",
    fontWeight: 600,
  },
  statValue: {
    color: "#f4c96b",
    fontSize: "2rem",
    fontWeight: 800,
    lineHeight: 1,
    margin: 0,
  },
  error: {
    color: "#ffb4b4",
    textAlign: "center",
    marginTop: "40px",
    padding: "16px",
    backgroundColor: "rgba(255, 77, 77, 0.1)",
    border: "1px solid #6a3338",
    borderRadius: "8px",
  },
};

// Converts decimal watch hours into days, hours, and minutes
const formatWatchTime = (totalHours) => {
  if (totalHours == null || isNaN(totalHours) || totalHours === 0)
    return "0h 0m";

  const totalMinutes = totalHours * 60;
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return `${days}d ${hours}h ${minutes}m`;
  }
  return `${hours}h ${minutes}m`;
};

/**
 * Displays another user's public profile header and aggregate viewing metrics,
 * redirecting to /profile if the signed-in user views their own username.
 */
export default function PublicProfile() {
  const { username } = useParams();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [cachedUser] = useState(() => {
    try {
      const stored = localStorage.getItem("pantheon_user");
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  // Redirects self-lookups to the private account page; otherwise loads public stats
  useEffect(() => {
    if (cachedUser?.username === username) {
      navigate("/profile", { replace: true });
      return;
    }

    const fetchPublicProfile = async () => {
      try {
        const res = await api.get(`/user-data/public/${username}`);
        setProfile(res.data);
      } catch (err) {
        setError(err.response?.data?.message || "User not found.");
      } finally {
        setLoading(false);
      }
    };
    fetchPublicProfile();
  }, [username, navigate, cachedUser]);

  // Revokes server session and clears local auth cache before returning to login
  async function handleAuthAction() {
    try {
      await logoutUser();
      localStorage.removeItem("pantheon_user");
      localStorage.removeItem("pantheon_token");
    } catch (error) {
      console.error("Could not revoke user session:", error);
    }
    navigate("/login", { replace: true });
  }

  return (
    <div>
      <Navbar
        userName={cachedUser?.name || cachedUser?.username}
        actions={[
          { label: "Home", onClick: () => navigate("/home") },
          { label: "Watchlist", onClick: () => navigate("/watchlist") },
          { label: "Watched", onClick: () => navigate("/watched") },
          { label: "Reviews", onClick: () => navigate("/reviews") },
          { label: "Account", onClick: () => navigate("/profile") },
          { label: "Logout", onClick: handleAuthAction },
        ]}
      />
      <main style={styles.container}>
        <button
          type="button"
          onClick={() => navigate(-1)}
          style={styles.backButton}
        >
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>

        {loading && (
          <div style={{ textAlign: "center", color: "#aaa7b2" }}>
            Loading profile...
          </div>
        )}
        {!loading && error && <div style={styles.error}>{error}</div>}

        {!loading && !error && profile && (
          <>
            <header style={styles.header}>
              <div style={styles.avatar}>
                <UserRound size={48} strokeWidth={1.5} />
              </div>
              <h1 style={styles.username}>{profile.username}</h1>
              <p style={styles.subtitle}>
                Member since {new Date(profile.created_at).toLocaleDateString()}
              </p>
            </header>

            <div style={styles.statsGrid}>
              <div style={styles.statCard}>
                <div style={styles.statHeader}>
                  <span style={styles.statLabel}>Movies Watched</span>
                  <Film size={20} color="#60a5fa" />
                </div>
                <p style={styles.statValue}>{profile.movies_watched || 0}</p>
              </div>

              <div style={styles.statCard}>
                <div style={styles.statHeader}>
                  <span style={styles.statLabel}>Total Watch Time</span>
                  <Clock size={20} color="#fb923c" />
                </div>
                <p style={styles.statValue}>
                  {formatWatchTime(profile.total_watch_time_hours)}
                </p>
              </div>

              <div style={styles.statCard}>
                <div style={styles.statHeader}>
                  <span style={styles.statLabel}>Average Rating</span>
                  <Star size={20} color="#f4c96b" />
                </div>
                <p style={styles.statValue}>
                  {profile.average_rating
                    ? Number(profile.average_rating).toFixed(1)
                    : "—"}
                </p>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
