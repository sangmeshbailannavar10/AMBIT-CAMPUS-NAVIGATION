// ========================================================
// AMBIT Campus Navigator - Campus Walking Routing Engine
// Client-Side Dijkstra + Path Snapping + Turn Instructions
// ========================================================

const CampusRouter = {
  // Haversine distance in meters
  distance(lat1, lon1, lat2, lon2) {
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
  },

  // Calculate bearing in degrees (0 - 360)
  bearing(lat1, lon1, lat2, lon2) {
    const y = Math.sin((lon2 - lon1) * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180);
    const x = Math.cos(lat1 * Math.PI / 180) * Math.sin(lat2 * Math.PI / 180) -
              Math.sin(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.cos((lon2 - lon1) * Math.PI / 180);
    const brng = Math.atan2(y, x) * 180 / Math.PI;
    return (brng + 360) % 360;
  },

  bearingToDirection(bearing) {
    const dirs = ['North', 'North-East', 'East', 'South-East', 'South', 'South-West', 'West', 'North-West'];
    const index = Math.round(bearing / 45) % 8;
    return dirs[index];
  },

  relativeTurn(prevAngle, nextAngle) {
    const diff = ((nextAngle - prevAngle + 540) % 360) - 180;
    if (Math.abs(diff) <= 30) return 'straight';
    if (diff > 30 && diff <= 145) return 'right';
    if (diff < -30 && diff >= -145) return 'left';
    return 'uturn';
  },

  // Find shortest path between two points
  findRoute({ fromId, toId, userLocation, nodes, edges, landmarks, rooms }) {
    if (!fromId || !toId) {
      throw new Error('Please select both a start point and destination.');
    }

    if (fromId === toId) {
      throw new Error('Start point and destination cannot be identical.');
    }

    let startNodeId = fromId;
    let targetNodeId = toId;
    let isLiveStart = false;
    let liveSnapDistance = 0;
    let offCampusGate = null;
    let fromAnchorPoint = null;
    let toAnchorPoint = null;

    // Handle "my-location"
    if (fromId === 'my-location') {
      if (!userLocation || !userLocation.lat || !userLocation.lng) {
        throw new Error('Live GPS location not acquired yet. Please tap "Use My Location" or choose a campus gate.');
      }

      isLiveStart = true;
      if (!nodes || nodes.length === 0) {
        const err = new Error('Walking routes not yet mapped.');
        err.code = 'NO_WALKING_ROUTE';
        throw err;
      }

      let closestNode = null;
      let minDistance = Infinity;

      for (const node of nodes) {
        const d = this.distance(userLocation.lat, userLocation.lng, node.lat, node.lng);
        if (d < minDistance) {
          minDistance = d;
          closestNode = node;
        }
      }

      // Check if user is within campus walking vicinity (<= 250m)
      if (closestNode && minDistance <= 250) {
        startNodeId = closestNode.id;
        liveSnapDistance = Math.round(minDistance);
      } else {
        // User is testing from outside campus grounds (>250m)
        // Gracefully snap to the nearest campus gate / entrance
        const gates = landmarks.filter(l => l.category === 'gate' || l.category === 'entrance');
        let closestGate = null;
        let minGateDist = Infinity;
        for (const g of (gates.length > 0 ? gates : landmarks)) {
          if (g.lat && g.lng) {
            const d = this.distance(userLocation.lat, userLocation.lng, g.lat, g.lng);
            if (d < minGateDist) {
              minGateDist = d;
              closestGate = g;
            }
          }
        }

        offCampusGate = closestGate;
        liveSnapDistance = Math.round(minGateDist);

        if (closestGate) {
          // Snap to the closest node near this gate
          let nodeNearGate = null;
          let minNodeDist = Infinity;
          for (const node of nodes) {
            const d = this.distance(closestGate.lat, closestGate.lng, node.lat, node.lng);
            if (d < minNodeDist) {
              minNodeDist = d;
              nodeNearGate = node;
            }
          }
          startNodeId = nodeNearGate ? nodeNearGate.id : closestNode.id;
        } else if (closestNode) {
          startNodeId = closestNode.id;
        }
      }
    }

    // Resolve landmark start
    const fromLm = landmarks.find(l => l.id === startNodeId);
    if (fromLm) {
      if (fromLm.lat && fromLm.lng) fromAnchorPoint = [fromLm.lat, fromLm.lng];
      if (fromLm.nodeId) {
        startNodeId = fromLm.nodeId;
      } else if (fromLm.lat && fromLm.lng && nodes && nodes.length > 0) {
        let closest = null;
        let minDist = Infinity;
        for (const node of nodes) {
          const d = this.distance(fromLm.lat, fromLm.lng, node.lat, node.lng);
          if (d < minDist) {
            minDist = d;
            closest = node;
          }
        }
        if (closest) startNodeId = closest.id;
      }
    }

    // Resolve target (landmark or room)
    let destinationRoom = null;
    let destinationEntrance = null;
    const toLm = landmarks.find(l => l.id === targetNodeId);

    if (toLm) {
      if (toLm.lat && toLm.lng) toAnchorPoint = [toLm.lat, toLm.lng];
      if (toLm.nodeId) {
        targetNodeId = toLm.nodeId;
      } else if (toLm.lat && toLm.lng && nodes && nodes.length > 0) {
        let closest = null;
        let minDist = Infinity;
        for (const node of nodes) {
          const d = this.distance(toLm.lat, toLm.lng, node.lat, node.lng);
          if (d < minDist) {
            minDist = d;
            closest = node;
          }
        }
        if (closest) targetNodeId = closest.id;
      }
    } else {
      destinationRoom = rooms.find(r => r.id === targetNodeId);
      if (destinationRoom) {
        const entrance = landmarks.find(l => l.category === 'entrance');
        if (entrance) {
          destinationEntrance = entrance;
          if (entrance.lat && entrance.lng) toAnchorPoint = [entrance.lat, entrance.lng];
          if (entrance.nodeId) {
            targetNodeId = entrance.nodeId;
          } else if (entrance.lat && entrance.lng && nodes && nodes.length > 0) {
            let closest = null;
            let minDist = Infinity;
            for (const node of nodes) {
              const d = this.distance(entrance.lat, entrance.lng, node.lat, node.lng);
              if (d < minDist) {
                minDist = d;
                closest = node;
              }
            }
            if (closest) targetNodeId = closest.id;
          }
        }
      }
    }

    // If starting node or target node are still not in network
    if (!nodes || nodes.length === 0 || !nodes.some(n => n.id === startNodeId) || !nodes.some(n => n.id === targetNodeId)) {
      const err = new Error('Walking route not yet mapped.');
      err.code = 'NO_WALKING_ROUTE';
      throw err;
    }

    // Build Adjacency Graph
    const adj = {};
    for (const node of nodes) {
      adj[node.id] = [];
    }

    const activeEdges = (edges || []).filter(e => e.status === 'published');
    for (const edge of activeEdges) {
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

    if (!distances.hasOwnProperty(startNodeId)) {
      const err = new Error('Walking route not yet mapped.');
      err.code = 'NO_WALKING_ROUTE';
      throw err;
    }

    distances[startNodeId] = 0;

    while (unvisited.size > 0) {
      let current = null;
      let smallest = Infinity;

      for (const nId of unvisited) {
        if (distances[nId] < smallest) {
          smallest = distances[nId];
          current = nId;
        }
      }

      if (current === null || smallest === Infinity) break;
      if (current === targetNodeId) break;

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

    if (distances[targetNodeId] === Infinity) {
      const err = new Error('Walking route not yet mapped.');
      err.code = 'NO_WALKING_ROUTE';
      throw err;
    }

    // Reconstruct path nodes
    const pathNodeIds = [];
    let curr = targetNodeId;
    while (curr) {
      pathNodeIds.unshift(curr);
      curr = previous[curr];
    }

    const pathCoordinates = [];
    const steps = [];
    let totalDist = 0;

    if (isLiveStart) {
      pathCoordinates.push([userLocation.lat, userLocation.lng]);
      if (offCampusGate) {
        steps.push({
          instruction: `Travel from your current GPS position towards ${offCampusGate.name} (~${liveSnapDistance}m) to enter AMBIT Campus`,
          distance: liveSnapDistance,
          direction: 'Forward',
          icon: 'walk'
        });
        totalDist += liveSnapDistance;
      } else {
        const firstNode = nodes.find(n => n.id === startNodeId);
        steps.push({
          instruction: `Walk ${liveSnapDistance} meters to join the campus path at ${firstNode?.name || 'Walkway'}`,
          distance: liveSnapDistance,
          direction: 'Forward',
          icon: 'walk'
        });
        totalDist += liveSnapDistance;
      }
    } else if (fromAnchorPoint) {
      pathCoordinates.push(fromAnchorPoint);
    }

    const rawOutSegs = [];
    for (let i = 0; i < pathNodeIds.length; i++) {
      const node = nodes.find(n => n.id === pathNodeIds[i]);
      if (node) {
        pathCoordinates.push([node.lat, node.lng]);
      }

      if (i < pathNodeIds.length - 1) {
        const nextNode = nodes.find(n => n.id === pathNodeIds[i + 1]);
        if (node && nextNode) {
          const edge = activeEdges.find(e => (e.from === node.id && e.to === nextNode.id) || (e.from === nextNode.id && e.to === node.id));
          const segDist = edge ? edge.distance : Math.round(this.distance(node.lat, node.lng, nextNode.lat, nextNode.lng));
          const brng = this.bearing(node.lat, node.lng, nextNode.lat, nextNode.lng);
          totalDist += segDist;
          rawOutSegs.push({ dist: segDist, brng, surface: edge?.surface || 'paved' });
        }
      }
    }

    // Build simplified, relative-turn steps (merging consecutive straight segments)
    let prevBearing = null;
    let currentWalkStep = null;
    const flushOutWalkStep = () => {
      if (!currentWalkStep) return;
      const d = Math.round(currentWalkStep.distance);
      currentWalkStep.instruction = currentWalkStep.isFirst
        ? `Follow the highlighted path for ${d} m`
        : `Walk straight for ${d} m`;
      currentWalkStep.distance = d;
      steps.push(currentWalkStep);
      currentWalkStep = null;
    };

    rawOutSegs.forEach((seg, idx) => {
      if (prevBearing === null) {
        currentWalkStep = { isFirst: true, distance: seg.dist, surface: seg.surface, icon: 'walk' };
      } else {
        const turn = this.relativeTurn(prevBearing, seg.brng);
        if (turn === 'straight') {
          if (currentWalkStep) {
            currentWalkStep.distance += seg.dist;
          } else {
            currentWalkStep = { isFirst: false, distance: seg.dist, surface: seg.surface, icon: 'arrow' };
          }
        } else {
          flushOutWalkStep();
          const turnLabel = turn === 'left' ? 'Turn left' : turn === 'right' ? 'Turn right' : 'Turn around';
          steps.push({ instruction: turnLabel, distance: 0, isTurn: true, icon: 'turn' });
          currentWalkStep = { isFirst: false, distance: seg.dist, surface: seg.surface, icon: 'arrow' };
        }
      }
      prevBearing = seg.brng;
    });
    flushOutWalkStep();

    const targetLabel = toLm ? toLm.name : (destinationEntrance ? destinationEntrance.name : null);
    if (targetLabel) {
      steps.push({ instruction: `Arrive at ${targetLabel}`, distance: 0, icon: 'flag' });
    }

    if (toAnchorPoint) {
      const lastCoord = pathCoordinates[pathCoordinates.length - 1];
      if (!lastCoord || lastCoord[0] !== toAnchorPoint[0] || lastCoord[1] !== toAnchorPoint[1]) {
        pathCoordinates.push(toAnchorPoint);
      }
    }

    // Walking speed: ~75m per min
    const estimatedMinutes = Math.max(1, Math.round(totalDist / 75));

    // Indoor transition info
    let indoorGuidance = null;
    if (destinationRoom) {
      const entrance = landmarks.find(l => l.id === destinationRoom.preferredEntranceId);
      const floorName = destinationRoom.floor === 2 ? 'Second Floor' : destinationRoom.floor === 3 ? 'Third Floor' : `Floor ${destinationRoom.floor}`;
      indoorGuidance = {
        room: destinationRoom,
        roomNumber: destinationRoom.roomNumber,
        roomName: destinationRoom.name,
        building: destinationRoom.buildingName,
        entranceName: entrance?.name || 'Main Entrance',
        floor: destinationRoom.floor,
        floorName,
        area: destinationRoom.areaSqM ? `${destinationRoom.areaSqM} SQ. M.` : '',
        department: destinationRoom.department,
        stairsInfo: destinationRoom.stairsInfo,
        liftInfo: destinationRoom.liftInfo,
        indoorDirections: destinationRoom.indoorDirections,
        floorPlanId: `floor-${destinationRoom.floor}`,
        indoorSteps: [
          `Arrive outdoors at ${entrance?.name || 'Building Entrance'} strictly by campus road`,
          `Enter lobby and proceed to ${destinationRoom.stairsInfo || 'Staircase'} or ${destinationRoom.liftInfo || 'Elevator'}`,
          `Ascend to ${floorName} (3,040 SQ. M. floor layout)`,
          `${destinationRoom.indoorDirections || 'Follow main corridor signboards'}`,
          `Arrive at destination: Room ${destinationRoom.roomNumber} (${destinationRoom.name})`
        ]
      };
    }

    return {
      success: true,
      totalDistanceMeters: Math.round(totalDist),
      estimatedTimeMinutes: estimatedMinutes,
      steps,
      pathCoordinates,
      indoorGuidance
    };
  },

  // --------------------------------------------------------
  // INDOOR ROUTING ENGINE FOR FLOOR 2 AND FLOOR 3
  // Handles Lobby -> Room, Room -> Room (same floor),
  // and Room -> Room (cross-floor via stairs/lifts)
  // --------------------------------------------------------
  findIndoorRoute({ fromId, toId, indoorNodes, indoorEdges, rooms, landmarks, excludeCentralStairs = false }) {
    if (!fromId || !toId) {
      throw new Error('Please select both a start point and destination for indoor directions.');
    }

    if (fromId === toId) {
      throw new Error('Start point and destination cannot be the same.');
    }

    // Resolve Start Location
    let startNodeId = fromId;
    let startRoom = rooms.find(r => r.id === fromId);
    let startFloor = 2;
    let startName = 'Entrance Lobby';

    // 4 Specified Entrance-to-Lobby Arrival Points (Requirement 3)
    const lobbyDefinitions = {
      'in-lobby-front-f2': { name: 'Floor 2 West Lobby (beside Boys CR)', floor: 2, x: 18.5, y: 94.5, refRoom: 'Boys CR' },
      'in-lobby-back-f2': { name: 'Floor 2 East Lobby (Back Entrance Landing)', floor: 2, x: 81.8, y: 94.5, refRoom: 'Exam Store / Comp Lab' },
      'in-lobby-front-f3': { name: 'Floor 3 West Lobby (beside Research Center)', floor: 3, x: 18.0, y: 96.0, refRoom: 'Research Center' },
      'in-lobby-back-f3': { name: 'Floor 3 East Lobby (beside Language Lab)', floor: 3, x: 79.5, y: 97.0, refRoom: 'Language Lab' }
    };

    let startVirtualCoords = null;
    if (lobbyDefinitions[fromId]) {
      const def = lobbyDefinitions[fromId];
      startNodeId = fromId;
      startFloor = def.floor;
      startName = def.name;
      startVirtualCoords = { x: def.x, y: def.y, floor: def.floor };
    } else if (fromId === 'in-lobby-ent1' || fromId === 'lm-entrance-1') {
      const def = lobbyDefinitions['in-lobby-front-f2'];
      startNodeId = 'in-lobby-front-f2';
      startFloor = 2;
      startName = def.name;
      startVirtualCoords = { x: def.x, y: def.y, floor: 2 };
    } else if (fromId === 'lm-entrance-2') {
      const def = lobbyDefinitions['in-lobby-back-f2'];
      startNodeId = 'in-lobby-back-f2';
      startFloor = 2;
      startName = def.name;
      startVirtualCoords = { x: def.x, y: def.y, floor: 2 };
    } else if (startRoom) {
      startNodeId = `node-room-${startRoom.id}`;
      startFloor = startRoom.floor;
      startName = `${startRoom.roomNumber ? startRoom.roomNumber + ' - ' : ''}${startRoom.name}`;
    } else {
      const node = indoorNodes.find(n => n.id === fromId);
      if (node) {
        startFloor = node.floor;
        startName = node.name;
      }
    }

    // Resolve Destination
    let targetNodeId = toId;
    let destRoom = rooms.find(r => r.id === toId);
    let destFloor = 2;
    let destName = 'Destination';
    let destVirtualCoords = null;

    if (lobbyDefinitions[toId]) {
      const def = lobbyDefinitions[toId];
      targetNodeId = toId;
      destFloor = def.floor;
      destName = def.name;
      destVirtualCoords = { x: def.x, y: def.y, floor: def.floor };
    } else if (destRoom) {
      targetNodeId = `node-room-${destRoom.id}`;
      destFloor = destRoom.floor;
      destName = `${destRoom.roomNumber ? destRoom.roomNumber + ' - ' : ''}${destRoom.name}`;
    } else {
      const node = indoorNodes.find(n => n.id === toId);
      if (node) {
        destFloor = node.floor;
        destName = node.name;
      }
    }

    // Build indoor graph nodes (copy base nodes)
    const graphNodes = indoorNodes.map(n => ({ ...n }));
    const graphEdges = indoorEdges.map(e => ({ ...e }));

    // Floor blueprint scale distance in meters (76m width x 40m height)
    const floorDistMeters = (x1, y1, x2, y2) => {
      const dx = (x2 - x1) * 0.76;
      const dy = (y2 - y1) * 0.40;
      return Math.sqrt(dx * dx + dy * dy);
    };

    // Helper to find closest corridor node on a given floor
    // NOTE: Always search original indoorNodes (not graphNodes) to avoid
    // virtual room/lobby nodes self-matching before corridor edge is added.
    const findClosestIndoorNode = (floor, x, y) => {
      let closest = null;
      let minMeters = Infinity;
      indoorNodes.filter(n => n.floor === floor).forEach(n => {
        const d = floorDistMeters(x, y, n.coordX || 50, n.coordY || 50);
        if (d < minMeters) {
          minMeters = d;
          closest = n;
        }
      });
      // Max 20m doorway snap threshold (generous for digitised floor plans)
      if (!closest || minMeters > 20) {
        return { node: null, distance: Infinity };
      }
      return { node: closest, distance: Math.max(1, Math.round(minMeters)) };
    };

    // Attach lobby arrival point to closest corridor path
    if (startVirtualCoords) {
      graphNodes.push({
        id: startNodeId,
        name: startName,
        floor: startVirtualCoords.floor,
        coordX: startVirtualCoords.x,
        coordY: startVirtualCoords.y,
        type: 'lobby'
      });
      const match = findClosestIndoorNode(startVirtualCoords.floor, startVirtualCoords.x, startVirtualCoords.y);
      if (match.node) {
        graphEdges.push({
          id: `virtual-edge-lobby-start`,
          from: startNodeId,
          to: match.node.id,
          distance: match.distance,
          type: 'corridor',
          description: `Enter ${startName} and proceed into corridor`
        });
      }
    }

    // Attach start room to graph if applicable
    if (startRoom && startRoom.coordX !== null && startRoom.coordY !== null) {
      graphNodes.push({
        id: startNodeId,
        name: startName,
        floor: startRoom.floor,
        coordX: startRoom.coordX,
        coordY: startRoom.coordY,
        type: 'room'
      });
      const match = findClosestIndoorNode(startRoom.floor, startRoom.coordX, startRoom.coordY);
      if (match.node) {
        graphEdges.push({
          id: `virtual-edge-start`,
          from: startNodeId,
          to: match.node.id,
          distance: match.distance,
          type: 'corridor',
          description: `Step out of ${startName} into corridor`
        });
      }
    }

    // Attach destination lobby exit point if applicable (e.g. indoor-to-outdoor)
    if (destVirtualCoords) {
      graphNodes.push({
        id: targetNodeId,
        name: destName,
        floor: destVirtualCoords.floor,
        coordX: destVirtualCoords.x,
        coordY: destVirtualCoords.y,
        type: 'lobby'
      });
      const match = findClosestIndoorNode(destVirtualCoords.floor, destVirtualCoords.x, destVirtualCoords.y);
      if (match.node) {
        graphEdges.push({
          id: `virtual-edge-lobby-target`,
          from: match.node.id,
          to: targetNodeId,
          distance: match.distance,
          type: 'corridor',
          description: `Exit via ${destName}`
        });
      }
    }

    // Attach destination room to graph if applicable
    if (destRoom && destRoom.coordX !== null && destRoom.coordY !== null) {
      graphNodes.push({
        id: targetNodeId,
        name: destName,
        floor: destRoom.floor,
        coordX: destRoom.coordX,
        coordY: destRoom.coordY,
        type: 'room'
      });
      const match = findClosestIndoorNode(destRoom.floor, destRoom.coordX, destRoom.coordY);
      if (match.node) {
        graphEdges.push({
          id: `virtual-edge-target`,
          from: match.node.id,
          to: targetNodeId,
          distance: match.distance,
          type: 'corridor',
          description: `Arrive at ${destName}`
        });
      }
    }

    // Build Adjacency List
    const adj = {};
    for (const node of graphNodes) {
      adj[node.id] = [];
    }
    for (const edge of graphEdges) {
      if (adj[edge.from] && adj[edge.to]) {
        adj[edge.from].push({ node: edge.to, distance: edge.distance, edge });
        adj[edge.to].push({ node: edge.from, distance: edge.distance, edge });
      }
    }

    // Helper: Single-floor Dijkstra (returns { distance, nodeIds, edgesUsed })
    const runSingleFloorDijkstra = (srcId, dstId, allowedFloor = null) => {
      const dist = {};
      const prev = {};
      const eUsed = {};
      const unv = new Set();
      for (const node of graphNodes) {
        if (allowedFloor !== null && node.floor !== allowedFloor) continue;
        dist[node.id] = Infinity;
        prev[node.id] = null;
        eUsed[node.id] = null;
        unv.add(node.id);
      }
      if (!dist.hasOwnProperty(srcId) || !dist.hasOwnProperty(dstId)) return null;
      dist[srcId] = 0;

      while (unv.size > 0) {
        let cur = null;
        let sm = Infinity;
        for (const id of unv) {
          if (dist[id] < sm) { sm = dist[id]; cur = id; }
        }
        if (cur === null || sm === Infinity || cur === dstId) break;
        unv.delete(cur);
        for (const nb of (adj[cur] || [])) {
          if (!unv.has(nb.node)) continue;
          if (allowedFloor !== null && nb.edge && nb.edge.isVertical) continue;
          const alt = dist[cur] + nb.distance;
          if (alt < dist[nb.node]) {
            dist[nb.node] = alt;
            prev[nb.node] = cur;
            eUsed[nb.node] = nb.edge;
          }
        }
      }

      if (dist[dstId] === Infinity) return null;
      const ids = [];
      let c = dstId;
      while (c) { ids.unshift(c); c = prev[c]; }
      return { distance: dist[dstId], nodeIds: ids, edgeUsed: eUsed };
    };

    let pathNodeIds = [];
    const edgeUsed = {};
    let selectedStaircase = null;
    let comparedStaircases = [];

    if (startFloor === destFloor) {
      const res = runSingleFloorDijkstra(startNodeId, targetNodeId, startFloor);
      if (!res) {
        const err = new Error('No walking route available.');
        err.code = 'NO_INDOOR_ROUTE';
        err.startName = startName;
        err.destName = destName;
        throw err;
      }
      pathNodeIds = res.nodeIds;
      Object.assign(edgeUsed, res.edgeUsed);
    } else {
      // Compare connected staircases (exclude Central Staircase when requested for Outdoor -> Floor 3)
      const verticalEdges = graphEdges.filter(e => e.isVertical);
      const stairGroups = [
        ...(!excludeCentralStairs ? [{
          name: 'Central Staircase',
          edges: verticalEdges.filter(e => (e.id || '').includes('central'))
        }] : []),
        {
          name: 'Left Staircase',
          edges: verticalEdges.filter(e => (e.id || '').includes('west'))
        },
        {
          name: 'Right Staircase',
          edges: verticalEdges.filter(e => (e.id || '').includes('east'))
        }
      ];

      const stairCandidates = [];
      for (const grp of stairGroups) {
        let bestFlight = null;
        for (const ve of grp.edges) {
          const nFrom = graphNodes.find(n => n.id === ve.from);
          const nTo = graphNodes.find(n => n.id === ve.to);
          if (!nFrom || !nTo) continue;
          const stairStartNode = nFrom.floor === startFloor ? nFrom : (nTo.floor === startFloor ? nTo : null);
          const stairDestNode = nFrom.floor === destFloor ? nFrom : (nTo.floor === destFloor ? nTo : null);
          if (!stairStartNode || !stairDestNode) continue;

          const leg1 = runSingleFloorDijkstra(startNodeId, stairStartNode.id, startFloor);
          const leg2 = runSingleFloorDijkstra(stairDestNode.id, targetNodeId, destFloor);
          if (!leg1 || !leg2) continue;

          const totalM = Math.round(leg1.distance + ve.distance + leg2.distance);
          if (!bestFlight || totalM < bestFlight.totalMeters) {
            bestFlight = {
              name: grp.name,
              stairEdge: ve,
              stairStartNode,
              stairDestNode,
              leg1,
              leg2,
              toStairMeters: Math.round(leg1.distance),
              stairMeters: ve.distance,
              fromStairMeters: Math.round(leg2.distance),
              totalMeters: totalM
            };
          }
        }
        if (bestFlight) stairCandidates.push(bestFlight);
      }

      if (stairCandidates.length === 0) {
        const err = new Error('No walking route available.');
        err.code = 'NO_INDOOR_ROUTE';
        err.startName = startName;
        err.destName = destName;
        throw err;
      }

      stairCandidates.sort((a, b) => a.totalMeters - b.totalMeters);
      const bestStair = stairCandidates[0];
      selectedStaircase = {
        name: bestStair.name,
        totalMeters: bestStair.totalMeters,
        startLanding: { floor: startFloor, x: bestStair.stairStartNode.coordX, y: bestStair.stairStartNode.coordY },
        destLanding: { floor: destFloor, x: bestStair.stairDestNode.coordX, y: bestStair.stairDestNode.coordY }
      };
      comparedStaircases = stairCandidates.map(c => ({
        name: c.name,
        toStairMeters: c.toStairMeters,
        stairMeters: c.stairMeters,
        fromStairMeters: c.fromStairMeters,
        totalMeters: c.totalMeters
      }));

      pathNodeIds = [...bestStair.leg1.nodeIds, ...bestStair.leg2.nodeIds];
      Object.assign(edgeUsed, bestStair.leg1.edgeUsed, bestStair.leg2.edgeUsed);
      edgeUsed[bestStair.stairDestNode.id] = bestStair.stairEdge;
    }

    const pathNodesList = pathNodeIds.map(id => graphNodes.find(n => n.id === id)).filter(Boolean);

    // Group path coordinates by floor (Floor 2 and Floor 3)
    const coordinatesByFloor = { 2: [], 3: [] };
    pathNodesList.forEach(node => {
      if ((node.floor === 2 || node.floor === 3) && node.coordX !== null && node.coordY !== null) {
        coordinatesByFloor[node.floor].push([node.coordX, node.coordY]);
      }
    });

    // Build Simplified Relative Turn-by-Turn Indoor Steps (merge straight runs)
    const steps = [];
    let totalDist = 0;
    let transitionNode = null;
    let crossFloor = false;
    let prevInAngle = null;
    let currentInWalk = null;

    const flushInWalk = () => {
      if (!currentInWalk) return;
      const d = Math.round(currentInWalk.distance);
      currentInWalk.instruction = currentInWalk.isFirst
        ? `Follow the highlighted path for ~${d} m`
        : `Walk straight for ~${d} m`;
      currentInWalk.distance = d;
      steps.push(currentInWalk);
      currentInWalk = null;
    };

    for (let i = 0; i < pathNodesList.length - 1; i++) {
      const n1 = pathNodesList[i];
      const n2 = pathNodesList[i + 1];
      const edge = edgeUsed[n2.id];
      const dist = edge ? edge.distance : 10;
      totalDist += dist;

      if (n1.floor !== n2.floor) {
        flushInWalk();
        prevInAngle = null;
        crossFloor = true;
        transitionNode = n1;
        const isUp = n2.floor > n1.floor;
        const isLift = n1.type === 'lift' || n2.type === 'lift';
        const stairLabel = selectedStaircase ? selectedStaircase.name : 'stairs';
        const stepInstruction = isLift
          ? `Take the lift ${isUp ? 'up' : 'down'} to Floor ${n2.floor}`
          : `Take the ${stairLabel} ${isUp ? 'up' : 'down'} to Floor ${n2.floor}`;
        steps.push({
          floor: n1.floor,
          toFloor: n2.floor,
          instruction: stepInstruction,
          distance: dist,
          isTransition: true,
          icon: isLift ? '🛗' : '🪜'
        });
      } else {
        const dx = (n2.coordX || 0) - (n1.coordX || 0);
        const dy = (n2.coordY || 0) - (n1.coordY || 0);
        const segAngle = (Math.hypot(dx, dy) > 0.05) ? (Math.atan2(dy, dx) * 180 / Math.PI) : prevInAngle;

        if (n1.type === 'room') {
          flushInWalk();
          steps.push({ floor: n1.floor, instruction: `Exit ${n1.name}`, distance: 0, isTransition: false, icon: '🚪' });
          currentInWalk = { floor: n1.floor, isFirst: true, distance: dist, isTransition: false, icon: '🚶' };
        } else if (prevInAngle !== null && segAngle !== null) {
          const turn = this.relativeTurn(prevInAngle, segAngle);
          if (turn === 'straight') {
            if (currentInWalk) currentInWalk.distance += dist;
            else currentInWalk = { floor: n1.floor, isFirst: false, distance: dist, isTransition: false, icon: '🚶' };
          } else {
            flushInWalk();
            const turnLabel = turn === 'left' ? 'Turn left' : turn === 'right' ? 'Turn right' : 'Turn around';
            steps.push({ floor: n1.floor, instruction: turnLabel, distance: 0, isTurn: true, isTransition: false, icon: '↪️' });
            currentInWalk = { floor: n1.floor, isFirst: false, distance: dist, isTransition: false, icon: '🚶' };
          }
        } else {
          currentInWalk = { floor: n1.floor, isFirst: true, distance: dist, isTransition: false, icon: '🚶' };
        }

        if (segAngle !== null) prevInAngle = segAngle;

        if (n2.type === 'room') {
          flushInWalk();
          steps.push({ floor: n2.floor, instruction: `Arrive at ${n2.name}`, distance: 0, isTransition: false, icon: '🏁' });
          prevInAngle = null;
        }
      }
    }
    flushInWalk();

    return {
      success: true,
      fromName: startName,
      toName: destName,
      fromFloor: startFloor,
      toFloor: destFloor,
      crossFloor,
      transitionNode,
      selectedStaircase,
      comparedStaircases,
      steps,
      totalDistanceMeters: Math.round(totalDist),
      estimatedTimeMinutes: Math.max(1, Math.round(totalDist / 50)),
      coordinatesByFloor,
      pathNodes: pathNodesList
    };
  },

  // --------------------------------------------------------
  // HOLISTIC SHORTEST COMPLETE ROUTE PLANNER
  // Compares total walking distance across BOTH Front & Back Entrances
  // (Outdoor Distance + Floor 2 Corridors + Stairs + Floor 3 Corridors)
  // --------------------------------------------------------
  findCompleteShortestRoute({ fromId, toId, userLocation, nodes, edges, indoorNodes, indoorEdges, landmarks, rooms }) {
    const destRoom = rooms.find(r => r.id === toId);
    const isFromIndoor = fromId && (fromId.startsWith('in-lobby-') || Boolean(rooms.find(r => r.id === fromId)));
    const isToIndoor = toId && (toId.startsWith('in-lobby-') || Boolean(destRoom));

    // 0. Indoor-to-Indoor route (same floor or cross-floor Floor 2 <-> Floor 3)
    if (isFromIndoor && isToIndoor) {
      const indoorRes = this.findIndoorRoute({ fromId, toId, indoorNodes, indoorEdges, rooms, landmarks });
      return {
        ...indoorRes,
        mode: 'indoor-only',
        totalDistanceMeters: indoorRes.totalDistanceMeters,
        estimatedTimeMinutes: indoorRes.estimatedTimeMinutes,
        outdoorSegment: null,
        indoorSegment: indoorRes,
        steps: indoorRes.steps.map(s => ({ ...s, layer: `floor-${s.floor}`, stage: s.floor === 2 ? 2 : 3 }))
      };
    }

    const frontEntrance = landmarks.find(l => l.category === 'entrance' && ((l.name || '').toLowerCase().includes('front') || (l.name || '').toLowerCase().includes('entrance 1')));
    const backEntrance = landmarks.find(l => l.category === 'entrance' && ((l.name || '').toLowerCase().includes('back') || (l.name || '').toLowerCase().includes('entrance 2')));

    // 1. Indoor-to-Outdoor route (compare exiting via Front Entrance vs Back Entrance)
    if (isFromIndoor && !isToIndoor) {
      const candidates = [];
      const exitConfigs = [
        { entrance: frontEntrance, lobbyId: 'in-lobby-front-f2', label: 'Front Entrance (West Lobby)' },
        { entrance: backEntrance, lobbyId: 'in-lobby-back-f2', label: 'Back Entrance (East Lobby)' }
      ];

      for (const cfg of exitConfigs) {
        if (!cfg.entrance) continue;
        try {
          const indoorLeg = this.findIndoorRoute({
            fromId,
            toId: cfg.lobbyId,
            indoorNodes,
            indoorEdges,
            rooms,
            landmarks
          });

          let outdoorLeg = null;
          if (toId === cfg.entrance.id) {
            outdoorLeg = {
              success: true,
              totalDistanceMeters: 0,
              estimatedTimeMinutes: 0,
              steps: [],
              pathCoordinates: [[cfg.entrance.lat, cfg.entrance.lng]]
            };
          } else {
            outdoorLeg = this.findRoute({
              fromId: cfg.entrance.id,
              toId,
              userLocation,
              nodes,
              edges,
              landmarks,
              rooms
            });
          }

          const totalMeters = indoorLeg.totalDistanceMeters + outdoorLeg.totalDistanceMeters;
          candidates.push({
            entrance: cfg.entrance,
            lobbyId: cfg.lobbyId,
            label: cfg.label,
            indoor: indoorLeg,
            outdoor: outdoorLeg,
            totalDistanceMeters: totalMeters,
            estimatedTimeMinutes: Math.max(1, Math.round(totalMeters / 70))
          });
        } catch (err) {
          // Try alternate exit
        }
      }

      if (candidates.length === 0) {
        const err = new Error('No walkable route found.');
        err.code = 'NO_WALKING_ROUTE';
        throw err;
      }

      candidates.sort((a, b) => a.totalDistanceMeters - b.totalDistanceMeters);
      const best = candidates[0];
      const combinedSteps = [
        ...best.indoor.steps.map(s => ({ ...s, layer: `floor-${s.floor}`, stage: s.floor === 2 ? 2 : 3 })),
        {
          instruction: `Exit building via ${best.entrance.name} to campus walkway`,
          distance: 5,
          layer: 'outdoor',
          stage: 1,
          isTransition: true
        },
        ...best.outdoor.steps.map(s => ({ ...s, layer: 'outdoor', stage: 1 }))
      ];

      return {
        success: true,
        mode: 'indoor-to-outdoor',
        chosenEntrance: best.entrance,
        chosenLobbyId: best.lobbyId,
        chosenEntranceLabel: best.label,
        comparedEntrances: candidates.map(c => ({
          name: c.entrance.name,
          outdoorMeters: c.outdoor.totalDistanceMeters,
          indoorMeters: c.indoor.totalDistanceMeters,
          totalMeters: c.totalDistanceMeters
        })),
        outdoorSegment: best.outdoor,
        indoorSegment: best.indoor,
        selectedStaircase: best.indoor.selectedStaircase,
        comparedStaircases: best.indoor.comparedStaircases,
        totalDistanceMeters: best.totalDistanceMeters,
        outdoorDistanceMeters: best.outdoor.totalDistanceMeters,
        indoorDistanceMeters: best.indoor.totalDistanceMeters,
        estimatedTimeMinutes: best.estimatedTimeMinutes,
        steps: combinedSteps,
        pathCoordinates: best.outdoor.pathCoordinates,
        indoorGuidance: {
          room: rooms.find(r => r.id === fromId) || null,
          roomNumber: '',
          roomName: best.indoor.fromName,
          building: 'AMBIT Main Academic Block',
          entranceName: best.entrance.name,
          lobbyId: best.lobbyId,
          floor: best.indoor.fromFloor || 2,
          floorName: (best.indoor.fromFloor === 3) ? 'Third Floor' : 'Second Floor',
          crossFloor: best.indoor.crossFloor,
          indoorSteps: best.indoor.steps.map(s => `${s.instruction} (~${s.distance}m est.)`)
        }
      };
    }

    // 2. Outdoor-to-Outdoor route
    if (!destRoom) {
      const outdoorRes = this.findRoute({ fromId, toId, userLocation, nodes, edges, landmarks, rooms });
      return {
        ...outdoorRes,
        mode: 'outdoor-only',
        outdoorSegment: outdoorRes,
        indoorSegment: null
      };
    }

    // 3. Destination is an Indoor Room (on Floor 2 or Floor 3)
    const candidates = [];
    const entranceConfigs = [
      {
        entrance: frontEntrance,
        lobbyIdF2: 'in-lobby-front-f2',
        lobbyIdF3: 'in-lobby-front-f3',
        lobbyNameF2: 'Lobby beside Boys CR',
        lobbyNameF3: 'Lobby beside Research Center',
        label: 'Front Entrance'
      },
      {
        entrance: backEntrance,
        lobbyIdF2: 'in-lobby-back-f2',
        lobbyIdF3: 'in-lobby-back-f3',
        lobbyNameF2: 'Lobby beside Chemistry Lab (East Wing)',
        lobbyNameF3: 'Lobby beside Language Lab',
        label: 'Back Entrance'
      }
    ];

    for (const cfg of entranceConfigs) {
      if (!cfg.entrance) continue;
      try {
        let outdoorLeg = null;
        if (fromId === cfg.entrance.id) {
          outdoorLeg = {
            success: true,
            totalDistanceMeters: 0,
            estimatedTimeMinutes: 0,
            steps: [],
            pathCoordinates: [[cfg.entrance.lat, cfg.entrance.lng]]
          };
        } else {
          outdoorLeg = this.findRoute({
            fromId,
            toId: cfg.entrance.id,
            userLocation,
            nodes,
            edges,
            landmarks,
            rooms
          });
        }

        // Always start indoor leg on Floor 2 at the entrance's Floor 2 lobby;
        // for Outdoor -> Floor 3 destinations, use only Left or Right Staircase (exclude Central Staircase).
        const targetLobbyId = cfg.lobbyIdF2;
        const targetLobbyName = cfg.lobbyNameF2;

        const indoorLeg = this.findIndoorRoute({
          fromId: targetLobbyId,
          toId: destRoom.id,
          indoorNodes,
          indoorEdges,
          rooms,
          landmarks,
          excludeCentralStairs: destRoom.floor === 3
        });

        indoorLeg.steps = [
          {
            floor: 2,
            instruction: `Go through the ${cfg.entrance.name}`,
            distance: 0,
            isTransition: true,
            icon: '🚪'
          },
          ...indoorLeg.steps
        ];

        const totalMeters = outdoorLeg.totalDistanceMeters + indoorLeg.totalDistanceMeters;
        candidates.push({
          entrance: cfg.entrance,
          lobbyId: targetLobbyId,
          lobbyName: targetLobbyName,
          label: `${cfg.label} (${targetLobbyName})`,
          outdoor: outdoorLeg,
          indoor: indoorLeg,
          totalDistanceMeters: totalMeters,
          estimatedTimeMinutes: Math.max(1, Math.round(totalMeters / 70))
        });
      } catch (err) {
        // Try alternate entrance
      }
    }

    if (candidates.length === 0) {
      const err = new Error('No walking route available.');
      err.code = 'NO_WALKING_ROUTE';
      throw err;
    }

    // Choose entrance with smallest complete total distance
    candidates.sort((a, b) => a.totalDistanceMeters - b.totalDistanceMeters);
    const best = candidates[0];

    const combinedSteps = [
      ...best.outdoor.steps.map(s => ({ ...s, layer: 'outdoor', stage: 1 })),
      ...best.indoor.steps.map(s => ({ ...s, layer: `floor-${s.floor}`, stage: s.floor === 2 ? 2 : 3 }))
    ];

    const floorName = destRoom.floor === 2 ? 'Second Floor' : 'Third Floor';

    return {
      success: true,
      mode: 'outdoor-to-indoor',
      chosenEntrance: best.entrance,
      chosenLobbyId: best.lobbyId,
      chosenEntranceLabel: best.label,
      comparedEntrances: candidates.map(c => ({
        name: c.entrance.name,
        outdoorMeters: c.outdoor.totalDistanceMeters,
        indoorMeters: c.indoor.totalDistanceMeters,
        totalMeters: c.totalDistanceMeters
      })),
      outdoorSegment: best.outdoor,
      indoorSegment: best.indoor,
      selectedStaircase: best.indoor.selectedStaircase,
      comparedStaircases: best.indoor.comparedStaircases,
      totalDistanceMeters: best.totalDistanceMeters,
      outdoorDistanceMeters: best.outdoor.totalDistanceMeters,
      indoorDistanceMeters: best.indoor.totalDistanceMeters,
      estimatedTimeMinutes: best.estimatedTimeMinutes,
      steps: combinedSteps,
      pathCoordinates: best.outdoor.pathCoordinates,
      indoorGuidance: {
        room: destRoom,
        roomNumber: destRoom.roomNumber,
        roomName: destRoom.name,
        building: destRoom.buildingName,
        entranceName: best.entrance.name,
        lobbyId: best.lobbyId,
        floor: destRoom.floor,
        floorName,
        crossFloor: best.indoor.crossFloor,
        indoorSteps: best.indoor.steps.map(s => `${s.instruction} (~${s.distance}m est.)`)
      }
    };
  }
};
