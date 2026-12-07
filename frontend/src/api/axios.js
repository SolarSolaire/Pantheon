/**
 * Configured Axios HTTP Client & Auth Interceptor
 */

import axios from "axios";

// Initialize base client pointing to the Vite-configured backend API URL
const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL}`,
  headers: {
    "Content-Type": "application/json",
  },
});

// Automatically attach JWT token to requests if present
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("pantheon_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;
