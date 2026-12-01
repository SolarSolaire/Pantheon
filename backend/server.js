// server.js
// const express = require('express');
// const session = require('express-session');
// const cors = require('cors');
// const authRoutes = require('./src/routes/authRoutes');

// const app = express();

// // checks if middleware configuration allows credentials from frontend
// app.use(cors({ origin: 'http://localhost:5173', credentials: true }));
// app.use(express.json());
// app.use(session({
//     secret: 'your-super-secret-key',
//     resave: false,
//     saveUninitialized: false,
//     cookie: { secure: false, httpOnly: true, maxAge: 24 * 60 * 60 * 1000 }
// }));

// // mounts auth routes under /api/auth
// app.use('/api/auth', authRoutes);

// app.listen(5000, () => {
//     console.log('Server running on port 5000');
// });

// server.js
const express = require('express');
const session = require('express-session');
const cors = require('cors');
const authRoutes = require('./src/routes/authRoutes');

const app = express();

// Use an environment variable for CORS, fallback to localhost for development
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

app.use(cors({ origin: FRONTEND_URL, credentials: true }));
app.use(express.json());

// Use an environment variable for the session secret, and set secure: true in production
app.use(session({
    secret: process.env.SESSION_SECRET || 'your-super-secret-key',
    resave: false,
    saveUninitialized: false,
    cookie: { 
        secure: process.env.NODE_ENV === 'production', 
        httpOnly: true, 
        maxAge: 24 * 60 * 60 * 1000,
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax' // Required for cross-site cookies on Vercel
    }
}));

// mounts auth routes under /api/auth
app.use('/api/auth', authRoutes);

// Only listen locally. Vercel handles the port in production.
if (process.env.NODE_ENV !== 'production') {
    const PORT = process.env.PORT || 5000;
    app.listen(PORT, () => {
        console.log(`Server running on port ${PORT}`);
    });
}

// Export the app for Vercel's serverless environment
module.exports = app;