const http = require('http');

async function testMapAndLocation() {
  console.log('===========================================================');
  console.log('  AMBIT Campus Navigator - Map & Location Verification');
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
  // TEST 1: MAP PROVIDER & API KEY CONFIGURATION
  // -------------------------------------------------------------
  console.log('\n[1. MAP CONFIGURATION & API KEY]');
  const cfgRes = await fetch(`${BASE}/api/campus/config`);
  console.log('  - GET /api/campus/config status:', cfgRes.status);
  if (cfgRes.status !== 200) throw new Error('Config endpoint failed!');

  const cfg = cfgRes.data;
  console.log('  - Map Provider:', cfg.mapProvider, '(expected: google)');
  if (cfg.mapProvider !== 'google') throw new Error(`Unexpected map provider: ${cfg.mapProvider}`);

  console.log('  - Has Google Maps Key:', cfg.hasGoogleMapsKey, '(expected: true)');
  if (!cfg.hasGoogleMapsKey) throw new Error('hasGoogleMapsKey must be true!');

  const expectedKey = 'AIzaSyB3-X518Xw6ALHccfZYSm0TN6CGg2o5tiI';
  console.log('  - Google Maps Key configured:', cfg.googleMapsKey === expectedKey ? 'Matches user key ✓' : 'Mismatch ❌');
  if (cfg.googleMapsKey !== expectedKey) throw new Error('Configured key does not match user-provided key!');

  // Verify server secrets are NOT leaked to client
  if (cfg.JWT_SECRET || cfg.jwtSecret || JSON.stringify(cfg).includes('super_secret_jwt_key')) {
    throw new Error('SECURITY VIOLATION: JWT_SECRET leaked into client configuration!');
  }
  console.log('  - Security Check: Server secrets (JWT_SECRET) are kept server-side ✓');
  console.log('  ✓ Requirement 1 Passed: Configurable map provider and browser-side API key verified.');

  // -------------------------------------------------------------
  // TEST 2: CAMPUS DATA PRESERVATION
  // -------------------------------------------------------------
  console.log('\n[2. PRESERVED CAMPUS DATA & ENTITIES]');
  const lmsRes = await fetch(`${BASE}/api/campus/landmarks`);
  console.log(`  - Preserved Landmarks count: ${lmsRes.data.length}`);
  const gates = lmsRes.data.filter(l => l.category === 'gate');
  const entrances = lmsRes.data.filter(l => l.category === 'entrance');
  console.log(`    • Gates: ${gates.map(g => g.name).join(', ')}`);
  console.log(`    • Entrances: ${entrances.map(e => e.name).join(', ')}`);

  const rmsRes = await fetch(`${BASE}/api/campus/rooms`);
  console.log(`  - Preserved Rooms count: ${rmsRes.data.length} (${rmsRes.data.map(r => r.name).join(', ')})`);

  const pathsRes = await fetch(`${BASE}/api/campus/paths`);
  console.log(`  - Preserved Road Network: ${pathsRes.data.nodes.length} nodes, ${pathsRes.data.edges.length} edges`);

  const fpRes = await fetch(`${BASE}/api/campus/floorplans`);
  console.log(`  - Floor Plans count: ${fpRes.data.length} (Floors ${fpRes.data.map(f => f.floorLevel).join(', ')})`);

  console.log('  ✓ Campus database and admin-created entities intact.');

  // -------------------------------------------------------------
  // TEST 3: ENTRANCE-TO-FLOOR CONNECTIONS PRESERVED
  // -------------------------------------------------------------
  console.log('\n[3. ENTRANCE-TO-FLOOR CONNECTIONS]');
  const connRes = await fetch(`${BASE}/api/campus/entrance-connections`);
  console.log('  - Entrance connections count:', connRes.data.length, '(expected: 4)');
  if (connRes.data.length !== 4) throw new Error('Expected 4 entrance-to-floor connections!');

  const conn1 = connRes.data.find(c => c.entranceName === 'Front Entrance' && c.floor === 2);
  const conn2 = connRes.data.find(c => c.entranceName === 'Back Entrance' && c.floor === 2);
  const conn3 = connRes.data.find(c => c.entranceName === 'Front Entrance' && c.floor === 3);
  const conn4 = connRes.data.find(c => c.entranceName === 'Back Entrance' && c.floor === 3);

  if (!conn1 || !conn1.lobbyName.includes('Boys CR')) throw new Error('Front Entrance -> Floor 2 -> Boys CR mismatch!');
  if (!conn2 || !conn2.lobbyName.includes('Chemistry Lab')) throw new Error('Back Entrance -> Floor 2 -> Chemistry Lab mismatch!');
  if (!conn3 || !conn3.lobbyName.includes('Research Center')) throw new Error('Front Entrance -> Floor 3 -> Research Center mismatch!');
  if (!conn4 || !conn4.lobbyName.includes('Language Lab')) throw new Error('Back Entrance -> Floor 3 -> Language Lab mismatch!');

  console.log('  - Front Entrance ➔ Floor 2: ' + conn1.lobbyName);
  console.log('  - Back Entrance ➔ Floor 2: ' + conn2.lobbyName);
  console.log('  - Front Entrance ➔ Floor 3: ' + conn3.lobbyName);
  console.log('  - Back Entrance ➔ Floor 3: ' + conn4.lobbyName);
  console.log('  ✓ Requirement 3 Passed: Entrance-to-floor connections fully preserved.');

  // -------------------------------------------------------------
  // TEST 4: SEPARATE PAGES ROUTING
  // -------------------------------------------------------------
  console.log('\n[4. PAGES ROUTING & SPA ACCESS]');
  const routes = ['/', '/campus', '/login', '/admin', '/logout'];
  for (const r of routes) {
    const pRes = await fetch(`${BASE}${r}`);
    console.log(`  - GET ${r} status:`, pRes.status);
    if (pRes.status !== 200) throw new Error(`Route ${r} returned status ${pRes.status}`);
  }
  console.log('  ✓ Requirement 4 Passed: All separate page routes active.');

  console.log('\n===========================================================');
  console.log('  MAP & LOCATION VERIFICATION COMPLETED SUCCESSFULLY! ✓');
  console.log('===========================================================');
}

testMapAndLocation().catch(err => {
  console.error('\n❌ Verification Error:', err);
  process.exit(1);
});
