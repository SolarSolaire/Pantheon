/**
 * Authentication Route Guard Component
 */

import React from "react";
import { Navigate } from "react-router-dom";
import { isAuthenticated } from "../utils/auth";

// Renders protected child routes for authenticated users, otherwise redirects to /login
export default function ProtectedRoute({ children }) {
  return isAuthenticated() ? children : <Navigate to="/login" replace />;
}
