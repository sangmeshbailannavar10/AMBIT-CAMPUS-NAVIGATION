const express = require('express');
const { getDb } = require('../db');

const router = express.Router();

// Get public campus configuration (Map provider & browser-side map settings)
router.get('/config', (req, res) => {
  const db = getDb();
  const apiKey = (process.env.GOOGLE_MAPS_API_KEY || '').trim();
  const isPlaceholder = !apiKey || apiKey === 'YOUR_GOOGLE_MAPS_API_KEY_HERE';
  const configuredProvider = (process.env.MAP_PROVIDER || 'google').toLowerCase();
  
  res.json({
    config: db.config,
    mapProvider: configuredProvider, // 'google' (default) or 'leaflet'
    hasGoogleMapsKey: !isPlaceholder,
    googleMapsKey: !isPlaceholder ? apiKey : null,
    providerStatus: {
      activeProvider: configuredProvider,
      googleMapsConfigured: !isPlaceholder,
      instructions: !isPlaceholder
        ? 'Google Maps API active. Key restricted to Maps JavaScript API and website domain.'
        : 'Google Maps key not configured. Running satellite map with Leaflet fallback. Set GOOGLE_MAPS_API_KEY in hosting environment variables.'
    }
  });
});

// Get all published outdoor landmarks
router.get('/landmarks', (req, res) => {
  const db = getDb();
  const publishedLandmarks = (db.landmarks || []).filter(l => l.status === 'published');
  res.json(publishedLandmarks);
});

// Get all published rooms
router.get('/rooms', (req, res) => {
  const db = getDb();
  let rooms = (db.rooms || []).filter(r => r.status === 'published');

  if (req.query.floor) {
    rooms = rooms.filter(r => String(r.floor) === String(req.query.floor));
  }
  if (req.query.department) {
    rooms = rooms.filter(r => r.department.toLowerCase().includes(req.query.department.toLowerCase()));
  }
  if (req.query.category) {
    rooms = rooms.filter(r => r.category === req.query.category);
  }

  res.json(rooms);
});

// Get walkway paths by layer (Outdoor, Floor 2, Floor 3 polylines)
router.get('/walkway-paths', (req, res) => {
  const db = getDb();
  const paths = (db.walkwayPaths || []).filter(p => p.status === 'published');
  res.json({
    outdoor: paths.filter(p => p.layer === 'outdoor'),
    floor2: paths.filter(p => p.layer === 'floor-2'),
    floor3: paths.filter(p => p.layer === 'floor-3'),
    all: paths
  });
});

// Get walkway network graph (nodes & edges compiled internally)
router.get('/paths', (req, res) => {
  const db = getDb();
  const publishedEdges = (db.pathEdges || []).filter(e => e.status === 'published');
  res.json({
    nodes: db.pathNodes || [],
    edges: publishedEdges
  });
});

// Get indoor corridor network graph (nodes & edges)
router.get('/indoor-paths', (req, res) => {
  const db = getDb();
  res.json({
    nodes: db.indoorNodes || [],
    edges: db.indoorEdges || []
  });
});

// Get published floor plans
router.get('/floorplans', (req, res) => {
  const db = getDb();
  const published = (db.floorPlans || []).filter(fp => fp.published);
  res.json(published);
});

// Get campus categories (all 19 required categories)
router.get('/categories', (req, res) => {
  const db = getDb();
  res.json(db.categories || []);
});

// Get entrance-to-lobby connection status (Requirement 3)
router.get('/entrance-connections', (req, res) => {
  const db = getDb();
  const defaultConnections = [
    {
      id: 'link-front-f2',
      entranceName: 'Front Entrance',
      entranceMatch: ['front entrance', 'entrance 1'],
      floor: 2,
      lobbyNodeId: 'in-lobby-front-f2',
      lobbyName: 'Lobby beside Boys CR',
      referenceRoom: 'Boys CR'
    },
    {
      id: 'link-back-f2',
      entranceName: 'Back Entrance',
      entranceMatch: ['back entrance', 'entrance 2'],
      floor: 2,
      lobbyNodeId: 'in-lobby-back-f2',
      lobbyName: 'Lobby beside Chemistry Lab',
      referenceRoom: 'Chemistry Lab'
    },
    {
      id: 'link-front-f3',
      entranceName: 'Front Entrance',
      entranceMatch: ['front entrance', 'entrance 1'],
      floor: 3,
      lobbyNodeId: 'in-lobby-front-f3',
      lobbyName: 'Lobby beside Research Center',
      referenceRoom: 'Research Center'
    },
    {
      id: 'link-back-f3',
      entranceName: 'Back Entrance',
      entranceMatch: ['back entrance', 'entrance 2'],
      floor: 3,
      lobbyNodeId: 'in-lobby-back-f3',
      lobbyName: 'Lobby beside Language Lab',
      referenceRoom: 'Language Lab'
    }
  ];

  const sourceConnections = (db.entranceLobbies && db.entranceLobbies.length > 0)
    ? db.entranceLobbies
    : defaultConnections;

  const result = sourceConnections.map(conn => {
    const matchingEntrance = (db.landmarks || []).find(lm => {
      if (lm.category !== 'entrance') return false;
      const n = (lm.name || '').toLowerCase();
      return conn.entranceMatch.some(m => n.includes(m.toLowerCase()));
    });

    const matchingLobby = (db.indoorNodes || []).find(n => {
      if (n.id === conn.lobbyNodeId) return true;
      if (n.floor === conn.floor && n.name && conn.referenceRoom && n.name.toLowerCase().includes(conn.referenceRoom.toLowerCase())) return true;
      return false;
    });

    const active = Boolean(matchingEntrance && matchingLobby);

    return {
      ...conn,
      entranceId: matchingEntrance ? matchingEntrance.id : null,
      entrancePlaced: Boolean(matchingEntrance),
      lobbyPlaced: Boolean(matchingLobby),
      active
    };
  });

  res.json(result);
});

