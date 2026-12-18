const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'campus.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// In-memory cache with atomic file writes
let db = null;

function loadDatabase() {
  if (fs.existsSync(DB_FILE)) {
    try {
      const data = fs.readFileSync(DB_FILE, 'utf8');
      db = JSON.parse(data);

      // Ensure all required collections exist
      if (!Array.isArray(db.landmarks)) db.landmarks = [];
      if (!Array.isArray(db.rooms)) db.rooms = [];
      if (!Array.isArray(db.walkwayPaths)) db.walkwayPaths = [];
      if (!Array.isArray(db.pathNodes)) db.pathNodes = [];
      if (!Array.isArray(db.pathEdges)) db.pathEdges = [];
      if (!Array.isArray(db.indoorNodes)) db.indoorNodes = [];
      if (!Array.isArray(db.indoorEdges)) db.indoorEdges = [];
      if (!Array.isArray(db.entranceLobbies)) db.entranceLobbies = [];
      if (!Array.isArray(db.categories)) db.categories = [];
      if (!Array.isArray(db.buildings)) db.buildings = [];

      return db;
    } catch (err) {
      console.error('Error reading campus.json, initializing empty state:', err);
    }
  }

  // Default initial schema (clean, empty map ready for admin to populate)
  db = {
    config: {
      campusName: 'Anuvartik Mirji Bharatesh Institute of Technology',
      shortName: 'AMBIT',
      tagline: 'Chandragiri Campus, Basavan Kudachi, Belagavi, Karnataka',
      officialWebsite: 'https://ambit.edu.in/',
      googleMapsUrl: 'https://maps.app.goo.gl/Z8tVd5TKiapB78G68',
      centerLat: 15.85625,
      centerLng: 74.57745,
      defaultZoom: 18,
      verifiedCoordinates: true
    },
    users: [],
    landmarks: [],
    rooms: [],
    pathNodes: [],
    pathEdges: [],
    indoorNodes: [],
    indoorEdges: [],
    entranceLobbies: [],
    categories: [],
    buildings: [
      {
        id: 'main-building',
        name: 'AMBIT Main Academic Block',
        floors: [2, 3]
      }
    ],
    floorPlans: [
      {
        id: 'floor-2',
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        floorLevel: 2,
        name: 'Second Floor Blueprint',
        image: '/assets/floor2.jpeg',
        area: '3040 SQ. M.',
        width: 3432,
        height: 2200,
        published: true
      },
      {
        id: 'floor-3',
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        floorLevel: 3,
        name: 'Third Floor Blueprint',
        image: '/assets/floor3.jpeg',
        area: '3040 SQ. M.',
        width: 1308,
        height: 832,
        published: true
      }
    ],
    auditLogs: []
  };

  saveDatabase();
  return db;
}

function saveDatabase() {
  if (!db) return;
  const tempFile = DB_FILE + '.tmp';
  fs.writeFileSync(tempFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tempFile, DB_FILE);
}

function getDb() {
  if (!db) {
    loadDatabase();
  }
  return db;
}

module.exports = {
  getDb,
  saveDatabase,
  loadDatabase
};
