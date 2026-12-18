/**
 * AMBIT Campus Navigator - Road Network Fix Script
 * 
 * This script:
 * 1. Reads the existing DB (preserving admin-placed landmark GPS coordinates)
 * 2. Updates pathNodes to match admin-placed landmark coordinates
 * 3. Adds all road edges connecting the nodes (following the red sketch)
 * 4. Updates landmark nodeId references
 * 5. Saves the database
 * 
 * Road network based on user's annotated satellite sketch (red lines):
 * - North road: Gate1 → [mid] → junction → Xerox Shop → Canteen → Gate 2
 * - West road: Gate1 → [mid] → Sitting Area → [south] 
 * - East road: Gate2 → [east-curve1] → [east-curve2] → Gate3 → [east-south] → Entrance2
 * - Central junction → Flag Post → Entrance1
 * - South road: Entrance2 → [bend] → Entrance1 (south arc)
 */

const path = require('path');
const fs = require('fs');

const DB_PATH = path.join(__dirname, '..', 'data', 'campus.json');

function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const phi1 = lat1 * Math.PI / 180;
  const phi2 = lat2 * Math.PI / 180;
  const deltaPhi = (lat2 - lat1) * Math.PI / 180;
  const deltaLambda = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(deltaPhi / 2) ** 2 +
            Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function dist(n1, n2) {
  return Math.round(haversine(n1.lat, n1.lng, n2.lat, n2.lng));
}

function makeEdge(id, from, to, nodes) {
  const n1 = nodes.find(n => n.id === from);
  const n2 = nodes.find(n => n.id === to);
  if (!n1 || !n2) {
    console.warn(`  ⚠ Edge ${id}: node not found (${from} or ${to})`);
    return null;
  }
  return {
    id,
    from,
    to,
    distance: dist(n1, n2),
    surface: 'paved',
    status: 'published'
  };
}