// Calculate route between two locations
// Haversine distance in meters
function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371e3; // Earth radius in meters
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

// Calculate bearing between two points in degrees
function getBearing(lat1, lon1, lat2, lon2) {
  const y = Math.sin((lon2 - lon1) * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180);
  const x = Math.cos(lat1 * Math.PI / 180) * Math.sin(lat2 * Math.PI / 180) -
            Math.sin(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.cos((lon2 - lon1) * Math.PI / 180);
  let brng = Math.atan2(y, x) * 180 / Math.PI;
  return (brng + 360) % 360;
}

function bearingToDirection(bearing) {
  const directions = ['North', 'North-East', 'East', 'South-East', 'South', 'South-West', 'West', 'North-West'];
  const index = Math.round(bearing / 45) % 8;
  return directions[index];
}

// Dijkstra Algorithm for campus walkways
router.post('/route', (req, res) => {
  const { fromId, toId, userLocation } = req.body;
  const db = getDb();

  const nodes = db.pathNodes || [];
  const edges = (db.pathEdges || []).filter(e => e.status === 'published');

  let startNodeId = fromId;
  let targetNodeId = toId;

  let isLiveLocationStart = false;
  let liveSnapDistance = 0;

  // Handle "my-location" start
  if (fromId === 'my-location' && userLocation && userLocation.lat && userLocation.lng) {
    isLiveLocationStart = true;
    // Find closest node within 80 meters
    let closestNode = null;
    let minDistance = Infinity;

    for (const node of nodes) {
      const dist = haversine(userLocation.lat, userLocation.lng, node.lat, node.lng);
      if (dist < minDistance) {
        minDistance = dist;
        closestNode = node;
      }
    }

    if (!closestNode || minDistance > 80) {
      return res.status(400).json({
        error: 'OUTSIDE_WALKWAY_RANGE',
        message: 'Your current location is outside verified campus walkways (>80m). Please select a nearby gate (e.g. Gate 1, Gate 2, or Gate 3) as your starting point.',
        distanceToNearest: Math.round(minDistance)
      });
    }

    startNodeId = closestNode.id;
    liveSnapDistance = Math.round(minDistance);
  }

  // Check if fromId or toId is a landmark or room
  // If it's a landmark, find its associated nodeId
  const fromLandmark = (db.landmarks || []).find(l => l.id === startNodeId);
  if (fromLandmark && fromLandmark.nodeId) {
    startNodeId = fromLandmark.nodeId;
  }

  const toLandmark = (db.landmarks || []).find(l => l.id === targetNodeId);
  let destinationRoom = null;

  if (!toLandmark) {
    // Check if target is a room
    destinationRoom = (db.rooms || []).find(r => r.id === targetNodeId);
    if (destinationRoom) {
      // Route outdoor to preferredEntranceId
      const entrance = (db.landmarks || []).find(l => l.id === destinationRoom.preferredEntranceId);
      if (entrance && entrance.nodeId) {
        targetNodeId = entrance.nodeId;
      } else {
        // Fallback to entrance 1
        targetNodeId = 'node-entrance-1';
      }
    }
  } else if (toLandmark.nodeId) {
    targetNodeId = toLandmark.nodeId;
  }

  // Build adjacency list
  const adj = {};
  for (const node of nodes) {
    adj[node.id] = [];
  }

  for (const edge of edges) {
    if (adj[edge.from] && adj[edge.to]) {
      adj[edge.from].push({ node: edge.to, distance: edge.distance, surface: edge.surface });
      adj[edge.to].push({ node: edge.from, distance: edge.distance, surface: edge.surface });
    }
  }

  // Dijkstra
  const distances = {};
  const previous = {};
  const unvisited = new Set();

  for (const node of nodes) {
    distances[node.id] = Infinity;
    previous[node.id] = null;
    unvisited.add(node.id);
  }

  if (!distances.hasOwnProperty(startNodeId) || !distances.hasOwnProperty(targetNodeId)) {
    return res.status(404).json({
      error: 'NO_WALKING_ROUTE',
      message: 'Walking route not yet mapped.',
      googleMapsFallback: db.config.googleMapsUrl
    });
  }

  distances[startNodeId] = 0;

  while (unvisited.size > 0) {
    let current = null;
    let smallestDist = Infinity;

    for (const nodeId of unvisited) {
      if (distances[nodeId] < smallestDist) {
        smallestDist = distances[nodeId];
        current = nodeId;
      }
    }

    if (current === null || smallestDist === Infinity) {
      break;
    }

    if (current === targetNodeId) {
      break;
    }

    unvisited.delete(current);

    const neighbors = adj[current] || [];
    for (const neighbor of neighbors) {
      if (unvisited.has(neighbor.node)) {
        const alt = distances[current] + neighbor.distance;
        if (alt < distances[neighbor.node]) {
          distances[neighbor.node] = alt;
          previous[neighbor.node] = current;
        }
      }
    }
  }

  // If no path found
  if (distances[targetNodeId] === Infinity) {
    return res.status(404).json({
      error: 'NO_WALKING_ROUTE',
      message: 'Walking route not yet mapped.',
      googleMapsFallback: db.config.googleMapsUrl
    });
  }

  // Reconstruct path
  const pathNodeIds = [];
  let curr = targetNodeId;
  while (curr) {
    pathNodeIds.unshift(curr);
    curr = previous[curr];
  }

  const pathCoordinates = [];
  const steps = [];
  let totalDistance = 0;

  if (isLiveLocationStart) {
    pathCoordinates.push([userLocation.lat, userLocation.lng]);
    steps.push({
      instruction: `Walk approximately ${liveSnapDistance} meters to join the campus walkway at ${nodes.find(n => n.id === startNodeId)?.name || 'walkway'}.`,
      distance: liveSnapDistance,
      bearing: 'Direct'
    });
    totalDistance += liveSnapDistance;
  }

  for (let i = 0; i < pathNodeIds.length; i++) {
    const node = nodes.find(n => n.id === pathNodeIds[i]);
    if (node) {
      pathCoordinates.push([node.lat, node.lng]);
    }

    if (i < pathNodeIds.length - 1) {
      const nextNode = nodes.find(n => n.id === pathNodeIds[i + 1]);
      if (node && nextNode) {
        const edge = edges.find(e => (e.from === node.id && e.to === nextNode.id) || (e.from === nextNode.id && e.to === node.id));
        const segDist = edge ? edge.distance : Math.round(haversine(node.lat, node.lng, nextNode.lat, nextNode.lng));
        const bearing = getBearing(node.lat, node.lng, nextNode.lat, nextNode.lng);
        const direction = bearingToDirection(bearing);

        totalDistance += segDist;
        steps.push({
          instruction: `Head ${direction} along ${node.name} towards ${nextNode.name}`,
          distance: segDist,
          direction
        });
      }
    }
  }

  // Estimated walking speed: 75 meters / min (~4.5 km/h)
  const walkingTimeMinutes = Math.max(1, Math.round(totalDistance / 75));

  // If destination is a room, attach indoor guidance
  let indoorGuidance = null;
  if (destinationRoom) {
    const entrance = (db.landmarks || []).find(l => l.id === destinationRoom.preferredEntranceId);
    const floorName = destinationRoom.floor === 2 ? 'Second Floor' : destinationRoom.floor === 3 ? 'Third Floor' : `Floor ${destinationRoom.floor}`;
    indoorGuidance = {
      room: destinationRoom,
      building: destinationRoom.buildingName,
      entranceName: entrance?.name || 'Main Entrance',
      floor: destinationRoom.floor,
      floorName,
      roomNumber: destinationRoom.roomNumber,
      area: destinationRoom.areaSqM ? `${destinationRoom.areaSqM} SQ. M.` : '',
      stairs: destinationRoom.stairsInfo,
      lift: destinationRoom.liftInfo,
      indoorDirections: destinationRoom.indoorDirections,
      floorPlanId: `floor-${destinationRoom.floor}`,
      indoorSteps: [
        `Arrive at ${entrance?.name || 'Building Entrance'} strictly via campus road`,
        `Enter lobby and take ${destinationRoom.stairsInfo || 'Stairs'} or ${destinationRoom.liftInfo || 'Lift'}`,
        `Ascend to ${floorName} (3,040 SQ. M. floor layout)`,
        `${destinationRoom.indoorDirections || 'Follow corridor signboards'}`,
        `Arrive at destination: Room ${destinationRoom.roomNumber} (${destinationRoom.name})`
      ]
    };
  }

  res.json({
    success: true,
    totalDistanceMeters: Math.round(totalDistance),
    estimatedTimeMinutes: walkingTimeMinutes,
    steps,
    pathCoordinates,
    indoorGuidance
  });
});

module.exports = router;
