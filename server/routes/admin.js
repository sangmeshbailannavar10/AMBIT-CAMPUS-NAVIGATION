const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { getDb, saveDatabase } = require('../db');
const { requireAuth, requireRole } = require('../auth');
const { ensureWalkwayPaths, compileRoutingGraph, haversineDist, floorDistMeters } = require('../path-compiler');

const router = express.Router();

// Enforce admin role for all admin routes
router.use(requireAuth);
router.use(requireRole('admin'));

// Multer storage for floor plan and campus photos upload
const uploadDir = path.join(__dirname, '..', '..', 'public', 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    cb(null, 'plan-' + uniqueSuffix + ext);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB max
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed.'));
    }
  }
});

// Audit Checklist Endpoint
router.get('/audit', (req, res) => {
  const db = getDb();

  const landmarks = db.landmarks || [];
  const rooms = db.rooms || [];
  const nodes = db.pathNodes || [];
  const edges = db.pathEdges || [];
  const floorPlans = db.floorPlans || [];

  const missingCoordsLandmarks = landmarks.filter(l => !l.lat || !l.lng);
  const missingWalkwayLandmarks = landmarks.filter(l => !l.nodeId);
  const draftLandmarks = landmarks.filter(l => l.status === 'draft');

  const missingRoomMarkers = rooms.filter(r => r.coordX === null || r.coordY === null);
  const missingEntranceRooms = rooms.filter(r => !r.preferredEntranceId);
  const draftRooms = rooms.filter(r => r.status === 'draft');

  // Check for isolated nodes with 0 edges
  const edgeNodeIds = new Set();
  edges.forEach(e => {
    edgeNodeIds.add(e.from);
    edgeNodeIds.add(e.to);
  });
  const unconnectedNodes = nodes.filter(n => !edgeNodeIds.has(n.id));

  res.json({
    summary: {
      totalLandmarks: landmarks.length,
      publishedLandmarks: landmarks.filter(l => l.status === 'published').length,
      draftLandmarks: draftLandmarks.length,
      totalRooms: rooms.length,
      publishedRooms: rooms.filter(r => r.status === 'published').length,
      draftRooms: draftRooms.length,
      totalNodes: nodes.length,
      totalEdges: edges.length,
      totalFloorPlans: floorPlans.length,
      centerLat: db.config.centerLat,
      centerLng: db.config.centerLng,
      verifiedCoordinates: db.config.verifiedCoordinates
    },
    issues: {
      missingCoordsLandmarks,
      missingWalkwayLandmarks,
      missingRoomMarkers,
      missingEntranceRooms,
      unconnectedNodes,
      draftLandmarks,
      draftRooms
    }
  });
});

// Update Campus Center & Config
router.post('/config', (req, res) => {
  const { centerLat, centerLng, defaultZoom, verifiedCoordinates } = req.body;
  const db = getDb();

  if (centerLat !== undefined && centerLng !== undefined) {
    db.config.centerLat = parseFloat(centerLat);
    db.config.centerLng = parseFloat(centerLng);
  }
  if (defaultZoom !== undefined) {
    db.config.defaultZoom = parseInt(defaultZoom, 10);
  }
  if (verifiedCoordinates !== undefined) {
    db.config.verifiedCoordinates = Boolean(verifiedCoordinates);
  }

  saveDatabase();
  res.json({ success: true, config: db.config });
});

// ------------------- LANDMARKS CRUD -------------------
router.get('/landmarks', (req, res) => {
  const db = getDb();
  res.json(db.landmarks || []);
});

