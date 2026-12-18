const fs = require('fs');
const path = require('path');
const { getDb, saveDatabase } = require('./db');

function runMigration() {
  console.log('--- Running AMBIT Campus Database Migration ---');
  const db = getDb();

  // 1. Ensure schema arrays exist
  if (!db.landmarks) db.landmarks = [];
  if (!db.rooms) db.rooms = [];
  if (!db.pathNodes) db.pathNodes = [];
  if (!db.pathEdges) db.pathEdges = [];
  if (!db.indoorNodes) db.indoorNodes = [];
  if (!db.indoorEdges) db.indoorEdges = [];
  if (!db.floorPlans) db.floorPlans = [];

  // 2. Identify or map the existing 9 landmarks
  // Match by name or category
  const findLm = (pattern) => db.landmarks.find(l => l.name.toLowerCase().includes(pattern.toLowerCase()));

  const gate1 = findLm('Gate 1') || db.landmarks[0];
  const gate2 = findLm('Gate 2') || db.landmarks[1];
  const gate3 = findLm('Gate 3') || db.landmarks[2];
  const canteen = findLm('Canteen') || db.landmarks[3];
  const xerox = findLm('Xerox') || db.landmarks[4];
  const sitting = findLm('Sitting') || db.landmarks[5];
  const flag = findLm('Flag') || db.landmarks[6];
  const entrance1 = findLm('Front Entrance') || findLm('Entrance 1') || db.landmarks[7];
  const entrance2 = findLm('Back Entrance') || findLm('Entrance 2') || db.landmarks[8];

  // Assign verified node IDs and building links to existing landmarks
  if (gate1) { gate1.nodeId = 'node-gate-1'; gate1.category = 'gate'; }
  if (gate2) { gate2.nodeId = 'node-gate-2'; gate2.category = 'gate'; }
  if (gate3) { gate3.nodeId = 'node-gate-3'; gate3.category = 'gate'; }
  if (canteen) { canteen.nodeId = 'node-canteen'; canteen.category = 'facility'; }
  if (xerox) { xerox.nodeId = 'node-xerox'; xerox.category = 'facility'; }
  if (sitting) { sitting.nodeId = 'node-sitting-area'; sitting.category = 'facility'; }
  if (flag) { flag.nodeId = 'node-flag-post'; flag.category = 'facility'; }
  
  if (entrance1) {
    entrance1.nodeId = 'node-entrance-1';
    entrance1.category = 'entrance';
    entrance1.buildingId = 'main-building';
    entrance1.buildingName = 'AMBIT Main Academic Block';
    entrance1.floorsServed = [2, 3];
    if (!entrance1.name.includes('Lobby') && !entrance1.name.includes('Entrance 1')) {
      entrance1.displayName = 'Entrance 1 (Front Entrance / Lobby)';
    }
  }

  if (entrance2) {
    entrance2.nodeId = 'node-entrance-2';
    entrance2.category = 'entrance';
    entrance2.buildingId = 'main-building';
    entrance2.buildingName = 'AMBIT Main Academic Block';
    entrance2.floorsServed = [2, 3];
    if (!entrance2.name.includes('Entrance 2')) {
      entrance2.displayName = 'Entrance 2 (Back Entrance)';
    }
  }

  // 3. Ensure full Outdoor Road Network Nodes & Edges (Strictly along the red sketch)
  db.pathNodes = [
    { id: 'node-gate-1', name: 'Gate 1 (Shindoli Rd)', lat: gate1?.lat || 15.85739, lng: gate1?.lng || 74.57588, type: 'gate' },
    { id: 'node-gate-1-mid', name: 'Gate 1 Access Road', lat: 15.85703, lng: 74.57590, type: 'road' },
    { id: 'node-junc-main-west', name: 'Main North Road Junction', lat: 15.85665, lng: 74.57591, type: 'junction' },
    { id: 'node-poly-west', name: 'West Polytechnic Corner', lat: 15.85665, lng: 74.57540, type: 'junction' },
    { id: 'node-poly-south', name: 'MLBP Information Center Road', lat: 15.85516, lng: 74.57543, type: 'road' },
    { id: 'node-xerox', name: 'Xerox Shop Road', lat: xerox?.lat || 15.85663, lng: xerox?.lng || 74.57700, type: 'facility' },
    { id: 'node-canteen', name: 'Canteen Road', lat: canteen?.lat || 15.85662, lng: canteen?.lng || 74.57709, type: 'facility' },
    { id: 'node-gate-2', name: 'Gate 2 Junction', lat: gate2?.lat || 15.85662, lng: gate2?.lng || 74.57745, type: 'gate' },
    { id: 'node-sitting-area', name: 'Sitting Area Garden Road', lat: sitting?.lat || 15.85628, lng: sitting?.lng || 74.57593, type: 'facility' },
    { id: 'node-front-curve', name: 'Courtyard Approach Road', lat: 15.85600, lng: 74.57610, type: 'road' },
    { id: 'node-entrance-1', name: 'Entrance 1 (Front / Lobby)', lat: entrance1?.lat || 15.85578, lng: entrance1?.lng || 74.57639, type: 'entrance' },
    { id: 'node-flag-post', name: 'Flag Post Plaza', lat: flag?.lat || 15.85600, lng: flag?.lng || 74.57605, type: 'facility' },
    { id: 'node-east-curve-1', name: 'East Road (North Curve)', lat: 15.85640, lng: 74.57765, type: 'road' },
    { id: 'node-east-curve-2', name: 'East Road (Mid Curve)', lat: 15.85610, lng: 74.57790, type: 'road' },
    { id: 'node-gate-3', name: 'Gate 3 Road', lat: gate3?.lat || 15.85579, lng: gate3?.lng || 74.57820, type: 'gate' },
    { id: 'node-east-south-1', name: 'East Road (South Curve)', lat: 15.85545, lng: 74.57810, type: 'road' },
    { id: 'node-east-south-2', name: 'Hospital Approach Road', lat: 15.85515, lng: 74.57795, type: 'road' },
    { id: 'node-south-bend', name: 'South Wing Road Bend', lat: 15.85493, lng: 74.57775, type: 'road' },
    { id: 'node-entrance-2', name: 'Entrance 2 (Back / South)', lat: entrance2?.lat || 15.85493, lng: entrance2?.lng || 74.57747, type: 'entrance' }
  ];

  db.pathEdges = [
    { id: 'road-1', from: 'node-gate-1', to: 'node-gate-1-mid', distance: 58, surface: 'asphalt', status: 'published' },
    { id: 'road-2', from: 'node-gate-1-mid', to: 'node-junc-main-west', distance: 42, surface: 'asphalt', status: 'published' },
    { id: 'road-3', from: 'node-junc-main-west', to: 'node-poly-west', distance: 55, surface: 'paved', status: 'published' },
    { id: 'road-4', from: 'node-poly-west', to: 'node-poly-south', distance: 165, surface: 'paved', status: 'published' },
    { id: 'road-5', from: 'node-junc-main-west', to: 'node-xerox', distance: 114, surface: 'paved', status: 'published' },
    { id: 'road-6', from: 'node-xerox', to: 'node-canteen', distance: 18, surface: 'paved', status: 'published' },
    { id: 'road-7', from: 'node-canteen', to: 'node-gate-2', distance: 26, surface: 'paved', status: 'published' },
    { id: 'road-8', from: 'node-junc-main-west', to: 'node-sitting-area', distance: 41, surface: 'paved', status: 'published' },
    { id: 'road-9', from: 'node-sitting-area', to: 'node-front-curve', distance: 36, surface: 'paved', status: 'published' },
    { id: 'road-10', from: 'node-front-curve', to: 'node-entrance-1', distance: 32, surface: 'paved', status: 'published' },
    { id: 'road-11', from: 'node-entrance-1', to: 'node-flag-post', distance: 18, surface: 'paved', status: 'published' },
    { id: 'road-12', from: 'node-gate-2', to: 'node-east-curve-1', distance: 40, surface: 'asphalt', status: 'published' },
    { id: 'road-13', from: 'node-east-curve-1', to: 'node-east-curve-2', distance: 42, surface: 'asphalt', status: 'published' },
    { id: 'road-14', from: 'node-east-curve-2', to: 'node-gate-3', distance: 36, surface: 'asphalt', status: 'published' },
    { id: 'road-15', from: 'node-gate-3', to: 'node-east-south-1', distance: 44, surface: 'asphalt', status: 'published' },
    { id: 'road-16', from: 'node-east-south-1', to: 'node-east-south-2', distance: 38, surface: 'asphalt', status: 'published' },
    { id: 'road-17', from: 'node-east-south-2', to: 'node-south-bend', distance: 32, surface: 'asphalt', status: 'published' },
    { id: 'road-18', from: 'node-south-bend', to: 'node-entrance-2', distance: 31, surface: 'asphalt', status: 'published' }
  ];

  // 4. Ensure Rooms for Floor 2 and Floor 3 (from Floor2 map.jpeg and Floor3 map.jpeg)
  const entrance1Id = entrance1 ? entrance1.id : 'lm-entrance-1';
  const entrance2Id = entrance2 ? entrance2.id : 'lm-entrance-2';

  if (!db.rooms || db.rooms.length === 0) {
    db.rooms = [
      // ================= FLOOR 2 ROOMS =================
      {
        id: 'rm-201',
        roomNumber: '201',
        name: 'BOYS COMMON ROOM (BOYS CR)',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 40.33,
        department: 'Student Amenities',
        category: 'facility',
        coordX: 14.5,
        coordY: 77.0,
        stairsInfo: 'Left Lobby Stairs',
        liftInfo: 'Left Lift',
        indoorDirections: 'From Entrance 1 Lobby, ascend Left Lobby Stairs to Floor 2. Turn left down 7\'10" corridor.',
        status: 'published'
      },
      {
        id: 'rm-202',
        roomNumber: '202',
        name: 'GIRLS COMMON ROOM (GIRLS CR)',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 40.33,
        department: 'Student Amenities',
        category: 'facility',
        coordX: 14.5,
        coordY: 70.0,
        stairsInfo: 'Left Lobby Stairs',
        liftInfo: 'Left Lift',
        indoorDirections: 'From Entrance 1 Lobby, ascend Left Lobby Stairs to Floor 2. Turn left into corridor.',
        status: 'published'
      },
      {
        id: 'rm-203',
        roomNumber: '203',
        name: 'CHEMISTRY LAB',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 82.50,
        department: 'Basic Sciences & Humanities',
        category: 'lab',
        coordX: 8.8,
        coordY: 57.5,
        stairsInfo: 'Left Lobby Stairs',
        liftInfo: 'Left Lift',
        indoorDirections: 'From Entrance 1 Lobby, take Left Stairs to Floor 2. Follow corridor past Seminar Hall into the west wing.',
        status: 'published'
      },
      {
        id: 'rm-204-205',
        roomNumber: '204-205',
        name: 'SEMINAR HALL',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 165.00,
        department: 'Institute Central',
        category: 'hall',
        coordX: 19.5,
        coordY: 42.0,
        stairsInfo: 'Left Lobby Stairs or Central Stairs',
        liftInfo: 'Left Lift',
        indoorDirections: 'From Entrance 1 Lobby, take Left Lift/Stairs to Floor 2. Seminar Hall double doors face the central concourse.',
        status: 'published'
      },
      {
        id: 'rm-206',
        roomNumber: '206',
        name: 'CLASSROOM 3',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 82.50,
        department: 'Computer Science & Engineering',
        category: 'classroom',
        coordX: 30.5,
        coordY: 24.5,
        stairsInfo: 'Central Stairs',
        liftInfo: 'Central Lift',
        indoorDirections: 'Take Central Stairs to Floor 2, head north along corridor to Classroom 3.',
        status: 'published'
      },
      {
        id: 'rm-207',
        roomNumber: '207',
        name: 'OFFICE (135 SQ. M.)',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 135.00,
        department: 'Administration',
        category: 'office',
        coordX: 41.5,
        coordY: 29.0,
        stairsInfo: 'Central Stairs',
        liftInfo: 'Central Lift',
        indoorDirections: 'Floor 2 north gallery, directly north of Dept Office.',
        status: 'published'
      },
      {
        id: 'rm-208',
        roomNumber: '208',
        name: 'DEPARTMENT OFFICE',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 90.00,
        department: 'Academic Departments & HODs',
        category: 'office',
        coordX: 39.5,
        coordY: 47.0,
        stairsInfo: 'Central Stairs',
        liftInfo: 'Central Lift',
        indoorDirections: 'Directly opposite Central Stairs landing on Floor 2.',
        status: 'published'
      },
      {
        id: 'rm-209',
        roomNumber: '209',
        name: 'ADMISSION ROOM (ADM ROOM)',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 60.00,
        department: 'Admissions & Student Welfare',
        category: 'office',
        coordX: 38.5,
        coordY: 57.0,
        stairsInfo: 'Entrance 1 Main Stairs',
        liftInfo: 'Central Lift',
        indoorDirections: 'Floor 2 central concourse, right next to Principal Cabin.',
        status: 'published'
      },
      {
        id: 'rm-principal',
        roomNumber: 'P-01',
        name: 'PRINCIPAL CABIN',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 35.00,
        department: 'Executive Administration',
        category: 'office',
        coordX: 43.5,
        coordY: 57.0,
        stairsInfo: 'Entrance 1 Main Stairs',
        liftInfo: 'Central Lift',
        indoorDirections: 'From Entrance 1 Lobby, ascend to Floor 2. Principal Cabin is directly ahead at the central suite.',
        status: 'published'
      },
      {
        id: 'rm-board-room',
        roomNumber: 'BR-01',
        name: 'BOARD ROOM & CONFERENCE HALL',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 55.00,
        department: 'Executive Administration',
        category: 'hall',
        coordX: 45.0,
        coordY: 47.0,
        stairsInfo: 'Central Stairs',
        liftInfo: 'Central Lift',
        indoorDirections: 'Floor 2 central suite, situated between Dept Office and Central Stairs.',
        status: 'published'
      },
      {
        id: 'rm-210-211',
        roomNumber: '210-211',
        name: 'PHYSICS LAB',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 82.50,
        department: 'Basic Sciences & Humanities',
        category: 'lab',
        coordX: 30.0,
        coordY: 72.0,
        stairsInfo: 'Left Lobby Stairs',
        liftInfo: 'Left Lift',
        indoorDirections: 'Floor 2 south passage towards restrooms. Physics Lab is Rooms 210-211.',
        status: 'published'
      },
      {
        id: 'rm-216-217',
        roomNumber: '216-217',
        name: 'COMP/MAT LAB (COMPUTER & MATERIALS LAB)',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 82.50,
        department: 'Computer Science & Engineering',
        category: 'lab',
        coordX: 86.5,
        coordY: 73.0,
        stairsInfo: 'Right Lobby Stairs',
        liftInfo: 'Right Lift',
        indoorDirections: 'Take Right Stairs to Floor 2, enter east corridor. Lab 216-217 is on your right.',
        status: 'published'
      },
      {
        id: 'rm-218',
        roomNumber: '218',
        name: 'CLASSROOM 1',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 82.50,
        department: 'Computer Science & Engineering',
        category: 'classroom',
        coordX: 92.0,
        coordY: 57.5,
        stairsInfo: 'Right Lobby Stairs',
        liftInfo: 'Right Lift',
        indoorDirections: 'Floor 2 far eastern corner, adjacent to Computer Centre.',
        status: 'published'
      },
      {
        id: 'rm-219-220',
        roomNumber: '219-220',
        name: 'COMPUTER CENTRE (165 SQ. M.)',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 165.00,
        department: 'Computer Science & Engineering',
        category: 'lab',
        coordX: 82.5,
        coordY: 41.5,
        stairsInfo: 'Right Lobby Stairs',
        liftInfo: 'Right Lift',
        indoorDirections: 'Floor 2 northeast diagonal concourse. Double doors lead into high-speed Computing Labs 219-220.',
        status: 'published'
      },
      {
        id: 'rm-221-222',
        roomNumber: '221-222',
        name: 'CLASSROOM 2',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 82.50,
        department: 'Electronics & Communication',
        category: 'classroom',
        coordX: 71.0,
        coordY: 24.5,
        stairsInfo: 'Central or Right Stairs',
        liftInfo: 'Central Lift',
        indoorDirections: 'Floor 2 north wing, opposite Startup Hub.',
        status: 'published'
      },
      {
        id: 'rm-223',
        roomNumber: '223',
        name: 'STARTUP HUB (225 SQ. M.)',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 225.00,
        department: 'Innovation & Entrepreneurship Cell',
        category: 'facility',
        coordX: 55.5,
        coordY: 31.0,
        stairsInfo: 'Central Stairs to Floor 2',
        liftInfo: 'Central Lift',
        indoorDirections: 'Floor 2 central gallery directly above lobby rotunda.',
        status: 'published'
      },
      {
        id: 'rm-224',
        roomNumber: '224',
        name: 'CADD LAB (COMPUTER AIDED DESIGN)',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 90.00,
        department: 'Engineering Graphics & Design',
        category: 'lab',
        coordX: 59.5,
        coordY: 46.5,
        stairsInfo: 'Central Stairs',
        liftInfo: 'Central Lift',
        indoorDirections: 'Floor 2, east side of Central Stairs landing.',
        status: 'published'
      },
      {
        id: 'rm-225-226',
        roomNumber: '225-226',
        name: 'FACULTY ROOM (FLOOR 2)',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 82.50,
        department: 'Academic Faculty Staff',
        category: 'office',
        coordX: 59.5,
        coordY: 57.5,
        stairsInfo: 'Central or Right Stairs',
        liftInfo: 'Central Lift',
        indoorDirections: 'Floor 2 south-central section, opposite Faculty lounge.',
        status: 'published'
      },
      {
        id: 'rm-227-228',
        roomNumber: '227-228',
        name: 'EXAM CELL + CENTRAL STORE + UPS',
        floor: 2,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 82.50,
        department: 'Examinations & Infrastructure',
        category: 'office',
        coordX: 70.5,
        coordY: 73.0,
        stairsInfo: 'Right Lobby Stairs',
        liftInfo: 'Right Lift',
        indoorDirections: 'Floor 2 south passage next to male/female restrooms.',
        status: 'published'
      },

      // ================= FLOOR 3 ROOMS =================
      {
        id: 'rm-301-302',
        roomNumber: '301-302',
        name: 'RESEARCH CENTER',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 82.50,
        department: 'Research & Development',
        category: 'lab',
        coordX: 13.5,
        coordY: 77.0,
        stairsInfo: 'Left Lobby Stairs to Floor 3',
        liftInfo: 'Left Lift',
        indoorDirections: 'Floor 3, southwest corner at end of 7\'10" wide passage.',
        status: 'published'
      },
      {
        id: 'rm-303',
        roomNumber: '303',
        name: 'LECTURE HALL MCA 2',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 82.50,
        department: 'Master of Computer Applications (MCA)',
        category: 'classroom',
        coordX: 8.5,
        coordY: 61.5,
        stairsInfo: 'Left Lobby Stairs to Floor 3',
        liftInfo: 'Left Lift',
        indoorDirections: 'Floor 3 west wing, past Left Lift.',
        status: 'published'
      },
      {
        id: 'rm-304-305',
        roomNumber: '304-305',
        name: 'SEMINAR HALL - MCA',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 165.00,
        department: 'Master of Computer Applications (MCA)',
        category: 'hall',
        coordX: 19.5,
        coordY: 45.0,
        stairsInfo: 'Left Lobby Stairs to Floor 3',
        liftInfo: 'Left Lift',
        indoorDirections: 'Floor 3 diagonal west concourse, large double doors.',
        status: 'published'
      },
      {
        id: 'rm-306',
        roomNumber: '306',
        name: 'LECTURE HALL MCA 1',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 82.50,
        department: 'Master of Computer Applications (MCA)',
        category: 'classroom',
        coordX: 30.0,
        coordY: 28.0,
        stairsInfo: 'Central Stairs to Floor 3',
        liftInfo: 'Central Lift',
        indoorDirections: 'Floor 3 northwest corner next to Central Library.',
        status: 'published'
      },
      {
        id: 'rm-307',
        roomNumber: '307',
        name: 'CENTRAL LIBRARY (400 SQ. M.)',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 400.00,
        department: 'Library & Information Resource Center',
        category: 'facility',
        coordX: 50.0,
        coordY: 33.0,
        stairsInfo: 'Central Stairs lead directly to Central Library Entrance',
        liftInfo: 'Central Lift opens right in front of Central Library',
        indoorDirections: 'Floor 3, entire central north wing. Main library double doors are directly ahead of Central Stairs and Lift.',
        status: 'published'
      },
      {
        id: 'rm-308',
        roomNumber: '308',
        name: 'FACULTY ROOM (FLOOR 3)',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 82.50,
        department: 'Academic Faculty Staff',
        category: 'office',
        coordX: 40.5,
        coordY: 51.0,
        stairsInfo: 'Central Stairs to Floor 3',
        liftInfo: 'Central Lift',
        indoorDirections: 'West side of central stair landing on Floor 3.',
        status: 'published'
      },
      {
        id: 'rm-309',
        roomNumber: '309',
        name: 'MCA - FACULTY ROOM',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 90.00,
        department: 'Master of Computer Applications (MCA)',
        category: 'office',
        coordX: 40.5,
        coordY: 63.0,
        stairsInfo: 'Central Stairs or Left Stairs',
        liftInfo: 'Central Lift',
        indoorDirections: 'Floor 3 central-south suite, adjacent to west terrace.',
        status: 'published'
      },
      {
        id: 'rm-310-311',
        roomNumber: '310-311',
        name: 'TUTORIAL ROOM',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance1Id,
        areaSqM: 82.50,
        department: 'Basic Sciences & Engineering',
        category: 'classroom',
        coordX: 29.0,
        coordY: 78.0,
        stairsInfo: 'Left Lobby Stairs to Floor 3',
        liftInfo: 'Left Lift',
        indoorDirections: 'Floor 3 south corridor beside restrooms.',
        status: 'published'
      },
      {
        id: 'rm-316',
        roomNumber: '316',
        name: 'LANGUAGE LAB',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 40.33,
        department: 'Humanities & Communication',
        category: 'lab',
        coordX: 84.5,
        coordY: 81.5,
        stairsInfo: 'Right Lobby Stairs to Floor 3',
        liftInfo: 'Right Lift',
        indoorDirections: 'Floor 3 southeast wing beside Right Lobby staircase.',
        status: 'published'
      },
      {
        id: 'rm-317',
        roomNumber: '317',
        name: 'COMPUTER LAB MCA',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 40.33,
        department: 'Master of Computer Applications (MCA)',
        category: 'lab',
        coordX: 84.5,
        coordY: 74.0,
        stairsInfo: 'Right Lobby Stairs to Floor 3',
        liftInfo: 'Right Lift',
        indoorDirections: 'Floor 3 southeast wing, next to Language Lab.',
        status: 'published'
      },
      {
        id: 'rm-318',
        roomNumber: '318',
        name: 'LECTURE HALL 4',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 82.50,
        department: 'Electronics & Communication',
        category: 'classroom',
        coordX: 90.0,
        coordY: 61.5,
        stairsInfo: 'Right Lobby Stairs to Floor 3',
        liftInfo: 'Right Lift',
        indoorDirections: 'Floor 3 east wing, opposite Right Lift.',
        status: 'published'
      },
      {
        id: 'rm-319-320',
        roomNumber: '319-320',
        name: 'COMPUTER CENTRE - MCA (165 SQ. M.)',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 165.00,
        department: 'Master of Computer Applications (MCA)',
        category: 'lab',
        coordX: 80.5,
        coordY: 45.0,
        stairsInfo: 'Right Lobby Stairs from Entrance 2 to Floor 3',
        liftInfo: 'Right Lift',
        indoorDirections: 'Floor 3 northeast diagonal concourse.',
        status: 'published'
      },
      {
        id: 'rm-321-322',
        roomNumber: '321-322',
        name: 'LECTURE HALL 6',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 82.50,
        department: 'Artificial Intelligence & ML',
        category: 'classroom',
        coordX: 70.0,
        coordY: 28.0,
        stairsInfo: 'Central Stairs to Floor 3',
        liftInfo: 'Central Lift',
        indoorDirections: 'Floor 3 northeast wing next to Central Library.',
        status: 'published'
      },
      {
        id: 'rm-324',
        roomNumber: '324',
        name: 'EC LAB 2 (ELECTRONICS & COMMUNICATION)',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 90.00,
        department: 'Electronics & Communication',
        category: 'lab',
        coordX: 58.0,
        coordY: 51.0,
        stairsInfo: 'Central Stairs to Floor 3',
        liftInfo: 'Central Lift',
        indoorDirections: 'East side of central stair landing on Floor 3.',
        status: 'published'
      },
      {
        id: 'rm-325-326',
        roomNumber: '325-326',
        name: 'EC LAB 1 (ELECTRONICS & COMMUNICATION)',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 82.50,
        department: 'Electronics & Communication',
        category: 'lab',
        coordX: 58.0,
        coordY: 61.5,
        stairsInfo: 'Central Stairs or Right Stairs',
        liftInfo: 'Central Lift',
        indoorDirections: 'Floor 3 -> EC Lab 1 is adjacent to EC Lab 2 and East Terrace.',
        status: 'published'
      },
      {
        id: 'rm-327-328',
        roomNumber: '327-328',
        name: 'LECTURE HALL 5',
        floor: 3,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        preferredEntranceId: entrance2Id,
        areaSqM: 82.50,
        department: 'Artificial Intelligence & ML',
        category: 'classroom',
        coordX: 69.0,
        coordY: 78.0,
        stairsInfo: 'Right Lobby Stairs from Entrance 2',
        liftInfo: 'Right Lift',
        indoorDirections: 'Floor 3 south passage -> Lecture Hall 5 (Rooms 327-328).',
        status: 'published'
      }
    ];
  }

  // 5. Indoor Waypoint Nodes & Corridor Network (Floors 2 & 3)
  // Connects Entrance 1 (Lobby) -> Left Stairs, Central Stairs, Right Stairs -> Corridor Waypoints -> Rooms
  db.indoorNodes = [
    // Entrance 1 Ground Lobby
    { id: 'in-lobby-ent1', name: 'Entrance 1 (Lobby)', floor: 1, coordX: 20.0, coordY: 92.0, type: 'lobby' },

    // Floor 2 Vertical Circulation (Stairs & Lifts)
    { id: 'in-f2-stairs-left', name: 'Left Lobby Stairs (Floor 2)', floor: 2, coordX: 20.0, coordY: 88.0, type: 'stairs' },
    { id: 'in-f2-lift-left', name: 'Left Lift (Floor 2)', floor: 2, coordX: 25.0, coordY: 52.0, type: 'lift' },
    { id: 'in-f2-stairs-center', name: 'Central Stairs (Floor 2)', floor: 2, coordX: 50.0, coordY: 48.0, type: 'stairs' },
    { id: 'in-f2-lift-center', name: 'Central Lift (Floor 2)', floor: 2, coordX: 50.0, coordY: 48.0, type: 'lift' },
    { id: 'in-f2-stairs-right', name: 'Right Lobby Stairs (Floor 2)', floor: 2, coordX: 80.0, coordY: 88.0, type: 'stairs' },
    { id: 'in-f2-lift-right', name: 'Right Lift (Floor 2)', floor: 2, coordX: 75.0, coordY: 52.0, type: 'lift' },

    // Floor 2 Corridor Waypoints
    { id: 'in-f2-corridor-south-left', name: 'South-West Corridor', floor: 2, coordX: 20.0, coordY: 75.0, type: 'corridor' },
    { id: 'in-f2-corridor-west-wing', name: 'West Wing Corridor', floor: 2, coordX: 18.0, coordY: 55.0, type: 'corridor' },
    { id: 'in-f2-corridor-seminar', name: 'Seminar Hall Concourse', floor: 2, coordX: 23.0, coordY: 42.0, type: 'corridor' },
    { id: 'in-f2-corridor-nw', name: 'North-West Corridor', floor: 2, coordX: 30.5, coordY: 34.0, type: 'corridor' },
    { id: 'in-f2-corridor-north-center', name: 'North Central Concourse', floor: 2, coordX: 42.0, coordY: 38.0, type: 'corridor' },
    { id: 'in-f2-corridor-admin-foyer', name: 'Principal & Admin Foyer', floor: 2, coordX: 42.0, coordY: 55.0, type: 'corridor' },
    { id: 'in-f2-corridor-ne', name: 'North-East Corridor', floor: 2, coordX: 70.0, coordY: 34.0, type: 'corridor' },
    { id: 'in-f2-corridor-east-wing', name: 'East Wing Corridor', floor: 2, coordX: 82.0, coordY: 55.0, type: 'corridor' },
    { id: 'in-f2-corridor-south-right', name: 'South-East Corridor', floor: 2, coordX: 78.0, coordY: 75.0, type: 'corridor' },

    // Floor 3 Vertical Circulation
    { id: 'in-f3-stairs-left', name: 'Left Lobby Stairs (Floor 3)', floor: 3, coordX: 20.0, coordY: 88.0, type: 'stairs' },
    { id: 'in-f3-lift-left', name: 'Left Lift (Floor 3)', floor: 3, coordX: 25.0, coordY: 52.0, type: 'lift' },
    { id: 'in-f3-stairs-center', name: 'Central Stairs (Floor 3)', floor: 3, coordX: 50.0, coordY: 48.0, type: 'stairs' },
    { id: 'in-f3-lift-center', name: 'Central Lift (Floor 3)', floor: 3, coordX: 50.0, coordY: 48.0, type: 'lift' },
    { id: 'in-f3-stairs-right', name: 'Right Lobby Stairs (Floor 3)', floor: 3, coordX: 80.0, coordY: 88.0, type: 'stairs' },
    { id: 'in-f3-lift-right', name: 'Right Lift (Floor 3)', floor: 3, coordX: 75.0, coordY: 52.0, type: 'lift' },

    // Floor 3 Corridor Waypoints
    { id: 'in-f3-corridor-south-left', name: 'South-West Corridor (Floor 3)', floor: 3, coordX: 20.0, coordY: 75.0, type: 'corridor' },
    { id: 'in-f3-corridor-west-wing', name: 'West Wing Corridor (Floor 3)', floor: 3, coordX: 18.0, coordY: 55.0, type: 'corridor' },
    { id: 'in-f3-corridor-seminar', name: 'MCA Seminar Concourse', floor: 3, coordX: 23.0, coordY: 42.0, type: 'corridor' },
    { id: 'in-f3-corridor-nw', name: 'North-West Corridor (Floor 3)', floor: 3, coordX: 30.5, coordY: 34.0, type: 'corridor' },
    { id: 'in-f3-corridor-library-foyer', name: 'Central Library Foyer (Floor 3)', floor: 3, coordX: 50.0, coordY: 40.0, type: 'corridor' },
    { id: 'in-f3-corridor-center-south', name: 'MCA Faculty Concourse', floor: 3, coordX: 42.0, coordY: 55.0, type: 'corridor' },
    { id: 'in-f3-corridor-ne', name: 'North-East Corridor (Floor 3)', floor: 3, coordX: 70.0, coordY: 34.0, type: 'corridor' },
    { id: 'in-f3-corridor-east-wing', name: 'East Wing Corridor (Floor 3)', floor: 3, coordX: 82.0, coordY: 55.0, type: 'corridor' },
    { id: 'in-f3-corridor-south-right', name: 'South-East Corridor (Floor 3)', floor: 3, coordX: 78.0, coordY: 75.0, type: 'corridor' }
  ];

  // 6. Indoor Corridor Links & Inter-Floor Connections
  db.indoorEdges = [
    // Entrance 1 (Lobby) connects up to Floor 2 & 3 via Left Lobby Stairs & Central Stairs
    { id: 'in-edge-lobby-f2-left', from: 'in-lobby-ent1', to: 'in-f2-stairs-left', distance: 15, type: 'stairs', description: 'Take Left Lobby Stairs up to Floor 2' },
    { id: 'in-edge-lobby-f2-center', from: 'in-lobby-ent1', to: 'in-f2-stairs-center', distance: 25, type: 'stairs', description: 'Proceed across lobby to Central Stairs up to Floor 2' },
    { id: 'in-edge-lobby-f3-left', from: 'in-lobby-ent1', to: 'in-f3-stairs-left', distance: 28, type: 'stairs', description: 'Take Left Lobby Stairs up to Floor 3' },
    { id: 'in-edge-lobby-f3-center', from: 'in-lobby-ent1', to: 'in-f3-stairs-center', distance: 38, type: 'stairs', description: 'Take Central Stairs or Central Lift up to Floor 3' },

    // Floor 2 <-> Floor 3 Inter-floor connections (Stairs & Lifts)
    { id: 'in-edge-stairs-f2-f3-left', from: 'in-f2-stairs-left', to: 'in-f3-stairs-left', distance: 14, type: 'stairs', description: 'Take Left Lobby Stairs between Floor 2 and Floor 3' },
    { id: 'in-edge-stairs-f2-f3-center', from: 'in-f2-stairs-center', to: 'in-f3-stairs-center', distance: 14, type: 'stairs', description: 'Take Central Stairs between Floor 2 and Floor 3' },
    { id: 'in-edge-lift-f2-f3-center', from: 'in-f2-lift-center', to: 'in-f3-lift-center', distance: 10, type: 'lift', description: 'Take Central Lift between Floor 2 and Floor 3' },
    { id: 'in-edge-stairs-f2-f3-right', from: 'in-f2-stairs-right', to: 'in-f3-stairs-right', distance: 14, type: 'stairs', description: 'Take Right Lobby Stairs between Floor 2 and Floor 3' },

    // Floor 2 Internal Corridor Connections
    { id: 'in-f2-e1', from: 'in-f2-stairs-left', to: 'in-f2-corridor-south-left', distance: 12 },
    { id: 'in-f2-e2', from: 'in-f2-corridor-south-left', to: 'in-f2-corridor-west-wing', distance: 18 },
    { id: 'in-f2-e3', from: 'in-f2-corridor-west-wing', to: 'in-f2-lift-left', distance: 8 },
    { id: 'in-f2-e4', from: 'in-f2-corridor-west-wing', to: 'in-f2-corridor-seminar', distance: 15 },
    { id: 'in-f2-e5', from: 'in-f2-corridor-seminar', to: 'in-f2-corridor-nw', distance: 16 },
    { id: 'in-f2-e6', from: 'in-f2-corridor-nw', to: 'in-f2-corridor-north-center', distance: 18 },
    { id: 'in-f2-e7', from: 'in-f2-corridor-north-center', to: 'in-f2-stairs-center', distance: 12 },
    { id: 'in-f2-e8', from: 'in-f2-stairs-center', to: 'in-f2-corridor-admin-foyer', distance: 10 },
    { id: 'in-f2-e9', from: 'in-f2-stairs-center', to: 'in-f2-corridor-ne', distance: 20 },
    { id: 'in-f2-e10', from: 'in-f2-corridor-ne', to: 'in-f2-corridor-east-wing', distance: 18 },
    { id: 'in-f2-e11', from: 'in-f2-corridor-east-wing', to: 'in-f2-lift-right', distance: 8 },
    { id: 'in-f2-e12', from: 'in-f2-corridor-east-wing', to: 'in-f2-corridor-south-right', distance: 18 },
    { id: 'in-f2-e13', from: 'in-f2-corridor-south-right', to: 'in-f2-stairs-right', distance: 12 },
    { id: 'in-f2-e14', from: 'in-f2-corridor-admin-foyer', to: 'in-f2-corridor-south-left', distance: 24 },
    { id: 'in-f2-e15', from: 'in-f2-corridor-admin-foyer', to: 'in-f2-corridor-south-right', distance: 26 },

    // Floor 3 Internal Corridor Connections
    { id: 'in-f3-e1', from: 'in-f3-stairs-left', to: 'in-f3-corridor-south-left', distance: 12 },
    { id: 'in-f3-e2', from: 'in-f3-corridor-south-left', to: 'in-f3-corridor-west-wing', distance: 18 },
    { id: 'in-f3-e3', from: 'in-f3-corridor-west-wing', to: 'in-f3-lift-left', distance: 8 },
    { id: 'in-f3-e4', from: 'in-f3-corridor-west-wing', to: 'in-f3-corridor-seminar', distance: 15 },
    { id: 'in-f3-e5', from: 'in-f3-corridor-seminar', to: 'in-f3-corridor-nw', distance: 16 },
    { id: 'in-f3-e6', from: 'in-f3-corridor-nw', to: 'in-f3-corridor-library-foyer', distance: 20 },
    { id: 'in-f3-e7', from: 'in-f3-corridor-library-foyer', to: 'in-f3-stairs-center', distance: 10 },
    { id: 'in-f3-e8', from: 'in-f3-stairs-center', to: 'in-f3-corridor-center-south', distance: 10 },
    { id: 'in-f3-e9', from: 'in-f3-corridor-library-foyer', to: 'in-f3-corridor-ne', distance: 20 },
    { id: 'in-f3-e10', from: 'in-f3-corridor-ne', to: 'in-f3-corridor-east-wing', distance: 18 },
    { id: 'in-f3-e11', from: 'in-f3-corridor-east-wing', to: 'in-f3-lift-right', distance: 8 },
    { id: 'in-f3-e12', from: 'in-f3-corridor-east-wing', to: 'in-f3-corridor-south-right', distance: 18 },
    { id: 'in-f3-e13', from: 'in-f3-corridor-south-right', to: 'in-f3-stairs-right', distance: 12 },
    { id: 'in-f3-e14', from: 'in-f3-corridor-center-south', to: 'in-f3-corridor-south-left', distance: 24 },
    { id: 'in-f3-e15', from: 'in-f3-corridor-center-south', to: 'in-f3-corridor-south-right', distance: 26 }
  ];

  // 7. Ensure Floor Plans exist
  db.floorPlans = [
    {
      id: 'floor-2',
      buildingId: 'main-building',
      buildingName: 'AMBIT Main Academic Block',
      floorLevel: 2,
      name: 'Second Floor Plan',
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
      name: 'Third Floor Plan',
      image: '/assets/floor3.jpeg',
      area: '3040 SQ. M.',
      width: 1308,
      height: 832,
      published: true
    }
  ];

  saveDatabase();
  console.log('--- Migration Completed Successfully ---');
  console.log(`- Landmarks: ${db.landmarks.length}`);
  console.log(`- Rooms: ${db.rooms.length}`);
  console.log(`- Outdoor Nodes: ${db.pathNodes.length}, Edges: ${db.pathEdges.length}`);
  console.log(`- Indoor Nodes: ${db.indoorNodes.length}, Edges: ${db.indoorEdges.length}`);
}

module.exports = { runMigration };

if (require.main === module) {
  runMigration();
}
