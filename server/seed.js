const bcrypt = require('bcryptjs');
const { getDb, saveDatabase } = require('./db');

// All 19 Required Campus Categories
const CAMPUS_CATEGORIES = [
  { id: 'gate', label: 'Campus Gate', type: 'outdoor' },
  { id: 'entrance', label: 'Building Entrance', type: 'outdoor' },
  { id: 'lobby', label: 'Lobby', type: 'indoor' },
  { id: 'classroom', label: 'Classroom', type: 'indoor' },
  { id: 'lab', label: 'Laboratory', type: 'indoor' },
  { id: 'research', label: 'Research Center', type: 'indoor' },
  { id: 'library', label: 'Library', type: 'indoor' },
  { id: 'office', label: 'Office', type: 'both' },
  { id: 'seminar_hall', label: 'Seminar Hall', type: 'indoor' },
  { id: 'washroom', label: 'Washroom', type: 'indoor' },
  { id: 'boys_cr', label: 'Boys CR', type: 'indoor' },
  { id: 'girls_cr', label: 'Girls CR', type: 'indoor' },
  { id: 'canteen', label: 'Canteen', type: 'outdoor' },
  { id: 'xerox_shop', label: 'Xerox Shop', type: 'outdoor' },
  { id: 'sitting_area', label: 'Sitting Area', type: 'outdoor' },
  { id: 'parking', label: 'Parking', type: 'outdoor' },
  { id: 'stairs', label: 'Stairs', type: 'indoor' },
  { id: 'lift', label: 'Lift', type: 'indoor' },
  { id: 'other', label: 'Other', type: 'both' }
];

// Exact 4 Entrance-to-Lobby Link Specifications (Requirement 3)
const DEFAULT_ENTRANCE_LOBBIES = [
  {
    id: 'link-front-f2',
    entranceName: 'Front Entrance',
    entranceMatch: ['front entrance', 'entrance 1'],
    floor: 2,
    lobbyNodeId: 'in-lobby-front-f2',
    lobbyName: 'Lobby beside Boys CR',
    referenceRoom: 'Boys CR',
    status: 'inactive'
  },
  {
    id: 'link-back-f2',
    entranceName: 'Back Entrance',
    entranceMatch: ['back entrance', 'entrance 2'],
    floor: 2,
    lobbyNodeId: 'in-lobby-back-f2',
    lobbyName: 'Lobby beside Chemistry Lab',
    referenceRoom: 'Chemistry Lab',
    status: 'inactive'
  },
  {
    id: 'link-front-f3',
    entranceName: 'Front Entrance',
    entranceMatch: ['front entrance', 'entrance 1'],
    floor: 3,
    lobbyNodeId: 'in-lobby-front-f3',
    lobbyName: 'Lobby beside Research Center',
    referenceRoom: 'Research Center',
    status: 'inactive'
  },
  {
    id: 'link-back-f3',
    entranceName: 'Back Entrance',
    entranceMatch: ['back entrance', 'entrance 2'],
    floor: 3,
    lobbyNodeId: 'in-lobby-back-f3',
    lobbyName: 'Lobby beside Language Lab',
    referenceRoom: 'Language Lab',
    status: 'inactive'
  }
];

async function seedData(forceReset = false) {
  const db = getDb();

  // 1. Ensure User Accounts exist (Keep existing accounts)
  if (!db.users || db.users.length === 0) {
    const salt = await bcrypt.genSalt(10);
    const adminPasswordHash = await bcrypt.hash('Admin@AMBIT2026!', salt);
    const userPasswordHash = await bcrypt.hash('Student@AMBIT2026!', salt);

    db.users = [
      {
        id: 'usr-admin-1',
        name: 'AMBIT Administrator',
        email: 'admin@ambit.edu.in',
        passwordHash: adminPasswordHash,
        role: 'admin',
        department: 'Campus Administration',
        createdAt: new Date().toISOString()
      },
      {
        id: 'usr-student-1',
        name: 'Rohan Patil (Student)',
        email: 'student@ambit.edu.in',
        passwordHash: userPasswordHash,
        role: 'user',
        department: 'Computer Science & Engineering',
        createdAt: new Date().toISOString()
      }
    ];
    console.log('Admin and student accounts verified.');
  }

  // 2. Ensure Categories
  db.categories = CAMPUS_CATEGORIES;

  // 3. Ensure Buildings & Floors
  db.buildings = [
    {
      id: 'main-building',
      name: 'AMBIT Main Academic Block',
      floors: [2, 3]
    }
  ];

  // 4. Ensure Floor Plans (Keep uploaded images)
  if (!db.floorPlans || db.floorPlans.length === 0) {
    db.floorPlans = [
      {
        id: 'floor-2',
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        floorLevel: 2,
        name: 'Floor 2 Blueprint',
        image: '/assets/floor2.jpeg',
        area: '3040 SQ. M.',
        published: true
      },
      {
        id: 'floor-3',
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        floorLevel: 3,
        name: 'Floor 3 Blueprint',
        image: '/assets/floor3.jpeg',
        area: '3040 SQ. M.',
        published: true
      }
    ];
  }

  // 5. Ensure Entrance-to-Lobby mapping definition exists
  if (!db.entranceLobbies || db.entranceLobbies.length === 0) {
    db.entranceLobbies = DEFAULT_ENTRANCE_LOBBIES;
  }

  // 6. Reset campus data if requested or if initializing fresh
  // Note: Old hardcoded mock locations and paths are NOT seeded on startup!
  // Map starts empty, ready for admin to populate.
  if (forceReset) {
    db.landmarks = [];
    db.rooms = [];
    db.pathNodes = [];
    db.pathEdges = [];
    db.indoorNodes = [];
    db.indoorEdges = [];
    db.entranceLobbies = DEFAULT_ENTRANCE_LOBBIES;
    console.log('Campus map data reset to empty state. Ready for admin to populate.');
  } else {
    // Ensure array fields exist
    if (!Array.isArray(db.landmarks)) db.landmarks = [];
    if (!Array.isArray(db.rooms)) db.rooms = [];
    if (!Array.isArray(db.pathNodes)) db.pathNodes = [];
    if (!Array.isArray(db.pathEdges)) db.pathEdges = [];
    if (!Array.isArray(db.indoorNodes)) db.indoorNodes = [];
    if (!Array.isArray(db.indoorEdges)) db.indoorEdges = [];
  }

  saveDatabase();
}

module.exports = { seedData, CAMPUS_CATEGORIES, DEFAULT_ENTRANCE_LOBBIES };

if (require.main === module) {
  const isReset = process.argv.includes('--reset');
  seedData(isReset).then(() => {
    console.log(isReset ? 'Database reset successfully!' : 'Database verified.');
    process.exit(0);
  }).catch(e => {
    console.error(e);
    process.exit(1);
  });
}