// Dependency check for a landmark before deletion
router.get('/landmarks/:id/dependencies', (req, res) => {
  const db = getDb();
  const id = req.params.id;
  const landmark = (db.landmarks || []).find(l => l.id === id);
  if (!landmark) {
    return res.status(404).json({ error: 'Landmark not found.' });
  }

  // Check if used as preferred entrance by any rooms
  const linkedRooms = (db.rooms || []).filter(r => r.preferredEntranceId === id);

  // Check if connected to walking routes (via nodeId)
  let linkedEdges = [];
  if (landmark.nodeId) {
    linkedEdges = (db.pathEdges || []).filter(e => e.from === landmark.nodeId || e.to === landmark.nodeId);
  }

  // Check if any building links to this entrance
  const linkedBuildings = (db.buildings || []).filter(b => Array.isArray(b.entranceIds) && b.entranceIds.includes(id));

  // Check if linked in entrance-to-lobby connection mapping
  const linkedEntranceConns = (db.entranceLobbies || []).filter(c => {
    const n = (landmark.name || '').toLowerCase();
    return c.entranceId === id || c.entranceMatch.some(m => n.includes(m.toLowerCase()));
  });

  const hasDependencies = linkedRooms.length > 0 || linkedEdges.length > 0 || linkedBuildings.length > 0 || linkedEntranceConns.length > 0;

  res.json({
    landmarkId: landmark.id,
    landmarkName: landmark.name,
    hasDependencies,
    dependencies: {
      rooms: linkedRooms.map(r => ({ id: r.id, name: r.name, roomNumber: r.roomNumber, floor: r.floor })),
      edges: linkedEdges.map(e => {
        const fromNode = (db.pathNodes || []).find(n => n.id === e.from);
        const toNode = (db.pathNodes || []).find(n => n.id === e.to);
        return {
          id: e.id,
          from: e.from,
          to: e.to,
          fromName: fromNode ? fromNode.name : e.from,
          toName: toNode ? toNode.name : e.to
        };
      }),
      buildings: linkedBuildings.map(b => ({ id: b.id, name: b.name })),
      entranceConnections: linkedEntranceConns.map(c => `${c.entranceName} ➔ Floor ${c.floor} (${c.lobbyName})`)
    }
  });
});

router.post('/landmarks', (req, res) => {
  const { name, category, categoryLabel, lat, lng, description, accessible, status, nodeId, buildingId, buildingName, floorsServed, displayName, number, tags } = req.body;
  if (!name || !category) {
    return res.status(400).json({ error: 'Name and category are required.' });
  }

  const db = getDb();
  const newLandmark = {
    id: 'lm-' + Date.now(),
    name: name.trim(),
    category,
    categoryLabel: categoryLabel || category.toUpperCase(),
    lat: lat ? parseFloat(lat) : null,
    lng: lng ? parseFloat(lng) : null,
    description: description || '',
    accessible: accessible !== undefined ? Boolean(accessible) : true,
    status: status === 'published' ? 'published' : 'draft',
    nodeId: nodeId || null,
    buildingId: buildingId || (category === 'entrance' ? 'main-building' : null),
    buildingName: buildingName || (category === 'entrance' ? 'AMBIT Main Academic Block' : null),
    floorsServed: Array.isArray(floorsServed) ? floorsServed : (category === 'entrance' ? [2, 3] : null),
    displayName: displayName || name.trim(),
    number: number !== undefined && number !== null && number !== '' ? parseInt(number, 10) : null,
    tags: Array.isArray(tags) ? tags : (tags ? tags.split(',').map(t => t.trim()) : []),
    photoUrl: req.body.photoUrl || null
  };

  db.landmarks.push(newLandmark);
  saveDatabase();

  res.status(201).json(newLandmark);
});

router.put('/landmarks/:id', (req, res) => {
  const db = getDb();
  const item = (db.landmarks || []).find(l => l.id === req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Landmark not found.' });
  }

  const fields = ['name', 'category', 'categoryLabel', 'lat', 'lng', 'description', 'accessible', 'status', 'nodeId', 'buildingId', 'buildingName', 'floorsServed', 'displayName', 'number', 'tags', 'photoUrl'];
  fields.forEach(field => {
    if (req.body[field] !== undefined) {
      if (field === 'lat' || field === 'lng') {
        item[field] = req.body[field] !== null && req.body[field] !== '' ? parseFloat(req.body[field]) : null;
      } else if (field === 'number') {
        item[field] = req.body[field] !== null && req.body[field] !== '' ? parseInt(req.body[field], 10) : null;
      } else if (field === 'accessible') {
        item[field] = Boolean(req.body[field]);
      } else if (field === 'tags' && typeof req.body[field] === 'string') {
        item[field] = req.body[field].split(',').map(t => t.trim());
      } else {
        item[field] = req.body[field];
      }
    }
  });

  saveDatabase();
  res.json(item);
});

