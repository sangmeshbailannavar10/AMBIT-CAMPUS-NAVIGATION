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

  stackedLeafletMaps: [],

  clearIndoorRoute() {
    const svg = document.getElementById('floorplan-svg-route');
    if (svg) svg.innerHTML = '';
    this.hideStackedCrossFloor();
  },

  destroyStackedMaps() {
    if (this.stackedLeafletMaps && this.stackedLeafletMaps.length > 0) {
      this.stackedLeafletMaps.forEach(m => {
        try { m.remove(); } catch (e) {}
      });
      this.stackedLeafletMaps = [];
    }
  },

  hideStackedCrossFloor() {
    this.destroyStackedMaps();
    const single = document.getElementById('floorplan-viewport');
    const stacked = document.getElementById('floorplan-stacked-viewport');
    const completeStacked = document.getElementById('route-stacked-viewport');
    if (single) single.style.display = 'flex';
    if (stacked) {
      stacked.style.display = 'none';
      stacked.innerHTML = '';
    }
    if (completeStacked) {
      completeStacked.style.display = 'none';
      completeStacked.innerHTML = '';
    }
  },

  renderStackedCompleteRoute(result) {
    this.destroyStackedMaps();
    const single = document.getElementById('floorplan-viewport');
    const legacyStacked = document.getElementById('floorplan-stacked-viewport');
    const container = document.getElementById('route-stacked-viewport');
    if (!container || !result) return;

    if (single) single.style.display = 'none';
    if (legacyStacked) { legacyStacked.style.display = 'none'; legacyStacked.innerHTML = ''; }
    container.style.display = 'flex';
    container.innerHTML = '';

    const mode = result.mode;
    const outSeg = result.outdoorSegment;
    const inSeg = result.indoorSegment;
    const stairName = (inSeg && inSeg.selectedStaircase ? inSeg.selectedStaircase.name : null) ||
                      (result.selectedStaircase ? result.selectedStaircase.name : 'Central Staircase');
    const entName = result.chosenEntrance ? result.chosenEntrance.name : 'Entrance';

    const titleEl = document.getElementById('floorplan-title');
    if (titleEl) {
      titleEl.textContent = `Total: ~${result.totalDistanceMeters} m • ~${result.estimatedTimeMinutes} min walk`;
    }

    // Helper: create step list HTML for a map card
    const buildStepsList = (stepsArr, isApprox = false) => {
      const ul = document.createElement('ul');
      ul.className = 'stacked-steps-list';
      const filtered = (stepsArr || []).filter(s => s && s.instruction);
      if (filtered.length === 0) {
        const li = document.createElement('li');
        li.className = 'stacked-step-row';
        li.innerHTML = `<span class="stacked-step-num">1</span><span>Follow the highlighted route</span>`;
        ul.appendChild(li);
        return ul;
      }
      filtered.forEach((s, idx) => {
        const li = document.createElement('li');
        li.className = 'stacked-step-row';
        const distBadge = s.distance > 0
          ? ` <span style="color:#94a3b8; font-size:0.76rem;">(${isApprox ? '~' : ''}${Math.round(s.distance)} m${isApprox ? ' approx.' : ''})</span>`
          : '';
        li.innerHTML = `<span class="stacked-step-num">${idx + 1}</span><span>${s.instruction}${distBadge}</span>`;
        ul.appendChild(li);
      });
      return ul;
    };

    const addTransition = (text, icon = '➡️') => {
      const banner = document.createElement('div');
      banner.className = 'stacked-transition-banner';
      banner.innerHTML = `<span>${icon}</span><span>${text}</span>`;
      container.appendChild(banner);
    };

    const addOutdoorCard = (subtitle, coords, stepsArr) => {
      const card = document.createElement('div');
      card.className = 'stacked-segment-card';
      const header = document.createElement('div');
      header.className = 'stacked-segment-header';
      header.innerHTML = `
        <div class="stacked-segment-title">
          <span class="stacked-segment-badge">Outdoor</span>
          <span>${subtitle}</span>
        </div>
        <button type="button" class="btn btn-secondary btn-sm mobile-edit-route-btn" onclick="App.openMobileDirectionsEditor()" style="padding:3px 8px; font-size:0.72rem;">✏️ Edit</button>
      `;
      card.appendChild(header);

      const mapBox = document.createElement('div');
      mapBox.className = 'stacked-map-box';
      card.appendChild(mapBox);
      container.appendChild(card);

      // Initialize Leaflet satellite map matching the main campus view (Image 2 style)
      if (typeof L !== 'undefined') {
        const imageBounds = [
          [15.8540, 74.5745],
          [15.8580, 74.5795]
        ];
        const lMap = L.map(mapBox, {
          zoomControl: true,
          attributionControl: false,
          scrollWheelZoom: false
        }).setView([15.8560, 74.5769], 17);

        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 20
        }).addTo(lMap);

        // Add calibrated campus satellite image with labels & building details
        L.imageOverlay('/assets/campus-satellite.png', imageBounds, {
          opacity: 0.92,
          interactive: false
        }).addTo(lMap);

        // Resolve the exact two outdoor segment endpoints (start & end names + colors)
        const landmarks = (typeof App !== 'undefined' && Array.isArray(App.landmarks))
          ? App.landmarks
          : ((window.App && Array.isArray(window.App.landmarks)) ? window.App.landmarks : []);
        const fromSelEl = document.getElementById('route-from-select');
        const toSelEl = document.getElementById('route-to-select');
        const fromVal = fromSelEl ? fromSelEl.value : '';
        const toVal = toSelEl ? toSelEl.value : '';
        const fromLm = landmarks.find(l => l.id === fromVal) || null;
        const toLm = landmarks.find(l => l.id === toVal) || null;

        let outStartName = 'Start';
        let outEndName = 'Destination';
        let outStartPos = (coords && coords.length >= 1) ? coords[0] : null;
        let outEndPos = (coords && coords.length >= 2) ? coords[coords.length - 1] : null;

        if (mode === 'outdoor-only') {
          outStartName = fromVal === 'my-location' ? 'My Location' : (fromLm ? fromLm.name : 'Start');
          outEndName = toLm ? toLm.name : 'Destination';
        } else if (mode === 'outdoor-to-indoor') {
          outStartName = fromVal === 'my-location' ? 'My Location' : (fromLm ? fromLm.name : 'Start');
          outEndName = result.chosenEntrance ? result.chosenEntrance.name : 'Entrance';
        } else if (mode === 'indoor-to-outdoor') {
          outStartName = result.chosenEntrance ? result.chosenEntrance.name : 'Entrance';
          outEndName = toLm ? toLm.name : 'Destination';
        }

        // Draw the selected outdoor route with red-orange dashed style (Image 2)
        let routeLine = null;
        if (coords && coords.length >= 2) {
          routeLine = L.polyline(coords, {
            color: '#c53b1c',
            weight: 5,
            opacity: 0.95,
            dashArray: '8, 7',
            lineCap: 'round'
          }).addTo(lMap);
        }

        // Render always-visible endpoint markers + inline name labels (immune to tooltip/z-index bugs)
        const addEndpointPin = (pos, label, bgColor) => {
          if (!pos || !label) return;
          const icon = L.divIcon({
            className: 'custom-endpoint-pin',
            html: `<div style="display:inline-flex; align-items:center; gap:5px; transform:translate(-11px, -11px); white-space:nowrap; pointer-events:none;">
              <span style="width:22px; height:22px; border-radius:50%; background:${bgColor}; border:2.5px solid #ffffff; box-shadow:0 2px 6px rgba(0,0,0,0.55); display:inline-block; flex-shrink:0;"></span>
              <span style="background:${bgColor}; color:#ffffff; border:1.5px solid #ffffff; border-radius:5px; padding:2px 6px; font-size:11px; font-weight:800; line-height:1.2; box-shadow:0 2px 6px rgba(0,0,0,0.5);">${label}</span>
            </div>`,
            iconSize: [0, 0],
            iconAnchor: [0, 0]
          });
          L.marker(pos, { icon, zIndexOffset: 2000, interactive: false }).addTo(lMap);
        };

        addEndpointPin(outStartPos, outStartName, '#10b981');
        addEndpointPin(outEndPos, outEndName, '#c53b1c');

        if (routeLine) {
          setTimeout(() => {
            lMap.invalidateSize();
            lMap.fitBounds(routeLine.getBounds(), { paddingTopLeft: [42, 42], paddingBottomRight: [96, 42], maxZoom: 18 });
          }, 120);
        } else if (outStartPos) {
          lMap.setView(outStartPos, 18);
          setTimeout(() => lMap.invalidateSize(), 120);
        } else {
          setTimeout(() => {
            lMap.invalidateSize();
            lMap.fitBounds(imageBounds, { padding: [8, 8] });
          }, 120);
        }
        this.stackedLeafletMaps.push(lMap);
      }
    };

    const addFloorCard = (floorNum, subtitle, coords, stairLanding, stepsArr) => {
      const plan = this.floorPlans.find(fp => fp.floorLevel === floorNum);
      const card = document.createElement('div');
      card.className = 'stacked-segment-card';

      const header = document.createElement('div');
      header.className = 'stacked-segment-header';
      header.innerHTML = `
        <div class="stacked-segment-title">
          <span class="stacked-segment-badge" style="background:${floorNum === 2 ? '#0284c7' : '#0f766e'};">Floor ${floorNum}</span>
          <span style="color:#e2e8f0; font-weight:600; font-size:0.8rem;">${subtitle}</span>
        </div>
        <div style="display:flex; gap:4px; align-items:center;">
          <button type="button" class="zoom-btn stacked-zoom-in" style="width:28px; height:28px; font-size:0.85rem;">+</button>
          <button type="button" class="zoom-btn stacked-zoom-out" style="width:28px; height:28px; font-size:0.85rem;">−</button>
          <button type="button" class="zoom-btn stacked-zoom-reset" style="width:28px; height:28px; font-size:0.85rem;">⟲</button>
        </div>
      `;
      card.appendChild(header);

      const scroller = document.createElement('div');
      scroller.className = 'stacked-floor-scroller';

      const stage = document.createElement('div');
      stage.className = 'stacked-floor-stage';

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

      const pinsLayer = document.createElement('div');
      pinsLayer.style.cssText = 'position:absolute; inset:0; pointer-events:none; z-index:5;';

      // Show ONLY the selected From / To location labels on the floor where they belong
      const selectedRoomIds = new Set();
      const fromSelId = document.getElementById('route-from-select')?.value;
      const toSelId = document.getElementById('route-to-select')?.value;
      if (fromSelId) selectedRoomIds.add(fromSelId);
      if (toSelId) selectedRoomIds.add(toSelId);

      this.allRooms
        .filter(r => r.floor === floorNum && selectedRoomIds.has(r.id) && r.coordX != null && r.coordY != null)
        .forEach(r => {
          const isStart = r.id === fromSelId;
          const wrap = document.createElement('div');
          wrap.className = 'floor-pin-wrap priority-pin';
          wrap.style.left = `${r.coordX}%`;
          wrap.style.top = `${r.coordY}%`;
          const dotColor = isStart ? '#10b981' : '#c53b1c';
          wrap.innerHTML = `<span class="floor-pin-dot" style="background:${dotColor};"></span><span class="floor-pin-label" style="background:${dotColor}; border-color:#ffffff;">${r.name}</span>`;
          pinsLayer.appendChild(wrap);
        });

      stage.appendChild(pinsLayer);
      scroller.appendChild(stage);
      card.appendChild(scroller);
      container.appendChild(card);

      let pct = 100;
      header.querySelector('.stacked-zoom-in').onclick = () => { pct = Math.min(250, pct + 25); stage.style.width = `${pct}%`; };
      header.querySelector('.stacked-zoom-out').onclick = () => { pct = Math.max(80, pct - 25); stage.style.width = `${pct}%`; };
      header.querySelector('.stacked-zoom-reset').onclick = () => { pct = 100; stage.style.width = '100%'; scroller.scrollTop = 0; scroller.scrollLeft = 0; };
    };

    const getFloorSteps = (floorNum) => (inSeg && inSeg.steps ? inSeg.steps.filter(s => s.floor === floorNum && !s.isTransition) : []);
    const getOutSteps = () => (outSeg && outSeg.steps ? outSeg.steps : []);

    // Build maps strictly in walking order!
    // Outdoor-to-indoor: show ONLY Outdoor + destination floor (omit intermediate Floor 2 for Floor 3 destinations)
    if (mode === 'outdoor-only') {
      addOutdoorCard('Campus Walkway Route', outSeg ? outSeg.pathCoordinates : result.pathCoordinates, getOutSteps());
    } else if (mode === 'outdoor-to-indoor') {
      addOutdoorCard(`To ${entName}`, outSeg ? outSeg.pathCoordinates : result.pathCoordinates, getOutSteps());

      if (inSeg && inSeg.crossFloor) {
        const f2 = inSeg.toFloor || 3;
        const destL = inSeg.selectedStaircase ? inSeg.selectedStaircase.destLanding : null;
        addTransition(`Enter through ${entName}, then follow the corridor to the ${stairName} and go up to Floor ${f2}.`, '🪜');
        addFloorCard(f2, `${stairName} to ${inSeg.toName}`, inSeg.coordinatesByFloor[f2], destL, getFloorSteps(f2));
      } else if (inSeg) {
        const f = inSeg.toFloor || 2;
        addTransition(`Enter through the ${entName}`, '🚪');
        addFloorCard(f, `Lobby to ${inSeg.toName}`, inSeg.coordinatesByFloor[f], null, getFloorSteps(f));
      }
    } else if (mode === 'indoor-to-outdoor') {
      if (inSeg && inSeg.crossFloor) {
        const f1 = inSeg.fromFloor || 3;
        const startL = inSeg.selectedStaircase ? inSeg.selectedStaircase.startLanding : null;
        addFloorCard(f1, `${inSeg.fromName} to ${stairName}`, inSeg.coordinatesByFloor[f1], startL, getFloorSteps(f1));
        addTransition(`Take the ${stairName} down to Floor 2 and exit through ${entName}.`, '🚪');
      } else if (inSeg) {
        const f = inSeg.fromFloor || 2;
        addFloorCard(f, `${inSeg.fromName} to ${entName} Lobby`, inSeg.coordinatesByFloor[f], null, getFloorSteps(f));
        addTransition(`Exit through the ${entName}`, '🚪');
      }
      addOutdoorCard(`From ${entName} to Destination`, outSeg ? outSeg.pathCoordinates : result.pathCoordinates, getOutSteps());
    } else if (mode === 'indoor-only' && inSeg) {
      if (inSeg.crossFloor) {
        const f1 = inSeg.fromFloor || 2;
        const f2 = inSeg.toFloor || 3;
        const startL = inSeg.selectedStaircase ? inSeg.selectedStaircase.startLanding : null;
        const destL = inSeg.selectedStaircase ? inSeg.selectedStaircase.destLanding : null;
        addFloorCard(f1, `${inSeg.fromName} to ${stairName}`, inSeg.coordinatesByFloor[f1], startL, getFloorSteps(f1));
        addTransition(`Take the ${stairName} ${f2 > f1 ? 'up' : 'down'} to Floor ${f2}`, '🪜');
        addFloorCard(f2, `${stairName} to ${inSeg.toName}`, inSeg.coordinatesByFloor[f2], destL, getFloorSteps(f2));
      } else {
        const f = inSeg.fromFloor || 2;
        addFloorCard(f, `${inSeg.fromName} to ${inSeg.toName}`, inSeg.coordinatesByFloor[f], null, getFloorSteps(f));
      }
    }

    container.scrollTop = 0;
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
