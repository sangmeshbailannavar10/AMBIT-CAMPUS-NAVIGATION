const http = require('http');
const fs = require('fs');
const vm = require('vm');
const path = require('path');

async function testAllPathRequirements() {
  console.log('===================================================================');
  console.log('  AMBIT Campus Navigator - Paths, Tracing & Routing Verification');
  console.log('===================================================================');

  const BASE = 'http://localhost:3000';

  function fetch(url, options = {}) {
    return new Promise((resolve, reject) => {
      const u = new URL(url);
      const req = http.request({
        hostname: u.hostname,
        port: u.port,
        path: u.pathname + u.search,
        method: options.method || 'GET',
        headers: options.headers || {}
      }, (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode, data: JSON.parse(body) });
          } catch (e) {
            resolve({ status: res.statusCode, raw: body });
          }
        });
      });
      req.on('error', reject);
      if (options.body) {
        req.write(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
      }
      req.end();
    });
  }

  // Load client CampusRouter inside VM sandbox to run exact browser-side routing checks
  const routingCode = fs.readFileSync(path.join(__dirname, '..', 'public', 'js', 'routing.js'), 'utf8');
  const sandbox = {};
  vm.runInNewContext(routingCode + '\nthis.CampusRouter = CampusRouter;', sandbox);
  const CampusRouter = sandbox.CampusRouter;

  // -------------------------------------------------------------
  // 1. PRESERVED DATA & CONFIG
  // -------------------------------------------------------------
  console.log('\n[1. PRESERVED ACCOUNTS, LOCATIONS & CONFIG]');
  const cfg = (await fetch(`${BASE}/api/campus/config`)).data;
  console.log('  - Map Provider:', cfg.mapProvider, '| Google Maps Key Active:', cfg.hasGoogleMapsKey);
  if (!cfg.hasGoogleMapsKey) throw new Error('API Key missing!');

  const landmarks = (await fetch(`${BASE}/api/campus/landmarks`)).data;
  const rooms = (await fetch(`${BASE}/api/campus/rooms`)).data;
  const outGraph = (await fetch(`${BASE}/api/campus/paths`)).data;
  const inGraph = (await fetch(`${BASE}/api/campus/indoor-paths`)).data;
  const walkwayPaths = (await fetch(`${BASE}/api/campus/walkway-paths`)).data;

  console.log(`  - Preserved Landmarks: ${landmarks.length}`);
  console.log(`  - Preserved Rooms: ${rooms.length} (${rooms.map(r => r.roomNumber + ' ' + r.name + ' [F' + r.floor + ']').join(', ')})`);
  console.log(`  - Compiled Paths: Outdoor=${walkwayPaths.outdoor.length}, Floor 2=${walkwayPaths.floor2.length}, Floor 3=${walkwayPaths.floor3.length}`);
  console.log(`  - Internal Graph: ${outGraph.nodes.length} outdoor junctions, ${inGraph.nodes.length} indoor corridor waypoints`);

  if (walkwayPaths.outdoor.length < 5 || walkwayPaths.floor2.length < 5 || walkwayPaths.floor3.length < 5) {
    throw new Error('Missing compiled blue-line paths!');
  }

  // -------------------------------------------------------------
  // 2. ADMIN LOGIN, DIAGNOSTICS & PATH EDITING PERSISTENCE
  // -------------------------------------------------------------
  console.log('\n[2. ADMIN PATH EDITING & DIAGNOSTICS]');
  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { email: 'admin@ambit.edu.in', password: 'Admin@AMBIT2026!' }
  });
  const token = loginRes.data.token;
  if (!token) throw new Error('Admin login failed!');
  const authHeaders = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` };

  const diag = (await fetch(`${BASE}/api/admin/walkway-paths/diagnostics`, { headers: authHeaders })).data;
  console.log(`  - Diagnostics flagged items: ${diag.flaggedConnections.length}`);
  diag.flaggedConnections.forEach(f => console.log(`    * [${f.type}] ${f.name}`));
  if (!diag.flaggedConnections.some(f => f.type === 'confirmation_needed')) {
    throw new Error('Missing Back Entrance Floor 2 confirmation flag!');
  }

  // Test Create, Edit, Persist & Delete a path
  const createPathRes = await fetch(`${BASE}/api/admin/walkway-paths`, {
    method: 'POST',
    headers: authHeaders,
    body: {
      name: 'QA Temporary Shortcut',
      layer: 'floor-2',
      coordinates: [{ x: 35.2, y: 41.5 }, { x: 50.0, y: 41.5 }]
    }
  });
  if (createPathRes.status !== 201) throw new Error('Failed to create path!');
  const createdPathId = createPathRes.data.path.id;

  const checkPaths = (await fetch(`${BASE}/api/campus/walkway-paths`)).data;
  if (!checkPaths.floor2.some(p => p.id === createdPathId)) throw new Error('Created path did not persist!');
  console.log('  - Created path persisted cleanly in database ✓');

  const editPathRes = await fetch(`${BASE}/api/admin/walkway-paths/${createdPathId}`, {
    method: 'PUT',
    headers: authHeaders,
    body: { name: 'QA Edited Shortcut', coordinates: [{ x: 35.2, y: 41.5 }, { x: 45.0, y: 41.5 }, { x: 50.0, y: 41.5 }] }
  });
  if (editPathRes.status !== 200 || editPathRes.data.path.name !== 'QA Edited Shortcut') {
    throw new Error('Failed to edit path!');
  }
  console.log('  - Edited path persisted cleanly ✓');

  const delPathRes = await fetch(`${BASE}/api/admin/walkway-paths/${createdPathId}`, {
    method: 'DELETE',
    headers: authHeaders
  });
  if (delPathRes.status !== 200) throw new Error('Failed to delete temporary path!');
  console.log('  - Cleaned up temporary path ✓');

  // -------------------------------------------------------------
  // 3. TEST ALL REQUIRED WALKING ROUTES
  // -------------------------------------------------------------
  console.log('\n[3. HOLISTIC ROUTING TEST SCENARIOS]');
  const gate1 = landmarks.find(l => l.name === 'Gate 1');
  const gate3 = landmarks.find(l => l.name === 'Gate 3');
  const canteen = landmarks.find(l => l.name === 'Canteen');
  const lectureHall = rooms.find(r => r.name.includes('Lecture Hall'));
  const seminarHall = rooms.find(r => r.name.includes('Seminar Hall'));

  const commonParams = {
    nodes: outGraph.nodes,
    edges: outGraph.edges,
    indoorNodes: inGraph.nodes,
    indoorEdges: inGraph.edges,
    landmarks,
    rooms
  };

  // Test A: Outdoor-only route (Gate 1 -> Canteen)
  const rOutdoor = CampusRouter.findCompleteShortestRoute({ fromId: gate1.id, toId: canteen.id, ...commonParams });
  console.log(`  - [Outdoor-Only] Gate 1 ➔ Canteen: ${rOutdoor.totalDistanceMeters}m (${rOutdoor.steps.length} steps) ✓`);
  if (rOutdoor.mode !== 'outdoor-only' || rOutdoor.totalDistanceMeters <= 0) throw new Error('Outdoor-only route failed!');

  // Test B: Gate 1 -> Lecture Hall (Floor 2) comparing BOTH entrances
  const rGate1ToLH = CampusRouter.findCompleteShortestRoute({ fromId: gate1.id, toId: lectureHall.id, ...commonParams });
  console.log(`  - [Gate 1 ➔ Lecture Hall] Chosen Entrance: ${rGate1ToLH.chosenEntrance.name} | Total: ${rGate1ToLH.totalDistanceMeters}m (${rGate1ToLH.outdoorDistanceMeters}m out + ~${rGate1ToLH.indoorDistanceMeters}m in) ✓`);
  if (rGate1ToLH.comparedEntrances) {
    rGate1ToLH.comparedEntrances.forEach(c => console.log(`      Compared ${c.name}: ${c.outdoorMeters}m out + ~${c.indoorMeters}m in = ${c.totalMeters}m total`));
  }

  // Test C: Route via Front Entrance (Gate 1 -> Seminar Hall, West Wing Floor 2)
  const rViaFront = CampusRouter.findCompleteShortestRoute({ fromId: gate1.id, toId: seminarHall.id, ...commonParams });
  console.log(`  - [Via Front Entrance] Gate 1 ➔ Seminar Hall: Chosen=${rViaFront.chosenEntrance.name}, Total=${rViaFront.totalDistanceMeters}m ✓`);
  if (!rViaFront.chosenEntrance.name.includes('Front')) throw new Error('Expected Front Entrance for Gate 1 -> Seminar Hall!');

  // Test D: Route via Back Entrance (Gate 3 -> Lecture Hall, East Wing Floor 2)
  const rViaBack = CampusRouter.findCompleteShortestRoute({ fromId: gate3.id, toId: lectureHall.id, ...commonParams });
  console.log(`  - [Via Back Entrance] Gate 3 ➔ Lecture Hall: Chosen=${rViaBack.chosenEntrance.name}, Total=${rViaBack.totalDistanceMeters}m ✓`);
  if (!rViaBack.chosenEntrance.name.includes('Back')) throw new Error('Expected Back Entrance for Gate 3 -> Lecture Hall!');

  // Test E: Indoor-only route (Seminar Hall Floor 2 -> Lecture Hall Floor 2)
  const rIndoorOnly = CampusRouter.findCompleteShortestRoute({ fromId: seminarHall.id, toId: lectureHall.id, ...commonParams });
  console.log(`  - [Indoor-Only F2] Seminar Hall ➔ Lecture Hall: ~${rIndoorOnly.totalDistanceMeters}m (${rIndoorOnly.steps.length} steps) ✓`);
  if (rIndoorOnly.mode !== 'indoor-only' || rIndoorOnly.totalDistanceMeters <= 0) throw new Error('Indoor-only route failed!');

  // Test F: Floor 2 -> Floor 3 route via Stairs (using temporary Floor 3 room in memory)
  const tempF3Room = {
    id: 'rm-temp-library-307',
    roomNumber: '307',
    name: 'Central Library',
    floor: 3,
    coordX: 50.0,
    coordY: 43.0,
    status: 'published'
  };
  const rF2ToF3 = CampusRouter.findCompleteShortestRoute({
    fromId: gate1.id,
    toId: tempF3Room.id,
    ...commonParams,
    rooms: [...rooms, tempF3Room]
  });
  console.log(`  - [Gate 1 ➔ Floor 3 Library] Chosen Entrance: ${rF2ToF3.chosenEntrance.name}, CrossFloor=${rF2ToF3.indoorSegment.crossFloor}, Total=~${rF2ToF3.totalDistanceMeters}m ✓`);
  if (!rF2ToF3.indoorSegment.crossFloor || !rF2ToF3.indoorSegment.coordinatesByFloor[2].length || !rF2ToF3.indoorSegment.coordinatesByFloor[3].length) {
    throw new Error('Floor 2 -> Floor 3 stair transition route missing Floor 2 or Floor 3 segment!');
  }

  console.log('\n===================================================================');
  console.log('  ALL PATHS, TRACING & ROUTING CHECKS PASSED! ✓');
  console.log('===================================================================');
}

testAllPathRequirements().catch(err => {
  console.error('\n❌ Verification Failure:', err);
  process.exit(1);
});