router.delete('/landmarks/:id', (req, res) => {
  const db = getDb();
  const index = (db.landmarks || []).findIndex(l => l.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Landmark not found.' });
  }

  const landmark = db.landmarks[index];

  // Check dependencies
  const linkedRooms = (db.rooms || []).filter(r => r.preferredEntranceId === req.params.id);
  let linkedEdges = [];
  if (landmark.nodeId) {
    linkedEdges = (db.pathEdges || []).filter(e => e.from === landmark.nodeId || e.to === landmark.nodeId);
  }

  if ((linkedRooms.length > 0 || linkedEdges.length > 0) && req.query.force !== 'true') {
    return res.status(400).json({
      error: 'CANNOT_DELETE_DEPENDENCY',
      message: `Cannot delete "${landmark.name}". It is linked to ${linkedRooms.length} room(s) and ${linkedEdges.length} walking route connection(s). Please remove or reassign these links first before deleting.`,
      dependencies: {
        rooms: linkedRooms.map(r => ({ id: r.id, name: r.name, roomNumber: r.roomNumber, floor: r.floor })),
        edges: linkedEdges.map(e => ({ id: e.id, from: e.from, to: e.to }))
      }
    });
  }

  const deleted = db.landmarks.splice(index, 1)[0];
  saveDatabase();
  res.json({ success: true, deleted });
});

// ------------------- ROOMS CRUD -------------------
router.get('/rooms', (req, res) => {
  const db = getDb();
  res.json(db.rooms || []);
});

// Location Photo Upload Endpoint (for Directory cards)
router.post('/upload-location-photo', upload.single('photo'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'No image file uploaded.' });
  }
  const photoUrl = `/uploads/${req.file.filename}`;
  res.json({ success: true, photoUrl });
});

router.post('/rooms', (req, res) => {
  const { roomNumber, name, floor, buildingId, buildingName, preferredEntranceId, areaSqM, department, category, coordX, coordY, stairsInfo, liftInfo, indoorDirections, status } = req.body;
  if (!name || floor === undefined) {
    return res.status(400).json({ error: 'Location name and floor level are required.' });
  }

  const db = getDb();
  const newRoom = {
    id: 'rm-' + Date.now(),
    roomNumber: (roomNumber || '').trim(),
    name: name.trim(),
    floor: parseInt(floor, 10),
    buildingId: buildingId || 'main-building',
    buildingName: buildingName || 'AMBIT Main Academic Block',
    preferredEntranceId: preferredEntranceId || null,
    areaSqM: areaSqM ? parseFloat(areaSqM) : null,
    department: (department || '').trim() || 'General',
    category: category || 'classroom',
    coordX: coordX !== undefined && coordX !== null ? parseFloat(coordX) : null,
    coordY: coordY !== undefined && coordY !== null ? parseFloat(coordY) : null,
    stairsInfo: stairsInfo || '',
    liftInfo: liftInfo || '',
    indoorDirections: indoorDirections || '',
    photoUrl: req.body.photoUrl || null,
    status: status === 'published' ? 'published' : 'draft'
  };

  db.rooms.push(newRoom);
  saveDatabase();

  res.status(201).json(newRoom);
});

router.put('/rooms/:id', (req, res) => {
  const db = getDb();
  const room = (db.rooms || []).find(r => r.id === req.params.id);
  if (!room) {
    return res.status(404).json({ error: 'Room not found.' });
  }

  const fields = ['roomNumber', 'name', 'floor', 'buildingId', 'buildingName', 'preferredEntranceId', 'areaSqM', 'department', 'category', 'coordX', 'coordY', 'stairsInfo', 'liftInfo', 'indoorDirections', 'photoUrl', 'status'];
  fields.forEach(field => {
    if (req.body[field] !== undefined) {
      if (field === 'floor') {
        room[field] = parseInt(req.body[field], 10);
      } else if (field === 'areaSqM' || field === 'coordX' || field === 'coordY') {
        room[field] = req.body[field] !== null ? parseFloat(req.body[field]) : null;
      } else {
        room[field] = req.body[field];
      }
    }
  });

  saveDatabase();
  res.json(room);
});

