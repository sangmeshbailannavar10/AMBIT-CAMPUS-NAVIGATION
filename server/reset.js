const { seedData } = require('./seed');
const { getDb } = require('./db');

async function main() {
  console.log('Resetting AMBIT campus data...');
  // Force reset campus data: removes landmarks, rooms, paths while preserving users and assets
  await seedData(true);
  const db = getDb();
  console.log('Reset complete:');
  console.log(`  Users: ${db.users.length}`);
  console.log(`  Floor plans: ${db.floorPlans.length}`);
  console.log(`  Landmarks: ${db.landmarks.length} (empty)`);
  console.log(`  Rooms: ${db.rooms.length} (empty)`);
  console.log(`  Path Nodes: ${db.pathNodes.length} (empty)`);
  console.log(`  Path Edges: ${db.pathEdges.length} (empty)`);
  console.log(`  Indoor Nodes: ${db.indoorNodes.length} (empty)`);
  console.log(`  Indoor Edges: ${db.indoorEdges.length} (empty)`);
  console.log(`  Entrance Connections: ${db.entranceLobbies.length} (ready for admin)`);
}

main().catch(console.error);
