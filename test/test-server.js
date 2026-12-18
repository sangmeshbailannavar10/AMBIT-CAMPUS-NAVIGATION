const http = require('http');

async function runTests() {
  console.log('--- Starting AMBIT Campus Navigator Automated Tests ---');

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

  // 1. Health
  console.log('\n1. Checking /api/health...');
  const health = await fetch(`${BASE}/api/health`);
  console.log('Status:', health.status, 'Response:', health.data);
  if (health.status !== 200 || health.data.status !== 'online') throw new Error('Health check failed');

  // 2. Config
  console.log('\n2. Checking /api/campus/config...');
  const config = await fetch(`${BASE}/api/campus/config`);
  console.log('Status:', config.status, 'Campus Name:', config.data.config.campusName);
  if (config.status !== 200) throw new Error('Config check failed');

  // 3. Landmarks
  console.log('\n3. Checking /api/campus/landmarks...');
  const landmarks = await fetch(`${BASE}/api/campus/landmarks`);
  console.log('Published Landmarks count:', landmarks.data.length);
  const names = landmarks.data.map(l => l.name);
  console.log('Sample Landmarks:', names.slice(0, 5));
  if (!names.some(n => n.includes('Gate 1')) || !names.some(n => n.includes('Canteen'))) {
    throw new Error('Missing core landmarks!');
  }

  // 4. Rooms
  console.log('\n4. Checking /api/campus/rooms...');
  const rooms = await fetch(`${BASE}/api/campus/rooms`);
  console.log('Published Rooms count:', rooms.data.length);
  const roomNames = rooms.data.map(r => `${r.roomNumber}: ${r.name}`);
  console.log('Sample Rooms:', roomNames.slice(0, 4));
  if (!rooms.data.some(r => r.roomNumber === '203')) throw new Error('Room 203 Chemistry Lab missing!');
  if (!rooms.data.some(r => r.roomNumber === '307')) throw new Error('Room 307 Library missing!');

  // 5. Walking Route Calculation (Gate 1 to Entrance 1)
  console.log('\n5. Checking Walking Route Calculation (Gate 1 -> Entrance 1)...');
  const route1 = await fetch(`${BASE}/api/campus/route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { fromId: 'lm-gate-1', toId: 'lm-entrance-1' }
  });
  console.log('Route 1 Status:', route1.status);
  console.log('Distance:', route1.data.totalDistanceMeters, 'm | Time:', route1.data.estimatedTimeMinutes, 'mins | Steps:', route1.data.steps.length);
  if (route1.status !== 200 || route1.data.totalDistanceMeters <= 0) throw new Error('Route 1 calculation failed');

  // 6. Walking Route Outdoor to Indoor (Gate 1 -> Room 203 Chemistry Lab)
  console.log('\n6. Checking Outdoor to Indoor Route (Gate 1 -> Room 203 Chemistry Lab)...');
  const route2 = await fetch(`${BASE}/api/campus/route`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { fromId: 'lm-gate-1', toId: 'rm-203' }
  });
  console.log('Route 2 Status:', route2.status);
  console.log('Distance to Entrance:', route2.data.totalDistanceMeters, 'm');
  console.log('Indoor Guidance:', route2.data.indoorGuidance ? 'Attached ✓' : 'Missing ✗');
  console.log('Indoor Target:', route2.data.indoorGuidance?.roomNumber, route2.data.indoorGuidance?.stairs);
  if (!route2.data.indoorGuidance) throw new Error('Indoor guidance missing for classroom destination!');

  // 7. Auth Login (Admin & User)
  console.log('\n7. Checking Authentication Login (Admin)...');
  const loginRes = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { email: 'admin@ambit.edu.in', password: 'Admin@AMBIT2026!' }
  });
  console.log('Admin Login Status:', loginRes.status, 'Success:', loginRes.data.success, 'Role:', loginRes.data.user?.role);
  if (loginRes.status !== 200 || loginRes.data.user.role !== 'admin') throw new Error('Admin login failed');
  const adminToken = loginRes.data.token;

  // 8. Admin Security - Unauthorized Access Blocked
  console.log('\n8. Checking Admin Security Protection (Unauthorized access)...');
  const unauthRes = await fetch(`${BASE}/api/admin/audit`);
  console.log('Unauthenticated status:', unauthRes.status, '(Expected 401)');
  if (unauthRes.status !== 401) throw new Error('Admin route was not protected!');

  // 9. Admin Audit with Token
  console.log('\n9. Checking Admin Audit with Token...');
  const auditRes = await fetch(`${BASE}/api/admin/audit`, {
    headers: { 'Authorization': `Bearer ${adminToken}` }
  });
  console.log('Admin Audit Status:', auditRes.status);
  console.log('Audit Summary:', auditRes.data.summary);
  if (auditRes.status !== 200) throw new Error('Admin audit failed');

  console.log('\n>>> ALL 9 CORE SYSTEM TESTS PASSED SUCCESSFULLY! <<<\n');
}

module.exports = { runTests };

if (require.main === module) {
  runTests().then(() => process.exit(0)).catch(err => {
    console.error('Test error:', err);
    process.exit(1);
  });
}
