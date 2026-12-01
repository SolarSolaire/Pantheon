import axios from 'axios';

const api = axios.create({
  baseURL: 'https://pantheon-backend-flame.vercel.app/api',
  headers: {
    'Content-Type': 'application/json'
  }
});

// Automatically attach JWT token to requests if present
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('pantheon_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export default api;