// Dependency check for an indoor room before deletion
router.get('/rooms/:id/dependencies', (req, res) => {
  const db = getDb();
  const id = req.params.id;
  const room = (db.rooms || []).find(r => r.id === id);
  if (!room) {
    return res.status(404).json({ error: 'Room not found.' });
  }

  // Check if connected in indoor corridor edges
  const linkedIndoorEdges = (db.indoorEdges || []).filter(e =>
    e.from === id || e.to === id || e.from === `node-room-${id}` || e.to === `node-room-${id}`
  );

  // Check if referenced in entrance-to-lobby connection
  const linkedEntranceConns = (db.entranceLobbies || []).filter(c => {
    return c.referenceRoom && (
      room.name.toLowerCase().includes(c.referenceRoom.toLowerCase()) ||
      (room.roomNumber && room.roomNumber.toLowerCase().includes(c.referenceRoom.toLowerCase()))
    );
  });

  const hasDependencies = linkedIndoorEdges.length > 0 || linkedEntranceConns.length > 0;

  res.json({
    roomId: room.id,
    roomName: room.name,
    roomNumber: room.roomNumber,
    hasDependencies,
    dependencies: {
      indoorEdges: linkedIndoorEdges.map(e => ({
        id: e.id,
        from: e.from,
        to: e.to,
        type: e.type,
        description: e.description
      })),
      entranceConnections: linkedEntranceConns.map(c => `${c.entranceName} ➔ Floor ${c.floor} (${c.lobbyName})`)
    }
  });
});

router.delete('/rooms/:id', (req, res) => {
  const db = getDb();
  const index = (db.rooms || []).findIndex(r => r.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: 'Room not found.' });
  }

  const room = db.rooms[index];
  const force = req.query.force === 'true';

  // Check dependencies unless force is explicitly requested
  if (!force) {
    const linkedIndoorEdges = (db.indoorEdges || []).filter(e =>
      e.from === room.id || e.to === room.id || e.from === `node-room-${room.id}` || e.to === `node-room-${room.id}`
    );
    const linkedEntranceConns = (db.entranceLobbies || []).filter(c =>
      c.referenceRoom && (
        room.name.toLowerCase().includes(c.referenceRoom.toLowerCase()) ||
        (room.roomNumber && room.roomNumber.toLowerCase().includes(c.referenceRoom.toLowerCase()))
      )
    );

    if (linkedIndoorEdges.length > 0 || linkedEntranceConns.length > 0) {
      return res.status(400).json({
        error: 'CANNOT_DELETE_DEPENDENCY',
        message: `Cannot delete room "${room.name}". It is linked to active indoor corridors or entrance connections. Please reassign or remove them first.`,
        dependencies: {
          indoorEdges: linkedIndoorEdges.length,
          entranceConnections: linkedEntranceConns.length
        }
      });
    }
  }

  // Remove room
  const deleted = db.rooms.splice(index, 1)[0];

  // If force, also clean up connected indoor edges
  db.indoorEdges = (db.indoorEdges || []).filter(e =>
    e.from !== room.id && e.to !== room.id && e.from !== `node-room-${room.id}` && e.to !== `node-room-${room.id}`
  );

  saveDatabase();
  res.json({ success: true, deleted });
});

// Reset campus data (removes locations, rooms, paths; keeps users & assets)
router.post('/reset-campus-data', async (req, res) => {
  const { seedData } = require('../seed');
  await seedData(true);
  res.json({
    success: true,
    message: 'Campus map data reset successfully. Map starts empty ready for admin to populate.'
  });
});

// ------------------- UNIFIED WALKING PATHS CRUD (Outdoor, Floor 2, Floor 3) -------------------
router.get('/walkway-paths', (req, res) => {
  const paths = ensureWalkwayPaths();
  res.json(paths);
});

