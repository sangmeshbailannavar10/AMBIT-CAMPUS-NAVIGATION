// ========================================================
// AMBIT Campus Navigator - Main App Controller & SPA Router
// Orchestrates Map, Routing, Floor Plans, Auth & Admin
// ========================================================

const App = {
  currentRoute: '/',
  campusConfig: null,
  landmarks: [],
  rooms: [],
  pathNodes: [],
  pathEdges: [],
  floorPlans: [],

  // Search & Filter State
  currentFilter: 'all',
  searchQuery: '',

  // Active Route
  activeRouteData: null,
  activeRouteStage: null, // 'outdoor' | 'floor-2' | 'floor-3'
  walkwayPaths: [],
  voiceEnabled: false,

  async init() {
    this.bindGlobalEvents();
    await AuthController.init();

    try {
      await this.loadCampusData();
    } catch (err) {
      console.error('Failed to load campus data:', err);
    }

    // Initialize SPA route based on current URL path
    this.handleRoute(window.location.pathname);
  },

  async loadCampusData() {
    const [cfg, lms, rms, paths, inPaths, plans, wPaths] = await Promise.all([
      API.getCampusConfig(),
      API.getLandmarks(),
      API.getRooms(),
      API.getPaths(),
      API.getIndoorPaths().catch(() => ({ nodes: [], edges: [] })),
      API.getFloorPlans(),
      API.getWalkwayPaths().catch(() => ({ all: [] }))
    ]);

    this.campusConfig = cfg.config;
    this.landmarks = lms || [];
    this.rooms = rms || [];
    this.pathNodes = paths.nodes || [];
    this.pathEdges = paths.edges || [];
    this.indoorNodes = inPaths.nodes || [];
    this.indoorEdges = inPaths.edges || [];
    this.floorPlans = plans || [];
    this.walkwayPaths = wPaths.all || [];

    // Initialize Map and Floor Plans
    await CampusMap.init(cfg, this.landmarks);
    FloorPlanViewer.init(this.floorPlans, this.rooms, this.walkwayPaths);

    this.populateRouteSelectors();
    this.populateIndoorRouteSelectors();
    this.renderDirectory();
    this.updateAdminUIVisibility();
  },

  bindGlobalEvents() {
    // Intercept SPA link clicks
    document.addEventListener('click', (e) => {
      const link = e.target.closest('[data-link]');
      if (link) {
        e.preventDefault();
        const href = link.getAttribute('href');
        this.navigateTo(href);
      }
    });

    // History popstate
    window.addEventListener('popstate', () => {
      this.handleRoute(window.location.pathname);
    });

    // Global toast helper
    window.showAppToast = (msg, type = 'info') => this.showToast(msg, type);
    window.navigateTo = (path) => this.navigateTo(path);

    // Global helper to set route destination from landmark or room card
    window.setRouteDestination = (destId) => {
      this.openDirectionsTo(destId);
    };

    // When clicking anywhere on map (used by Admin Pin Picker)
    window.onMapLocationClick = (coords) => {
      if (AdminController && AdminController.pinPickTarget) {
        AdminController.handleMapCoordinateSelected(coords.lat, coords.lng);
      }
    };

    // Global landmark selection callback
    window.onSelectCampusPlace = (lm) => {
      this.selectLandmark(lm);
    };

    // Geolocation Global Callbacks (Live Location, Accuracy & Error Handling)
    window.onLiveLocationUpdated = (userLoc) => {
      this.renderLiveLocationStatus(userLoc);

      // Auto-detect entrance arrival when outdoor accuracy is sufficient (<= 25m)
      if (this.activeRouteData && this.activeRouteData.mode === 'outdoor-to-indoor' && this.activeRouteStage === 'outdoor') {
        const ent = this.activeRouteData.chosenEntrance;
        if (ent && ent.lat && ent.lng && userLoc.accuracy <= 25) {
          const distToEntrance = CampusRouter.distance(userLoc.lat, userLoc.lng, ent.lat, ent.lng);
          if (distToEntrance <= 22) {
            this.confirmEntranceArrival(true);
            return;
          }
        }
      }

      const fromSel = document.getElementById('route-from-select');
      if (fromSel && fromSel.value === 'my-location' && this.activeRouteStage === 'outdoor') {
        const toId = document.getElementById('route-to-select')?.value;
        if (toId) {
          try {
            this.calculateAndRenderRoute(true);
          } catch (e) {}
        }
      }
    };

    window.onLiveLocationError = (errInfo) => {
      this.renderLiveLocationError(errInfo);
    };

    window.onLiveLocationStopped = () => {
      const statusCard = document.getElementById('directions-gps-status');
      if (statusCard) statusCard.style.display = 'none';
    };

    // Search bar input
    const searchInput = document.getElementById('campus-search-input');
    const clearBtn = document.getElementById('search-clear-btn');

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        this.searchQuery = e.target.value.trim().toLowerCase();
        if (clearBtn) {
          clearBtn.classList.toggle('visible', this.searchQuery.length > 0);
        }
        this.renderDirectory();
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (searchInput) searchInput.value = '';
        this.searchQuery = '';
        clearBtn.classList.remove('visible');
        this.renderDirectory();
      });
    }

    // Filter Chips
    document.querySelectorAll('.chip-btn').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.chip-btn').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        this.currentFilter = chip.dataset.filter;
        this.renderDirectory();
      });
    });

    // Sidebar View Mode Tabs (Directory, Directions, Floor Plan)
    document.querySelectorAll('.sidebar-tab-btn').forEach(tab => {
      tab.addEventListener('click', () => {
        this.switchSidebarTab(tab.dataset.tab);
      });
    });

    // Route Action: Get Directions
    const btnGetDirections = document.getElementById('btn-calculate-route');
    if (btnGetDirections) {
      btnGetDirections.addEventListener('click', () => {
        this.calculateAndRenderRoute();
      });
    }

    // Swap Route Points
    const btnSwap = document.getElementById('btn-swap-route');
    if (btnSwap) {
      btnSwap.addEventListener('click', () => {
        const fromSel = document.getElementById('route-from-select');
        const toSel = document.getElementById('route-to-select');
        if (fromSel && toSel) {
          const temp = fromSel.value;
          fromSel.value = toSel.value;
          toSel.value = temp;
          this.calculateAndRenderRoute();
        }
      });
    }

    // Dedicated Use My Location button in Directions panel
    const btnUseLoc = document.getElementById('btn-use-my-location');
    if (btnUseLoc) {
      btnUseLoc.addEventListener('click', () => {
        const fromSel = document.getElementById('route-from-select');
        if (fromSel) fromSel.value = 'my-location';
        CampusMap.startLiveLocation();
      });
    }

    // Manual start button in Directions panel
    const btnManualStart = document.getElementById('btn-choose-manual-start');
    if (btnManualStart) {
      btnManualStart.addEventListener('click', () => {
        this.selectManualStart();
      });
    }

    // Listen to changes on From select
    const routeFromSel = document.getElementById('route-from-select');
    if (routeFromSel) {
      routeFromSel.addEventListener('change', (e) => {
        if (e.target.value === 'my-location') {
          CampusMap.startLiveLocation();
        } else {
          CampusMap.stopLiveLocation(true);
          const statusCard = document.getElementById('directions-gps-status');
          if (statusCard) {
            const selectedText = e.target.options[e.target.selectedIndex]?.text || 'Manual Location';
            statusCard.style.display = 'block';
            statusCard.className = 'gps-status-card';
            statusCard.style.background = 'rgba(255,255,255,0.06)';
            statusCard.style.border = '1px solid var(--border-color)';
            statusCard.style.color = 'var(--text-muted)';
            statusCard.innerHTML = `<span>🏛️ <strong>Start Location:</strong> ${selectedText}</span>`;
          }
        }
      });
    }

    // Recenter & Stop Location Buttons
    const btnRecenter = document.getElementById('btn-recenter-map');
    if (btnRecenter) {
      btnRecenter.addEventListener('click', () => {
        CampusMap.recenterLocation();
      });
    }

    const btnTrack = document.getElementById('btn-track-location');
    if (btnTrack) {
      btnTrack.addEventListener('click', () => {
        if (CampusMap.isTracking) {
          CampusMap.stopLiveLocation();
        } else {
          CampusMap.startLiveLocation();
        }
      });
    }

    // Stop Navigation Banner Button
    const btnStopNav = document.getElementById('btn-stop-nav');
    if (btnStopNav) {
      btnStopNav.addEventListener('click', () => {
        this.stopActiveNavigation();
      });
    }

    // Mobile Drawer Expand/Collapse Handle
    const drawerHandle = document.getElementById('mobile-drawer-handle');
    const sidebar = document.getElementById('campus-sidebar');
    if (drawerHandle && sidebar) {
      drawerHandle.addEventListener('click', () => {
        sidebar.classList.toggle('expanded');
      });
    }

    // Mobile Bottom Navigation Bar (Map, Directions, Floors, Profile)
    document.querySelectorAll('.mobile-nav-item').forEach(item => {
      item.addEventListener('click', () => {
        document.querySelectorAll('.mobile-nav-item').forEach(i => i.classList.remove('active'));
        item.classList.add('active');

        const navAction = item.dataset.nav;
        if (navAction === 'map') {
          this.navigateTo('/campus');
          this.switchSidebarTab('directory');
          sidebar?.classList.remove('expanded');
        } else if (navAction === 'directions') {
          this.navigateTo('/campus');
          this.switchSidebarTab('directions');
          sidebar?.classList.add('expanded');
        } else if (navAction === 'floors') {
          this.navigateTo('/campus');
          this.switchSidebarTab('floorplan');
          sidebar?.classList.add('expanded');
        } else if (navAction === 'profile') {
          if (AuthController.currentUser) {
            if (AuthController.currentUser.role === 'admin') {
              this.navigateTo('/admin');
            } else {
              this.navigateTo('/login');
            }
          } else {
            this.navigateTo('/login');
          }
        }
      });
    });
  },

  // ------------------- SPA ROUTER -------------------
  navigateTo(path) {
    window.history.pushState({}, '', path);
    this.handleRoute(path);
  },

  handleRoute(path) {
    this.currentRoute = path;

    // Hide all views
    document.querySelectorAll('.page-view').forEach(v => v.classList.remove('active'));
    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));

    // Route matching
    if (path === '/' || path === '') {
      document.getElementById('view-home')?.classList.add('active');
      document.getElementById('nav-home-link')?.classList.add('active');
    } else if (path.startsWith('/campus')) {
      document.getElementById('view-campus')?.classList.add('active');
      document.getElementById('nav-campus-link')?.classList.add('active');
      // Trigger map resize
      setTimeout(() => {
        if (CampusMap.leafletMap) CampusMap.leafletMap.invalidateSize();
      }, 200);
    } else if (path.startsWith('/login')) {
      document.getElementById('view-login')?.classList.add('active');
      document.getElementById('nav-login-link')?.classList.add('active');
    } else if (path.startsWith('/logout')) {
      document.getElementById('view-logout')?.classList.add('active');
      document.getElementById('nav-logout-link')?.classList.add('active');
      if (typeof AuthController !== 'undefined' && AuthController.renderLogoutPage) {
        AuthController.renderLogoutPage();
      }
    } else if (path.startsWith('/admin')) {
      // Role protection check
      if (!AuthController.currentUser || AuthController.currentUser.role !== 'admin') {
        this.showToast('Administrator privileges required. Please sign in as Admin.', 'warning');
        this.navigateTo('/login');
        return;
      }
      document.getElementById('view-admin')?.classList.add('active');
      document.getElementById('nav-admin-link')?.classList.add('active');
      AdminController.init();
    } else {
      // Default fallback to home
      document.getElementById('view-home')?.classList.add('active');
    }

    // Scroll to top
    window.scrollTo(0, 0);
  },

  // ------------------- ROUTE SELECTORS & CALCULATION -------------------
  populateRouteSelectors() {
    const fromSel = document.getElementById('route-from-select');
    const toSel = document.getElementById('route-to-select');
    if (!fromSel || !toSel) return;

    const gates = this.landmarks.filter(l => l.category === 'gate');
    const others = this.landmarks.filter(l => l.category !== 'gate');
    const floor2Rooms = (this.rooms || []).filter(r => r.floor === 2);
    const floor3Rooms = (this.rooms || []).filter(r => r.floor === 3);

    fromSel.innerHTML = `<option value="my-location">📍 My Location (Live GPS)</option>`;
    if (gates.length > 0) {
      fromSel.innerHTML += `<optgroup label="Campus Gates">${gates.map(g => `<option value="${g.id}">${g.name}</option>`).join('')}</optgroup>`;
    }
    if (others.length > 0) {
      fromSel.innerHTML += `<optgroup label="Facilities & Entrances">${others.map(o => `<option value="${o.id}">${o.name}</option>`).join('')}</optgroup>`;
    }
    if (floor2Rooms.length > 0) {
      fromSel.innerHTML += `<optgroup label="Floor 2 Rooms">${floor2Rooms.map(r => `<option value="${r.id}">${r.name}</option>`).join('')}</optgroup>`;
    }
    if (floor3Rooms.length > 0) {
      fromSel.innerHTML += `<optgroup label="Floor 3 Rooms">${floor3Rooms.map(r => `<option value="${r.id}">${r.name}</option>`).join('')}</optgroup>`;
    }

    // Destination options
    toSel.innerHTML = `<option value="">-- Choose Destination --</option>`;
    if (gates.length > 0) {
      toSel.innerHTML += `<optgroup label="Campus Gates">${gates.map(g => `<option value="${g.id}">${g.name}</option>`).join('')}</optgroup>`;
    }
    if (others.length > 0) {
      toSel.innerHTML += `<optgroup label="Facilities & Entrances">${others.map(o => `<option value="${o.id}">${o.name}</option>`).join('')}</optgroup>`;
    }
    if (floor2Rooms.length > 0) {
      toSel.innerHTML += `<optgroup label="Floor 2 Rooms">${floor2Rooms.map(r => `<option value="${r.id}">${r.name}</option>`).join('')}</optgroup>`;
    }
    if (floor3Rooms.length > 0) {
      toSel.innerHTML += `<optgroup label="Floor 3 Rooms">${floor3Rooms.map(r => `<option value="${r.id}">${r.name}</option>`).join('')}</optgroup>`;
    }
  },

  openDirectionsTo(targetId) {
    this.navigateTo('/campus');
    this.switchSidebarTab('directions');

    const toSel = document.getElementById('route-to-select');
    if (toSel) {
      toSel.value = targetId;
    }

    // Expand mobile bottom sheet if on mobile
    const sidebar = document.getElementById('campus-sidebar');
    if (sidebar) sidebar.classList.add('expanded');

    this.calculateAndRenderRoute();
  },

  calculateAndRenderRoute(silent = false) {
    this.stopVoiceDirections();
    const fromId = document.getElementById('route-from-select')?.value;
    const toId = document.getElementById('route-to-select')?.value;

    if (!toId) {
      if (!silent) {
        this.showToast('Please choose a destination location.', 'warning');
      }
      return;
    }

    if (fromId === 'my-location' && (!CampusMap.userLocation || !CampusMap.userLocation.lat)) {
      CampusMap.startLiveLocation();
      return;
    }

    try {
      const result = CampusRouter.findCompleteShortestRoute({
        fromId,
        toId,
        userLocation: CampusMap.userLocation,
        nodes: this.pathNodes,
        edges: this.pathEdges,
        indoorNodes: this.indoorNodes,
        indoorEdges: this.indoorEdges,
        landmarks: this.landmarks,
        rooms: this.rooms
      });

      this.activeRouteData = result;

      if (result.mode === 'outdoor-only') {
        this.activeRouteStage = 'outdoor';
        this.showCanvasLayer('outdoor');
        CampusMap.drawRoute(result.pathCoordinates);
      } else if (result.mode === 'indoor-only' || result.mode === 'indoor-to-outdoor') {
        const startFloor = result.indoorSegment.fromFloor || 2;
        this.activeRouteStage = startFloor === 2 ? 'floor-2' : 'floor-3';
        this.showCanvasLayer('floorplan');
        FloorPlanViewer.activeRoute = result.indoorSegment;
        if (result.indoorSegment.crossFloor) {
          FloorPlanViewer.renderStackedCrossFloor(result.indoorSegment);
        } else {
          FloorPlanViewer.hideStackedCrossFloor();
          FloorPlanViewer.loadFloor(startFloor);
          const coords = result.indoorSegment.coordinatesByFloor[startFloor];
          if (coords && coords.length >= 2) {
            setTimeout(() => FloorPlanViewer.drawIndoorRoute(coords), 150);
          }
        }
      } else if (result.mode === 'outdoor-to-indoor') {
        // Show outdoor segment first!
        this.activeRouteStage = 'outdoor';
        this.showCanvasLayer('outdoor');
        CampusMap.drawRoute(result.pathCoordinates);

        // If live GPS already puts user at the chosen entrance with good accuracy, auto-switch!
        if (CampusMap.userLocation && CampusMap.userLocation.accuracy <= 25 && result.chosenEntrance) {
          const d = CampusRouter.distance(CampusMap.userLocation.lat, CampusMap.userLocation.lng, result.chosenEntrance.lat, result.chosenEntrance.lng);
          if (d <= 22) {
            this.confirmEntranceArrival(true);
          }
        }
      }

      this.renderRouteResult(result);
      this.showActiveNavBanner(result);
    } catch (err) {
      if (err.code === 'OUTSIDE_WALKWAY_RANGE') {
        if (!silent) this.showToast(err.message, 'warning');
      } else {
        this.renderUnmappedRouteFallback(toId);
      }
    }
  },

  showCanvasLayer(mode) {
    const fpCanvas = document.getElementById('floorplan-viewer-wrapper');
    const outdoorCanvas = document.getElementById('outdoor-map');
    const floatingControls = document.querySelector('.map-floating-controls');
    const noticeBanner = document.getElementById('map-notice-banner');

    if (mode === 'floorplan') {
      if (fpCanvas) fpCanvas.style.display = 'flex';
      if (outdoorCanvas) outdoorCanvas.style.display = 'none';
      if (floatingControls) floatingControls.style.display = 'none';
      if (noticeBanner) noticeBanner.style.display = 'none';
      setTimeout(() => FloorPlanViewer.fitToViewport(), 40);
    } else {
      if (fpCanvas) fpCanvas.style.display = 'none';
      if (outdoorCanvas) outdoorCanvas.style.display = 'block';
      if (floatingControls) floatingControls.style.display = 'flex';
      if (noticeBanner) noticeBanner.style.display = 'flex';
      setTimeout(() => {
        if (CampusMap.leafletMap) CampusMap.leafletMap.invalidateSize();
      }, 100);
    }
  },

  confirmEntranceArrival(autoDetected = false) {
    if (!this.activeRouteData || this.activeRouteData.mode !== 'outdoor-to-indoor') return;
    const inSeg = this.activeRouteData.indoorSegment;
    this.activeRouteStage = 'floor-2';

    this.showCanvasLayer('floorplan');
    FloorPlanViewer.activeRoute = inSeg;
    if (inSeg && inSeg.crossFloor) {
      FloorPlanViewer.renderStackedCrossFloor(inSeg);
    } else {
      FloorPlanViewer.hideStackedCrossFloor();
      FloorPlanViewer.loadFloor(2);
      const coords = inSeg && inSeg.coordinatesByFloor ? inSeg.coordinatesByFloor[2] : null;
      if (coords && coords.length >= 2) {
        setTimeout(() => FloorPlanViewer.drawIndoorRoute(coords), 200);
      }
    }

    this.renderRouteResult(this.activeRouteData);
    this.showActiveNavBanner(this.activeRouteData);

    const entName = this.activeRouteData.chosenEntrance ? this.activeRouteData.chosenEntrance.name : 'Entrance';
    const isFloor3Dest = Boolean(inSeg && (inSeg.crossFloor || inSeg.toFloor === 3));
    const transitionNote = isFloor3Dest ? ' Follow the path to the stairs, then confirm arrival on Floor 3.' : '';
    this.showToast(
      autoDetected
        ? `GPS detected arrival at ${entName}. Switched to Floor 2.${transitionNote}`
        : `Confirmed arrival at ${entName}. Showing Floor 2 route.${transitionNote}`,
      'success'
    );
  },

  confirmExitToOutdoor() {
    if (!this.activeRouteData || this.activeRouteData.mode !== 'indoor-to-outdoor') return;
    this.activeRouteStage = 'outdoor';
    this.showCanvasLayer('outdoor');
    if (this.activeRouteData.outdoorSegment && this.activeRouteData.outdoorSegment.pathCoordinates) {
      CampusMap.drawRoute(this.activeRouteData.outdoorSegment.pathCoordinates);
    }
    this.renderRouteResult(this.activeRouteData);
    this.showActiveNavBanner(this.activeRouteData);
    const entName = this.activeRouteData.chosenEntrance ? this.activeRouteData.chosenEntrance.name : 'Entrance';
    this.showToast(`Exited via ${entName}. Showing outdoor route.`, 'success');
  },

  confirmFloor3Arrival() {
    if (!this.activeRouteData || !this.activeRouteData.indoorSegment) return;
    this.activeRouteStage = 'floor-3';

    const inSeg = this.activeRouteData.indoorSegment;
    this.showCanvasLayer('floorplan');
    FloorPlanViewer.activeRoute = inSeg;
    FloorPlanViewer.loadFloor(3);

    const coords = inSeg.coordinatesByFloor ? inSeg.coordinatesByFloor[3] : null;
    if (coords && coords.length >= 2) {
      setTimeout(() => FloorPlanViewer.drawIndoorRoute(coords), 200);
    }

    this.renderRouteResult(this.activeRouteData);
    this.showActiveNavBanner(this.activeRouteData);
    this.showToast('Arrived on Floor 3! Highlighting route to your destination.', 'success');
  },

  selectManualStart() {
    const fromSel = document.getElementById('route-from-select');
    if (fromSel) {
      const firstGate = this.landmarks.find(l => l.category === 'gate') || this.landmarks[0];
      if (firstGate) {
        fromSel.value = firstGate.id;
      }
      fromSel.focus();
    }
    CampusMap.stopLiveLocation(true);
    const statusCard = document.getElementById('directions-gps-status');
    if (statusCard) {
      statusCard.style.display = 'block';
      statusCard.className = 'gps-status-card';
      statusCard.style.background = 'rgba(255,255,255,0.06)';
      statusCard.style.border = '1px solid var(--border-color)';
      statusCard.style.color = 'var(--text-muted)';
      statusCard.innerHTML = `<span>🏛️ <strong>Manual Start:</strong> Choose any campus gate or landmark below.</span>`;
    }
    this.showToast('Select your starting location manually from the dropdown.', 'info');
  },

  renderLiveLocationStatus(userLoc) {
    const statusCard = document.getElementById('directions-gps-status');
    if (!statusCard) return;

    statusCard.style.display = 'block';
    const acc = Math.round(userLoc.accuracy);

    if (userLoc.accuracyLevel === 'low' || acc > 60) {
      statusCard.className = 'gps-status-card gps-warning';
      statusCard.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-weight:700; color:#eab308;">⚠️ Weak GPS Accuracy (±${acc}m)</span>
          <button onclick="App.selectManualStart()" style="border:none; background:none; color:#38bdf8; cursor:pointer; font-size:11px; text-decoration:underline;">Choose Manually</button>
        </div>
        <div style="font-size:11px; color:#cbd5e1; margin-top:2px;">
          GPS signal is approximate. Walking directions will snap to the nearest path, or you can pick a gate manually.
        </div>
      `;
    } else {
      const precisionLabel = acc <= 20 ? 'High Precision' : 'Good Accuracy';
      statusCard.className = 'gps-status-card gps-active';
      statusCard.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="font-weight:700; color:#38bdf8;">🟢 Live Location Active</span>
          <span style="font-size:11px; color:#86efac; font-weight:700;">±${acc}m (${precisionLabel})</span>
        </div>
        <div style="font-size:11px; color:#94a3b8; margin-top:2px;">
          Position updating live. Walking route will calculate directly from your current GPS position.
        </div>
      `;
    }
  },

  renderLiveLocationError(errInfo) {
    const statusCard = document.getElementById('directions-gps-status');
    if (!statusCard) return;

    statusCard.style.display = 'block';
    statusCard.className = 'gps-status-card gps-error';

    if (errInfo.code === 1) { // PERMISSION_DENIED
      statusCard.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong style="color:#ef4444;">🔴 Location Access Denied</strong>
          <button onclick="App.selectManualStart()" style="border:none; background:none; color:#38bdf8; cursor:pointer; font-size:11px; text-decoration:underline;">Choose Manually</button>
        </div>
        <div style="font-size:11px; color:#fca5a5; margin-top:2px;">
          Please allow location permissions in your browser address bar, or choose your starting gate manually below.
        </div>
      `;
    } else if (errInfo.code === 2) { // POSITION_UNAVAILABLE
      statusCard.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong style="color:#ef4444;">⚠️ GPS Position Unavailable</strong>
          <button onclick="App.selectManualStart()" style="border:none; background:none; color:#38bdf8; cursor:pointer; font-size:11px; text-decoration:underline;">Choose Manually</button>
        </div>
        <div style="font-size:11px; color:#fca5a5; margin-top:2px;">
          Could not detect GPS fix. Please select a campus gate or building entrance manually below.
        </div>
      `;
    } else if (errInfo.code === 3) { // TIMEOUT
      statusCard.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong style="color:#ef4444;">⏱️ Location Request Timed Out</strong>
          <button onclick="CampusMap.startLiveLocation()" style="border:none; background:none; color:#38bdf8; cursor:pointer; font-size:11px; text-decoration:underline;">Retry</button>
        </div>
        <div style="font-size:11px; color:#fca5a5; margin-top:2px;">
          GPS request timed out. You can retry or choose a starting location manually below.
        </div>
      `;
    } else {
      statusCard.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <strong style="color:#ef4444;">⚠️ Location Error</strong>
          <button onclick="App.selectManualStart()" style="border:none; background:none; color:#38bdf8; cursor:pointer; font-size:11px; text-decoration:underline;">Choose Manually</button>
        </div>
        <div style="font-size:11px; color:#fca5a5; margin-top:2px;">
          ${errInfo.message || 'Please choose your starting point manually.'}
        </div>
      `;
    }

    // Automatically switch from-select to a manual gate if it was on my-location
    const fromSel = document.getElementById('route-from-select');
    if (fromSel && fromSel.value === 'my-location') {
      const firstGate = this.landmarks.find(l => l.category === 'gate') || this.landmarks[0];
      if (firstGate) fromSel.value = firstGate.id;
    }
  },

  renderRouteResult(res) {
    const box = document.getElementById('route-summary-box');
    if (!box) return;

    box.classList.add('visible');
    const distLabel = res.mode === 'outdoor-to-indoor' || res.mode === 'indoor-only'
      ? `~${res.totalDistanceMeters} m (est.)`
      : `${res.totalDistanceMeters} m`;

    const distEl = document.getElementById('route-dist-val');
    const timeEl = document.getElementById('route-time-val');
    const countEl = document.getElementById('route-steps-count');
    if (distEl) distEl.textContent = distLabel;
    if (timeEl) timeEl.textContent = `~${res.estimatedTimeMinutes} min${res.estimatedTimeMinutes > 1 ? 's' : ''}`;
    if (countEl) countEl.textContent = `${res.steps.length} steps`;

    const stepsList = document.getElementById('route-steps-list');
    if (stepsList) {
      stepsList.innerHTML = '';

      // Show route optimization summary if multiple entrances were compared
      if (res.comparedEntrances && res.comparedEntrances.length > 1) {
        const compNote = document.createElement('li');
        compNote.style.cssText = 'background:rgba(56, 189, 248, 0.12); border:1px solid #0284c7; border-radius:8px; padding:8px 10px; margin-bottom:10px; font-size:11px; color:#e0f2fe; list-style:none;';
        compNote.innerHTML = `
          <div style="font-weight:800; color:#38bdf8; margin-bottom:2px;">⚡ Shortest Complete Route Selected: ${res.chosenEntrance.name}</div>
          <div>${res.comparedEntrances.map(c => `${c.name}: ${c.outdoorMeters}m out + ~${c.indoorMeters}m in = <strong>${c.totalMeters}m</strong>`).join(' • ')}</div>
        `;
        stepsList.appendChild(compNote);
      }

      // Show staircase comparison summary if cross-floor staircases were compared
      if (res.comparedStaircases && res.comparedStaircases.length > 0 && res.selectedStaircase) {
        const stairNote = document.createElement('li');
        stairNote.style.cssText = 'background:rgba(20, 184, 166, 0.12); border:1px solid #14b8a6; border-radius:8px; padding:8px 10px; margin-bottom:10px; font-size:11px; color:#ccfbf1; list-style:none;';
        stairNote.innerHTML = `
          <div style="font-weight:800; color:#2dd4bf; margin-bottom:2px;">🪜 Shortest Staircase Selected: ${res.selectedStaircase.name} (~${res.selectedStaircase.totalMeters}m)</div>
          <div>${res.comparedStaircases.map(s => `${s.name}: ~<strong>${s.totalMeters}m</strong>`).join(' • ')}</div>
        `;
        stepsList.appendChild(stairNote);
      }

      res.steps.forEach((step, idx) => {
        const isCurrentStage = (
          (this.activeRouteStage === 'outdoor' && (!step.layer || step.layer === 'outdoor')) ||
          (this.activeRouteStage === 'floor-2' && step.layer === 'floor-2') ||
          (this.activeRouteStage === 'floor-3' && step.layer === 'floor-3')
        );
        const li = document.createElement('li');
        li.className = 'step-item';
        if (isCurrentStage) {
          li.style.background = 'rgba(20, 184, 166, 0.15)';
          li.style.borderRadius = '6px';
          li.style.padding = '6px';
        }
        const distText = step.distance > 0
          ? `<div class="step-distance">${step.layer && step.layer !== 'outdoor' ? '~' : ''}${step.distance} m ${step.layer && step.layer !== 'outdoor' ? '(approx.)' : ''}</div>`
          : '';
        li.innerHTML = `
          <div class="step-number">${idx + 1}</div>
          <div class="step-text">
            <div>${step.instruction}</div>
            ${distText}
          </div>
        `;
        stepsList.appendChild(li);
      });
    }

    // Indoor Guidance & Stage Confirmation Actions
    const indoorBox = document.getElementById('route-indoor-guidance');
    if (indoorBox) {
      if (res.mode === 'outdoor-to-indoor' || res.mode === 'indoor-to-outdoor' || res.indoorGuidance) {
        indoorBox.style.display = 'block';
        const g = res.indoorGuidance;
        let stageActionBtn = '';

        if (res.mode === 'outdoor-to-indoor' && this.activeRouteStage === 'outdoor') {
          stageActionBtn = `
            <button class="btn btn-teal btn-sm btn-block" onclick="App.confirmEntranceArrival(false)" style="box-shadow:0 2px 6px rgba(20, 184, 166, 0.4); font-weight:800; margin-bottom:6px;">
              🚶 I'm at the Entrance (${g.entranceName}) ➔ Switch to Floor 2
            </button>
          `;
        } else if (res.mode === 'indoor-to-outdoor' && this.activeRouteStage !== 'outdoor') {
          stageActionBtn = `
            <button class="btn btn-teal btn-sm btn-block" onclick="App.confirmExitToOutdoor()" style="box-shadow:0 2px 6px rgba(20, 184, 166, 0.4); font-weight:800; margin-bottom:6px;">
              🚪 I'm Outside (${g.entranceName}) ➔ Show Outdoor Route
            </button>
          `;
        } else if ((this.activeRouteStage === 'floor-2') && (g.crossFloor || g.floor === 3)) {
          stageActionBtn = `
            <button class="btn btn-primary btn-sm btn-block" onclick="App.confirmFloor3Arrival()" style="box-shadow:0 2px 6px rgba(197, 59, 28, 0.4); font-weight:800; margin-bottom:6px;">
              🪜 I've Reached Floor 3 ➔ Show Floor 3 Route
            </button>
          `;
        }

        indoorBox.innerHTML = `
          <div class="indoor-transition-box" style="background:#f0fdfa; border:2px solid #14b8a6; border-radius:12px; padding:12px; margin-top:12px;">
            <div class="indoor-transition-header" style="display:flex; align-items:center; gap:8px; font-weight:800; color:#0f766e; font-size:0.95rem; margin-bottom:6px;">
              <span>🏛️ Indoor Stage: ${g.floorName}</span>
            </div>
            <div style="font-size:0.82rem; color:#134e4a; font-weight:700; margin-bottom:6px;">
              Target: ${g.roomNumber ? g.roomNumber + ' - ' : ''}${g.roomName}
            </div>
            <div style="font-size:0.8rem; color:#0f766e; margin-bottom:8px;">
              <strong>Entry Point:</strong> Starts on Floor 2 via <strong>${g.entranceName}</strong>${g.crossFloor ? ' → Stairs to Floor 3' : ''}
            </div>
            ${stageActionBtn}
            <button class="btn btn-navy btn-sm btn-block" onclick="App.transitionToFloorPlan(${g.floor}, '${g.room.id}', '${res.chosenEntrance ? res.chosenEntrance.id : ''}')">
              🗺️ View ${g.floorName} Blueprint
            </button>
          </div>
        `;
      } else {
        indoorBox.style.display = 'none';
        indoorBox.innerHTML = '';
      }
    }
  },

  renderUnmappedRouteFallback(toId) {
    const box = document.getElementById('route-summary-box');
    if (!box) return;

    const destLm = this.landmarks.find(l => l.id === toId);
    const destRoom = this.rooms.find(r => r.id === toId);
    const destName = destLm ? destLm.name : (destRoom ? `${destRoom.roomNumber ? destRoom.roomNumber + ' - ' : ''}${destRoom.name}` : 'Destination');

    box.classList.add('visible');
    const distEl = document.getElementById('route-dist-val');
    const timeEl = document.getElementById('route-time-val');
    const countEl = document.getElementById('route-steps-count');
    if (distEl) distEl.textContent = '-- m';
    if (timeEl) timeEl.textContent = '-- mins';
    if (countEl) countEl.textContent = '--';

    const indoorBox = document.getElementById('route-indoor-guidance');
    if (indoorBox) {
      indoorBox.style.display = 'none';
      indoorBox.innerHTML = '';
    }

    const stepsList = document.getElementById('route-steps-list');
    if (stepsList) {
      stepsList.innerHTML = `
        <li style="padding:10px 0; list-style:none;">
          <div style="background:rgba(239, 68, 68, 0.2); border:1px solid #ef4444; border-radius:8px; padding:12px; margin-bottom:12px; text-align:center;">
            <div style="font-size:22px; margin-bottom:4px;">⚠️</div>
            <h4 style="color:#ffffff; margin:0 0 4px 0; font-size:1.05rem;">No walking route available.</h4>
            <p style="font-size:12px; color:#cbd5e1; margin:0;">
              This location is currently disconnected from the mapped walkway network. Flagged for review in the Admin Portal.
            </p>
          </div>

          ${destLm || destRoom ? `
            <div style="background:rgba(255,255,255,0.08); border-radius:8px; padding:12px; font-size:0.85rem; color:#e2e8f0; line-height:1.5; margin-bottom:12px;">
              <div style="font-weight:700; color:#38bdf8; margin-bottom:4px; font-size:0.95rem;">${destName}</div>
              ${destLm ? `
                <div><strong>Category:</strong> ${destLm.categoryLabel || destLm.category}</div>
                ${destLm.description ? `<div><strong>Details:</strong> ${destLm.description}</div>` : ''}
              ` : ''}
              ${destRoom ? `
                <div><strong>Building:</strong> ${destRoom.buildingName || 'AMBIT Main Academic Block'}</div>
                <div><strong>Floor Level:</strong> Floor ${destRoom.floor}</div>
                ${destRoom.department ? `<div><strong>Department:</strong> ${destRoom.department}</div>` : ''}
                ${destRoom.stairsInfo ? `<div><strong>Stairs:</strong> ${destRoom.stairsInfo}</div>` : ''}
                ${destRoom.liftInfo ? `<div><strong>Lift:</strong> ${destRoom.liftInfo}</div>` : ''}
              ` : ''}
            </div>
          ` : ''}
        </li>
      `;
    }

    document.getElementById('active-nav-banner')?.classList.remove('visible');
    CampusMap.clearRoute();
  },

  showActiveNavBanner(res) {
    const banner = document.getElementById('active-nav-banner');
    const stageBtn = document.getElementById('btn-confirm-stage');
    if (!banner) return;

    let nextStep = res.steps[0];
    if (this.activeRouteStage === 'floor-2') {
      nextStep = res.steps.find(s => s.layer === 'floor-2') || nextStep;
    } else if (this.activeRouteStage === 'floor-3') {
      nextStep = res.steps.find(s => s.layer === 'floor-3') || nextStep;
    }

    if (nextStep) {
      document.getElementById('nav-banner-instruction').textContent = nextStep.instruction;
      document.getElementById('nav-banner-dist').textContent = `~${res.totalDistanceMeters} M TOTAL • ~${res.estimatedTimeMinutes} MIN`;
      banner.classList.add('visible');
    }

    if (stageBtn) {
      if (res.mode === 'outdoor-to-indoor' && this.activeRouteStage === 'outdoor') {
        stageBtn.style.display = 'inline-flex';
        stageBtn.textContent = "🚶 I'm at the entrance";
        stageBtn.onclick = () => this.confirmEntranceArrival(false);
      } else if (res.mode === 'indoor-to-outdoor' && this.activeRouteStage !== 'outdoor') {
        stageBtn.style.display = 'inline-flex';
        stageBtn.textContent = "🚪 I'm at the entrance (Exit)";
        stageBtn.onclick = () => this.confirmExitToOutdoor();
      } else if (this.activeRouteStage === 'floor-2' && res.indoorGuidance && (res.indoorGuidance.crossFloor || res.indoorGuidance.floor === 3)) {
        stageBtn.style.display = 'inline-flex';
        stageBtn.textContent = "🪜 I've Reached Floor 3";
        stageBtn.onclick = () => this.confirmFloor3Arrival();
      } else {
        stageBtn.style.display = 'none';
      }
    }
  },

  stopActiveNavigation() {
    this.stopVoiceDirections();
    CampusMap.clearRoute();
    FloorPlanViewer.activeRoute = null;
    FloorPlanViewer.clearIndoorRoute();
    document.getElementById('active-nav-banner')?.classList.remove('visible');
    document.getElementById('route-summary-box')?.classList.remove('visible');
    this.activeRouteData = null;
    this.activeRouteStage = null;
    this.showToast('Route cleared.', 'info');
  },

  toggleVoiceDirections(enabled) {
    this.voiceEnabled = Boolean(enabled);
    const playBtn = document.getElementById('btn-voice-play');
    if (playBtn) playBtn.disabled = !this.voiceEnabled;
    if (!this.voiceEnabled) {
      this.stopVoiceDirections();
    }
  },

  playVoiceDirections() {
    if (!this.voiceEnabled) {
      this.showToast('Enable Voice Directions first to play audio.', 'info');
      return;
    }
    if (!this.activeRouteData || !this.activeRouteData.steps || this.activeRouteData.steps.length === 0) {
      return;
    }
    if (!('speechSynthesis' in window)) {
      this.showToast('Voice synthesis is not supported in this browser.', 'warning');
      return;
    }

    this.stopVoiceDirections();
    const text = this.activeRouteData.steps
      .map((s, idx) => `Step ${idx + 1}: ${s.instruction}.`)
      .join(' ');
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-US';
    utterance.rate = 0.98;
    window.speechSynthesis.speak(utterance);
  },

  stopVoiceDirections() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  },

  // ------------------- ENTRANCE & INDOOR FLOOR ROUTING (REQUIREMENT 3) -------------------
  openFloorFromEntrance(entranceId, floorNumber) {
    const entrance = this.landmarks.find(l => l.id === entranceId);
    const entranceName = entrance ? entrance.name : 'Building Entrance';
    const isBack = (entranceName.toLowerCase().includes('back') || entranceName.toLowerCase().includes('entrance 2'));

    this.switchSidebarTab('floorplan');
    FloorPlanViewer.loadFloor(floorNumber);

    // Exact entrance-to-lobby mapping:
    // Front Entrance -> Floor 2 -> lobby beside Boys CR
    // Back Entrance  -> Floor 2 -> lobby beside Chemistry Lab
    // Front Entrance -> Floor 3 -> lobby beside Research Center
    // Back Entrance  -> Floor 3 -> lobby beside Language Lab
    let lobbyId = 'in-lobby-front-f2';
    let lobbyLabel = 'Lobby beside Boys CR';

    if (!isBack && floorNumber === 2) {
      lobbyId = 'in-lobby-front-f2';
      lobbyLabel = 'Lobby beside Boys CR';
    } else if (isBack && floorNumber === 2) {
      lobbyId = 'in-lobby-back-f2';
      lobbyLabel = 'Lobby beside Chemistry Lab';
    } else if (!isBack && floorNumber === 3) {
      lobbyId = 'in-lobby-front-f3';
      lobbyLabel = 'Lobby beside Research Center';
    } else if (isBack && floorNumber === 3) {
      lobbyId = 'in-lobby-back-f3';
      lobbyLabel = 'Lobby beside Language Lab';
    }

    const fromSel = document.getElementById('indoor-from-select');
    if (fromSel) {
      fromSel.value = lobbyId;
    }

    this.showToast(`Opened Floor ${floorNumber} from ${entranceName} (Starting at ${lobbyLabel})`, 'info');
  },

  populateIndoorRouteSelectors() {
    const fromSel = document.getElementById('indoor-from-select');
    const toSel = document.getElementById('indoor-to-select');
    if (!fromSel || !toSel) return;

    let optionsFrom = `
      <optgroup label="Entrance Arrival Lobbies">
        <option value="in-lobby-front-f2">🏛️ Front Entrance ➔ Floor 2 (West Lobby beside Boys CR)</option>
        <option value="in-lobby-back-f2">🏛️ Back Entrance ➔ Floor 2 (East Lobby / Chemistry Lab spec)</option>
        <option value="in-lobby-front-f3">🏛️ Front Entrance ➔ Floor 3 (West Lobby beside Research Center)</option>
        <option value="in-lobby-back-f3">🏛️ Back Entrance ➔ Floor 3 (East Lobby beside Language Lab)</option>
      </optgroup>
    `;

    let optionsTo = `<option value="">-- Choose Destination Room --</option>`;

    // Floor 2 Rooms
    const f2Rooms = this.rooms.filter(r => r.floor === 2 && r.status === 'published');
    if (f2Rooms.length > 0) {
      optionsFrom += `<optgroup label="Floor 2 Rooms">`;
      optionsTo += `<optgroup label="Floor 2 Rooms">`;
      f2Rooms.forEach(r => {
        const label = r.roomNumber ? `${r.roomNumber} - ${r.name}` : r.name;
        optionsFrom += `<option value="${r.id}">${label}</option>`;
        optionsTo += `<option value="${r.id}">${label}</option>`;
      });
      optionsFrom += `</optgroup>`;
      optionsTo += `</optgroup>`;
    }

    // Floor 3 Rooms
    const f3Rooms = this.rooms.filter(r => r.floor === 3 && r.status === 'published');
    if (f3Rooms.length > 0) {
      optionsFrom += `<optgroup label="Floor 3 Rooms">`;
      optionsTo += `<optgroup label="Floor 3 Rooms">`;
      f3Rooms.forEach(r => {
        const label = r.roomNumber ? `${r.roomNumber} - ${r.name}` : r.name;
        optionsFrom += `<option value="${r.id}">${label}</option>`;
        optionsTo += `<option value="${r.id}">${label}</option>`;
      });
      optionsFrom += `</optgroup>`;
      optionsTo += `</optgroup>`;
    }

    fromSel.innerHTML = optionsFrom;
    toSel.innerHTML = optionsTo;
  },

  calculateIndoorRoute() {
    const fromId = document.getElementById('indoor-from-select')?.value;
    const toId = document.getElementById('indoor-to-select')?.value;

    if (!toId) {
      this.showToast('Please select an indoor destination room.', 'warning');
      return;
    }

    try {
      const result = CampusRouter.findIndoorRoute({
        fromId: fromId || 'in-lobby-front-f2',
        toId,
        indoorNodes: this.indoorNodes,
        indoorEdges: this.indoorEdges,
        rooms: this.rooms,
        landmarks: this.landmarks
      });

      this.activeIndoorRoute = result;
      FloorPlanViewer.activeRoute = result;

      // Ensure active floor matches start floor or current floor
      if (result.fromFloor === 2 || result.fromFloor === 3) {
        if (FloorPlanViewer.activeFloor !== result.fromFloor) {
          FloorPlanViewer.loadFloor(result.fromFloor);
        }
      } else if (result.toFloor) {
        if (FloorPlanViewer.activeFloor !== result.toFloor) {
          FloorPlanViewer.loadFloor(result.toFloor);
        }
      }

      // Draw route on active floor
      const activeCoords = result.coordinatesByFloor[FloorPlanViewer.activeFloor];
      if (activeCoords && activeCoords.length > 0) {
        FloorPlanViewer.drawIndoorRoute(activeCoords);
      }

      // Render summary panel
      this.renderIndoorRouteSummary(result);
      this.showToast(`Indoor route mapped: ${result.totalDistanceMeters}m (${result.estimatedTimeMinutes} min walk)`, 'success');
    } catch (err) {
      this.renderUnmappedIndoorRouteFallback(toId, fromId);
    }
  },

  renderUnmappedIndoorRouteFallback(toId, fromId) {
    const panel = document.getElementById('indoor-route-summary-panel');
    if (!panel) return;

    const destRoom = this.rooms.find(r => r.id === toId);
    const destName = destRoom ? `${destRoom.roomNumber ? destRoom.roomNumber + ' - ' : ''}${destRoom.name}` : 'Indoor Destination';

    panel.style.display = 'block';
    document.getElementById('indoor-route-title').textContent = `Route to ${destName}`;
    document.getElementById('indoor-dist-val').textContent = `--`;
    document.getElementById('indoor-time-val').textContent = `--`;
    document.getElementById('indoor-turns-val').textContent = `0`;

    const crossBox = document.getElementById('indoor-cross-floor-action');
    if (crossBox) crossBox.style.display = 'none';

    const stepsList = document.getElementById('indoor-steps-list');
    if (stepsList) {
      stepsList.innerHTML = `
        <li style="padding:8px 0; list-style:none;">
          <div style="background:rgba(239, 68, 68, 0.2); border:1px solid #ef4444; border-radius:8px; padding:10px; margin-bottom:10px; color:#fca5a5;">
            <strong style="display:block; margin-bottom:4px;">⚠️ No walking route available</strong>
            <p style="margin:0; font-size:12px; color:#f8fafc;">
              Corridor walkways connecting to this room are disconnected or have not been mapped yet. Flagged for Admin Portal review.
            </p>
          </div>
          ${destRoom ? `
            <div style="background:rgba(255,255,255,0.08); border-radius:8px; padding:10px; font-size:12px; line-height:1.6; color:#e2e8f0;">
              <div><strong>Room:</strong> ${destRoom.roomNumber ? destRoom.roomNumber + ' - ' : ''}${destRoom.name}</div>
              <div><strong>Floor Level:</strong> Floor ${destRoom.floor}</div>
              ${destRoom.department ? `<div><strong>Department:</strong> ${destRoom.department}</div>` : ''}
              ${destRoom.stairsInfo ? `<div><strong>Stairs:</strong> ${destRoom.stairsInfo}</div>` : ''}
              ${destRoom.liftInfo ? `<div><strong>Lift:</strong> ${destRoom.liftInfo}</div>` : ''}
            </div>
          ` : ''}
        </li>
      `;
    }

    if (destRoom && (destRoom.floor === 2 || destRoom.floor === 3)) {
      FloorPlanViewer.loadFloor(destRoom.floor);
    }
  },

  renderIndoorRouteSummary(res) {
    const panel = document.getElementById('indoor-route-summary-panel');
    if (!panel) return;

    panel.style.display = 'block';
    document.getElementById('indoor-route-title').textContent = `${res.fromName} ➔ ${res.toName}`;
    document.getElementById('indoor-dist-val').textContent = `${res.totalDistanceMeters} m`;
    document.getElementById('indoor-time-val').textContent = `${res.estimatedTimeMinutes} min`;
    document.getElementById('indoor-turns-val').textContent = `${res.steps.length}`;

    // Cross-floor continuation action
    const crossBox = document.getElementById('indoor-cross-floor-action');
    const continueBtn = document.getElementById('btn-continue-cross-floor');
    if (res.crossFloor) {
      crossBox.style.display = 'block';
      const otherFloor = FloorPlanViewer.activeFloor === res.fromFloor ? res.toFloor : res.fromFloor;
      continueBtn.textContent = `Continue Navigation on Floor ${otherFloor} ➔`;
    } else {
      crossBox.style.display = 'none';
    }

    // Step by step list
    const stepsList = document.getElementById('indoor-steps-list');
    if (stepsList) {
      stepsList.innerHTML = '';
      res.steps.forEach((st, i) => {
        const li = document.createElement('li');
        li.style.cssText = 'padding:4px 0; border-bottom:1px solid rgba(255,255,255,0.06); display:flex; gap:8px; align-items:flex-start;';
        li.innerHTML = `
          <span>${st.icon || '🚶'}</span>
          <span style="flex:1;">${st.instruction}</span>
          <span style="color:#94a3b8; font-size:11px; white-space:nowrap;">${st.distance}m</span>
        `;
        stepsList.appendChild(li);
      });
    }
  },

  continueCrossFloor() {
    if (!this.activeIndoorRoute || !this.activeIndoorRoute.crossFloor) return;
    const res = this.activeIndoorRoute;
    const targetFloor = FloorPlanViewer.activeFloor === res.fromFloor ? res.toFloor : res.fromFloor;

    FloorPlanViewer.loadFloor(targetFloor);
    const coords = res.coordinatesByFloor[targetFloor];
    if (coords && coords.length > 0) {
      FloorPlanViewer.drawIndoorRoute(coords);
    }

    // Update continuation button
    const continueBtn = document.getElementById('btn-continue-cross-floor');
    if (continueBtn) {
      const returnFloor = targetFloor === res.fromFloor ? res.toFloor : res.fromFloor;
      continueBtn.textContent = `Return to Floor ${returnFloor} ➔`;
    }
    this.showToast(`Switched view to Floor ${targetFloor} indoor route`, 'info');
  },

  setIndoorDestination(roomId) {
    const toSel = document.getElementById('indoor-to-select');
    if (toSel) toSel.value = roomId;

    const fromSel = document.getElementById('indoor-from-select');
    if (fromSel && (!fromSel.value || fromSel.value === roomId)) {
      fromSel.value = 'in-lobby-ent1';
    }

    this.calculateIndoorRoute();
  },

  setIndoorOrigin(roomId) {
    const fromSel = document.getElementById('indoor-from-select');
    if (fromSel) {
      fromSel.value = roomId;
      this.showToast('Selected as indoor starting point. Now choose a destination.', 'info');
    }
  },

  clearIndoorRoute() {
    FloorPlanViewer.clearIndoorRoute();
    const panel = document.getElementById('indoor-route-summary-panel');
    if (panel) panel.style.display = 'none';
    this.activeIndoorRoute = null;
    FloorPlanViewer.activeRoute = null;
  },

  backToOutdoorMap() {
    this.switchSidebarTab('directory');
    const fpCanvas = document.getElementById('floorplan-viewer-wrapper');
    const outdoorCanvas = document.getElementById('outdoor-map');
    const floatingControls = document.querySelector('.map-floating-controls');
    const noticeBanner = document.getElementById('map-notice-banner');
    if (fpCanvas) fpCanvas.style.display = 'none';
    if (outdoorCanvas) outdoorCanvas.style.display = 'block';
    if (floatingControls) floatingControls.style.display = 'flex';
    if (noticeBanner) noticeBanner.style.display = 'flex';
  },

  updateAdminUIVisibility() {
    const isAdmin = AuthController.currentUser && AuthController.currentUser.role === 'admin';
    const adminBar = document.getElementById('campus-admin-bar');
    const floatingBtn = document.getElementById('btn-floating-manage-locations');
    if (adminBar) adminBar.style.display = isAdmin ? 'block' : 'none';
    if (floatingBtn) floatingBtn.style.display = isAdmin ? 'flex' : 'none';
  },

  transitionToFloorPlan(floor, roomId, entranceId) {
    this.switchSidebarTab('floorplan');
    FloorPlanViewer.loadFloor(floor);

    const room = this.rooms.find(r => r.id === roomId);
    const prefEntranceId = entranceId || (room ? room.preferredEntranceId : null);
    const entrance = this.landmarks.find(l => l.id === prefEntranceId);
    const isBack = entrance && ((entrance.name || '').toLowerCase().includes('back') || (entrance.name || '').toLowerCase().includes('entrance 2'));

    // Exact entrance lobby mapping:
    let lobbyId = 'in-lobby-front-f2';
    if (!isBack && floor === 2) lobbyId = 'in-lobby-front-f2';
    else if (isBack && floor === 2) lobbyId = 'in-lobby-back-f2';
    else if (!isBack && floor === 3) lobbyId = 'in-lobby-front-f3';
    else if (isBack && floor === 3) lobbyId = 'in-lobby-back-f3';

    // Automatically set up and calculate indoor path from linked lobby to this room
    setTimeout(() => {
      const fromSel = document.getElementById('indoor-from-select');
      const toSel = document.getElementById('indoor-to-select');
      if (fromSel) fromSel.value = lobbyId;
      if (toSel) toSel.value = roomId;

      if (room) {
        FloorPlanViewer.selectRoom(room, true);
      }

      this.calculateIndoorRoute();
    }, 250);
  },

  // ------------------- SIDEBAR TAB SWITCHER -------------------
  switchSidebarTab(tabName) {
    document.querySelectorAll('.sidebar-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tabName);
    });

    document.querySelectorAll('.tab-pane').forEach(pane => {
      pane.classList.remove('active');
    });

    const targetPane = document.getElementById(`tab-pane-${tabName}`);
    if (targetPane) targetPane.classList.add('active');

    // If floorplan tab, reveal floorplan viewer canvas
    const fpCanvas = document.getElementById('floorplan-viewer-wrapper');
    const outdoorCanvas = document.getElementById('outdoor-map');

    if (tabName === 'floorplan') {
      if (fpCanvas) fpCanvas.style.display = 'flex';
      if (outdoorCanvas) outdoorCanvas.style.display = 'none';
      const floatingControls = document.querySelector('.map-floating-controls');
      const noticeBanner = document.getElementById('map-notice-banner');
      if (floatingControls) floatingControls.style.display = 'none';
      if (noticeBanner) noticeBanner.style.display = 'none';
      FloorPlanViewer.resetView();
    } else {
      if (fpCanvas) fpCanvas.style.display = 'none';
      if (outdoorCanvas) outdoorCanvas.style.display = 'block';
      const floatingControls = document.querySelector('.map-floating-controls');
      const noticeBanner = document.getElementById('map-notice-banner');
      if (floatingControls) floatingControls.style.display = 'flex';
      if (noticeBanner) noticeBanner.style.display = 'flex';
    }
  },

  // ------------------- DIRECTORY SEARCH & FILTER -------------------
  renderDirectory() {
    const listContainer = document.getElementById('directory-list');
    if (!listContainer) return;
    listContainer.innerHTML = '';

    // Filter landmarks
    let filteredLandmarks = this.landmarks.filter(l => l.status === 'published');
    let filteredRooms = this.rooms.filter(r => r.status === 'published');

    if (this.currentFilter !== 'all') {
      if (this.currentFilter === 'classrooms') {
        filteredLandmarks = [];
      } else {
        filteredLandmarks = filteredLandmarks.filter(l => l.category === this.currentFilter);
        filteredRooms = [];
      }
    }

    if (this.searchQuery) {
      const q = this.searchQuery;
      filteredLandmarks = filteredLandmarks.filter(l => 
        l.name.toLowerCase().includes(q) ||
        (l.description && l.description.toLowerCase().includes(q)) ||
        (l.tags && l.tags.some(t => t.toLowerCase().includes(q)))
      );

      filteredRooms = filteredRooms.filter(r => 
        r.name.toLowerCase().includes(q) ||
        r.roomNumber.toLowerCase().includes(q) ||
        (r.department && r.department.toLowerCase().includes(q))
      );
    }

    // Update map markers according to filter
    CampusMap.renderLandmarkMarkers(filteredLandmarks);

    if (filteredLandmarks.length === 0 && filteredRooms.length === 0) {
      listContainer.innerHTML = `
        <div style="text-align:center; padding:2rem 1rem; color:#64748b;">
          <div style="font-size:28px; margin-bottom:8px;">🔍</div>
          <div>No campus locations matching "${this.searchQuery}"</div>
        </div>
      `;
      return;
    }

    // Render Landmark items
    filteredLandmarks.forEach(lm => {
      const div = document.createElement('div');
      div.className = 'directory-item';
      const thumbHtml = lm.photoUrl
        ? `<img src="${lm.photoUrl}" alt="${lm.name}" style="width:48px; height:48px; border-radius:8px; object-fit:cover; flex-shrink:0; border:1px solid #cbd5e1;">`
        : '';
      div.innerHTML = `
        <div class="dir-item-left" style="display:flex; align-items:center; gap:10px; min-width:0;">
          ${thumbHtml}
          <div style="min-width:0;">
            <span class="dir-badge ${lm.category}">${lm.categoryLabel || lm.category}</span>
            <div class="dir-item-title">${lm.name}</div>
            <div class="dir-item-sub">${lm.description || 'AMBIT Campus Belagavi'}</div>
          </div>
        </div>
        <div class="dir-item-action">
          <button class="btn btn-primary btn-sm" onclick="App.openDirectionsTo('${lm.id}')">
            Navigate
          </button>
        </div>
      `;

      div.addEventListener('click', (e) => {
        if (e.target.tagName === 'BUTTON') return;
        this.selectLandmark(lm);
      });

      listContainer.appendChild(div);
    });

    // Render Room items
    filteredRooms.forEach(rm => {
      const div = document.createElement('div');
      div.className = 'directory-item';
      const thumbHtml = rm.photoUrl
        ? `<img src="${rm.photoUrl}" alt="${rm.name}" style="width:48px; height:48px; border-radius:8px; object-fit:cover; flex-shrink:0; border:1px solid #cbd5e1;">`
        : '';
      const subText = [rm.department && rm.department !== 'General' ? rm.department : '', rm.areaSqM ? `${rm.areaSqM} SQ. M.` : ''].filter(Boolean).join(' • ') || `Floor ${rm.floor}`;
      div.innerHTML = `
        <div class="dir-item-left" style="display:flex; align-items:center; gap:10px; min-width:0;">
          ${thumbHtml}
          <div style="min-width:0;">
            <span class="dir-badge classroom">Floor ${rm.floor}</span>
            <div class="dir-item-title">${rm.name}</div>
            <div class="dir-item-sub">${subText}</div>
          </div>
        </div>
        <div class="dir-item-action">
          <button class="btn btn-teal btn-sm" onclick="App.transitionToFloorPlan(${rm.floor}, '${rm.id}')">
            View Room
          </button>
        </div>
      `;

      div.addEventListener('click', (e) => {
        if (e.target.tagName === 'BUTTON') return;
        this.transitionToFloorPlan(rm.floor, rm.id);
      });

      listContainer.appendChild(div);
    });
  },

  selectLandmark(lm) {
    if (lm.lat && lm.lng) {
      CampusMap.panTo(lm.lat, lm.lng, 19);
    }
  },

  // ------------------- TOAST NOTIFICATIONS -------------------
  showToast(msg, type = 'info') {
    let container = document.getElementById('app-toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'app-toast-container';
      container.style.cssText = 'position:fixed; bottom:80px; left:50%; transform:translateX(-50%); z-index:9999; display:flex; flex-direction:column; gap:8px; pointer-events:none;';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    const bg = type === 'danger' ? '#ef4444' : type === 'success' ? '#10b981' : type === 'warning' ? '#f59e0b' : '#0b1d34';
    toast.style.cssText = `background:${bg}; color:#ffffff; padding:10px 18px; border-radius:24px; font-size:13px; font-weight:600; box-shadow:0 8px 20px rgba(0,0,0,0.25); animation:fadeIn 0.2s ease; pointer-events:auto; max-width:90vw; text-align:center;`;
    toast.textContent = msg;

    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.3s ease';
      setTimeout(() => toast.remove(), 300);
    }, 3500);
  }
};

// Auto boot on DOMContentLoaded
window.addEventListener('DOMContentLoaded', () => {
  App.init();
});
