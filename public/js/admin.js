// ========================================================
// AMBIT Campus Navigator - Admin Portal Controller
// Unified 3-Tab Architecture:
// 1. Locations (Outdoor Landmarks & Indoor Rooms, Add/Delete with live Dependency Check)
// 2. Floor Plans (Floor 2 & Floor 3 separate upload and preview)
// 3. Walking Paths (Outdoor Road network + Indoor Corridor network editor)
// ========================================================

const AdminController = {
  landmarks: [],
  rooms: [],
  walkwayPaths: [],
  diagnostics: { flaggedConnections: [] },
  floorPlans: [],

  // Filtering & Search
  currentLocationFilter: 'all',
  locationSearchQuery: '',

  // Pending Actions State
  pendingDelete: null, // { id, kind, name }
  pinPickTarget: null, // { type: 'landmark'|'center', id }
  selectedRoomForPinning: null,

  // Paths Studio State (Outdoor | Floor 2 | Floor 3)
  activePathLayer: 'outdoor',
  isDrawingPath: false,
  editingPathId: null,
  drawingPoints: [],
  isAttachingLocation: false,
  attachingLocationId: null,
  adminOutdoorMap: null,
  adminOutdoorLayersGroup: null,

  async init() {
    this.bindEvents();
    await this.loadAllAdminData();
  },

  async loadAllAdminData() {
    try {
      const [lms, rms, paths, diag, plans] = await Promise.all([
        API.getAdminLandmarks(),
        API.getAdminRooms(),
        API.getAdminWalkwayPaths().catch(() => []),
        API.getWalkwayPathDiagnostics().catch(() => ({ flaggedConnections: [] })),
        API.getFloorPlans()
      ]);

      this.landmarks = lms || [];
      this.rooms = rms || [];
      this.walkwayPaths = paths || [];
      this.diagnostics = diag || { flaggedConnections: [] };
      this.floorPlans = plans || [];

      // Update counters & views
      this.updateLocationCounters();
      this.renderLocationsTable();
      this.renderFloorPlansTab();
      this.renderPathsManager();
      this.populateEntranceDropdowns();
    } catch (err) {
      console.error('Failed to load admin data:', err);
      if (window.showAppToast) {
        window.showAppToast(err.message || 'Error loading admin data. Ensure you are signed in as Admin.', 'danger');
      }
    }
  },

  bindEvents() {
    // Top 3 Navigation Tabs
    document.querySelectorAll('.admin-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.admin-tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.admin-view-panel').forEach(p => p.style.display = 'none');

        btn.classList.add('active');
        const target = btn.dataset.panel;
        const panel = document.getElementById(`admin-panel-${target}`);
        if (panel) panel.style.display = 'block';

        if (target === 'paths') {
          setTimeout(() => {
            this.switchPathLayer(this.activePathLayer || 'outdoor');
          }, 100);
        }
      });
    });

    // Unified Location Form Submit
    const locForm = document.getElementById('form-location-save');
    if (locForm) {
      locForm.onsubmit = async (e) => {
        e.preventDefault();
        await this.handleSaveLocationForm();
      };
    }

    // Floor 2 Upload Form
    const uploadF2Form = document.getElementById('form-upload-floor2');
    if (uploadF2Form) {
      uploadF2Form.onsubmit = async (e) => {
        e.preventDefault();
        const fileInput = document.getElementById('upload-file-f2');
        if (!fileInput.files || fileInput.files.length === 0) return;

        const formData = new FormData();
        formData.append('floorPlanImage', fileInput.files[0]);
        formData.append('floorLevel', '2');
        formData.append('buildingName', 'AMBIT Main Academic Block');
        formData.append('name', 'Second Floor Plan');
        formData.append('area', '3040 SQ. M.');

        try {
          await API.uploadFloorPlan(formData);
          window.showAppToast('Floor 2 architectural blueprint uploaded successfully!', 'success');
          fileInput.value = '';
          await this.loadAllAdminData();
          if (window.App) await window.App.loadCampusData();
        } catch (err) {
          window.showAppToast(err.message, 'danger');
        }
      };
    }

    // Floor 3 Upload Form
    const uploadF3Form = document.getElementById('form-upload-floor3');
    if (uploadF3Form) {
      uploadF3Form.onsubmit = async (e) => {
        e.preventDefault();
        const fileInput = document.getElementById('upload-file-f3');
        if (!fileInput.files || fileInput.files.length === 0) return;

        const formData = new FormData();
        formData.append('floorPlanImage', fileInput.files[0]);
        formData.append('floorLevel', '3');
        formData.append('buildingName', 'AMBIT Main Academic Block');
        formData.append('name', 'Third Floor Plan');
        formData.append('area', '3040 SQ. M.');

        try {
          await API.uploadFloorPlan(formData);
          window.showAppToast('Floor 3 architectural blueprint uploaded successfully!', 'success');
          fileInput.value = '';
          await this.loadAllAdminData();
          if (window.App) await window.App.loadCampusData();
        } catch (err) {
          window.showAppToast(err.message, 'danger');
        }
      };
    }

    // Interactive Floor 2 / Floor 3 Blueprint Click (Drawing paths or Attaching doorways)
    const indoorStage = document.getElementById('admin-indoor-stage');
    if (indoorStage) {
      indoorStage.onclick = (e) => {
        const rect = indoorStage.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const clickY = e.clientY - rect.top;
        const pctX = Math.round((clickX / rect.width) * 1000) / 10;
        const pctY = Math.round((clickY / rect.height) * 1000) / 10;

        if (this.isAttachingLocation) {
          this.handlePathAttachmentClick({ x: pctX, y: pctY });
          return;
        }

        if (this.isDrawingPath && (this.activePathLayer === 'floor-2' || this.activePathLayer === 'floor-3')) {
          this.drawingPoints.push({ x: pctX, y: pctY });
          this.renderIndoorPathsOnAdminBlueprint();
        }
      };
    }
  },

  // ========================================================
  // 1. LOCATIONS DIRECTORY (Outdoor & Indoor)
  // ========================================================
  updateLocationCounters() {
    const totalOutdoor = this.landmarks.length;
    const totalIndoor = this.rooms.length;
    const totalAll = totalOutdoor + totalIndoor;

    const countAll = document.getElementById('count-all-locs');
    const countOut = document.getElementById('count-outdoor-locs');
    const countIn = document.getElementById('count-indoor-locs');

    if (countAll) countAll.textContent = totalAll;
    if (countOut) countOut.textContent = totalOutdoor;
    if (countIn) countIn.textContent = totalIndoor;
  },

  filterLocations(type) {
    this.currentLocationFilter = type;
    document.querySelectorAll('.loc-filter-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.type === type);
    });
    this.renderLocationsTable();
  },

  handleLocationSearch(query) {
    this.locationSearchQuery = (query || '').toLowerCase().trim();
    this.renderLocationsTable();
  },

  renderLocationsTable() {
    const tbody = document.getElementById('admin-locations-tbody');
    if (!tbody) return;
    tbody.innerHTML = '';

    const rows = [];

    // Outdoor Landmarks
    if (this.currentLocationFilter === 'all' || this.currentLocationFilter === 'outdoor') {
      this.landmarks.forEach(lm => {
        rows.push({
          id: lm.id,
          kind: 'outdoor',
          name: lm.name,
          category: lm.categoryLabel || lm.category,
          categoryType: lm.category,
          floorLabel: 'Ground (Campus Road)',
          placement: lm.lat && lm.lng ? `${lm.lat.toFixed(5)}, ${lm.lng.toFixed(5)}` : 'Missing Pin',
          hasPlacement: Boolean(lm.lat && lm.lng),
          linked: lm.nodeId ? 'Connected to Walkway' : (lm.buildingId ? 'Linked to Building' : 'Auto-Snapped'),
          status: lm.status || 'published',
          raw: lm
        });
      });
    }

    // Indoor Rooms
    if (this.currentLocationFilter === 'all' || this.currentLocationFilter === 'indoor') {
      this.rooms.forEach(rm => {
        rows.push({
          id: rm.id,
          kind: 'indoor',
          name: rm.roomNumber ? `${rm.roomNumber} - ${rm.name}` : rm.name,
          category: rm.category || 'Classroom',
          categoryType: 'classroom',
          floorLabel: `Floor ${rm.floor}`,
          placement: rm.coordX !== null && rm.coordY !== null ? `${rm.coordX}%, ${rm.coordY}%` : 'Unplaced Pin',
          hasPlacement: Boolean(rm.coordX !== null && rm.coordY !== null),
          linked: 'Auto-Routed (All Entrances)',
          status: rm.status || 'published',
          raw: rm
        });
      });
    }

    // Apply Search Filter
    let filtered = rows;
    if (this.locationSearchQuery) {
      const q = this.locationSearchQuery;
      filtered = rows.filter(r => 
        r.name.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        r.floorLabel.toLowerCase().includes(q) ||
        r.linked.toLowerCase().includes(q)
      );
    }

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center; padding:2rem; color:var(--text-muted);">
            No campus locations found matching your filter.
          </td>
        </tr>
      `;
      return;
    }

    // Render table rows
    filtered.forEach(row => {
      const tr = document.createElement('tr');
      tr.style.borderBottom = '1px solid var(--border-color)';

      const pinBadge = row.hasPlacement
        ? `<span class="badge badge-success" style="font-family:monospace; font-size:0.75rem;">${row.placement}</span>`
        : `<span class="badge badge-warning" style="font-size:0.75rem;">⚠️ ${row.placement}</span>`;

      tr.innerHTML = `
        <td style="padding:10px 8px; font-weight:700; color:var(--ambit-navy-900);">
          ${row.name}
        </td>
        <td style="padding:10px 8px;">
          <span class="dir-badge ${row.categoryType}">${row.category}</span>
        </td>
        <td style="padding:10px 8px; font-size:0.82rem; color:#475569;">
          ${row.floorLabel}
        </td>
        <td style="padding:10px 8px;">
          ${pinBadge}
        </td>
        <td style="padding:10px 8px; font-size:0.8rem; color:#64748b;">
          ${row.linked}
        </td>
        <td style="padding:10px 8px;">
          <span class="badge ${row.status === 'published' ? 'badge-success' : 'badge-warning'}">
            ${row.status}
          </span>
        </td>
        <td style="padding:10px 8px; text-align:right; white-space:nowrap;">
          <button class="btn btn-secondary btn-sm" onclick="AdminController.openEditLocationModal('${row.id}', '${row.kind}')" style="padding:4px 8px; font-size:0.78rem;">
            Edit
          </button>
          ${row.kind === 'outdoor' 
            ? `<button class="btn btn-navy btn-sm" onclick="AdminController.startOutdoorPinPicker('${row.id}')" title="Pick Pin on Google Map" style="padding:4px 8px; font-size:0.78rem; margin:0 2px;">📍 Pin</button>`
            : `<button class="btn btn-teal btn-sm" onclick="AdminController.openIndoorPinPlacer('${row.id}')" title="Place Pin on Floor Plan" style="padding:4px 8px; font-size:0.78rem; margin:0 2px;">🎯 Pin</button>`
          }
          <button class="btn btn-danger btn-sm" onclick="AdminController.confirmDeleteLocation('${row.id}', '${row.kind}', '${row.name.replace(/'/g, "\\'")}')" style="padding:4px 8px; font-size:0.78rem;">
            Del
          </button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  },

  populateEntranceDropdowns() {
    const entrances = this.landmarks.filter(l => l.category === 'entrance');
    const select = document.getElementById('loc-indoor-entrance');
    if (select) {
      select.innerHTML = '<option value="">-- Choose Linked Building Entrance --</option>';
      entrances.forEach(e => {
        select.innerHTML += `<option value="${e.id}">${e.name}</option>`;
      });
    }
  },

  // ------------------- ADD & EDIT LOCATION MODAL -------------------
  setLocationPhotoPreview(photoUrl) {
    const urlInput = document.getElementById('loc-photo-url');
    const wrap = document.getElementById('loc-photo-preview-wrap');
    const img = document.getElementById('loc-photo-preview');
    const removeBtn = document.getElementById('btn-remove-loc-photo');
    if (urlInput) urlInput.value = photoUrl || '';
    if (photoUrl) {
      if (img) img.src = photoUrl;
      if (wrap) wrap.style.display = 'block';
      if (removeBtn) removeBtn.style.display = 'inline-flex';
    } else {
      if (img) img.src = '';
      if (wrap) wrap.style.display = 'none';
      if (removeBtn) removeBtn.style.display = 'none';
    }
  },

  async handleLocationPhotoSelected(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    try {
      const formData = new FormData();
      formData.append('photo', file);
      window.showAppToast('Uploading location photo...', 'info');
      const res = await API.uploadLocationPhoto(formData);
      if (res && res.photoUrl) {
        this.setLocationPhotoPreview(res.photoUrl);
        window.showAppToast('Photo uploaded! Click Save Location to persist.', 'success');
      }
    } catch (err) {
      window.showAppToast(err.message || 'Photo upload failed.', 'danger');
    }
  },

  removeLocationPhoto() {
    this.setLocationPhotoPreview('');
    const fileInput = document.getElementById('loc-photo-file');
    if (fileInput) fileInput.value = '';
    window.showAppToast('Photo removed. Click Save Location to confirm.', 'info');
  },

  openAddLocationModal() {
    document.getElementById('loc-modal-title').textContent = 'Add New Campus Location';
    document.getElementById('loc-id').value = '';
    document.getElementById('form-location-save').reset();
    this.setLocationPhotoPreview('');
    document.getElementById('loc-type-kind').value = 'outdoor';
    this.onLocationKindChange('outdoor');
    this.openModal('modal-location');
  },

  openEditLocationModal(id, kind) {
    document.getElementById('loc-modal-title').textContent = 'Edit Campus Location';
    document.getElementById('loc-id').value = id;
    document.getElementById('loc-type-kind').value = kind;
    const fileInput = document.getElementById('loc-photo-file');
    if (fileInput) fileInput.value = '';
    this.onLocationKindChange(kind);

    if (kind === 'outdoor') {
      const lm = this.landmarks.find(l => l.id === id);
      if (lm) {
        document.getElementById('loc-name').value = lm.name;
        document.getElementById('loc-category').value = lm.category;
        document.getElementById('loc-desc').value = lm.description || '';
        document.getElementById('loc-lat').value = lm.lat || '';
        document.getElementById('loc-lng').value = lm.lng || '';
        document.getElementById('loc-status').value = lm.status || 'published';
        this.setLocationPhotoPreview(lm.photoUrl || '');
      }
    } else {
      const rm = this.rooms.find(r => r.id === id);
      if (rm) {
        document.getElementById('loc-name').value = rm.name;
        document.getElementById('loc-category').value = rm.category || 'classroom';
        document.getElementById('loc-desc').value = rm.indoorDirections || '';
        document.getElementById('loc-indoor-floor').value = rm.floor;
        document.getElementById('loc-indoor-stairs').value = rm.stairsInfo || '';
        document.getElementById('loc-indoor-lift').value = rm.liftInfo || '';
        document.getElementById('loc-status').value = rm.status || 'published';
        this.setLocationPhotoPreview(rm.photoUrl || '');
      }
    }

    this.openModal('modal-location');
  },

  onLocationKindChange(kind) {
    const outBox = document.getElementById('loc-outdoor-fields');
    const inBox = document.getElementById('loc-indoor-fields');

    if (kind === 'outdoor') {
      if (outBox) outBox.style.display = 'block';
      if (inBox) inBox.style.display = 'none';
    } else {
      if (outBox) outBox.style.display = 'none';
      if (inBox) inBox.style.display = 'block';
    }
  },

  async handleSaveLocationForm() {
    const id = document.getElementById('loc-id').value;
    const kind = document.getElementById('loc-type-kind').value;
    const name = document.getElementById('loc-name').value.trim();
    const category = document.getElementById('loc-category').value;
    const description = document.getElementById('loc-desc').value.trim();
    const status = document.getElementById('loc-status').value;
    const photoUrl = (document.getElementById('loc-photo-url')?.value || '').trim() || null;

    if (!name) {
      window.showAppToast('Location name is required.', 'warning');
      return;
    }

    try {
      if (kind === 'outdoor') {
        const latVal = document.getElementById('loc-lat').value;
        const lngVal = document.getElementById('loc-lng').value;
        const payload = {
          name,
          category,
          categoryLabel: category.toUpperCase().replace('_', ' '),
          description,
          lat: latVal ? parseFloat(latVal) : null,
          lng: lngVal ? parseFloat(lngVal) : null,
          status,
          photoUrl,
          buildingId: category === 'entrance' ? 'main-building' : null,
          buildingName: category === 'entrance' ? 'AMBIT Main Academic Block' : null
        };
        await API.saveLandmark(payload, id || null);
        window.showAppToast(`Outdoor location "${name}" saved successfully!`, 'success');
      } else {
        const floor = document.getElementById('loc-indoor-floor').value;
        const existingRoom = id ? this.rooms.find(r => r.id === id) : null;
        const stairsInfo = document.getElementById('loc-indoor-stairs').value.trim();
        const liftInfo = document.getElementById('loc-indoor-lift').value.trim();
        const coordXVal = document.getElementById('loc-indoor-coordx').value;
        const coordYVal = document.getElementById('loc-indoor-coordy').value;

        const payload = {
          name,
          category,
          roomNumber: existingRoom ? (existingRoom.roomNumber || '') : '',
          floor: parseInt(floor, 10),
          buildingId: 'main-building',
          buildingName: 'AMBIT Main Academic Block',
          department: existingRoom ? (existingRoom.department || 'General') : 'General',
          stairsInfo,
          liftInfo,
          indoorDirections: description,
          coordX: coordXVal ? parseFloat(coordXVal) : null,
          coordY: coordYVal ? parseFloat(coordYVal) : null,
          photoUrl,
          status
        };
        await API.saveRoom(payload, id || null);
        window.showAppToast(`Indoor room "${name}" saved successfully!`, 'success');
      }

      this.closeModal('modal-location');
      await this.loadAllAdminData();
      if (window.App) await window.App.loadCampusData();
    } catch (err) {
      window.showAppToast(err.message, 'danger');
    }
  },

  // ------------------- PIN PICKING HELPERS (SINGLE PLACE ON MAP BUTTON) -------------------
  pickOutdoorPinFromModal() {
    this.pendingLocationForm = {
      id: document.getElementById('loc-id').value,
      name: document.getElementById('loc-name').value.trim(),
      category: document.getElementById('loc-category').value,
      description: document.getElementById('loc-desc').value.trim(),
      status: document.getElementById('loc-status').value,
      kind: 'outdoor'
    };
    this.closeModal('modal-location');
    this.startOutdoorPinPicker(this.pendingLocationForm.id || 'new');
  },

  startOutdoorPinPicker(id) {
    this.pinPickTarget = { type: 'landmark', id };
    window.showAppToast('Pin Picker Active: Click anywhere on the map to place the location pin!', 'info');
    window.navigateTo('/campus');
  },

  pickIndoorPinFromModal() {
    const floor = parseInt(document.getElementById('loc-indoor-floor').value || '2', 10);
    this.pendingLocationForm = {
      id: document.getElementById('loc-id').value,
      kind: 'indoor',
      name: document.getElementById('loc-name').value.trim(),
      category: document.getElementById('loc-category').value,
      description: document.getElementById('loc-desc').value.trim(),
      floor,
      stairs: document.getElementById('loc-indoor-stairs').value.trim(),
      lift: document.getElementById('loc-indoor-lift').value.trim(),
      status: document.getElementById('loc-status').value
    };

    this.closeModal('modal-location');
    this.openIndoorPinPlacerForForm(floor);
  },

  openIndoorPinPlacerForForm(floor) {
    document.getElementById('pin-placer-room-title').textContent = `Target: ${this.pendingLocationForm.name || 'New Indoor Room'} (Floor ${floor})`;

    const plan = this.floorPlans.find(fp => fp.floorLevel === floor);
    const img = document.getElementById('modal-plan-image');
    if (plan && img) {
      img.src = plan.image;
    }

    this.renderIndoorPlacerPins(floor);

    const clickBox = document.getElementById('modal-plan-click-box');
    if (clickBox) {
      clickBox.onclick = (e) => {
        const rect = clickBox.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const clickY = e.clientY - rect.top;

        const pctX = Math.round((clickX / rect.width) * 1000) / 10;
        const pctY = Math.round((clickY / rect.height) * 1000) / 10;

        this.closeModal('modal-indoor-pin-placer');
        this.openAddLocationModal();

        // Restore pending form values
        document.getElementById('loc-type-kind').value = 'indoor';
        this.onLocationKindChange('indoor');
        if (this.pendingLocationForm.id) document.getElementById('loc-id').value = this.pendingLocationForm.id;
        if (this.pendingLocationForm.name) document.getElementById('loc-name').value = this.pendingLocationForm.name;
        if (this.pendingLocationForm.category) document.getElementById('loc-category').value = this.pendingLocationForm.category;
        if (this.pendingLocationForm.description) document.getElementById('loc-desc').value = this.pendingLocationForm.description;
        document.getElementById('loc-indoor-floor').value = floor;
        if (this.pendingLocationForm.stairs) document.getElementById('loc-indoor-stairs').value = this.pendingLocationForm.stairs;
        if (this.pendingLocationForm.lift) document.getElementById('loc-indoor-lift').value = this.pendingLocationForm.lift;
        if (this.pendingLocationForm.status) document.getElementById('loc-status').value = this.pendingLocationForm.status;

        document.getElementById('loc-indoor-coordx').value = pctX;
        document.getElementById('loc-indoor-coordy').value = pctY;

        const ind = document.getElementById('loc-indoor-coords-indicator');
        if (ind) {
          ind.style.display = 'block';
          ind.textContent = `🎯 Marker placed on Floor ${floor} at (${pctX}%, ${pctY}%)`;
        }

        window.showAppToast(`Marker positioned at (${pctX}%, ${pctY}%) on Floor ${floor}!`, 'success');
      };
    }

    this.openModal('modal-indoor-pin-placer');
  },

  async handleMapCoordinateSelected(lat, lng) {
    if (!this.pinPickTarget) return;
    const { type, id } = this.pinPickTarget;
    this.pinPickTarget = null;

    if (id && id !== 'new') {
      try {
        await API.saveLandmark({ lat, lng }, id);
        window.showAppToast(`Map Pin saved at (${lat.toFixed(5)}, ${lng.toFixed(5)})!`, 'success');
        await this.loadAllAdminData();
        if (window.App) await window.App.loadCampusData();
      } catch (err) {
        window.showAppToast(err.message, 'danger');
      }
    } else {
      // Re-open modal with new coordinates filled
      this.openAddLocationModal();
      if (this.pendingLocationForm) {
        if (this.pendingLocationForm.id) document.getElementById('loc-id').value = this.pendingLocationForm.id;
        if (this.pendingLocationForm.name) document.getElementById('loc-name').value = this.pendingLocationForm.name;
        if (this.pendingLocationForm.category) document.getElementById('loc-category').value = this.pendingLocationForm.category;
        if (this.pendingLocationForm.description) document.getElementById('loc-desc').value = this.pendingLocationForm.description;
        if (this.pendingLocationForm.status) document.getElementById('loc-status').value = this.pendingLocationForm.status;
      }
      document.getElementById('loc-lat').value = lat.toFixed(6);
      document.getElementById('loc-lng').value = lng.toFixed(6);
      const ind = document.getElementById('loc-outdoor-coords-indicator');
      if (ind) {
        ind.style.display = 'block';
        ind.textContent = `📍 Pin placed on Map: (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
      }
      window.showAppToast(`Location pin placed at (${lat.toFixed(5)}, ${lng.toFixed(5)})!`, 'success');
    }
  },

  // ------------------- TAP-TO-PLACE INDOOR ROOM PIN -------------------
  openIndoorPinPlacer(roomId) {
    const room = this.rooms.find(r => r.id === roomId);
    if (!room) return;

    this.selectedRoomForPinning = roomId;
    document.getElementById('pin-placer-room-title').textContent = `Target: Room ${room.roomNumber} - ${room.name} (Floor ${room.floor})`;

    const plan = this.floorPlans.find(fp => fp.floorLevel === room.floor);
    const img = document.getElementById('modal-plan-image');
    if (plan && img) {
      img.src = plan.image;
    }

    this.renderIndoorPlacerPins(room.floor);

    const clickBox = document.getElementById('modal-plan-click-box');
    if (clickBox) {
      clickBox.onclick = async (e) => {
        const rect = clickBox.getBoundingClientRect();
        const clickX = e.clientX - rect.left;
        const clickY = e.clientY - rect.top;

        const pctX = Math.round((clickX / rect.width) * 1000) / 10;
        const pctY = Math.round((clickY / rect.height) * 1000) / 10;

        try {
          await API.saveRoom({ coordX: pctX, coordY: pctY }, this.selectedRoomForPinning);
          window.showAppToast(`Room pin marker set at ${pctX}%, ${pctY}%!`, 'success');
          await this.loadAllAdminData();
          this.renderIndoorPlacerPins(room.floor);
          if (window.App) await window.App.loadCampusData();
        } catch (err) {
          window.showAppToast(err.message, 'danger');
        }
      };
    }

    this.openModal('modal-indoor-pin-placer');
  },

  renderIndoorPlacerPins(floor) {
    const layer = document.getElementById('modal-plan-pins-preview');
    if (!layer) return;
    layer.innerHTML = '';

    const roomsOnFloor = this.rooms.filter(r => r.floor === floor);
    roomsOnFloor.forEach(r => {
      if (r.coordX === null || r.coordY === null) return;
      const isTarget = r.id === this.selectedRoomForPinning;

      const pin = document.createElement('div');
      pin.style.position = 'absolute';
      pin.style.left = `${r.coordX}%`;
      pin.style.top = `${r.coordY}%`;
      pin.style.transform = 'translate(-50%, -50%)';
      pin.style.width = isTarget ? '22px' : '14px';
      pin.style.height = isTarget ? '22px' : '14px';
      pin.style.borderRadius = '50%';
      pin.style.background = isTarget ? '#0284c7' : '#c53b1c';
      pin.style.border = '2px solid #ffffff';
      pin.style.boxShadow = isTarget ? '0 0 12px #38bdf8' : '0 2px 6px rgba(0,0,0,0.5)';
      pin.style.zIndex = isTarget ? '10' : '2';
      pin.title = `${r.roomNumber}: ${r.name}`;

      layer.appendChild(pin);
    });
  },

  // ------------------- DELETE LOCATION WITH DEPENDENCY CHECK -------------------
  async confirmDeleteLocation(id, kind, name) {
    this.pendingDelete = { id, kind, name };
    document.getElementById('delete-loc-target-name').textContent = `"${name}"`;

    const loadingBox = document.getElementById('delete-dep-loading');
    const blockedBox = document.getElementById('delete-dep-blocked');
    const clearBox = document.getElementById('delete-dep-clear');
    const reasonsBox = document.getElementById('delete-dep-reasons');
    const confirmBtn = document.getElementById('btn-confirm-delete-loc');

    loadingBox.style.display = 'block';
    blockedBox.style.display = 'none';
    clearBox.style.display = 'none';
    confirmBtn.disabled = true;

    this.openModal('modal-delete-location');

    try {
      if (kind === 'outdoor') {
        const depCheck = await API.getLandmarkDependencies(id);
        loadingBox.style.display = 'none';

        if (depCheck.hasDependencies) {
          blockedBox.style.display = 'block';
          clearBox.style.display = 'none';
          confirmBtn.disabled = true;

          const items = [];
          if (depCheck.dependencies.rooms && depCheck.dependencies.rooms.length > 0) {
            items.push(`• Used as Preferred Entrance by ${depCheck.dependencies.rooms.length} room(s): ${depCheck.dependencies.rooms.map(r => `${r.roomNumber} (${r.name})`).join(', ')}`);
          }
          if (depCheck.dependencies.edges && depCheck.dependencies.edges.length > 0) {
            items.push(`• Connected to ${depCheck.dependencies.edges.length} walking route segment(s): ${depCheck.dependencies.edges.map(e => `${e.fromName} ➔ ${e.toName}`).join(', ')}`);
          }
          if (depCheck.dependencies.entranceConnections && depCheck.dependencies.entranceConnections.length > 0) {
            items.push(`• Linked in Entrance Connection: ${depCheck.dependencies.entranceConnections.join(', ')}`);
          }
          reasonsBox.innerHTML = items.join('<br>');
        } else {
          blockedBox.style.display = 'none';
          clearBox.style.display = 'block';
          confirmBtn.disabled = false;
        }
      } else {
        // Room deletion check
        const depCheck = await API.getRoomDependencies(id);
        loadingBox.style.display = 'none';

        if (depCheck && depCheck.hasDependencies) {
          blockedBox.style.display = 'block';
          clearBox.style.display = 'none';
          confirmBtn.disabled = true;

          const items = [];
          if (depCheck.dependencies.indoorEdges && depCheck.dependencies.indoorEdges.length > 0) {
            items.push(`• Connected to ${depCheck.dependencies.indoorEdges.length} indoor corridor link(s) on Floor Plan`);
          }
          if (depCheck.dependencies.entranceConnections && depCheck.dependencies.entranceConnections.length > 0) {
            items.push(`• Referenced in Arrival Entrance Mapping: ${depCheck.dependencies.entranceConnections.join(', ')}`);
          }
          reasonsBox.innerHTML = items.join('<br>');
        } else {
          blockedBox.style.display = 'none';
          clearBox.style.display = 'block';
          confirmBtn.disabled = false;
        }
      }
    } catch (err) {
      loadingBox.style.display = 'none';
      blockedBox.style.display = 'block';
      reasonsBox.textContent = err.message || 'Error checking dependencies.';
      confirmBtn.disabled = true;
    }
  },

  async executeDeleteLocation() {
    if (!this.pendingDelete) return;
    const { id, kind, name } = this.pendingDelete;

    try {
      if (kind === 'outdoor') {
        await API.deleteLandmark(id);
      } else {
        await API.deleteRoom(id);
      }

      window.showAppToast(`Location "${name}" was successfully deleted.`, 'info');
      this.closeModal('modal-delete-location');
      this.pendingDelete = null;

      await this.loadAllAdminData();
      if (window.App) await window.App.loadCampusData();
    } catch (err) {
      window.showAppToast(err.message, 'danger');
    }
  },

  // ========================================================
  // 2. FLOOR PLANS TAB (Floor 2 & Floor 3)
  // ========================================================
  renderFloorPlansTab() {
    const f2Plan = this.floorPlans.find(fp => fp.floorLevel === 2);
    const f3Plan = this.floorPlans.find(fp => fp.floorLevel === 3);

    const f2Img = document.getElementById('admin-preview-img-f2');
    const f3Img = document.getElementById('admin-preview-img-f3');

    if (f2Img && f2Plan && f2Plan.image) {
      f2Img.src = f2Plan.image;
    }
    if (f3Img && f3Plan && f3Plan.image) {
      f3Img.src = f3Plan.image;
    }
  },

  previewFloorPlan(floor) {
    if (window.App) {
      window.App.switchSidebarTab('floorplan');
      window.FloorPlanViewer.loadFloor(floor);
      window.navigateTo('/campus');
    }
  },

  // ========================================================
  // 3. WALKING PATHS STUDIO (Outdoor, Floor 2, Floor 3 Polylines)
  // ========================================================
  switchPathLayer(layer) {
    this.activePathLayer = layer;
    this.cancelPathDrawing();

    document.querySelectorAll('.path-layer-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.layer === layer);
    });

    const outBox = document.getElementById('admin-outdoor-path-map');
    const inBox = document.getElementById('admin-indoor-path-editor');
    const listTitle = document.getElementById('admin-paths-list-title');

    if (layer === 'outdoor') {
      if (outBox) outBox.style.display = 'block';
      if (inBox) inBox.style.display = 'none';
      if (listTitle) listTitle.textContent = 'Outdoor Walking Paths (Satellite Layer)';
      this.initAdminOutdoorMap();
    } else {
      if (outBox) outBox.style.display = 'none';
      if (inBox) inBox.style.display = 'block';
      const floorNum = layer === 'floor-2' ? 2 : 3;
      if (listTitle) listTitle.textContent = `Floor ${floorNum} Corridors & Lobby Approaches`;

      const plan = this.floorPlans.find(fp => fp.floorLevel === floorNum);
      const img = document.getElementById('admin-path-floor-img');
      if (img) {
        img.src = (plan && plan.image) ? plan.image : `/assets/floor${floorNum}.jpeg`;
      }
      this.renderIndoorPathsOnAdminBlueprint();
    }

    this.renderLayerPathsList();
  },

  renderPathsManager() {
    this.renderPathDiagnostics();
    this.renderLayerPathsList();
    if (this.activePathLayer === 'outdoor') {
      this.renderOutdoorPathsOnAdminMap();
    } else {
      this.renderIndoorPathsOnAdminBlueprint();
    }
  },

  renderPathDiagnostics() {
    const box = document.getElementById('admin-path-diagnostics-box');
    if (!box) return;

    const flags = (this.diagnostics && this.diagnostics.flaggedConnections) || [];
    if (flags.length === 0) {
      box.style.display = 'none';
      return;
    }

    box.style.display = 'block';
    box.innerHTML = `
      <div style="font-weight:800; color:#9a3412; margin-bottom:6px; display:flex; align-items:center; gap:6px;">
        <span>⚠️</span>
        <span>Map Connections & Review Flags (${flags.length})</span>
      </div>
      <div style="display:flex; flex-direction:column; gap:6px;">
        ${flags.map(f => `
          <div style="background:#ffffff; border-left:3px solid ${f.type === 'confirmation_needed' ? '#0284c7' : '#ea580c'}; padding:6px 10px; border-radius:4px;">
            <strong style="color:#0f172a;">[${f.layer.toUpperCase()}] ${f.name}:</strong>
            <span style="color:#475569;">${f.message}</span>
          </div>
        `).join('')}
      </div>
    `;
  },

  initAdminOutdoorMap() {
    const container = document.getElementById('admin-outdoor-path-map');
    if (!container || typeof L === 'undefined') return;

    if (!this.adminOutdoorMap) {
      this.adminOutdoorMap = L.map(container, {
        center: [15.85625, 74.57745],
        zoom: 18,
        maxZoom: 21,
        minZoom: 15
      });

      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'AMBIT Belagavi | Imagery © Esri',
        maxZoom: 20
      }).addTo(this.adminOutdoorMap);

      const imageBounds = [
        [15.8540, 74.5745],
        [15.8580, 74.5795]
      ];
      L.imageOverlay('/assets/campus-satellite.png', imageBounds, { opacity: 0.85, interactive: false }).addTo(this.adminOutdoorMap);

      this.adminOutdoorLayersGroup = L.layerGroup().addTo(this.adminOutdoorMap);

      this.adminOutdoorMap.on('click', (e) => {
        if (this.isAttachingLocation) {
          this.handlePathAttachmentClick({ lat: e.latlng.lat, lng: e.latlng.lng });
          return;
        }
        if (this.isDrawingPath && this.activePathLayer === 'outdoor') {
          this.drawingPoints.push({ lat: e.latlng.lat, lng: e.latlng.lng });
          this.renderOutdoorPathsOnAdminMap();
        }
      });
    }

    setTimeout(() => {
      this.adminOutdoorMap.invalidateSize();
      this.renderOutdoorPathsOnAdminMap();
    }, 150);
  },

  renderOutdoorPathsOnAdminMap() {
    if (!this.adminOutdoorMap || !this.adminOutdoorLayersGroup) return;
    this.adminOutdoorLayersGroup.clearLayers();

    // 1. Render saved outdoor paths as blue walkable lines
    const outPaths = (this.walkwayPaths || []).filter(p => p.layer === 'outdoor');
    outPaths.forEach(p => {
      if (this.editingPathId === p.id) return; // Rendered separately as editable preview
      const latlngs = (p.coordinates || []).map(pt => [pt.lat, pt.lng]);
      if (latlngs.length < 2) return;

      const poly = L.polyline(latlngs, {
        color: '#2563eb',
        weight: 5,
        opacity: 0.85
      }).addTo(this.adminOutdoorLayersGroup);
      poly.bindPopup(`<strong>${p.name}</strong><br><button class="btn btn-secondary btn-sm" onclick="AdminController.editPath('${p.id}')">Edit Path</button>`);
    });

    // 2. Render outdoor landmark pins
    (this.landmarks || []).forEach(lm => {
      if (!lm.lat || !lm.lng) return;
      const color = lm.category === 'gate' ? '#0284c7' : lm.category === 'entrance' ? '#16a34a' : '#c53b1c';
      const icon = L.divIcon({
        className: 'admin-lm-pin',
        html: `<div style="background:${color}; color:#fff; padding:2px 6px; border-radius:10px; border:2px solid #fff; font-size:10px; font-weight:700; white-space:nowrap; box-shadow:0 2px 6px rgba(0,0,0,0.4);">${lm.name}</div>`,
        iconSize: [80, 20],
        iconAnchor: [40, 10]
      });
      L.marker([lm.lat, lm.lng], { icon }).addTo(this.adminOutdoorLayersGroup);
    });

    // 3. Render active drawing / editing path preview
    if (this.isDrawingPath && this.activePathLayer === 'outdoor' && this.drawingPoints.length > 0) {
      const latlngs = this.drawingPoints.map(pt => [pt.lat, pt.lng]);
      if (latlngs.length >= 2) {
        L.polyline(latlngs, {
          color: '#eab308',
          weight: 5,
          dashArray: '8, 6'
        }).addTo(this.adminOutdoorLayersGroup);
      }

      latlngs.forEach((pt, idx) => {
        const marker = L.circleMarker(pt, {
          radius: 6,
          fillColor: '#eab308',
          color: '#0f172a',
          weight: 2,
          fillOpacity: 1
        }).addTo(this.adminOutdoorLayersGroup);
        marker.bindTooltip(`Point ${idx + 1}`);
      });
    }
  },

  renderIndoorPathsOnAdminBlueprint() {
    const svgOverlay = document.getElementById('admin-path-svg-overlay');
    const pinsLayer = document.getElementById('admin-path-pins-layer');
    if (!svgOverlay || !pinsLayer) return;

    svgOverlay.innerHTML = '';
    pinsLayer.innerHTML = '';

    const layer = this.activePathLayer; // 'floor-2' or 'floor-3'
    const floorNum = layer === 'floor-2' ? 2 : 3;

    // 1. Render saved floor paths
    const floorPaths = (this.walkwayPaths || []).filter(p => p.layer === layer);
    floorPaths.forEach(p => {
      if (this.editingPathId === p.id) return;
      const pts = p.coordinates || [];
      if (pts.length < 2) return;

      const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
      const ptStr = pts.map(pt => `${pt.x * 10},${pt.y * 10}`).join(' ');
      polyline.setAttribute('points', ptStr);
      polyline.setAttribute('fill', 'none');
      polyline.setAttribute('stroke', '#2563eb');
      polyline.setAttribute('stroke-width', '5');
      polyline.setAttribute('stroke-linecap', 'round');
      polyline.setAttribute('stroke-linejoin', 'round');
      svgOverlay.appendChild(polyline);
    });

    // 2. Render active drawing / editing path
    if (this.isDrawingPath && this.activePathLayer === layer && this.drawingPoints.length > 0) {
      if (this.drawingPoints.length >= 2) {
        const polyline = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        const ptStr = this.drawingPoints.map(pt => `${pt.x * 10},${pt.y * 10}`).join(' ');
        polyline.setAttribute('points', ptStr);
        polyline.setAttribute('fill', 'none');
        polyline.setAttribute('stroke', '#eab308');
        polyline.setAttribute('stroke-width', '5');
        polyline.setAttribute('stroke-dasharray', '10 6');
        svgOverlay.appendChild(polyline);
      }

      this.drawingPoints.forEach((pt, idx) => {
        const dot = document.createElement('div');
        dot.style.cssText = `position:absolute; left:${pt.x}%; top:${pt.y}%; transform:translate(-50%,-50%); width:12px; height:12px; border-radius:50%; background:#eab308; border:2px solid #0f172a; box-shadow:0 0 6px rgba(0,0,0,0.5);`;
        dot.title = `Point ${idx + 1}`;
        pinsLayer.appendChild(dot);
      });
    }

    // 3. Render rooms & lobbies pins on this floor
    const floorRooms = (this.rooms || []).filter(r => r.floor === floorNum && r.coordX !== null);
    floorRooms.forEach(r => {
      const pin = document.createElement('div');
      pin.style.cssText = `position:absolute; left:${r.coordX}%; top:${r.coordY}%; transform:translate(-50%,-50%); background:#c53b1c; color:#fff; padding:2px 6px; border-radius:8px; border:1px solid #fff; font-size:9px; font-weight:700; white-space:nowrap; box-shadow:0 2px 4px rgba(0,0,0,0.4);`;
      pin.textContent = r.roomNumber ? `${r.roomNumber}` : r.name;
      pinsLayer.appendChild(pin);
    });
  },

  renderLayerPathsList() {
    const container = document.getElementById('admin-paths-list');
    const countBadge = document.getElementById('count-layer-paths');
    if (!container) return;

    const layerPaths = (this.walkwayPaths || []).filter(p => p.layer === this.activePathLayer);
    if (countBadge) countBadge.textContent = `${layerPaths.length} Paths`;

    container.innerHTML = '';
    if (layerPaths.length === 0) {
      container.innerHTML = `
        <div style="padding:1.25rem; text-align:center; color:var(--text-muted); font-size:0.85rem;">
          No paths drawn on this layer yet. Click "✏️ Draw New Path" above to trace paths directly on the map.
        </div>
      `;
      return;
    }

    layerPaths.forEach(p => {
      const pts = p.coordinates || [];
      const attachedCount = (p.attachedLocations || []).length;
      const div = document.createElement('div');
      div.className = 'directory-item';
      div.innerHTML = `
        <div class="dir-item-left">
          <div class="dir-item-title">${p.name}</div>
          <div class="dir-item-sub">
            ${pts.length} traced points • ${attachedCount > 0 ? attachedCount + ' attached location(s)' : 'Auto-connects where paths meet'}
          </div>
        </div>
        <div class="dir-item-action" style="display:flex; gap:6px;">
          <button class="btn btn-secondary btn-sm" onclick="AdminController.editPath('${p.id}')">✏️ Edit</button>
          <button class="btn btn-danger btn-sm" onclick="AdminController.deletePath('${p.id}', '${p.name.replace(/'/g, "\\'")}')">🗑️ Delete</button>
        </div>
      `;
      container.appendChild(div);
    });
  },

  startDrawingPath() {
    this.isAttachingLocation = false;
    this.isDrawingPath = true;
    this.editingPathId = null;
    this.drawingPoints = [];

    document.getElementById('new-path-name').value = '';
    document.getElementById('path-drawing-active-controls').style.display = 'flex';
    document.getElementById('path-draw-instructions').textContent = 'Click points along the walkway on the map below, then click "💾 Save Path".';

    if (this.activePathLayer === 'outdoor') this.renderOutdoorPathsOnAdminMap();
    else this.renderIndoorPathsOnAdminBlueprint();
  },

  editPath(pathId) {
    const p = (this.walkwayPaths || []).find(item => item.id === pathId);
    if (!p) return;

    this.isAttachingLocation = false;
    this.isDrawingPath = true;
    this.editingPathId = p.id;
    this.drawingPoints = JSON.parse(JSON.stringify(p.coordinates || []));

    document.getElementById('new-path-name').value = p.name;
    document.getElementById('path-drawing-active-controls').style.display = 'flex';
    document.getElementById('path-draw-instructions').textContent = `Editing "${p.name}": Click map to extend points or Undo last point, then click Save.`;

    if (this.activePathLayer === 'outdoor') this.renderOutdoorPathsOnAdminMap();
    else this.renderIndoorPathsOnAdminBlueprint();
  },

  undoLastPathPoint() {
    if (this.drawingPoints.length > 0) {
      this.drawingPoints.pop();
      if (this.activePathLayer === 'outdoor') this.renderOutdoorPathsOnAdminMap();
      else this.renderIndoorPathsOnAdminBlueprint();
    }
  },

  async saveCurrentPath() {
    if (this.drawingPoints.length < 2) {
      window.showAppToast('Please click at least 2 points on the map to form a path.', 'warning');
      return;
    }

    const name = document.getElementById('new-path-name').value.trim() || `${this.activePathLayer.toUpperCase()} Path`;
    try {
      await API.saveWalkwayPath({
        name,
        layer: this.activePathLayer,
        coordinates: this.drawingPoints
      }, this.editingPathId);

      window.showAppToast(`Path "${name}" saved and junctions automatically compiled!`, 'success');
      this.cancelPathDrawing();
      await this.loadAllAdminData();
      if (window.App) await window.App.loadCampusData();
    } catch (err) {
      window.showAppToast(err.message, 'danger');
    }
  },

  cancelPathDrawing() {
    this.isDrawingPath = false;
    this.isAttachingLocation = false;
    this.editingPathId = null;
    this.drawingPoints = [];

    const controls = document.getElementById('path-drawing-active-controls');
    if (controls) controls.style.display = 'none';
    const inst = document.getElementById('path-draw-instructions');
    if (inst) inst.textContent = 'Click "Draw New Path" to trace routes directly on the map.';

    if (this.activePathLayer === 'outdoor') this.renderOutdoorPathsOnAdminMap();
    else this.renderIndoorPathsOnAdminBlueprint();
  },

  async deletePath(id, name) {
    if (!confirm(`Delete path "${name}"? Connected routes will automatically recalculate.`)) return;
    try {
      await API.deleteWalkwayPath(id);
      window.showAppToast(`Path "${name}" deleted.`, 'info');
      await this.loadAllAdminData();
      if (window.App) await window.App.loadCampusData();
    } catch (err) {
      window.showAppToast(err.message, 'danger');
    }
  },

  openAttachLocationModal() {
    const sel = document.getElementById('attach-location-select');
    if (!sel) return;
    sel.innerHTML = '';

    if (this.activePathLayer === 'outdoor') {
      (this.landmarks || []).forEach(lm => {
        sel.innerHTML += `<option value="lm:${lm.id}">[Outdoor] ${lm.name} (${lm.category})</option>`;
      });
    } else {
      const floorNum = this.activePathLayer === 'floor-2' ? 2 : 3;
      (this.rooms || []).filter(r => r.floor === floorNum).forEach(r => {
        sel.innerHTML += `<option value="rm:${r.id}">[Floor ${floorNum} Room] ${r.roomNumber || ''} ${r.name}</option>`;
      });
    }

    this.openModal('modal-attach-location');
  },

  confirmAttachLocationPick() {
    const val = document.getElementById('attach-location-select')?.value;
    if (!val) return;
    this.attachingLocationId = val;
    this.isAttachingLocation = true;
    this.isDrawingPath = false;

    this.closeModal('modal-attach-location');
    document.getElementById('path-draw-instructions').textContent = 'Click the exact doorway / gate point on the map where this location joins a path.';
    window.showAppToast('Click on the map where the location/doorway meets a path.', 'info');
  },

  async handlePathAttachmentClick(coords) {
    if (!this.attachingLocationId) return;
    const [kind, id] = this.attachingLocationId.split(':');
    this.isAttachingLocation = false;
    this.attachingLocationId = null;

    try {
      if (kind === 'lm') {
        await API.saveLandmark({ lat: coords.lat, lng: coords.lng }, id);
        window.showAppToast('Outdoor location attached to path coordinates!', 'success');
      } else if (kind === 'rm') {
        await API.saveRoom({ coordX: coords.x, coordY: coords.y }, id);
        window.showAppToast('Room doorway attached to floor path!', 'success');
      }
      document.getElementById('path-draw-instructions').textContent = 'Click "Draw New Path" to trace routes directly on the map.';
      await this.loadAllAdminData();
      if (window.App) await window.App.loadCampusData();
    } catch (err) {
      window.showAppToast(err.message, 'danger');
    }
  },

  // Modal helpers
  openModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'flex';
  },

  closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  }
};