router.get('/walkway-paths/diagnostics', (req, res) => {
  const db = getDb();
  ensureWalkwayPaths();
  const compiled = compileRoutingGraph();
  const flaggedConnections = [];

  // 1. Check Outdoor Landmarks against outdoor path network
  const outNodes = db.pathNodes || [];
  (db.landmarks || []).forEach(lm => {
    if (!lm.lat || !lm.lng) {
      flaggedConnections.push({
        type: 'missing_coordinates',
        layer: 'outdoor',
        locationId: lm.id,
        name: lm.name,
        message: `${lm.name} has no outdoor map pin coordinates.`
      });
      return;
    }
    let minDist = Infinity;
    outNodes.forEach(n => {
      const d = haversineDist(lm.lat, lm.lng, n.lat, n.lng);
      if (d < minDist) minDist = d;
    });
    if (outNodes.length === 0 || minDist > 45) {
      flaggedConnections.push({
        type: 'disconnected_location',
        layer: 'outdoor',
        locationId: lm.id,
        name: lm.name,
        position: { lat: lm.lat, lng: lm.lng },
        distanceToNearestPath: Math.round(minDist),
        message: `${lm.name} is ${outNodes.length === 0 ? 'disconnected (no outdoor paths)' : Math.round(minDist) + 'm away from nearest outdoor road'}. Click a point on the path map to connect it.`
      });
    }
  });

  // 2. Check Indoor Rooms against floor paths
  const inNodes = db.indoorNodes || [];
  (db.rooms || []).forEach(rm => {
    const floorNodes = inNodes.filter(n => n.floor === rm.floor);
    if (rm.coordX === null || rm.coordY === null || rm.coordX === undefined) {
      flaggedConnections.push({
        type: 'missing_doorway',
        layer: `floor-${rm.floor}`,
        locationId: rm.id,
        name: `${rm.roomNumber ? rm.roomNumber + ' - ' : ''}${rm.name}`,
        message: `${rm.name} (Floor ${rm.floor}) has no floor plan placement.`
      });
      return;
    }
    let minDist = Infinity;
    floorNodes.forEach(n => {
      const d = floorDistMeters(rm.coordX, rm.coordY, n.coordX, n.coordY);
      if (d < minDist) minDist = d;
    });
    if (floorNodes.length === 0 || minDist > 12) {
      flaggedConnections.push({
        type: 'disconnected_room',
        layer: `floor-${rm.floor}`,
        locationId: rm.id,
        name: `${rm.roomNumber ? rm.roomNumber + ' - ' : ''}${rm.name}`,
        position: { x: rm.coordX, y: rm.coordY, floor: rm.floor },
        distanceToNearestCorridor: Math.round(minDist),
        message: `${rm.name} (Floor ${rm.floor}) doorway at (${rm.coordX}%, ${rm.coordY}%) is ${floorNodes.length === 0 ? 'disconnected' : '~' + Math.round(minDist) + 'm from nearest corridor'}.`
      });
    }
  });

  // 3. Explicit confirmation flags (Requirement 3 - Back Entrance Lobby Ambiguity)
  flaggedConnections.push({
    type: 'confirmation_needed',
    layer: 'floor-2',
    locationId: 'in-lobby-back-f2',
    name: 'Back Entrance -> Floor 2 Landing',
    position: { x: 82.0, y: 93.0, floor: 2 },
    message: 'Confirmation needed: Prior specs label Back Entrance landing as "Lobby beside Chemistry Lab", while Floor2 map.jpeg places Chemistry Lab & Boys CR together on the West Lobby (18.5%, 93%) and shows a second Lobby on the East wing (82%, 93% beside Exam Store / Comp Lab). Currently connected to East Lobby (82%, 93%) to align vertically with Language Lab on Floor 3.'
  });

  res.json({
    compiled,
    flaggedConnections
  });
});

router.post('/walkway-paths', (req, res) => {
  const { name, layer, coordinates, attachedLocations, status } = req.body;
  if (!layer || !['outdoor', 'floor-2', 'floor-3'].includes(layer)) {
    return res.status(400).json({ error: 'Valid layer (outdoor, floor-2, or floor-3) is required.' });
  }
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    return res.status(400).json({ error: 'A path must contain at least 2 points.' });
  }

  const db = getDb();
  ensureWalkwayPaths();

  const newPath = {
    id: 'path-' + Date.now(),
    name: (name && name.trim()) || `${layer.toUpperCase()} Path ${db.walkwayPaths.length + 1}`,
    layer,
    coordinates,
    attachedLocations: Array.isArray(attachedLocations) ? attachedLocations : [],
    status: status === 'draft' ? 'draft' : 'published',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  db.walkwayPaths.push(newPath);
  saveDatabase();
  const compiled = compileRoutingGraph();

  db.auditLogs.push({
    id: 'audit-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: req.user.email,
    action: 'CREATE_PATH',
    details: `Created ${layer} path "${newPath.name}" with ${coordinates.length} points`
  });
  saveDatabase();

  res.status(201).json({ path: newPath, compiled });
});

