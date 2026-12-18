const http = require('http');

async function testAllRequirements() {
  console.log('===========================================================');
  console.log('  AMBIT Campus Navigator - Requirements Verification Suite');
  console.log('===========================================================');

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
            resolve({ status: res.statusCode, data: JSON.parse(body), headers: res.headers });
          } catch (e) {
            resolve({ status: res.statusCode, raw: body, headers: res.headers });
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

  // -------------------------------------------------------------
  // TEST 1: RESET THE EXISTING CAMPUS DATA (Requirement 1)
  // -------------------------------------------------------------
  console.log('\n[1. DATA RESET VERIFICATION]');
  const lmsRes = await fetch(`${BASE}/api/campus/landmarks`);
  console.log('  - Public landmarks count:', lmsRes.data.length, '(expected: 0)');
  if (lmsRes.data.length !== 0) throw new Error('Data reset failed: landmarks not empty!');

  const rmsRes = await fetch(`${BASE}/api/campus/rooms`);
  console.log('  - Public rooms count:', rmsRes.data.length, '(expected: 0)');
  if (rmsRes.data.length !== 0) throw new Error('Data reset failed: rooms not empty!');

  const pathsRes = await fetch(`${BASE}/api/campus/paths`);
  console.log('  - Public outdoor path nodes count:', pathsRes.data.nodes.length, '(expected: 0)');
  console.log('  - Public outdoor path edges count:', pathsRes.data.edges.length, '(expected: 0)');
  if (pathsRes.data.nodes.length !== 0 || pathsRes.data.edges.length !== 0) {
    throw new Error('Data reset failed: paths not empty!');
  }

  const inPathsRes = await fetch(`${BASE}/api/campus/indoor-paths`);
  console.log('  - Public indoor nodes count:', inPathsRes.data.nodes.length, '(expected: 0)');
  console.log('  - Public indoor edges count:', inPathsRes.data.edges.length, '(expected: 0)');
  if (inPathsRes.data.nodes.length !== 0 || inPathsRes.data.edges.length !== 0) {
    throw new Error('Data reset failed: indoor paths not empty!');
  }

  // Floor plans kept
  const fpRes = await fetch(`${BASE}/api/campus/floorplans`);
  console.log('  - Floor plans preserved:', fpRes.data.length, '(expected: 2 - Floor 2 & Floor 3)');
  if (fpRes.data.length < 2) throw new Error('Floor plans missing!');

  console.log('  ✓ Requirement 1 Passed: Campus data cleanly reset to empty map.');

  // -------------------------------------------------------------
  // TEST 2: AUTHENTICATION & ACCESS CONTROL (Requirement 4 & 5)
  // -------------------------------------------------------------
  console.log('\n[2. AUTHENTICATION & GUEST ACCESS CONTROL]');

  // Guest write attempt must be blocked
  const guestWrite = await fetch(`${BASE}/api/admin/landmarks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { name: 'Hacker Gate', category: 'gate' }
  });
  console.log('  - Guest POST /api/admin/landmarks status:', guestWrite.status, '(expected: 401)');
  if (guestWrite.status !== 401) throw new Error('Guest was able to call admin write API!');

  // Admin login
  const adminLogin = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { email: 'admin@ambit.edu.in', password: 'Admin@AMBIT2026!' }
  });
  if (adminLogin.status !== 200 || !adminLogin.data.token) throw new Error('Admin login failed!');
  const adminToken = adminLogin.data.token;
  const adminHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${adminToken}`
  };
  console.log('  - Admin authenticated successfully (role: admin).');

  // Student login
  const studentLogin = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { email: 'student@ambit.edu.in', password: 'Student@AMBIT2026!' }
  });
  if (studentLogin.status !== 200 || studentLogin.data.user.role !== 'user') {
    throw new Error('Student login failed!');
  }
  console.log('  - Student authenticated successfully (role: user).');

  // Student attempting admin endpoint must be blocked (403)
  const studentWrite = await fetch(`${BASE}/api/admin/landmarks`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${studentLogin.data.token}`
    },
    body: { name: 'Student Added Gate', category: 'gate' }
  });
  console.log('  - Student POST /api/admin/landmarks status:', studentWrite.status, '(expected: 403)');
  if (studentWrite.status !== 403) throw new Error('Non-admin student bypassed role check!');

  console.log('  ✓ Requirement 5 Passed: Role-based admin access control verified.');

  // -------------------------------------------------------------
  // TEST 3: SEPARATE PAGES ROUTING (Requirement 4)
  // -------------------------------------------------------------
  console.log('\n[3. SEPARATE PAGES ROUTING]');
  const routesToTest = ['/', '/campus', '/login', '/admin', '/logout'];
  for (const r of routesToTest) {
    const pageRes = await fetch(`${BASE}${r}`);
    console.log(`  - GET ${r} status:`, pageRes.status);
    if (pageRes.status !== 200) throw new Error(`Route ${r} returned status ${pageRes.status}`);
  }
  console.log('  ✓ Requirement 4 Passed: All 5 separate routes return 200.');

  // -------------------------------------------------------------
  // TEST 4: ALL 19 CATEGORIES (Requirement 2)
  // -------------------------------------------------------------
  console.log('\n[4. CAMPUS CATEGORIES VERIFICATION]');
  const catsRes = await fetch(`${BASE}/api/campus/categories`);
  console.log('  - Categories count:', catsRes.data.length, '(expected: 19)');
  const requiredCategories = [
    'gate', 'entrance', 'lobby', 'classroom', 'lab', 'research',
    'library', 'office', 'seminar_hall', 'washroom', 'boys_cr', 'girls_cr',
    'canteen', 'xerox_shop', 'sitting_area', 'parking', 'stairs', 'lift', 'other'
  ];
  for (const c of requiredCategories) {
    if (!catsRes.data.some(cat => cat.id === c)) {
      throw new Error(`Missing required category: ${c}`);
    }
  }
  console.log('  ✓ Requirement 2 Passed: All 19 required categories present in database.');

  // -------------------------------------------------------------
  // TEST 5: 4 ENTRANCE-TO-LOBBY CONNECTIONS (Requirement 3)
  // -------------------------------------------------------------
  console.log('\n[5. ENTRANCE-TO-LOBBY CONNECTIONS (Requirement 3)]');
  const connRes = await fetch(`${BASE}/api/campus/entrance-connections`);
  console.log('  - Entrance connections count:', connRes.data.length, '(expected: 4)');
  if (connRes.data.length !== 4) throw new Error('Expected exactly 4 entrance-to-lobby links!');

  // Verify the exact 4 connections:
  const conn1 = connRes.data.find(c => c.entranceName === 'Front Entrance' && c.floor === 2);
  const conn2 = connRes.data.find(c => c.entranceName === 'Back Entrance' && c.floor === 2);
  const conn3 = connRes.data.find(c => c.entranceName === 'Front Entrance' && c.floor === 3);
  const conn4 = connRes.data.find(c => c.entranceName === 'Back Entrance' && c.floor === 3);

  if (!conn1 || !conn1.lobbyName.includes('Boys CR')) throw new Error('Conn 1: Front Entrance -> Floor 2 -> Boys CR mismatch!');
  if (!conn2 || !conn2.lobbyName.includes('Chemistry Lab')) throw new Error('Conn 2: Back Entrance -> Floor 2 -> Chemistry Lab mismatch!');
  if (!conn3 || !conn3.lobbyName.includes('Research Center')) throw new Error('Conn 3: Front Entrance -> Floor 3 -> Research Center mismatch!');
  if (!conn4 || !conn4.lobbyName.includes('Language Lab')) throw new Error('Conn 4: Back Entrance -> Floor 3 -> Language Lab mismatch!');

  console.log('  - Front Entrance ➔ Floor 2: ' + conn1.lobbyName + ' [Active: ' + conn1.active + ']');
  console.log('  - Back Entrance ➔ Floor 2: ' + conn2.lobbyName + ' [Active: ' + conn2.active + ']');
  console.log('  - Front Entrance ➔ Floor 3: ' + conn3.lobbyName + ' [Active: ' + conn3.active + ']');
  console.log('  - Back Entrance ➔ Floor 3: ' + conn4.lobbyName + ' [Active: ' + conn4.active + ']');
  console.log('  ✓ Requirement 3 Passed: Exact 4 entrance-to-lobby connections verified.');

  // -------------------------------------------------------------
  // TEST 6: ADMIN ADD, DRAW PATHS, DEPENDENCY CHECK & DELETE
  // -------------------------------------------------------------
  console.log('\n[6. ADMIN CRUD & DEPENDENCY PROTECTION TEST]');

  // Step 6a: Add outdoor entrance landmark
  const addLm = await fetch(`${BASE}/api/admin/landmarks`, {
    method: 'POST',
    headers: adminHeaders,
    body: {
      name: 'Test Front Entrance',
      category: 'entrance',
      categoryLabel: 'BUILDING ENTRANCE',
      lat: 15.8558,
      lng: 74.5764,
      status: 'published'
    }
  });
  if (addLm.status !== 201) throw new Error('Admin could not add landmark!');
  const testLmId = addLm.data.id;
  console.log('  - Created outdoor location:', addLm.data.name, '(ID:', testLmId, ')');

  // Step 6b: Add indoor room linked to this entrance
  const addRm = await fetch(`${BASE}/api/admin/rooms`, {
    method: 'POST',
    headers: adminHeaders,
    body: {
      name: 'Test Classroom 201',
      roomNumber: '201',
      floor: 2,
      category: 'classroom',
      preferredEntranceId: testLmId,
      coordX: 45.0,
      coordY: 55.0,
      status: 'published'
    }
  });
  if (addRm.status !== 201) throw new Error('Admin could not add indoor room!');
  const testRmId = addRm.data.id;
  console.log('  - Created indoor room:', addRm.data.name, '(ID:', testRmId, ')');

  // Step 6c: Test dependency check on landmark (should be blocked because Room 201 links to it!)
  const depCheck = await fetch(`${BASE}/api/admin/landmarks/${testLmId}/dependencies`, { headers: adminHeaders });
  console.log('  - Landmark dependency check hasDependencies:', depCheck.data.hasDependencies);
  if (!depCheck.data.hasDependencies || depCheck.data.dependencies.rooms.length === 0) {
    throw new Error('Dependency check failed: room link not detected!');
  }

  // Step 6d: Attempt delete without force - should return 400 CANNOT_DELETE_DEPENDENCY
  const deleteBlocked = await fetch(`${BASE}/api/admin/landmarks/${testLmId}`, {
    method: 'DELETE',
    headers: adminHeaders
  });
  console.log('  - Delete with active dependency status:', deleteBlocked.status, '(expected: 400)');
  if (deleteBlocked.status !== 400) throw new Error('Deletion should have been blocked!');

  // Step 6e: Delete the linked room first
  const delRm = await fetch(`${BASE}/api/admin/rooms/${testRmId}`, {
    method: 'DELETE',
    headers: adminHeaders
  });
  if (delRm.status !== 200) throw new Error('Could not delete test room!');
  console.log('  - Deleted test room cleanly.');

  // Step 6f: Now delete landmark (should succeed now that room is gone)
  const delLm = await fetch(`${BASE}/api/admin/landmarks/${testLmId}`, {
    method: 'DELETE',
    headers: adminHeaders
  });
  if (delLm.status !== 200) throw new Error('Could not delete unlinked test landmark!');
  console.log('  - Deleted test landmark cleanly.');

  // Verify map returns to empty state
  const cleanLms = await fetch(`${BASE}/api/campus/landmarks`);
  const cleanRms = await fetch(`${BASE}/api/campus/rooms`);
  if (cleanLms.data.length !== 0 || cleanRms.data.length !== 0) {
    throw new Error('Test data was not cleanly removed!');
  }
  console.log('  ✓ Requirement 2 & 6 Passed: Admin place on map, dependency protection, and cleanup verified.');

  console.log('\n===========================================================');
  console.log('  ALL REQUIREMENTS VERIFIED SUCCESSFULLY! ✓');
  console.log('===========================================================');
}

testAllRequirements().catch(err => {
  console.error('\n❌ Test Failure:', err);
  process.exit(1);
});
