// ========================================================
// AMBIT Campus Navigator - Path Compiler & Graph Engine
// Compiles Admin Paths into Unified Navigable Walking Graph
// Auto-detects Junctions & Connects Outdoor, Floor 2 & Floor 3
// ========================================================

const { getDb, saveDatabase } = require('./db');

// Distance between geographic coordinates in meters
function haversineDist(lat1, lon1, lat2, lon2) {
  const R = 6371e3;
  const phi1 = lat1 * Math.PI / 180;
  const phi2 = lat2 * Math.PI / 180;
  const deltaPhi = (lat2 - lat1) * Math.PI / 180;
  const deltaLambda = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
            Math.cos(phi1) * Math.cos(phi2) *
            Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

// Distance on architectural floor blueprint in meters (Building ~76m x 40m, 3,040 sq.m per floor)
function floorDistMeters(x1, y1, x2, y2) {
  const dx = (x2 - x1) * 0.76;
  const dy = (y2 - y1) * 0.40;
  return Math.sqrt(dx * dx + dy * dy);
}

// Default verified blue paths digitized directly from user's attached maps:
// 1. Campus Satelite Map.png (Outdoor Roads & Entrances)
// 2. Floor2 map.jpeg (Second Floor Corridors & Lobbies)
// 3. Floor3 map.jpeg (Third Floor Corridors & Lobbies)
const INITIAL_WALKWAY_PATHS = [
  // -------------------------------------------------------------
  // LAYER 1: OUTDOOR ROADS (Campus Satelite Map.png blue lines)
  // -------------------------------------------------------------
  {
    id: 'path-out-shindoli-perimeter',
    name: 'Shindoli Road Outer Perimeter',
    layer: 'outdoor',
    status: 'published',
    coordinates: [
      { lat: 15.85768, lng: 74.57587 }, // Gate 1 Shindoli Rd entrance
      { lat: 15.85735, lng: 74.57660 }, // Curve along Shindoli Rd
      { lat: 15.85675, lng: 74.57755 }, // Gate 2 Shindoli Rd junction
      { lat: 15.85625, lng: 74.57805 },
      { lat: 15.85588, lng: 74.57845 }, // Gate 3 Shindoli Rd corner
      { lat: 15.85582, lng: 74.57817 }  // Gate 3 entry
    ],
    attachedLocations: ['lm-1795340462867', 'lm-1795340484441', 'lm-1795340497360']
  },
  {
    id: 'path-out-gate1',
    name: 'Gate 1 North Approach Road',
    layer: 'outdoor',
    status: 'published',
    coordinates: [
      { lat: 15.85768, lng: 74.57587 },
      { lat: 15.85758, lng: 74.57587 }, // Gate 1
      { lat: 15.85685, lng: 74.57595 }, // North building turn
      { lat: 15.85660, lng: 74.57600 }  // Central Crossroads
    ],
    attachedLocations: ['lm-1795340462867']
  },
  {
    id: 'path-out-north-loop',
    name: 'North Polytechnic Loop Road',
    layer: 'outdoor',
    status: 'published',
    coordinates: [
      { lat: 15.85685, lng: 74.57595 },
      { lat: 15.85692, lng: 74.57690 },
      { lat: 15.85664, lng: 74.57698 }  // Meets Main Road near Xerox/Canteen
    ],
    attachedLocations: []
  },
  {
    id: 'path-out-main-east-west',
    name: 'Main East-West Road (Canteen & Xerox)',
    layer: 'outdoor',
    status: 'published',
    coordinates: [
      { lat: 15.85655, lng: 74.57535 }, // West boundary corner
      { lat: 15.85660, lng: 74.57600 }, // Crossroads
      { lat: 15.85664, lng: 74.57698 }, // Xerox Shop
      { lat: 15.85665, lng: 74.57708 }, // Canteen
      { lat: 15.85661, lng: 74.57740 }, // Gate 2
      { lat: 15.85675, lng: 74.57755 }  // Shindoli Rd Gate 2 spur
    ],
    attachedLocations: ['lm-1795340484441', 'lm-1795340516083', 'lm-1795340553559']
  },
  {
    id: 'path-out-west-perimeter',
    name: 'West Boundary & MLBP Road',
    layer: 'outdoor',
    status: 'published',
    coordinates: [
      { lat: 15.85655, lng: 74.57535 },
      { lat: 15.85570, lng: 74.57542 },
      { lat: 15.85480, lng: 74.57555 }
    ],
    attachedLocations: []
  },
  {
    id: 'path-out-front-entrance',
    name: 'Front Entrance Walkway (Sitting Area & Flag Post)',
    layer: 'outdoor',
    status: 'published',
    coordinates: [
      { lat: 15.85660, lng: 74.57600 }, // Crossroads
      { lat: 15.85628, lng: 74.57595 }, // Sitting Area
      { lat: 15.85601, lng: 74.57605 }, // Flag Post
      { lat: 15.85581, lng: 74.57640 }  // Front Entrance (Entrance 1 Ground)
    ],
    attachedLocations: ['lm-1795340601656', 'lm-1795340633561', 'lm-1795340659568']
  },
  {
    id: 'path-out-back-entrance',
    name: 'East Wing & Back Entrance Road',
    layer: 'outdoor',
    status: 'published',
    coordinates: [
      { lat: 15.85661, lng: 74.57730 }, // Branches from Main Road near Gate 2
      { lat: 15.85620, lng: 74.57770 },
      { lat: 15.85582, lng: 74.57817 }, // Gate 3
      { lat: 15.85540, lng: 74.57825 }, // East curve
      { lat: 15.85490, lng: 74.57815 }, // South-east curve
      { lat: 15.85465, lng: 74.57780 }, // BHMC turn
      { lat: 15.85492, lng: 74.57748 }  // Back Entrance (Entrance 2 Ground)
    ],
    attachedLocations: ['lm-1795340497360', 'lm-1795340685549']
  },

  // -------------------------------------------------------------
  // LAYER 2: FLOOR 2 BLUEPRINTS (Floor2 map.jpeg blue lines)
  // -------------------------------------------------------------
  {
    id: 'path-f2-west-lobby',
    name: 'Floor 2 - West Lobby Approach (Boys CR & Girls CR)',
    layer: 'floor-2',
    status: 'published',
    coordinates: [
      { x: 21.0, y: 94.5 }, // West Curved Stair Landing
      { x: 18.5, y: 94.5 },
      { x: 18.5, y: 89.5 }, // Stair upper step / entry
      { x: 18.5, y: 80.0 }, // Boys CR doorway
      { x: 18.5, y: 72.0 }, // Girls CR doorway
      { x: 18.5, y: 66.5 }  // West Hallway Crossroads
    ],
    attachedLocations: ['in-lobby-front-f2', 'rm-boys-cr-f2', 'rm-girls-cr-f2']
  },
  {
    id: 'path-f2-west-horizontal',
    name: 'Floor 2 - West Wing Cross Passage (Chemistry & Physics Lab)',
    layer: 'floor-2',
    status: 'published',
    coordinates: [
      { x: 12.0, y: 66.5 }, // Chemistry Lab doorway
      { x: 18.5, y: 66.5 }, // West Crossroads
      { x: 33.5, y: 66.5 }, // Physics Lab doorway
      { x: 35.2, y: 64.0 }  // West Central Passage junction
    ],
    attachedLocations: ['rm-chemistry-lab-f2', 'rm-physics-lab-f2']
  },
  {
    id: 'path-f2-west-diagonal',
    name: 'Floor 2 - West Diagonal Corridor (Seminar Hall & Lift)',
    layer: 'floor-2',
    status: 'published',
    coordinates: [
      { x: 18.5, y: 66.5 }, // West Crossroads
      { x: 25.5, y: 54.0 }, // Passes Seminar Hall & West Lift
      { x: 35.2, y: 41.5 }  // Meets Central Spine below Classroom 3
    ],
    attachedLocations: ['rm-1795703337113'] // Attached: Seminar Hall (SH1)
  },
  {
    id: 'path-f2-west-central',
    name: 'Floor 2 - Administration & Dept Offices Corridor',
    layer: 'floor-2',
    status: 'published',
    coordinates: [
      { x: 35.2, y: 64.0 },
      { x: 35.2, y: 54.0 }, // Adm Room & Principal
      { x: 35.2, y: 41.5 }  // Meets Central Spine
    ],
    attachedLocations: []
  },
  {
    id: 'path-f2-main-spine',
    name: 'Floor 2 - Central Spine (Classrooms, Startup Hub, Central Stairs)',
    layer: 'floor-2',
    status: 'published',
    coordinates: [
      { x: 35.2, y: 34.0 }, // Classroom 3 doorway
      { x: 35.2, y: 41.5 }, // West Spine junction
      { x: 46.8, y: 41.5 }, // Central Stairs Left approach
      { x: 46.8, y: 45.0 }, // Central Stairs Left flight
      { x: 46.8, y: 41.5 },
      { x: 50.0, y: 41.5 }, // Center point
      { x: 53.0, y: 41.5 }, // Central Stairs Right approach
      { x: 53.0, y: 45.0 }, // Central Stairs Right flight
      { x: 53.0, y: 41.5 },
      { x: 66.0, y: 41.5 }, // East Spine junction
      { x: 66.0, y: 34.0 }  // Classroom 2 doorway
    ],
    attachedLocations: ['stair-central-f2']
  },
  {
    id: 'path-f2-east-central',
    name: 'Floor 2 - East Central Hallway (Faculty Room)',
    layer: 'floor-2',
    status: 'published',
    coordinates: [
      { x: 66.0, y: 41.5 },
      { x: 66.0, y: 55.0 }, // Faculty Room doorway
      { x: 66.0, y: 64.0 },
      { x: 67.8, y: 66.5 }  // South-East Cross junction
    ],
    attachedLocations: []
  },
  {
    id: 'path-f2-east-diagonal',
    name: 'Floor 2 - East Diagonal Corridor (Computer Centre & Lift)',
    layer: 'floor-2',
    status: 'published',
    coordinates: [
      { x: 66.0, y: 41.5 }, // East Spine junction
      { x: 74.5, y: 54.0 }, // Passes Computer Centre & East Lift
      { x: 81.8, y: 66.5 }  // Meets East Lobby Crossroads
    ],
    attachedLocations: []
  },
  {
    id: 'path-f2-east-horizontal',
    name: 'Floor 2 - East Wing Cross Passage (Exam Store & Classroom 1)',
    layer: 'floor-2',
    status: 'published',
    coordinates: [
      { x: 67.8, y: 66.5 },
      { x: 81.8, y: 66.5 }, // East Lobby Crossroads
      { x: 88.5, y: 66.5 }  // Classroom 1 / Lecture Hall (LH 1) doorway
    ],
    attachedLocations: ['rm-1795340774330'] // Attached: Lecture Hall (LH 1)
  },
  {
    id: 'path-f2-east-lobby',
    name: 'Floor 2 - East Lobby Approach (Back Entrance Landing)',
    layer: 'floor-2',
    status: 'published',
    coordinates: [
      { x: 81.8, y: 66.5 },
      { x: 81.8, y: 80.0 },
      { x: 81.8, y: 94.5 }, // East Curved Stair Landing
      { x: 79.0, y: 94.5 }
    ],
    attachedLocations: ['in-lobby-back-f2']
  },

  // -------------------------------------------------------------
  // LAYER 3: FLOOR 3 BLUEPRINTS (Floor3 map.jpeg blue lines)
  // -------------------------------------------------------------
  {
    id: 'path-f3-west-lobby',
    name: 'Floor 3 - West Lobby Approach (Research Center)',
    layer: 'floor-3',
    status: 'published',
    coordinates: [
      { x: 20.5, y: 96.0 }, // West Curved Stair Landing
      { x: 18.0, y: 96.0 },
      { x: 18.0, y: 91.0 },
      { x: 18.0, y: 80.0 }, // Research Center doorway
      { x: 18.0, y: 71.0 }  // West Crossroads
    ],
    attachedLocations: ['in-lobby-front-f3']
  },
  {
    id: 'path-f3-west-horizontal',
    name: 'Floor 3 - West Wing Cross Passage (Lecture Hall MCA 2 & Tutorial)',
    layer: 'floor-3',
    status: 'published',
    coordinates: [
      { x: 11.5, y: 71.0 }, // Lecture Hall MCA 2 doorway
      { x: 18.0, y: 71.0 },
      { x: 32.0, y: 71.0 }, // Tutorial Room doorway
      { x: 34.2, y: 68.0 }
    ],
    attachedLocations: []
  },
  {
    id: 'path-f3-west-diagonal',
    name: 'Floor 3 - West Diagonal Corridor (Seminar Hall-MCA & Lift)',
    layer: 'floor-3',
    status: 'published',
    coordinates: [
      { x: 18.0, y: 71.0 },
      { x: 26.0, y: 58.0 }, // Passes Seminar Hall-MCA & West Lift
      { x: 34.2, y: 45.0 }  // Meets Central Spine below Lecture Hall MCA 1
    ],
    attachedLocations: []
  },
  {
    id: 'path-f3-west-central',
    name: 'Floor 3 - MCA Faculty Hallway',
    layer: 'floor-3',
    status: 'published',
    coordinates: [
      { x: 34.2, y: 68.0 },
      { x: 34.2, y: 56.0 },
      { x: 34.2, y: 45.0 }
    ],
    attachedLocations: []
  },
  {
    id: 'path-f3-main-spine',
    name: 'Floor 3 - Central Spine (Central Library, Central Stairs & Lecture Halls)',
    layer: 'floor-3',
    status: 'published',
    coordinates: [
      { x: 34.2, y: 35.5 }, // Lecture Hall MCA 1 doorway
      { x: 34.2, y: 45.0 }, // West Spine junction
      { x: 47.2, y: 45.0 }, // Central Stairs Left approach
      { x: 47.2, y: 48.0 }, // Central Stairs Left landing
      { x: 47.2, y: 45.0 },
      { x: 50.0, y: 45.0 }, // Central Library Main Entrance approach
      { x: 52.2, y: 45.0 }, // Central Stairs Right approach
      { x: 52.2, y: 48.0 }, // Central Stairs Right landing
      { x: 52.2, y: 45.0 },
      { x: 65.0, y: 45.0 }, // East Spine junction
      { x: 65.0, y: 35.5 }  // Lecture Hall 6 doorway
    ],
    attachedLocations: ['stair-central-f3']
  },
  {
    id: 'path-f3-east-central',
    name: 'Floor 3 - East Central Hallway (EC Lab 1 & 2)',
    layer: 'floor-3',
    status: 'published',
    coordinates: [
      { x: 65.0, y: 45.0 },
      { x: 65.0, y: 58.0 },
      { x: 65.0, y: 68.5 },
      { x: 67.0, y: 71.0 }
    ],
    attachedLocations: []
  },
  {
    id: 'path-f3-east-diagonal',
    name: 'Floor 3 - East Diagonal Corridor (Computer Centre-MCA & Lift)',
    layer: 'floor-3',
    status: 'published',
    coordinates: [
      { x: 65.0, y: 45.0 },
      { x: 73.0, y: 58.0 }, // Passes Computer Centre-MCA & East Lift
      { x: 80.3, y: 71.0 }  // Meets East Lobby Crossroads
    ],
    attachedLocations: []
  },
  {
    id: 'path-f3-east-horizontal',
    name: 'Floor 3 - East Wing Cross Passage (Lecture Hall 4 & Lecture Hall 5)',
    layer: 'floor-3',
    status: 'published',
    coordinates: [
      { x: 67.0, y: 71.0 },
      { x: 80.3, y: 71.0 }, // East Lobby Crossroads
      { x: 87.5, y: 71.0 }  // Lecture Hall 4 doorway
    ],
    attachedLocations: []
  },
  {
    id: 'path-f3-east-lobby',
    name: 'Floor 3 - East Lobby Approach (Language Lab)',
    layer: 'floor-3',
    status: 'published',
    coordinates: [
      { x: 80.3, y: 71.0 },
      { x: 80.0, y: 82.0 }, // Computer Lab MCA & Language Lab doorways
      { x: 79.5, y: 97.0 }, // East Curved Stair Landing
      { x: 77.0, y: 97.0 }
    ],
    attachedLocations: ['in-lobby-back-f3']
  }
];

// Initialize walkway paths collection in database if not present
function ensureWalkwayPaths() {
  const db = getDb();
  if (!Array.isArray(db.walkwayPaths) || db.walkwayPaths.length === 0) {
    db.walkwayPaths = JSON.parse(JSON.stringify(INITIAL_WALKWAY_PATHS));
    saveDatabase();
  }
  return db.walkwayPaths;
}

// Compile paths into internal graph nodes and edges
function compileRoutingGraph() {
  const db = getDb();
  ensureWalkwayPaths();
  const paths = db.walkwayPaths.filter(p => p.status === 'published');

  const outdoorNodes = [];
  const outdoorEdges = [];
  const indoorNodes = [];
  const indoorEdges = [];

  // Helper to find or add outdoor node
  function getOrAddOutdoorNode(lat, lng, name = 'Road Junction') {
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));
    // Snap threshold: 6 meters
    let match = outdoorNodes.find(n => haversineDist(n.lat, n.lng, roundedLat, roundedLng) <= 6.0);
    if (!match) {
      match = {
        id: `node-out-${outdoorNodes.length + 1}`,
        name,
        lat: roundedLat,
        lng: roundedLng,
        type: 'junction'
      };
      outdoorNodes.push(match);
    }
    return match;
  }

  // Helper to find or add indoor node
  function getOrAddIndoorNode(floor, x, y, name = 'Corridor Waypoint') {
    const rx = Number(x.toFixed(1));
    const ry = Number(y.toFixed(1));
    // Snap threshold: 2.2% (~1.4 meters)
    let match = indoorNodes.find(n => n.floor === floor && Math.hypot(n.coordX - rx, n.coordY - ry) <= 2.2);
    if (!match) {
      match = {
        id: `in-node-f${floor}-${indoorNodes.length + 1}`,
        name: `${name} (Floor ${floor})`,
        floor,
        coordX: rx,
        coordY: ry,
        type: 'corridor'
      };
      indoorNodes.push(match);
    }
    return match;
  }

  // Helper to snap a point to the nearest point on a line segment if within threshold (T-junction detection)
  function projectToSegment(px, py, ax, ay, bx, by) {
    const abx = bx - ax, aby = by - ay;
    const len2 = abx * abx + aby * aby;
    if (len2 === 0) return null;
    const t = ((px - ax) * abx + (py - ay) * aby) / len2;
    if (t <= 0.05 || t >= 0.95) return null; // Only intermediate segment intersections
    return { x: ax + t * abx, y: ay + t * aby, t };
  }

  // 1. Process Outdoor Paths
  const outdoorPaths = paths.filter(p => p.layer === 'outdoor');
  const rawOutSegments = [];
  outdoorPaths.forEach(p => {
    const coords = p.coordinates || [];
    for (let i = 0; i < coords.length - 1; i++) {
      const n1 = getOrAddOutdoorNode(coords[i].lat, coords[i].lng, `${p.name} Pt ${i + 1}`);
      const n2 = getOrAddOutdoorNode(coords[i + 1].lat, coords[i + 1].lng, `${p.name} Pt ${i + 2}`);
      if (n1.id !== n2.id) {
        rawOutSegments.push({ n1, n2, pathId: p.id });
      }
    }
  });

  // Auto-split outdoor T-junctions where another path's vertex meets a segment within 8m
  rawOutSegments.forEach(seg => {
    const splits = [];
    outdoorNodes.forEach(node => {
      if (node.id === seg.n1.id || node.id === seg.n2.id) return;
      const proj = projectToSegment(node.lat, node.lng, seg.n1.lat, seg.n1.lng, seg.n2.lat, seg.n2.lng);
      if (proj) {
        const d = haversineDist(node.lat, node.lng, proj.x, proj.y);
        if (d <= 8.0) {
          splits.push({ node, t: proj.t });
        }
      }
    });
    splits.sort((a, b) => a.t - b.t);
    const chain = [seg.n1, ...splits.map(s => s.node), seg.n2];
    for (let k = 0; k < chain.length - 1; k++) {
      const a = chain[k], b = chain[k + 1];
      const exists = outdoorEdges.some(e => (e.from === a.id && e.to === b.id) || (e.from === b.id && e.to === a.id));
      if (!exists && a.id !== b.id) {
        outdoorEdges.push({
          id: `edge-out-${outdoorEdges.length + 1}`,
          from: a.id,
          to: b.id,
          distance: Math.max(1, Math.round(haversineDist(a.lat, a.lng, b.lat, b.lng))),
          surface: 'asphalt',
          status: 'published',
          pathId: seg.pathId
        });
      }
    }
  });

  // 2. Process Indoor Paths (Floor 2 and Floor 3)
  const indoorPaths = paths.filter(p => p.layer === 'floor-2' || p.layer === 'floor-3');
  const rawInSegments = [];
  indoorPaths.forEach(p => {
    const floor = p.layer === 'floor-2' ? 2 : 3;
    const coords = p.coordinates || [];
    for (let i = 0; i < coords.length - 1; i++) {
      const n1 = getOrAddIndoorNode(floor, coords[i].x, coords[i].y, `${p.name} Pt ${i + 1}`);
      const n2 = getOrAddIndoorNode(floor, coords[i + 1].x, coords[i + 1].y, `${p.name} Pt ${i + 2}`);
      if (n1.id !== n2.id) {
        rawInSegments.push({ n1, n2, floor, pathId: p.id });
      }
    }
  });

  // Auto-split indoor T-junctions where another path's vertex meets a corridor segment within 2.5%
  rawInSegments.forEach(seg => {
    const splits = [];
    indoorNodes.forEach(node => {
      if (node.floor !== seg.floor || node.id === seg.n1.id || node.id === seg.n2.id) return;
      const proj = projectToSegment(node.coordX, node.coordY, seg.n1.coordX, seg.n1.coordY, seg.n2.coordX, seg.n2.coordY);
      if (proj) {
        const dPct = Math.hypot(node.coordX - proj.x, node.coordY - proj.y);
        if (dPct <= 2.5) {
          splits.push({ node, t: proj.t });
        }
      }
    });
    splits.sort((a, b) => a.t - b.t);
    const chain = [seg.n1, ...splits.map(s => s.node), seg.n2];
    for (let k = 0; k < chain.length - 1; k++) {
      const a = chain[k], b = chain[k + 1];
      const exists = indoorEdges.some(e => (e.from === a.id && e.to === b.id) || (e.from === b.id && e.to === a.id));
      if (!exists && a.id !== b.id) {
        indoorEdges.push({
          id: `in-edge-${indoorEdges.length + 1}`,
          from: a.id,
          to: b.id,
          distance: Math.max(1, Math.round(floorDistMeters(a.coordX, a.coordY, b.coordX, b.coordY))),
          surface: 'tile',
          status: 'published',
          floor: seg.floor,
          pathId: seg.pathId
        });
      }
    }
  });

  // 3. Connect Vertical Circulation Links Between Floors (Exact Blueprint Stair Landings):
  // West Curved Stairs (Floor 2 <-> Floor 3)
  const westStairsF2 = getOrAddIndoorNode(2, 18.5, 94.5, 'West Lobby Stairs Landing');
  const westStairsF3 = getOrAddIndoorNode(3, 18.0, 96.0, 'West Lobby Stairs Landing');
  westStairsF2.type = 'stairs';
  westStairsF3.type = 'stairs';
  indoorEdges.push({
    id: 'edge-stairs-west-f2-f3',
    from: westStairsF2.id,
    to: westStairsF3.id,
    distance: 14, // ~14 meters walking up/down stairs
    isVertical: true,
    verticalType: 'stairs',
    status: 'published'
  });

  // East Curved Stairs (Floor 2 <-> Floor 3)
  const eastStairsF2 = getOrAddIndoorNode(2, 81.8, 94.5, 'East Lobby Stairs Landing');
  const eastStairsF3 = getOrAddIndoorNode(3, 79.5, 97.0, 'East Lobby Stairs Landing');
  eastStairsF2.type = 'stairs';
  eastStairsF3.type = 'stairs';
  indoorEdges.push({
    id: 'edge-stairs-east-f2-f3',
    from: eastStairsF2.id,
    to: eastStairsF3.id,
    distance: 14,
    isVertical: true,
    verticalType: 'stairs',
    status: 'published'
  });

  // Central Double Stairs Left & Right flights (Floor 2 <-> Floor 3)
  const centralStairsLeftF2 = getOrAddIndoorNode(2, 46.8, 45.0, 'Central Staircase (West Side)');
  const centralStairsLeftF3 = getOrAddIndoorNode(3, 47.2, 48.0, 'Central Staircase (West Side)');
  centralStairsLeftF2.type = 'stairs';
  centralStairsLeftF3.type = 'stairs';
  indoorEdges.push({
    id: 'edge-stairs-central-left-f2-f3',
    from: centralStairsLeftF2.id,
    to: centralStairsLeftF3.id,
    distance: 12,
    isVertical: true,
    verticalType: 'stairs',
    status: 'published'
  });

  const centralStairsRightF2 = getOrAddIndoorNode(2, 53.0, 45.0, 'Central Staircase (East Side)');
  const centralStairsRightF3 = getOrAddIndoorNode(3, 52.2, 48.0, 'Central Staircase (East Side)');
  centralStairsRightF2.type = 'stairs';
  centralStairsRightF3.type = 'stairs';
  indoorEdges.push({
    id: 'edge-stairs-central-right-f2-f3',
    from: centralStairsRightF2.id,
    to: centralStairsRightF3.id,
    distance: 12,
    isVertical: true,
    verticalType: 'stairs',
    status: 'published'
  });

  // 4. Connect Outdoor Entrances to Floor 2 Lobby Landings:
  // Front Entrance (Ground) <-> West Lobby Landing on Floor 2
  const frontEntranceLm = (db.landmarks || []).find(l => l.name && l.name.toLowerCase().includes('front'));
  if (frontEntranceLm) {
    const nearestOutdoorToFront = outdoorNodes.reduce((closest, n) => {
      const d = haversineDist(frontEntranceLm.lat, frontEntranceLm.lng, n.lat, n.lng);
      return d < closest.dist ? { node: n, dist: d } : closest;
    }, { node: null, dist: Infinity });
    if (nearestOutdoorToFront.node) {
      frontEntranceLm.nodeId = nearestOutdoorToFront.node.id;
    }
  }

  // Back Entrance (Ground) <-> East Lobby Landing on Floor 2
  const backEntranceLm = (db.landmarks || []).find(l => l.name && l.name.toLowerCase().includes('back'));
  if (backEntranceLm) {
    const nearestOutdoorToBack = outdoorNodes.reduce((closest, n) => {
      const d = haversineDist(backEntranceLm.lat, backEntranceLm.lng, n.lat, n.lng);
      return d < closest.dist ? { node: n, dist: d } : closest;
    }, { node: null, dist: Infinity });
    if (nearestOutdoorToBack.node) {
      backEntranceLm.nodeId = nearestOutdoorToBack.node.id;
    }
  }

  // Update compiled graphs in db
  db.pathNodes = outdoorNodes;
  db.pathEdges = outdoorEdges;
  db.indoorNodes = indoorNodes;
  db.indoorEdges = indoorEdges;

  saveDatabase();

  return {
    pathsCount: paths.length,
    outdoorNodesCount: outdoorNodes.length,
    outdoorEdgesCount: outdoorEdges.length,
    indoorNodesCount: indoorNodes.length,
    indoorEdgesCount: indoorEdges.length
  };
}

module.exports = {
  ensureWalkwayPaths,
  compileRoutingGraph,
  haversineDist,
  floorDistMeters
};
