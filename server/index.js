require('dotenv').config();
const express = require('express');
const path = require('path');
const cors = require('cors');
const { authenticateToken } = require('./auth');
const authRoutes = require('./routes/auth');
const campusRoutes = require('./routes/campus');
const adminRoutes = require('./routes/admin');
const { getDb } = require('./db');
const { seedData } = require('./seed');
const { compileRoutingGraph } = require('./path-compiler');

const app = express();
const PORT = process.env.PORT || 3000;

// Ensure database is loaded, seeded, and paths compiled
getDb();
seedData(false);
compileRoutingGraph();

// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(authenticateToken);

// Serve static frontend files
const publicDir = path.join(__dirname, '..', 'public');
app.use(express.static(publicDir));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/campus', campusRoutes);
app.use('/api/admin', adminRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'online',
    appName: 'AMBIT Campus Navigator',
    college: 'Anuvartik Mirji Bharatesh Institute of Technology',
    location: 'Basavan Kudachi, Belagavi, Karnataka',
    timestamp: new Date().toISOString()
  });
});

// Single Page Application routing fallback:
// Serves index.html for all direct page navigations: /, /campus, /login, /admin
app.use((req, res) => {
  // If request is for an asset or api that wasn't found, 404
  if (req.path.startsWith('/api/') || req.path.includes('.')) {
    return res.status(404).json({ error: 'Not found' });
  }
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.listen(PORT, () => {
  console.log('========================================================');
  console.log(`  AMBIT Campus Navigator server listening on port ${PORT}`);
  console.log(`  Access URL: http://localhost:${PORT}`);
  console.log(`  Campus Page: http://localhost:${PORT}/campus`);
  console.log(`  Admin Portal: http://localhost:${PORT}/admin`);
  console.log('========================================================');
});
