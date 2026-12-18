const http = require('http');

async function testRequirements() {
  console.log('--- Testing AMBIT Campus Navigator Requirements ---');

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

  // Login as admin
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { email: 'admin@ambit.edu.in', password: 'Admin@AMBIT2026!' }
  });
  if (login.status !== 200) throw new Error('Admin login failed');
  const token = login.data.token;
  const adminHeaders = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  };

  // Test 1: GET /api/campus/indoor-paths
  console.log('\n[Req 1] Checking Indoor Paths endpoint...');
  const indoorPaths = await fetch(`${BASE}/api/campus/indoor-paths`);
  console.log('Status:', indoorPaths.status, 'Nodes:', indoorPaths.data.nodes?.length, 'Edges:', indoorPaths.data.edges?.length);
  if (indoorPaths.status !== 200 || !indoorPaths.data.nodes || indoorPaths.data.nodes.length === 0) {
    throw new Error('Indoor paths endpoint failed!');
  }

  // Test 2: Dependency check for Entrance 1
  console.log('\n[Req 2] Testing Landmark Dependency Check on Entrance 1...');
  const lms = await fetch(`${BASE}/api/admin/landmarks`, { headers: adminHeaders });
  const entrance1 = lms.data.find(l => l.name.includes('Entrance 1') || l.category === 'entrance');
  if (!entrance1) throw new Error('Entrance 1 landmark not found');

  const depRes = await fetch(`${BASE}/api/admin/landmarks/${entrance1.id}/dependencies`, { headers: adminHeaders });
  console.log('Dependency Check Status:', depRes.status);
  console.log('Has Dependencies:', depRes.data.hasDependencies);
  console.log('Linked Rooms:', depRes.data.dependencies.rooms?.length);
  console.log('Linked Walking Edges:', depRes.data.dependencies.edges?.length);
  if (!depRes.data.hasDependencies) {
    throw new Error('Entrance 1 should have dependencies!');
  }

  // Test 3: Attempting to delete Entrance 1 should be blocked with 400
  console.log('\n[Req 3] Testing Blocked Deletion on Location with Dependencies...');
  const delBlocked = await fetch(`${BASE}/api/admin/landmarks/${entrance1.id}`, {
    method: 'DELETE',
    headers: adminHeaders
  });
  console.log('Delete Blocked Status:', delBlocked.status, 'Error Code:', delBlocked.data.error);
  if (delBlocked.status !== 400 || delBlocked.data.error !== 'CANNOT_DELETE_DEPENDENCY') {
    throw new Error('Deletion was not blocked as expected!');
  }

  // Test 4: Add New Location (without magnitude)
  console.log('\n[Req 4] Testing Add Location (No Magnitude field)...');
  const newLocRes = await fetch(`${BASE}/api/admin/landmarks`, {
    method: 'POST',
    headers: adminHeaders,
    body: {
      name: 'Test Temporary Landmark',
      category: 'facility',
      description: 'Temporary location for automated verification',
      lat: 15.85650,
      lng: 74.57650
    }
  });
  console.log('Add Location Status:', newLocRes.status, 'Created ID:', newLocRes.data.id);
  if (newLocRes.status !== 201) throw new Error('Add location failed');
  const createdId = newLocRes.data.id;

  // Test 5: Verify new location has no dependencies and can be safely deleted
  console.log('\n[Req 5] Testing Dependency Check on New Location and Successful Deletion...');
  const newLocDep = await fetch(`${BASE}/api/admin/landmarks/${createdId}/dependencies`, { headers: adminHeaders });
  console.log('New Loc Has Dependencies:', newLocDep.data.hasDependencies);
  if (newLocDep.data.hasDependencies) throw new Error('New location should have no dependencies');

  const delSuccess = await fetch(`${BASE}/api/admin/landmarks/${createdId}`, {
    method: 'DELETE',
    headers: adminHeaders
  });
  console.log('Delete Success Status:', delSuccess.status, 'Success:', delSuccess.data.success);
  if (delSuccess.status !== 200 || !delSuccess.data.success) {
    throw new Error('Safe deletion failed');
  }

  // Test 6: Verify deletion reflected in public /api/campus/landmarks
  const verifyPublic = await fetch(`${BASE}/api/campus/landmarks`);
  const stillExists = verifyPublic.data.some(l => l.id === createdId);
  console.log('Deleted Location gone from public API:', !stillExists);
  if (stillExists) throw new Error('Deleted location still in public API!');

  console.log('\n>>> ALL REQUIREMENT VERIFICATION TESTS PASSED! <<<');
}

testRequirements().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