router.put('/walkway-paths/:id', (req, res) => {
  const db = getDb();
  ensureWalkwayPaths();
  const p = db.walkwayPaths.find(item => item.id === req.params.id);
  if (!p) {
    return res.status(404).json({ error: 'Path not found.' });
  }

  if (req.body.name !== undefined) p.name = req.body.name.trim() || p.name;
  if (Array.isArray(req.body.coordinates) && req.body.coordinates.length >= 2) {
    p.coordinates = req.body.coordinates;
  }
  if (Array.isArray(req.body.attachedLocations)) {
    p.attachedLocations = req.body.attachedLocations;
  }
  if (req.body.status !== undefined) p.status = req.body.status;
  p.updatedAt = new Date().toISOString();

  saveDatabase();
  const compiled = compileRoutingGraph();

  res.json({ path: p, compiled });
});

router.delete('/walkway-paths/:id', (req, res) => {
  const db = getDb();
  ensureWalkwayPaths();
  const idx = db.walkwayPaths.findIndex(item => item.id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ error: 'Path not found.' });
  }

  const deleted = db.walkwayPaths.splice(idx, 1)[0];
  saveDatabase();
  const compiled = compileRoutingGraph();

  db.auditLogs.push({
    id: 'audit-' + Date.now(),
    timestamp: new Date().toISOString(),
    user: req.user.email,
    action: 'DELETE_PATH',
    details: `Deleted ${deleted.layer} path "${deleted.name}"`
  });
  saveDatabase();

  res.json({ success: true, deleted, compiled });
});

// Keep legacy paths read endpoint compiled automatically
router.get('/paths', (req, res) => {
  const db = getDb();
  res.json({
    nodes: db.pathNodes || [],
    edges: db.pathEdges || []
  });
});

router.get('/indoor-paths', (req, res) => {
  const db = getDb();
  res.json({
    nodes: db.indoorNodes || [],
    edges: db.indoorEdges || []
  });
});

// ------------------- FLOOR PLANS & UPLOAD -------------------
router.get('/floorplans', (req, res) => {
  const db = getDb();
  res.json(db.floorPlans || []);
});

router.post('/upload-floorplan', upload.single('floorPlanImage'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: 'Please choose an image file to upload.' });
  }

  const { buildingName, floorLevel, name, area } = req.body;
  const db = getDb();

  const floorNumber = floorLevel ? parseInt(floorLevel, 10) : 1;
  const planId = 'floor-' + floorNumber;
  const imagePath = '/uploads/' + req.file.filename;

  let existingPlan = (db.floorPlans || []).find(fp => fp.id === planId);

  if (existingPlan) {
    existingPlan.image = imagePath;
    if (name) existingPlan.name = name;
    if (area) existingPlan.area = area;
    if (buildingName) existingPlan.buildingName = buildingName;
    existingPlan.updatedAt = new Date().toISOString();
  } else {
    existingPlan = {
      id: planId,
      buildingId: 'main-building',
      buildingName: buildingName || 'AMBIT Main Academic Block',
      floorLevel: floorNumber,
      name: name || `Floor ${floorNumber} Plan`,
      image: imagePath,
      area: area || '3040 SQ. M.',
      published: true,
      createdAt: new Date().toISOString()
    };
    db.floorPlans.push(existingPlan);
  }

  saveDatabase();

  res.json({
    success: true,
    message: 'Floor plan uploaded successfully!',
    floorPlan: existingPlan
  });
});

// ------------------- BATCH PUBLISH / DRAFT -------------------
router.post('/publish-all', (req, res) => {
  const db = getDb();

  let landmarksCount = 0;
  let roomsCount = 0;
  let edgesCount = 0;

  (db.landmarks || []).forEach(l => {
    if (l.status === 'draft') {
      l.status = 'published';
      landmarksCount++;
    }
  });

  (db.rooms || []).forEach(r => {
    if (r.status === 'draft') {
      r.status = 'published';
      roomsCount++;
    }
  });

  (db.pathEdges || []).forEach(e => {
    if (e.status === 'draft') {
      e.status = 'published';
      edgesCount++;
    }
  });

  saveDatabase();

  res.json({
    success: true,
    message: `Published ${landmarksCount} landmarks, ${roomsCount} rooms, and ${edgesCount} walking paths.`,
    counts: { landmarksCount, roomsCount, edgesCount }
  });
});

module.exports = router;