async function fixRoadNetwork() {
  console.log('Loading database...');
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  const db = JSON.parse(raw);

  console.log(`Current DB: ${db.landmarks.length} landmarks, ${db.pathNodes.length} nodes, ${db.pathEdges.length} edges`);

  // ============================================================
  // STEP 1: Identify admin-placed landmark GPS coordinates
  // These are the REAL coordinates the admin placed on the map
  // ============================================================
  const adminLandmarks = {};
  for (const lm of db.landmarks) {
    if (lm.lat && lm.lng) {
      adminLandmarks[lm.name.toLowerCase().trim()] = { lat: lm.lat, lng: lm.lng, id: lm.id, name: lm.name };
    }
  }
  console.log('Admin-placed landmarks:');
  for (const [k, v] of Object.entries(adminLandmarks)) {
    console.log(`  ${v.name}: ${v.lat}, ${v.lng}`);
  }

  // ============================================================
  // STEP 2: Build the definitive road node list
  // Use admin-placed GPS coords where available, keep existing ones
  // ============================================================

  // Helper: get coord from admin-placed landmark by name pattern
  function getAdminCoord(namePatterns) {
    for (const pattern of namePatterns) {
      for (const [k, v] of Object.entries(adminLandmarks)) {
        if (k.includes(pattern.toLowerCase())) return { lat: v.lat, lng: v.lng };
      }
    }
    return null;
  }

  // Admin-placed coordinates (from DB)
  const gate1Coord = getAdminCoord(['gate 1', 'gate1']) || { lat: 15.857495, lng: 74.57589 };
  const gate2Coord = getAdminCoord(['gate 2', 'gate2']) || { lat: 15.856607, lng: 74.57735 };
  const gate3Coord = getAdminCoord(['gate 3', 'gate3']) || { lat: 15.855766, lng: 74.57816 };
  const canteenCoord = getAdminCoord(['canteen']) || { lat: 15.856659, lng: 74.57711 };
  const xeroxCoord = getAdminCoord(['xerox']) || { lat: 15.856628, lng: 74.57698 };
  const sittingCoord = getAdminCoord(['sitting']) || { lat: 15.856298, lng: 74.57593 };
  const flagPostCoord = getAdminCoord(['flag']) || { lat: 15.856013, lng: 74.57605 };

  // Find front/back entrance from admin-placed landmarks
  const frontEntranceCoord = getAdminCoord(['front entrance', 'entrance 1']) || { lat: 15.855772, lng: 74.57638 };
  const backEntranceCoord = getAdminCoord(['back entrance', 'entrance 2']) || { lat: 15.854915, lng: 74.57748 };

  // Log what we found
  console.log('\nResolved coordinates:');
  console.log(`  Gate 1: ${gate1Coord.lat}, ${gate1Coord.lng}`);
  console.log(`  Gate 2: ${gate2Coord.lat}, ${gate2Coord.lng}`);
  console.log(`  Gate 3: ${gate3Coord.lat}, ${gate3Coord.lng}`);
  console.log(`  Front Entrance: ${frontEntranceCoord.lat}, ${frontEntranceCoord.lng}`);
  console.log(`  Back Entrance: ${backEntranceCoord.lat}, ${backEntranceCoord.lng}`);

  // ============================================================
  // STEP 3: Define the full road node network
  //
  // Road layout from red sketch (satellite view):
  //
  //  9(Gate1) [top-left]
  //    |
  //    | (south, west road)
  //    |
  //  [junc-main-west] --------east------- [xerox] - [canteen] - [gate2] 1
  //    |
  //    |  (south, west road continues)
  //    |
  //  4(Sitting Area)
  //    |   \
  //    |    \---east---> 5(Flag Post)---> 8(Entrance1/Front Entrance)
  //    |
  //  [poly-south]  (southward, west boundary)
  //
  //  Gate2 1 --east--> [east-curve1] --east--> [east-curve2] 
  //                                              --> 6(Gate3) --south--> [east-south1]
  //                                                                        --> [east-south2] 
  //                                                                            --> [south-bend]
  //                                                                                --> 7(Entrance2/Back Entrance)
  //  
  //  Entrance2 7 --west--> [south-road-mid] --west--> Entrance1 8
  // ============================================================

  // The definitive node list - ordered by their role in the network
  const pathNodes = [
    // === GATE 1 & WEST ROAD ===
    {
      id: 'node-gate-1',
      name: 'Gate 1 (Shindoli Road)',
      lat: gate1Coord.lat,
      lng: gate1Coord.lng,
      type: 'gate'
    },
    {
      id: 'node-gate-1-mid',
      name: 'Gate 1 Access Road',
      lat: (gate1Coord.lat + 15.85665) / 2,  // midpoint going south
      lng: gate1Coord.lng + 0.00003,
      type: 'road'
    },

    // === MAIN NORTH JUNCTION (where west road meets north road) ===
    {
      id: 'node-junc-main-west',
      name: 'Main North Road Junction',
      lat: 15.85665,
      lng: 74.57591,
      type: 'junction'
    },

    // === NORTH ROAD: Junction → Xerox → Canteen → Gate 2 ===
    {
      id: 'node-xerox',
      name: 'Xerox Shop',
      lat: xeroxCoord.lat,
      lng: xeroxCoord.lng,
      type: 'facility'
    },
    {
      id: 'node-canteen',
      name: 'Canteen',
      lat: canteenCoord.lat,
      lng: canteenCoord.lng,
      type: 'facility'
    },
    {
      id: 'node-gate-2',
      name: 'Gate 2',
      lat: gate2Coord.lat,
      lng: gate2Coord.lng,
      type: 'gate'
    },

    // === WEST ROAD: Junction → Sitting Area → South ===
    {
      id: 'node-sitting-area',
      name: 'Sitting Area',
      lat: sittingCoord.lat,
      lng: sittingCoord.lng,
      type: 'facility'
    },
    {
      id: 'node-poly-south',
      name: 'West Boundary Road (South)',
      lat: 15.85516,
      lng: 74.57543,
      type: 'road'
    },

    // === CENTRAL COURTYARD: Sitting Area → Flag Post → Front Entrance ===
    {
      id: 'node-front-curve',
      name: 'Courtyard Approach Road',
      lat: 15.85600,
      lng: 74.57610,
      type: 'road'
    },
    {
      id: 'node-flag-post',
      name: 'Flag Post Plaza',
      lat: flagPostCoord.lat,
      lng: flagPostCoord.lng,
      type: 'facility'
    },
    {
      id: 'node-entrance-1',
      name: 'Front Entrance (Entrance 1)',
      lat: frontEntranceCoord.lat,
      lng: frontEntranceCoord.lng,
      type: 'entrance'
    },

    // === EAST ROAD: Gate 2 → East Curves → Gate 3 ===
    {
      id: 'node-east-curve-1',
      name: 'East Road (North Curve)',
      lat: 15.85640,
      lng: 74.57765,
      type: 'road'
    },
    {
      id: 'node-east-curve-2',
      name: 'East Road (Mid Junction)',
      lat: 15.85610,
      lng: 74.57790,
      type: 'road'
    },
    {
      id: 'node-gate-3',
      name: 'Gate 3',
      lat: gate3Coord.lat,
      lng: gate3Coord.lng,
      type: 'gate'
    },
    {
      id: 'node-east-south-1',
      name: 'East Road (South Curve)',
      lat: 15.85545,
      lng: 74.57810,
      type: 'road'
    },
    {
      id: 'node-east-south-2',
      name: 'Hospital Approach Road',
      lat: 15.85515,
      lng: 74.57795,
      type: 'road'
    },
    {
      id: 'node-south-bend',
      name: 'South Road Bend',
      lat: 15.85493,
      lng: 74.57775,
      type: 'road'
    },

    // === BACK ENTRANCE (Entrance 2) ===
    {
      id: 'node-entrance-2',
      name: 'Back Entrance (Entrance 2)',
      lat: backEntranceCoord.lat,
      lng: backEntranceCoord.lng,
      type: 'entrance'
    },

    // === SOUTH ROAD: Back Entrance → Front Entrance ===
    {
      id: 'node-south-road-mid',
      name: 'South Campus Road (Mid)',
      lat: (frontEntranceCoord.lat + backEntranceCoord.lat) / 2,
      lng: (frontEntranceCoord.lng + backEntranceCoord.lng) / 2,
      type: 'road'
    }
  ];

  // ============================================================
  // STEP 4: Define road edges (the red roads from sketch)
  //
  // Connections:
  // NORTH ROAD:   gate-1 → gate-1-mid → junc-main-west → xerox → canteen → gate-2
  // WEST ROAD:    junc-main-west → sitting-area → poly-south
  // CENTRAL:      sitting-area → front-curve → flag-post → entrance-1
  // EAST ROAD:    gate-2 → east-curve-1 → east-curve-2 → gate-3 → east-south-1 → east-south-2 → south-bend → entrance-2
  // SOUTH ROAD:   entrance-2 → south-road-mid → entrance-1
  // ============================================================

  const edgeDefinitions = [
    // --- NORTH ROAD ---
    ['edge-n1', 'node-gate-1', 'node-gate-1-mid'],
    ['edge-n2', 'node-gate-1-mid', 'node-junc-main-west'],
    ['edge-n3', 'node-junc-main-west', 'node-xerox'],
    ['edge-n4', 'node-xerox', 'node-canteen'],
    ['edge-n5', 'node-canteen', 'node-gate-2'],

    // --- WEST ROAD (south from main junction) ---
    ['edge-w1', 'node-junc-main-west', 'node-sitting-area'],
    ['edge-w2', 'node-sitting-area', 'node-poly-south'],

    // --- CENTRAL COURTYARD ROAD ---
    ['edge-c1', 'node-sitting-area', 'node-front-curve'],
    ['edge-c2', 'node-front-curve', 'node-flag-post'],
    ['edge-c3', 'node-flag-post', 'node-entrance-1'],

    // --- EAST ROAD ---
    ['edge-e1', 'node-gate-2', 'node-east-curve-1'],
    ['edge-e2', 'node-east-curve-1', 'node-east-curve-2'],
    ['edge-e3', 'node-east-curve-2', 'node-gate-3'],
    ['edge-e4', 'node-gate-3', 'node-east-south-1'],
    ['edge-e5', 'node-east-south-1', 'node-east-south-2'],
    ['edge-e6', 'node-east-south-2', 'node-south-bend'],
    ['edge-e7', 'node-south-bend', 'node-entrance-2'],

    // --- SOUTH ROAD: Back Entrance → Front Entrance ---
    ['edge-s1', 'node-entrance-2', 'node-south-road-mid'],
    ['edge-s2', 'node-south-road-mid', 'node-entrance-1'],
  ];

  const pathEdges = [];
  for (const [id, from, to] of edgeDefinitions) {
    const edge = makeEdge(id, from, to, pathNodes);
    if (edge) {
      pathEdges.push(edge);
      console.log(`  ✓ Edge ${id}: ${from} → ${to} (${edge.distance}m)`);
    }
  }

  // ============================================================
  // STEP 5: Update landmark nodeId references
  // Map admin-placed landmarks to their corresponding path node IDs
  // ============================================================
  const landmarkNodeMap = {
    'gate 1': 'node-gate-1',
    'gate 2': 'node-gate-2',
    'gate 3': 'node-gate-3',
    'canteen': 'node-canteen',
    'xerox shop': 'node-xerox',
    'xerox': 'node-xerox',
    'sitting area': 'node-sitting-area',
    'flag post': 'node-flag-post',
    'front entrance': 'node-entrance-1',
    'entrance 1': 'node-entrance-1',
    'back entrance': 'node-entrance-2',
    'entrance 2': 'node-entrance-2',
  };

  let nodeIdUpdates = 0;
  for (const lm of db.landmarks) {
    const key = lm.name.toLowerCase().trim();
    for (const [pattern, nodeId] of Object.entries(landmarkNodeMap)) {
      if (key === pattern || key.includes(pattern)) {
        if (lm.nodeId !== nodeId) {
          console.log(`  → Updated landmark "${lm.name}" nodeId: ${lm.nodeId || 'null'} → ${nodeId}`);
          lm.nodeId = nodeId;
          nodeIdUpdates++;
        }
        break;
      }
    }
  }

  // ============================================================
  // STEP 6: Save to database
  // ============================================================
  db.pathNodes = pathNodes;
  db.pathEdges = pathEdges;

  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');

  console.log('\n✅ Road network fixed!');
  console.log(`   ${pathNodes.length} path nodes`);
  console.log(`   ${pathEdges.length} path edges`);
  console.log(`   ${nodeIdUpdates} landmark nodeId updates`);
  console.log('\nRestart the server to apply changes: Ctrl+C → node server/index.js');
}

fixRoadNetwork().catch(e => {
  console.error('Error:', e);
  process.exit(1);
});
