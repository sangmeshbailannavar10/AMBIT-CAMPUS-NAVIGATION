// ============================================================
// AMBIT Campus Navigator - Comprehensive Room Seeder
// Seeds all rooms visible on Floor 2 and Floor 3 floor plans
// Also fixes room name typos and adds coordX/coordY for routing
// ============================================================

const { getDb, saveDatabase } = require('./db');
const { compileRoutingGraph } = require('./path-compiler');

// Floor plan coordinate mapping:
// x = 0 (left edge) to 100 (right edge) of the building footprint
// y = 0 (top/north) to 100 (bottom/south lobby level)
// Based on the building being ~76m wide and ~40m tall (3,040 sq.m per floor)

const FLOOR2_ROOMS = [
  // West Wing
  { id: 'rm-boys-cr-f2', roomNumber: 'R.NO.201', name: 'Boys CR', floor: 2, category: 'common_room', department: 'General', areaSqM: 40.33, coordX: 18.5, coordY: 78.5, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-girls-cr-f2', roomNumber: 'R.NO.202', name: 'Girls CR', floor: 2, category: 'common_room', department: 'General', areaSqM: 40.33, coordX: 18.5, coordY: 70.5, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-chemistry-lab-f2', roomNumber: 'R.NO.203', name: 'Chemistry Lab', floor: 2, category: 'lab', department: 'Chemistry', areaSqM: 82.5, coordX: 11.0, coordY: 66.5, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-seminar-hall-f2', roomNumber: 'R.NO.204-205', name: 'Seminar Hall', floor: 2, category: 'seminar_hall', department: 'General', areaSqM: 165.0, coordX: 18.0, coordY: 48.0, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-classroom3-f2', roomNumber: 'R.NO.206', name: 'Classroom 3', floor: 2, category: 'classroom', department: 'General', areaSqM: 82.5, coordX: 32.0, coordY: 32.0, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-office-f2', roomNumber: 'R.NO.207', name: 'Office', floor: 2, category: 'office', department: 'Administration', areaSqM: 135.0, coordX: 42.0, coordY: 25.0, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-dept-office-f2', roomNumber: 'R.NO.208', name: 'Dept Office', floor: 2, category: 'office', department: 'Administration', areaSqM: 90.0, coordX: 36.0, coordY: 46.0, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-adm-room-f2', roomNumber: 'R.NO.209', name: 'ADM Room', floor: 2, category: 'office', department: 'Administration', areaSqM: 60.0, coordX: 36.0, coordY: 55.5, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-physics-lab-f2', roomNumber: 'R.NO.210-211', name: 'Physics Lab', floor: 2, category: 'lab', department: 'Physics', areaSqM: 82.5, coordX: 32.0, coordY: 68.5, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  // East Wing  
  { id: 'rm-startup-hub-f2', roomNumber: 'R.NO.223', name: 'Startup Hub', floor: 2, category: 'lab', department: 'Innovation', areaSqM: 225.0, coordX: 59.0, coordY: 25.0, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-board-room-f2', roomNumber: 'R.NO.209B', name: 'Board Room', floor: 2, category: 'office', department: 'Administration', areaSqM: 90.0, coordX: 50.0, coordY: 46.0, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-cadd-lab-f2', roomNumber: 'R.NO.224', name: 'CADD Lab', floor: 2, category: 'lab', department: 'Engineering', areaSqM: 90.0, coordX: 65.0, coordY: 46.0, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-faculty-room-f2', roomNumber: 'R.NO.225-226', name: 'Faculty Room', floor: 2, category: 'office', department: 'General', areaSqM: 82.5, coordX: 65.0, coordY: 55.5, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-exam-store-f2', roomNumber: 'R.NO.227-228', name: 'Exam + Central Store UPS', floor: 2, category: 'store', department: 'Administration', areaSqM: 82.5, coordX: 76.0, coordY: 68.5, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-compmat-lab-f2', roomNumber: 'R.NO.216-217', name: 'Comp/Mat Lab', floor: 2, category: 'lab', department: 'Engineering', areaSqM: 82.5, coordX: 92.0, coordY: 68.5, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-computer-centre-f2', roomNumber: 'R.NO.219-220', name: 'Computer Centre', floor: 2, category: 'lab', department: 'Computer Science', areaSqM: 165.0, coordX: 90.0, coordY: 48.0, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-classroom2-f2', roomNumber: 'R.NO.221-222', name: 'Classroom 2', floor: 2, category: 'classroom', department: 'General', areaSqM: 82.5, coordX: 69.0, coordY: 32.0, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-classroom1-f2', roomNumber: 'R.NO.218', name: 'Classroom 1', floor: 2, category: 'classroom', department: 'General', areaSqM: 82.5, coordX: 92.0, coordY: 55.0, preferredEntranceId: 'lm-entrance-2', status: 'published' },
];

const FLOOR3_ROOMS = [
  // West Wing
  { id: 'rm-research-center-f3', roomNumber: 'R.NO.301-302', name: 'Research Center', floor: 3, category: 'lab', department: 'Research', areaSqM: 62.5, coordX: 11.0, coordY: 78.5, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-lh-mca2-f3', roomNumber: 'R.NO.303', name: 'Lecture Hall MCA 2', floor: 3, category: 'classroom', department: 'MCA', areaSqM: 82.5, coordX: 10.0, coordY: 68.5, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-seminar-mca-f3', roomNumber: 'R.NO.304-305', name: 'Seminar Hall-MCA', floor: 3, category: 'seminar_hall', department: 'MCA', areaSqM: 165.0, coordX: 18.0, coordY: 48.5, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-lh-mca1-f3', roomNumber: 'R.NO.306', name: 'Lecture Hall MCA 1', floor: 3, category: 'classroom', department: 'MCA', areaSqM: 82.5, coordX: 32.0, coordY: 32.0, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-library-f3', roomNumber: 'R.NO.307', name: 'Library', floor: 3, category: 'library', department: 'General', areaSqM: 400.0, coordX: 50.0, coordY: 25.0, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-faculty-room-f3', roomNumber: 'R.NO.308', name: 'Faculty Room', floor: 3, category: 'office', department: 'General', areaSqM: 82.5, coordX: 40.0, coordY: 46.0, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-mca-faculty-f3', roomNumber: 'R.NO.309', name: 'MCA Faculty Room', floor: 3, category: 'office', department: 'MCA', areaSqM: 90.0, coordX: 40.0, coordY: 55.5, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  { id: 'rm-tutorial-f3', roomNumber: 'R.NO.310-311', name: 'Tutorial Room', floor: 3, category: 'classroom', department: 'General', areaSqM: 62.5, coordX: 32.0, coordY: 68.5, preferredEntranceId: 'lm-entrance-1', status: 'published' },
  // East Wing
  { id: 'rm-lh6-f3', roomNumber: 'R.NO.321-322', name: 'Lecture Hall 6', floor: 3, category: 'classroom', department: 'General', areaSqM: 82.5, coordX: 69.0, coordY: 32.0, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-ec-lab2-f3', roomNumber: 'R.NO.324', name: 'EC Lab 2', floor: 3, category: 'lab', department: 'Electronics', areaSqM: 90.0, coordX: 65.0, coordY: 46.0, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-ec-lab1-f3', roomNumber: 'R.NO.325-326', name: 'EC Lab 1', floor: 3, category: 'lab', department: 'Electronics', areaSqM: 82.5, coordX: 65.0, coordY: 55.5, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-lh5-f3', roomNumber: 'R.NO.327-328', name: 'Lecture Hall 5', floor: 3, category: 'classroom', department: 'General', areaSqM: 82.5, coordX: 76.0, coordY: 68.5, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-computer-centre-mca-f3', roomNumber: 'R.NO.319-320', name: 'Computer Centre-MCA', floor: 3, category: 'lab', department: 'MCA', areaSqM: 165.0, coordX: 90.0, coordY: 48.5, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-lh4-f3', roomNumber: 'R.NO.318', name: 'Lecture Hall 4', floor: 3, category: 'classroom', department: 'General', areaSqM: 82.5, coordX: 91.0, coordY: 55.0, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-computer-lab-mca-f3', roomNumber: 'R.NO.317', name: 'Computer Lab MCA', floor: 3, category: 'lab', department: 'MCA', areaSqM: 46.33, coordX: 90.0, coordY: 68.5, preferredEntranceId: 'lm-entrance-2', status: 'published' },
  { id: 'rm-language-lab-f3', roomNumber: 'R.NO.316', name: 'Language Lab', floor: 3, category: 'lab', department: 'Languages', areaSqM: 46.33, coordX: 85.0, coordY: 78.0, preferredEntranceId: 'lm-entrance-2', status: 'published' },
];

function seedRooms() {
  const db = getDb();
  if (!db.rooms) db.rooms = [];

  // Fix existing room names
  const lh1 = db.rooms.find(r => r.id === 'rm-1795340774330');
  if (lh1) {
    lh1.name = 'Lecture Hall 1';
    lh1.roomNumber = 'R.NO.218';  // Classroom 1 / LH1 is at east end of Floor 2
    lh1.preferredEntranceId = 'lm-entrance-2'; // East lobby
    console.log('Fixed LH1 name');
  }

  // Fix Seminar Hall duplicate (rm-1795703337113 is same as rm-seminar-hall-f2)
  const sh1Legacy = db.rooms.find(r => r.id === 'rm-1795703337113');
  if (sh1Legacy) {
    sh1Legacy.name = 'Seminar Hall';
    sh1Legacy.roomNumber = 'R.NO.204-205';
    sh1Legacy.coordX = 18.0;
    sh1Legacy.coordY = 48.0;
    sh1Legacy.preferredEntranceId = 'lm-entrance-1';
    console.log('Fixed legacy SH1');
  }

  let added = 0;
  const allNewRooms = [...FLOOR2_ROOMS, ...FLOOR3_ROOMS];
  for (const room of allNewRooms) {
    if (!db.rooms.find(r => r.id === room.id)) {
      db.rooms.push({
        ...room,
        buildingId: 'main-building',
        buildingName: 'AMBIT Main Academic Block',
        stairsInfo: room.floor === 2 ? 'West or East staircase near lobby' : 'West or East staircase (Central stairs also available)',
        liftInfo: 'West Lift (near Seminar Hall) or East Lift (near Computer Centre)',
        indoorDirections: '',
      });
      added++;
    }
  }

  saveDatabase();
  console.log(`Seeded ${added} new rooms. Total rooms: ${db.rooms.length}`);

  // Recompile routing graph
  console.log('Recompiling routing graph...');
  compileRoutingGraph();
  const db2 = getDb();
  console.log(`Graph: ${db2.pathNodes.length} outdoor nodes, ${db2.pathEdges.length} outdoor edges`);
  console.log(`       ${db2.indoorNodes.length} indoor nodes, ${db2.indoorEdges.length} indoor edges`);
  console.log('Done!');
}

seedRooms();
