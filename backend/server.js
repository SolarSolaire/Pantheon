// server.js
const express = require('express');
const cors = require('cors');

// Import all route modules based on your src/routes/ structure
const authRoutes = require('./src/routes/authRoutes');
const movieRoutes = require('./src/routes/movieRoutes');
const userDataRoutes = require('./src/routes/userDataRoutes');

const app = express();

const FRONTEND_URL = process.env.FRONTEND_URL || 'https://pantheon-movies.vercel.app';

app.use(cors({ origin: FRONTEND_URL, credentials: true }));
app.use(express.json());

// Mount all routes to expose them to Vercel
app.use('/api/auth', authRoutes);
app.use('/api/movies', movieRoutes);
app.use('/api/user-data', userDataRoutes);

// Optional: Keep a root route so you can easily check if the API is awake
app.get('/', (req, res) => {
    res.json({ message: "Pantheon API is running!" });
});

module.exports = app;