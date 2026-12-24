// ========================================================
// AMBIT Campus Navigator - Floor Plan & Indoor Navigation
// High-Res Floor Plans (Floors 2 & 3) + Interactive Pins
// Pan & Zoom + Mobile Touch Gestures + Room Inspector
// ========================================================

const FloorPlanViewer = {
  activeFloor: 2,
  floorPlans: [],
  allRooms: [],
  
  // Transform State
  scale: 1,
  minScale: 0.6,
  maxScale: 3.5,
  pointX: 0,
  pointY: 0,
  isPanning: false,
  startX: 0,
  startY: 0,

  // Selected Room
  selectedRoom: null,
  walkwayPaths: [],

  init(floorPlans, rooms, walkwayPaths = []) {
    this.floorPlans = floorPlans;
    this.allRooms = rooms;
    this.walkwayPaths = walkwayPaths || [];

    this.bindEvents();
    this.loadFloor(2);
  },

  bindEvents() {
    const viewport = document.getElementById('floorplan-viewport');
    if (!viewport) return;

    // Mouse Pan
    viewport.addEventListener('mousedown', (e) => {
      if (e.target.closest('.room-marker-pin')) return;
      this.isPanning = true;
      this.startX = e.clientX - this.pointX;
      this.startY = e.clientY - this.pointY;
    });

    window.addEventListener('mousemove', (e) => {
      if (!this.isPanning) return;
      this.pointX = e.clientX - this.startX;
      this.pointY = e.clientY - this.startY;
      this.updateTransform();
    });

    window.addEventListener('mouseup', () => {
      this.isPanning = false;
    });

    window.addEventListener('resize', () => {
      const wrapper = document.getElementById('floorplan-viewer-wrapper');
      if (wrapper && wrapper.style.display !== 'none') {
        this.fitToViewport();
      }
    });

    // Mouse Wheel Zoom
    viewport.addEventListener('wheel', (e) => {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.15 : 0.85;
      this.zoom(zoomFactor, e.clientX, e.clientY);
    }, { passive: false });

    // Touch Gestures (Pan & Pinch to Zoom)
    let initialTouchDistance = 0;
    let initialScale = 1;

    viewport.addEventListener('touchstart', (e) => {
      if (e.touches.length === 1) {
        if (e.target.closest('.room-marker-pin')) return;
        this.isPanning = true;
        this.startX = e.touches[0].clientX - this.pointX;
        this.startY = e.touches[0].clientY - this.pointY;
      } else if (e.touches.length === 2) {
        this.isPanning = false;
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        initialTouchDistance = Math.hypot(dx, dy);
        initialScale = this.scale;
      }
    }, { passive: true });

    viewport.addEventListener('touchmove', (e) => {
      if (e.touches.length === 1 && this.isPanning) {
        this.pointX = e.touches[0].clientX - this.startX;
        this.pointY = e.touches[0].clientY - this.startY;
        this.updateTransform();
      } else if (e.touches.length === 2) {
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const distance = Math.hypot(dx, dy);
        if (initialTouchDistance > 0) {
          const newScale = (distance / initialTouchDistance) * initialScale;
          this.setScale(newScale);
        }
      }
    }, { passive: true });

    viewport.addEventListener('touchend', () => {
      this.isPanning = false;
      initialTouchDistance = 0;
    });
  },

  loadFloor(floorNumber) {
    this.activeFloor = parseInt(floorNumber, 10);
    const plan = this.floorPlans.find(fp => fp.floorLevel === this.activeFloor);

    // Update active button state
    document.querySelectorAll('.floor-pick-btn').forEach(btn => {
      btn.classList.toggle('active', parseInt(btn.dataset.floor, 10) === this.activeFloor);
    });

    const floorSelect = document.getElementById('indoor-floor-select');
    if (floorSelect) floorSelect.value = String(this.activeFloor);

    const img = document.getElementById('floorplan-img');
    const title = document.getElementById('floorplan-title');
    const area = document.getElementById('floorplan-area');
    const stage = document.getElementById('floorplan-stage');
    const fallbackBox = document.getElementById('floorplan-missing-fallback');

    // Clear active route if any
    this.clearIndoorRoute();

    if (plan && plan.image) {
      if (fallbackBox) fallbackBox.style.display = 'none';
      if (stage) stage.style.display = 'block';

      if (img) {
        if (title) title.textContent = `${plan.name} (${plan.buildingName})`;
        if (area) area.textContent = `Total Area: ${plan.area}`;

        const onReady = () => {
          const stageEl = document.getElementById('floorplan-stage');
          if (stageEl && img.naturalWidth && img.naturalHeight) {
            stageEl.style.width = `${img.naturalWidth}px`;
            stageEl.style.height = `${img.naturalHeight}px`;
          }
          this.renderBaseCorridors();
          this.renderRoomPins();
          this.fitToViewport();
          // Redraw active indoor route if any for this floor
          if (this.activeRoute && this.activeRoute.coordinatesByFloor && this.activeRoute.coordinatesByFloor[this.activeFloor]) {
            this.drawIndoorRoute(this.activeRoute.coordinatesByFloor[this.activeFloor]);
          }
        };

        img.onload = onReady;
        img.onerror = () => {
          this.showMissingPlanFallback(this.activeFloor);
        };
        img.src = plan.image;
        if (img.complete && img.naturalWidth > 0) {
          onReady();
        }
      }
    } else {
      this.showMissingPlanFallback(this.activeFloor);
    }

    // Dismiss inspector
    this.closeRoomInspector();
  },

  showMissingPlanFallback(floorNumber) {
    const stage = document.getElementById('floorplan-stage');
    let fallbackBox = document.getElementById('floorplan-missing-fallback');
    const viewport = document.getElementById('floorplan-viewport');
    const title = document.getElementById('floorplan-title');

    if (stage) stage.style.display = 'none';
    if (title) title.textContent = `Floor ${floorNumber} Plan (AMBIT Main Academic Block)`;

    if (!fallbackBox && viewport) {
      fallbackBox = document.createElement('div');
      fallbackBox.id = 'floorplan-missing-fallback';
      viewport.appendChild(fallbackBox);
    }

    if (fallbackBox) {
      fallbackBox.style.cssText = 'display:flex; flex-direction:column; align-items:center; justify-content:center; padding:2rem; width:100%; height:100%; text-align:center; color:#ffffff; background:#0b1d34; overflow-y:auto;';

      const floorRooms = this.allRooms.filter(r => r.floor === floorNumber && r.status === 'published');
      const roomCards = floorRooms.map(r => `
        <div style="background:#1e293b; border-radius:8px; padding:10px 14px; margin-bottom:8px; text-align:left; border-left:4px solid #c53b1c;">
          <div style="font-weight:700; color:#ffffff; font-size:14px;">${r.roomNumber} - ${r.name}</div>
          <div style="font-size:12px; color:#94a3b8;">${r.department || 'General'} • ${r.areaSqM ? r.areaSqM + ' SQ. M.' : ''}</div>
          <div style="font-size:11px; color:#38bdf8; margin-top:2px;">Stairs: ${r.stairsInfo || 'Central'} • Lift: ${r.liftInfo || 'Central'}</div>
        </div>
      `).join('');

      fallbackBox.innerHTML = `
        <div style="max-width:550px; width:100%; margin:auto;">
          <div style="font-size:42px; margin-bottom:12px;">📐</div>
          <h3 style="font-size:1.3rem; margin-bottom:6px; color:#f8fafc;">Floor plan not uploaded yet</h3>
          <p style="font-size:0.88rem; color:#94a3b8; margin-bottom:1.5rem; line-height:1.5;">
            An architectural blueprint image has not been uploaded for Floor ${floorNumber} yet. Admins can upload a floor plan in the Admin Portal.
          </p>
          <div style="text-align:left; font-size:0.85rem; font-weight:700; color:#38bdf8; margin-bottom:8px; text-transform:uppercase;">
            Saved Rooms on Floor ${floorNumber} (${floorRooms.length} Total):
          </div>
          <div style="max-height:300px; overflow-y:auto; padding-right:4px;">
            ${roomCards || '<div style="color:#64748b;">No rooms recorded for this floor yet.</div>'}
          </div>
          <div style="margin-top:1.5rem;">
            <button class="btn btn-secondary btn-sm" onclick="App.switchSidebarTab('directory')">
              ← Return to Campus Map
            </button>
          </div>
        </div>
      `;
      fallbackBox.style.display = 'flex';
    }
  },

  // ------------------- SVG BASE WALKABLE CORRIDORS -------------------
  // Public floor plans hide the full path network; only requested routes are drawn.
  renderBaseCorridors() {
    const svg = document.getElementById('floorplan-svg-corridors');
    if (svg) svg.innerHTML = '';
  },

  // ------------------- SVG INDOOR ROUTE DRAWING -------------------
  drawIndoorRoute(coordinates) {
    this.clearIndoorRoute();
    if (!coordinates || coordinates.length < 2) return;

    const stage = document.getElementById('floorplan-stage');
    if (!stage) return;

    let svg = document.getElementById('floorplan-svg-route');
    if (!svg) {
      svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = 'floorplan-svg-route';
      svg.setAttribute('viewBox', '0 0 1000 1000');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:4;';
      stage.appendChild(svg);
    }

    svg.innerHTML = '';

    // Convert coordinates (0-100%) to viewBox units (0-1000)
    const pointsStr = coordinates.map(([x, y]) => `${x * 10},${y * 10}`).join(' ');

    // Outer glow / background line
    const bgLine = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    bgLine.setAttribute('points', pointsStr);
    bgLine.setAttribute('stroke', 'rgba(2, 132, 199, 0.35)');
    bgLine.setAttribute('stroke-width', '16');
    bgLine.setAttribute('stroke-linecap', 'round');
    bgLine.setAttribute('stroke-linejoin', 'round');
    bgLine.setAttribute('fill', 'none');
    svg.appendChild(bgLine);

    // Main route polyline
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    line.setAttribute('points', pointsStr);
    line.setAttribute('stroke', '#0284c7');
    line.setAttribute('stroke-width', '8');
    line.setAttribute('stroke-linecap', 'round');
    line.setAttribute('stroke-linejoin', 'round');
    line.setAttribute('stroke-dasharray', '12 8');
    line.setAttribute('fill', 'none');
    svg.appendChild(line);

    // Start circle
    const [startX, startY] = coordinates[0];
    const startCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    startCircle.setAttribute('cx', startX * 10);
    startCircle.setAttribute('cy', startY * 10);
    startCircle.setAttribute('r', '14');
    startCircle.setAttribute('fill', '#10b981');
    startCircle.setAttribute('stroke', '#ffffff');
    startCircle.setAttribute('stroke-width', '4');
    svg.appendChild(startCircle);

    // End circle
    const [endX, endY] = coordinates[coordinates.length - 1];
    const endCircle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    endCircle.setAttribute('cx', endX * 10);
    endCircle.setAttribute('cy', endY * 10);
    endCircle.setAttribute('r', '14');
    endCircle.setAttribute('fill', '#c53b1c');
    endCircle.setAttribute('stroke', '#ffffff');
    endCircle.setAttribute('stroke-width', '4');
    svg.appendChild(endCircle);
  },

  clearIndoorRoute() {
    const svg = document.getElementById('floorplan-svg-route');
    if (svg) svg.innerHTML = '';
    this.hideStackedCrossFloor();
  },

  hideStackedCrossFloor() {
    const single = document.getElementById('floorplan-viewport');
    const stacked = document.getElementById('floorplan-stacked-viewport');
    if (single) single.style.display = 'flex';
    if (stacked) {
      stacked.style.display = 'none';
      stacked.innerHTML = '';
    }
  },

  renderStackedCrossFloor(indoorRes) {
    const single = document.getElementById('floorplan-viewport');
    const stacked = document.getElementById('floorplan-stacked-viewport');
    if (!single || !stacked || !indoorRes || !indoorRes.crossFloor) return;

    single.style.display = 'none';
    stacked.style.display = 'flex';
    stacked.innerHTML = '';

    const firstFloor = indoorRes.fromFloor || 2;
    const secondFloor = indoorRes.toFloor || (firstFloor === 2 ? 3 : 2);
    const stairName = indoorRes.selectedStaircase ? indoorRes.selectedStaircase.name : 'Central Staircase';
    const isUp = secondFloor > firstFloor;
    const transitionText = `Take the ${stairName} ${isUp ? 'up' : 'down'} to Floor ${secondFloor}`;

    const titleEl = document.getElementById('floorplan-title');
    if (titleEl) titleEl.textContent = `Floor ${firstFloor} → Floor ${secondFloor} via ${stairName}`;

    const buildFloorPane = (floorNum, subtitle, coords, stairLanding) => {
      const plan = this.floorPlans.find(fp => fp.floorLevel === floorNum);
      const pane = document.createElement('div');
      pane.style.cssText = 'background:#1e293b; border:1px solid #334155; border-radius:12px; overflow:hidden; flex-shrink:0;';

      const header = document.createElement('div');
      header.style.cssText = 'display:flex; justify-content:space-between; align-items:center; padding:8px 12px; background:#0f172a; border-bottom:1px solid #334155; gap:8px; flex-wrap:wrap;';
      header.innerHTML = `
        <div style="font-size:0.85rem; font-weight:800; color:#38bdf8;">Floor ${floorNum} <span style="color:#cbd5e1; font-weight:600; font-size:0.78rem;">• ${subtitle}</span></div>
        <div style="display:flex; gap:4px;">
          <button type="button" class="zoom-btn stacked-zoom-in" style="width:28px; height:28px; font-size:0.85rem;">+</button>
          <button type="button" class="zoom-btn stacked-zoom-out" style="width:28px; height:28px; font-size:0.85rem;">−</button>
          <button type="button" class="zoom-btn stacked-zoom-reset" style="width:28px; height:28px; font-size:0.85rem;">⟲</button>
        </div>
      `;
      pane.appendChild(header);

      const scroller = document.createElement('div');
      scroller.style.cssText = 'width:100%; overflow:auto; background:#09101d; text-align:center;';

      const stage = document.createElement('div');
      stage.style.cssText = 'position:relative; display:inline-block; width:100%; min-width:300px; transition:width 0.12s ease;';

      const img = document.createElement('img');
      img.src = plan && plan.image ? plan.image : `/assets/floor${floorNum}.jpeg`;
      img.alt = `Floor ${floorNum} Plan`;
      img.style.cssText = 'width:100%; height:auto; display:block;';
      stage.appendChild(img);

      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('viewBox', '0 0 1000 1000');
      svg.setAttribute('preserveAspectRatio', 'none');
      svg.style.cssText = 'position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:4;';

      if (coords && coords.length >= 2) {
        const ptStr = coords.map(([x, y]) => `${x * 10},${y * 10}`).join(' ');
        const glow = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        glow.setAttribute('points', ptStr);
        glow.setAttribute('stroke', 'rgba(2, 132, 199, 0.35)');
        glow.setAttribute('stroke-width', '16');
        glow.setAttribute('stroke-linecap', 'round');
        glow.setAttribute('stroke-linejoin', 'round');
        glow.setAttribute('fill', 'none');
        svg.appendChild(glow);

        const line = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        line.setAttribute('points', ptStr);
        line.setAttribute('stroke', '#0284c7');
        line.setAttribute('stroke-width', '8');
        line.setAttribute('stroke-linecap', 'round');
        line.setAttribute('stroke-linejoin', 'round');
        line.setAttribute('stroke-dasharray', '12 8');
        line.setAttribute('fill', 'none');
        svg.appendChild(line);

        const [sx, sy] = coords[0];
        const sc = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        sc.setAttribute('cx', sx * 10); sc.setAttribute('cy', sy * 10); sc.setAttribute('r', '14');
        sc.setAttribute('fill', '#10b981'); sc.setAttribute('stroke', '#ffffff'); sc.setAttribute('stroke-width', '4');
        svg.appendChild(sc);

        const [ex, ey] = coords[coords.length - 1];
        const ec = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        ec.setAttribute('cx', ex * 10); ec.setAttribute('cy', ey * 10); ec.setAttribute('r', '14');
        ec.setAttribute('fill', '#c53b1c'); ec.setAttribute('stroke', '#ffffff'); ec.setAttribute('stroke-width', '4');
        svg.appendChild(ec);
      }
      stage.appendChild(svg);

      // Selected staircase marker + room pins on this floor
      const pinsLayer = document.createElement('div');
      pinsLayer.style.cssText = 'position:absolute; inset:0; pointer-events:none; z-index:5;';

      if (stairLanding && stairLanding.x != null && stairLanding.y != null) {
        const stBadge = document.createElement('div');
        stBadge.className = 'stair-marker-pin';
        stBadge.style.cssText += `left:${stairLanding.x}%; top:${stairLanding.y}%; background:#7c2d12; border-color:#facc15; color:#fef08a; font-size:0.72rem; padding:3px 8px;`;
        stBadge.textContent = `🪜 ${stairName}`;
        pinsLayer.appendChild(stBadge);
      }

      this.allRooms.filter(r => r.floor === floorNum && r.status === 'published' && r.coordX != null).forEach(r => {
        const pin = document.createElement('div');
        pin.className = 'room-marker-pin';
        pin.style.cssText = `left:${r.coordX}%; top:${r.coordY}%; pointer-events:auto;`;
        pin.title = r.name;
        pin.innerHTML = `<div class="room-pin-beacon" style="width:18px; height:18px; font-size:0.55rem;">•</div>`;
        pinsLayer.appendChild(pin);
      });

      stage.appendChild(pinsLayer);
      scroller.appendChild(stage);
      pane.appendChild(scroller);

      let pct = 100;
      header.querySelector('.stacked-zoom-in').onclick = () => { pct = Math.min(250, pct + 25); stage.style.width = `${pct}%`; };
      header.querySelector('.stacked-zoom-out').onclick = () => { pct = Math.max(75, pct - 25); stage.style.width = `${pct}%`; };
      header.querySelector('.stacked-zoom-reset').onclick = () => { pct = 100; stage.style.width = '100%'; scroller.scrollTop = 0; scroller.scrollLeft = 0; };

      return pane;
    };

    const topCoords = indoorRes.coordinatesByFloor ? indoorRes.coordinatesByFloor[firstFloor] : [];
    const botCoords = indoorRes.coordinatesByFloor ? indoorRes.coordinatesByFloor[secondFloor] : [];
    const startLanding = indoorRes.selectedStaircase ? indoorRes.selectedStaircase.startLanding : null;
    const destLanding = indoorRes.selectedStaircase ? indoorRes.selectedStaircase.destLanding : null;

    stacked.appendChild(buildFloorPane(firstFloor, `${indoorRes.fromName} to ${stairName}`, topCoords, startLanding));

    const transBanner = document.createElement('div');
    transBanner.style.cssText = 'background:linear-gradient(90deg, #0f766e, #0284c7); color:#ffffff; padding:10px 16px; border-radius:10px; font-weight:800; font-size:0.9rem; display:flex; align-items:center; justify-content:center; gap:8px; box-shadow:0 4px 12px rgba(0,0,0,0.3); flex-shrink:0;';
    transBanner.innerHTML = `<span>🪜</span><span>${transitionText}</span>`;
    stacked.appendChild(transBanner);

    stacked.appendChild(buildFloorPane(secondFloor, `${stairName} to ${indoorRes.toName}`, botCoords, destLanding));
  },

  renderRoomPins() {
    const pinsContainer = document.getElementById('floorplan-pins-layer');
    if (!pinsContainer) return;
    pinsContainer.innerHTML = '';

    const currentRooms = this.allRooms.filter(r => r.floor === this.activeFloor && r.status === 'published');

    currentRooms.forEach(room => {
      if (room.coordX === null || room.coordY === null) return;

      const pin = document.createElement('div');
      pin.className = 'room-marker-pin';
      pin.id = `room-pin-${room.id}`;
      pin.style.left = `${room.coordX}%`;
      pin.style.top = `${room.coordY}%`;
      pin.title = `${room.roomNumber} - ${room.name}`;

      pin.innerHTML = `
        <div class="room-pin-beacon" id="beacon-${room.id}">
          ${room.roomNumber.replace(/[^0-9]/g, '').slice(-2) || '•'}
        </div>
      `;

      pin.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectRoom(room);
      });

      pinsContainer.appendChild(pin);
    });

    // Render aligned staircase markers (Central Double Stairs & Lobby Stairs)
    const stairs = this.activeFloor === 2
      ? [
          { x: 50.0, y: 45.0, label: '🪜 Central Stairs' },
          { x: 18.5, y: 94.5, label: '🪜 West Lobby Stairs' },
          { x: 81.8, y: 94.5, label: '🪜 East Lobby Stairs' }
        ]
      : [
          { x: 50.0, y: 48.0, label: '🪜 Central Stairs' },
          { x: 18.0, y: 96.0, label: '🪜 West Lobby Stairs' },
          { x: 79.5, y: 97.0, label: '🪜 East Lobby Stairs' }
        ];

    stairs.forEach(st => {
      const marker = document.createElement('div');
      marker.className = 'stair-marker-pin';
      marker.style.left = `${st.x}%`;
      marker.style.top = `${st.y}%`;
      marker.textContent = st.label;
      pinsContainer.appendChild(marker);
    });
  },

  selectRoom(room, highlight = true) {
    this.selectedRoom = room;

    // Reset previous beacons
    document.querySelectorAll('.room-pin-beacon').forEach(b => b.classList.remove('highlighted'));

    // Highlight beacon
    const beacon = document.getElementById(`beacon-${room.id}`);
    if (beacon && highlight) {
      beacon.classList.add('highlighted');
    }

    // Populate Inspector Sheet
    const inspector = document.getElementById('room-inspector-card');
    if (inspector) {
      document.getElementById('insp-room-title').textContent = room.name;
      document.getElementById('insp-room-num').textContent = `Room ${room.roomNumber}`;
      document.getElementById('insp-room-dept').textContent = room.department || 'AMBIT Campus';
      document.getElementById('insp-room-area').textContent = room.areaSqM ? `${room.areaSqM} SQ. M.` : 'N/A';
      document.getElementById('insp-room-stairs').textContent = room.stairsInfo || 'Central / Lobby Stairs';
      document.getElementById('insp-room-lift').textContent = room.liftInfo || 'Central / Lobby Lift';
      document.getElementById('insp-room-directions').textContent = room.indoorDirections || 'Follow corridor signboards.';

      inspector.classList.add('visible');
    }

    // Center on room coordinate
    if (room.coordX !== null && room.coordY !== null) {
      this.panToCoordinates(room.coordX, room.coordY);
    }
  },

  panToCoordinates(coordX, coordY) {
    const stage = document.getElementById('floorplan-stage');
    const viewport = document.getElementById('floorplan-viewport');
    if (!stage || !viewport) return;

    const targetScale = Math.min(this.maxScale, Math.max(this.scale, (this.minScale || 0.2) * 3.2));
    this.scale = targetScale;
    const stageW = stage.offsetWidth;
    const stageH = stage.offsetHeight;

    // Center the target x%, y% in viewport
    const targetPxX = (coordX / 100) * stageW;
    const targetPxY = (coordY / 100) * stageH;

    this.pointX = -(targetPxX - stageW / 2) * this.scale;
    this.pointY = -(targetPxY - stageH / 2) * this.scale;

    this.updateTransform();
  },

  closeRoomInspector() {
    const inspector = document.getElementById('room-inspector-card');
    if (inspector) {
      inspector.classList.remove('visible');
    }
    this.selectedRoom = null;
    document.querySelectorAll('.room-pin-beacon').forEach(b => b.classList.remove('highlighted'));
  },

  highlightRoomByNumber(roomNumber) {
    const cleanNum = String(roomNumber).toLowerCase().trim();
    const room = this.allRooms.find(r => 
      r.roomNumber.toLowerCase().includes(cleanNum) ||
      r.name.toLowerCase().includes(cleanNum)
    );

    if (room) {
      if (room.floor !== this.activeFloor) {
        this.loadFloor(room.floor);
      }
      setTimeout(() => {
        this.selectRoom(room, true);
      }, 150);
      return room;
    }
    return null;
  },

  // ------------------- PAN & ZOOM TRANSFORMS -------------------
  zoom(factor, clientX = null, clientY = null) {
    const newScale = Math.min(Math.max(this.scale * factor, this.minScale), this.maxScale);
    this.setScale(newScale);
  },

  zoomIn() {
    this.zoom(1.25);
  },

  zoomOut() {
    this.zoom(0.8);
  },

  setScale(newScale) {
    this.scale = Math.min(Math.max(newScale, this.minScale), this.maxScale);
    this.updateTransform();
  },

  fitToViewport() {
    const viewport = document.getElementById('floorplan-viewport');
    const stage = document.getElementById('floorplan-stage');
    if (!viewport || !stage) return;

    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    const sw = stage.offsetWidth || 1000;
    const sh = stage.offsetHeight || 640;

    if (vw > 0 && vh > 0 && sw > 0 && sh > 0) {
      const fitScale = Math.min((vw - 16) / sw, (vh - 16) / sh);
      this.minScale = Math.max(0.1, fitScale * 0.5);
      this.maxScale = Math.max(3.5, fitScale * 6);
      this.scale = fitScale;
    } else {
      this.scale = 1;
    }
    this.pointX = 0;
    this.pointY = 0;
    this.updateTransform();
  },

  resetView() {
    this.fitToViewport();
  },

  updateTransform() {
    const stage = document.getElementById('floorplan-stage');
    if (stage) {
      stage.style.transform = `translate(${this.pointX}px, ${this.pointY}px) scale(${this.scale})`;
    }
  }
};
