// ========================================================
// AMBIT Campus Navigator - Map Engine
// Supports Google Maps JavaScript API (Satellite & Roadmap)
// With Seamless High-Fidelity Satellite Leaflet Fallback
// ========================================================

const CampusMap = {
  mode: null, // 'google' or 'leaflet'
  googleMap: null,
  leafletMap: null,
  
  // Data
  config: null,
  landmarks: [],
  activeMarkers: [],
  routePolyline: null,
  
  // Geolocation
  watchId: null,
  isTracking: false,
  userLocation: null, // { lat, lng, accuracy }
  userMarker: null,
  userAccuracyCircle: null,

  // Campus Default Coordinates (AMBIT Belagavi)
  defaultCenter: { lat: 15.85625, lng: 74.57745 },
  defaultZoom: 18,

  async init(config, landmarks) {
    this.config = config;
    this.landmarks = landmarks;

    if (config.centerLat && config.centerLng) {
      this.defaultCenter = { lat: config.centerLat, lng: config.centerLng };
    }
    if (config.defaultZoom) {
      this.defaultZoom = config.defaultZoom;
    }

    const container = document.getElementById('outdoor-map');
    if (!container) return;

    const requestedProvider = (config.mapProvider || 'google').toLowerCase();

    // Leaflet explicitly requested via MAP_PROVIDER=leaflet
    if (requestedProvider === 'leaflet') {
      this.initLeafletMap(container);
      this.mode = 'leaflet';
      this.updateNoticeBanner('Campus Map Mode: Leaflet Satellite (Configured via MAP_PROVIDER=leaflet)');
    }
    // Google Maps requested (default)
    else if (config.hasGoogleMapsKey && config.googleMapsKey) {
      try {
        await this.loadGoogleMapsScript(config.googleMapsKey);
        this.initGoogleMap(container);
        this.mode = 'google';
        this.updateNoticeBanner('Google Maps Active (Satellite & Street Views)');
      } catch (err) {
        console.warn('Google Maps failed to initialize, falling back to Leaflet Satellite map:', err);
        this.initLeafletMap(container);
        this.mode = 'leaflet';
        this.updateNoticeBanner('Campus Satellite Mode (Google Maps unavailable • Check API key and domain restrictions)');
      }
    } else {
      // No Google Maps key provided - run graceful Leaflet Satellite fallback
      this.initLeafletMap(container);
      this.mode = 'leaflet';
      this.updateNoticeBanner('Campus Map Mode (Satellite) • Set GOOGLE_MAPS_API_KEY in hosting environment to enable Google Maps');
    }

    this.renderLandmarkMarkers();
    this.renderCampusRoads();
  },

  updateNoticeBanner(text) {
    const banner = document.getElementById('map-notice-banner');
    if (banner) {
      banner.innerHTML = `<span class="dot"></span><span>${text}</span>`;
    }
  },

  loadGoogleMapsScript(apiKey) {
    return new Promise((resolve, reject) => {
      if (window.google && window.google.maps) {
        return resolve();
      }
      window.gm_authFailure = () => {
        console.warn('Google Maps authentication failed (gm_authFailure). Falling back to Leaflet Satellite map.');
        this.handleGoogleAuthFailure();
      };
      const script = document.createElement('script');
      script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=geometry,places`;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = (e) => reject(e);
      document.head.appendChild(script);
    });
  },

  handleGoogleAuthFailure() {
    const container = document.getElementById('outdoor-map');
    if (!container) return;
    this.clearMarkers();
    container.innerHTML = '';
    this.initLeafletMap(container);
    this.mode = 'leaflet';
    this.renderLandmarkMarkers();
    this.updateNoticeBanner('Campus Satellite Mode (Google Maps Key entered • Ensure Maps JS API & billing are enabled in Google Cloud Console)');
  },

  // ------------------- GOOGLE MAPS INITIALIZATION -------------------
  initGoogleMap(container) {
    this.googleMap = new google.maps.Map(container, {
      center: this.defaultCenter,
      zoom: this.defaultZoom,
      mapTypeId: google.maps.MapTypeId.HYBRID, // Satellite with road labels
      mapTypeControl: true,
      mapTypeControlOptions: {
        style: google.maps.MapTypeControlStyle.HORIZONTAL_BAR,
        position: google.maps.ControlPosition.TOP_RIGHT
      },
      fullscreenControl: false,
      streetViewControl: false,
      zoomControl: true,
      zoomControlOptions: {
        position: google.maps.ControlPosition.RIGHT_CENTER
      }
    });

    // Map click event
    this.googleMap.addListener('click', (e) => {
      if (window.onMapLocationClick) {
        window.onMapLocationClick({
          lat: e.latLng.lat(),
          lng: e.latLng.lng()
        });
      }
    });
  },

  // ------------------- LEAFLET SATELLITE FALLBACK INITIALIZATION -------------------
  initLeafletMap(container) {
    if (typeof L === 'undefined') {
      console.error('Leaflet library is required for map fallback.');
      return;
    }

    this.leafletMap = L.map(container, {
      center: [this.defaultCenter.lat, this.defaultCenter.lng],
      zoom: this.defaultZoom,
      maxZoom: 21,
      minZoom: 15,
      zoomControl: false
    });

    L.control.zoom({ position: 'bottomright' }).addTo(this.leafletMap);

    // Hybrid tiles layer (ESRI World Imagery Satellite + OSM labels)
    const satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'AMBIT Belagavi | Imagery © Esri & Maxar',
      maxZoom: 20
    });

    const streetLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 20
    });

    // Base layers control
    satelliteLayer.addTo(this.leafletMap);

    // Overlay Campus Satellite Plan if within view bounds
    const imageBounds = [
      [15.8540, 74.5745],
      [15.8580, 74.5795]
    ];
    this.satelliteOverlayLayer = L.imageOverlay('/assets/campus-satellite.png', imageBounds, {
      opacity: 0.85,
      interactive: false
    }).addTo(this.leafletMap);

    // Overlay User's Annotated Red Roads Sketch Layer (Toggled via button)
    this.sketchOverlayLayer = L.imageOverlay('/assets/campus-annotated-roads.jpg', imageBounds, {
      opacity: 0.85,
      interactive: false
    });

    // Click handler
    this.leafletMap.on('click', (e) => {
      if (window.onMapLocationClick) {
        window.onMapLocationClick({
          lat: e.latlng.lat,
          lng: e.latlng.lng
        });
      }
    });

    // Render campus red road network
    this.renderCampusRoads();
  },

  // Toggle user's hand-drawn red sketch overlay
  toggleSketchOverlay() {
    if (!this.leafletMap) return;
    this.showSketch = !this.showSketch;
    const btn = document.getElementById('btn-toggle-sketch');
    if (this.showSketch) {
      if (this.satelliteOverlayLayer) this.leafletMap.removeLayer(this.satelliteOverlayLayer);
      this.sketchOverlayLayer.addTo(this.leafletMap);
      if (btn) btn.classList.add('active');
      this.showToast('Displaying User Red Roads Sketch Overlay (Locations 1-9)', 'info');
    } else {
      this.leafletMap.removeLayer(this.sketchOverlayLayer);
      if (this.satelliteOverlayLayer) this.satelliteOverlayLayer.addTo(this.leafletMap);
      if (btn) btn.classList.remove('active');
      this.showToast('Displaying Standard Campus Satellite View', 'info');
    }
  },

  // Public outdoor map hides the full path network; only requested routes are drawn.
  renderCampusRoads() {
    if (this.roadLayer) {
      if (this.mode === 'google') this.roadLayer.forEach(p => p.setMap(null));
      else if (this.mode === 'leaflet' && this.leafletMap) this.leafletMap.removeLayer(this.roadLayer);
      this.roadLayer = null;
    }
  },

  // ------------------- MARKERS RENDERING -------------------
  clearMarkers() {
    if (this.mode === 'google') {
      this.activeMarkers.forEach(m => m.setMap(null));
    } else if (this.mode === 'leaflet') {
      this.activeMarkers.forEach(m => this.leafletMap.removeLayer(m));
    }
    this.activeMarkers = [];
  },

  getCategoryColor(category) {
    switch (category) {
      case 'gate': return '#0284c7'; // Blue
      case 'entrance': return '#16a34a'; // Green
      case 'facility': return '#c53b1c'; // AMBIT Rust Vermilion
      case 'department': return '#7c3aed'; // Purple
      default: return '#c53b1c';
    }
  },

  getCategoryIcon(category) {
    switch (category) {
      case 'gate': return '🚪';
      case 'entrance': return '🏛️';
      case 'facility': return '📍';
      case 'department': return '🏢';
      default: return '📍';
    }
  },

  renderLandmarkMarkers(filteredLandmarks = null) {
    this.clearMarkers();
    const list = filteredLandmarks || this.landmarks;

    list.forEach(lm => {
      if (!lm.lat || !lm.lng) return;

      const color = this.getCategoryColor(lm.category);
      const iconEmoji = this.getCategoryIcon(lm.category);
      const hasNumber = lm.number !== undefined && lm.number !== null;

      if (this.mode === 'google' && window.google) {
        // Google Maps custom pin with number label
        const marker = new google.maps.Marker({
          position: { lat: lm.lat, lng: lm.lng },
          map: this.googleMap,
          title: lm.name,
          label: {
            text: hasNumber ? String(lm.number) : iconEmoji,
            color: hasNumber ? '#ffffff' : '#000000',
            fontWeight: 'bold',
            fontSize: hasNumber ? '15px' : '14px'
          }
        });

        const infoWindow = new google.maps.InfoWindow({
          content: this.createPopupHtml(lm)
        });

        marker.addListener('click', () => {
          infoWindow.open(this.googleMap, marker);
          this.onLandmarkSelected(lm);
        });

        this.activeMarkers.push(marker);
      } else if (this.mode === 'leaflet' && this.leafletMap) {
        // Leaflet custom white circle icon with number matching user sketch!
        let htmlIcon;
        if (hasNumber) {
          htmlIcon = `<div style="background:#ffffff; color:#b91c1c; font-weight:900; width:34px; height:34px; border-radius:50%; border:3px solid #dc2626; box-shadow:0 4px 12px rgba(0,0,0,0.5); display:flex; align-items:center; justify-content:center; font-size:16px; cursor:pointer;">${lm.number}</div>`;
        } else {
          htmlIcon = `<div style="background:${color}; width:32px; height:32px; border-radius:50%; border:3px solid #ffffff; box-shadow:0 3px 8px rgba(0,0,0,0.4); display:flex; align-items:center; justify-content:center; font-size:14px; cursor:pointer;">${iconEmoji}</div>`;
        }

        const customIcon = L.divIcon({
          className: 'custom-campus-pin',
          html: htmlIcon,
          iconSize: [34, 34],
          iconAnchor: [17, 17]
        });

        const marker = L.marker([lm.lat, lm.lng], { icon: customIcon }).addTo(this.leafletMap);
        marker.bindPopup(this.createPopupHtml(lm));

        marker.on('click', () => {
          this.onLandmarkSelected(lm);
        });

        this.activeMarkers.push(marker);
      }
    });
  },

  createPopupHtml(lm) {
    if (lm.category === 'entrance') {
      const bldg = lm.buildingName || 'AMBIT Main Academic Block';
      const isBack = (lm.name || '').toLowerCase().includes('back') || (lm.name || '').toLowerCase().includes('entrance 2');
      const f2Label = isBack ? 'Floor 2 (Lobby beside Chemistry Lab)' : 'Floor 2 (Lobby beside Boys CR)';
      const f3Label = isBack ? 'Floor 3 (Lobby beside Language Lab)' : 'Floor 3 (Lobby beside Research Center)';

      return `
        <div style="font-family:inherit; min-width:260px; max-width:300px; padding:6px;">
          <div style="font-size:11px; text-transform:uppercase; font-weight:800; color:#16a34a; margin-bottom:2px;">
            🏛️ Campus Building Entrance
          </div>
          <h4 style="margin:0 0 4px 0; font-size:16px; color:#0f172a; font-weight:800;">${lm.displayName || lm.name}</h4>
          <div style="font-size:12px; color:#475569; margin-bottom:8px; font-weight:600;">
            ${bldg}
          </div>
          <p style="margin:0 0 10px 0; font-size:12px; color:#64748b; line-height:1.4;">
            ${lm.description || 'Access academic departments, lecture halls, and facilities across multiple levels.'}
          </p>

          <div style="font-size:11px; font-weight:700; color:#0f172a; text-transform:uppercase; margin-bottom:6px;">
            Open Building Floor Plans:
          </div>
          <div style="display:flex; flex-direction:column; gap:6px; margin-bottom:10px;">
            <button onclick="App.openFloorFromEntrance('${lm.id}', 2)" style="background:#0f766e; color:#ffffff; border:none; padding:8px 12px; border-radius:8px; font-weight:700; font-size:11px; cursor:pointer; text-align:left; display:flex; justify-content:space-between; align-items:center;">
              <span>🏢 ${f2Label}</span>
              <span>➔</span>
            </button>
            <button onclick="App.openFloorFromEntrance('${lm.id}', 3)" style="background:#0b1d34; color:#ffffff; border:none; padding:8px 12px; border-radius:8px; font-weight:700; font-size:11px; cursor:pointer; text-align:left; display:flex; justify-content:space-between; align-items:center;">
              <span>🏢 ${f3Label}</span>
              <span>➔</span>
            </button>
          </div>

          <button onclick="window.setRouteDestination('${lm.id}')" style="background:#c53b1c; color:#fff; border:none; padding:6px 14px; border-radius:20px; font-weight:700; font-size:12px; cursor:pointer; width:100%;">
            🚶 Walking Directions to Entrance
          </button>
        </div>
      `;
    }

    return `
      <div style="font-family:inherit; min-width:210px; max-width:260px; padding:4px;">
        <div style="font-size:11px; text-transform:uppercase; font-weight:700; color:${this.getCategoryColor(lm.category)}; margin-bottom:2px;">
          ${lm.categoryLabel || lm.category}
        </div>
        <h4 style="margin:0 0 6px 0; font-size:15px; color:#0f172a; font-weight:800;">${lm.name}</h4>
        <p style="margin:0 0 10px 0; font-size:12px; color:#64748b; line-height:1.4;">${lm.description || 'Verified campus destination.'}</p>
        <button onclick="window.setRouteDestination('${lm.id}')" style="background:#c53b1c; color:#fff; border:none; padding:6px 14px; border-radius:20px; font-weight:700; font-size:12px; cursor:pointer; width:100%;">
          Get Directions Here
        </button>
      </div>
    `;
  },

  onLandmarkSelected(lm) {
    if (window.onSelectCampusPlace) {
      window.onSelectCampusPlace(lm);
    }
  },

  panTo(lat, lng, zoom = null) {
    if (this.mode === 'google' && this.googleMap) {
      this.googleMap.panTo({ lat, lng });
      if (zoom) this.googleMap.setZoom(zoom);
    } else if (this.mode === 'leaflet' && this.leafletMap) {
      this.leafletMap.setView([lat, lng], zoom || this.leafletMap.getZoom(), { animate: true });
    }
  },

  // ------------------- LIVE GEOLOCATION WATCHER -------------------
  startLiveLocation() {
    if (!navigator.geolocation) {
      const msg = 'Geolocation is not supported by your browser.';
      this.showToast(msg, 'error');
      if (window.onLiveLocationError) {
        window.onLiveLocationError({ code: 0, message: msg });
      }
      return;
    }

    if (this.isTracking) {
      this.recenterLocation();
      return;
    }

    this.showToast('Requesting GPS location permissions...', 'info');

    const options = {
      enableHighAccuracy: true,
      timeout: 15000,
      maximumAge: 0
    };

    this.watchId = navigator.geolocation.watchPosition(
      (pos) => this.onLocationUpdate(pos),
      (err) => this.onLocationError(err),
      options
    );

    this.isTracking = true;
    this.updateTrackingButtonUI(true);
  },

  stopLiveLocation(silent = false) {
    if (this.watchId !== null) {
      navigator.geolocation.clearWatch(this.watchId);
      this.watchId = null;
    }

    this.isTracking = false;
    this.userLocation = null;
    this.updateTrackingButtonUI(false);

    if (this.mode === 'google') {
      if (this.userMarker) this.userMarker.setMap(null);
      if (this.userAccuracyCircle) this.userAccuracyCircle.setMap(null);
    } else if (this.mode === 'leaflet' && this.leafletMap) {
      if (this.userMarker) this.leafletMap.removeLayer(this.userMarker);
      if (this.userAccuracyCircle) this.leafletMap.removeLayer(this.userAccuracyCircle);
    }

    this.userMarker = null;
    this.userAccuracyCircle = null;

    if (!silent) {
      this.showToast('Live location stopped.', 'info');
    }

    if (window.onLiveLocationStopped) {
      window.onLiveLocationStopped();
    }
  },

  onLocationUpdate(pos) {
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const rawAccuracy = pos.coords.accuracy || 20;
    const accuracy = Math.round(rawAccuracy);

    let accuracyLevel = 'high';
    if (accuracy > 60) {
      accuracyLevel = 'low';
    } else if (accuracy > 25) {
      accuracyLevel = 'moderate';
    }

    this.userLocation = {
      lat,
      lng,
      accuracy,
      accuracyLevel,
      heading: pos.coords.heading,
      speed: pos.coords.speed,
      timestamp: pos.timestamp || Date.now()
    };

    // Update marker and accuracy circle on map
    this.renderUserLocationMarker(lat, lng, accuracy);

    // Update map top banner
    if (accuracyLevel === 'low') {
      this.updateNoticeBanner(`GPS Accuracy ~${accuracy}m (Weak Signal • Route approximate)`);
    } else {
      this.updateNoticeBanner(`Live GPS Location active (±${accuracy}m precision)`);
    }

    if (window.onLiveLocationUpdated) {
      window.onLiveLocationUpdated(this.userLocation);
    }
  },

  onLocationError(err) {
    let msg = '';
    switch (err.code) {
      case err.PERMISSION_DENIED:
        msg = 'Location permission denied. Please allow location access in your browser or select your starting point manually.';
        break;
      case err.POSITION_UNAVAILABLE:
        msg = 'GPS location unavailable. Please choose your starting point manually.';
        break;
      case err.TIMEOUT:
        msg = 'Location request timed out. Please retry or choose your starting point manually.';
        break;
      default:
        msg = 'Unable to acquire GPS location.';
    }

    this.showToast(msg, 'warning');
    this.stopLiveLocation(true);

    if (window.onLiveLocationError) {
      window.onLiveLocationError({
        code: err.code,
        message: msg,
        error: err
      });
    }
  },

  renderUserLocationMarker(lat, lng, accuracy) {
    if (this.mode === 'google' && this.googleMap) {
      if (!this.userMarker) {
        this.userMarker = new google.maps.Marker({
          position: { lat, lng },
          map: this.googleMap,
          icon: {
            path: google.maps.SymbolPath.CIRCLE,
            scale: 8,
            fillColor: '#0284c7',
            fillOpacity: 1,
            strokeColor: '#ffffff',
            strokeWeight: 3
          },
          title: 'My Location'
        });

        this.userAccuracyCircle = new google.maps.Circle({
          center: { lat, lng },
          radius: accuracy,
          map: this.googleMap,
          fillColor: '#38bdf8',
          fillOpacity: 0.15,
          strokeColor: '#0284c7',
          strokeOpacity: 0.4,
          strokeWeight: 1
        });
      } else {
        this.userMarker.setPosition({ lat, lng });
        this.userAccuracyCircle.setCenter({ lat, lng });
        this.userAccuracyCircle.setRadius(accuracy);
      }
    } else if (this.mode === 'leaflet' && this.leafletMap) {
      if (!this.userMarker) {
        const blueIcon = L.divIcon({
          className: 'user-blue-dot',
          html: `<div style="width:18px; height:18px; border-radius:50%; background:#0284c7; border:3px solid #ffffff; box-shadow:0 0 10px #0284c7;"></div>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9]
        });

        this.userMarker = L.marker([lat, lng], { icon: blueIcon, zIndexOffset: 1000 }).addTo(this.leafletMap);
        this.userAccuracyCircle = L.circle([lat, lng], {
          radius: accuracy,
          color: '#0284c7',
          fillColor: '#38bdf8',
          fillOpacity: 0.15,
          weight: 1
        }).addTo(this.leafletMap);
      } else {
        this.userMarker.setLatLng([lat, lng]);
        this.userAccuracyCircle.setLatLng([lat, lng]);
        this.userAccuracyCircle.setRadius(accuracy);
      }
    }
  },

  recenterLocation() {
    if (this.userLocation) {
      this.panTo(this.userLocation.lat, this.userLocation.lng, 19);
      this.showToast('Centered on your live location.', 'info');
    } else {
      this.panTo(this.defaultCenter.lat, this.defaultCenter.lng, this.defaultZoom);
      this.showToast('Centered on AMBIT Campus.', 'info');
    }
  },

  updateTrackingButtonUI(active) {
    const btn = document.getElementById('btn-track-location');
    if (btn) {
      if (active) {
        btn.classList.add('tracking');
        btn.title = 'Stop GPS Tracking';
      } else {
        btn.classList.remove('tracking');
        btn.title = 'Use My Location (Live GPS)';
      }
    }

    const btnUseLoc = document.getElementById('btn-use-my-location');
    const btnUseLocText = document.getElementById('btn-use-my-location-text');
    if (btnUseLoc) {
      if (active) {
        btnUseLoc.classList.add('btn-active-gps');
        if (btnUseLocText) btnUseLocText.textContent = 'Tracking Live Location';
      } else {
        btnUseLoc.classList.remove('btn-active-gps');
        if (btnUseLocText) btnUseLocText.textContent = 'Use My Location';
      }
    }
  },

  // ------------------- DRAW WALKING ROUTE POLYLINE -------------------
  drawRoute(coordinates) {
    this.clearRoute();

    if (!coordinates || coordinates.length < 2) return;

    if (this.mode === 'google' && this.googleMap) {
      const path = coordinates.map(c => ({ lat: c[0], lng: c[1] }));
      this.routePolyline = new google.maps.Polyline({
        path,
        geodesic: true,
        strokeColor: '#c53b1c', // Brand Vermilion Rust
        strokeOpacity: 0.9,
        strokeWeight: 6,
        map: this.googleMap
      });

      // Fit bounds to route
      const bounds = new google.maps.LatLngBounds();
      path.forEach(pt => bounds.extend(pt));
      this.googleMap.fitBounds(bounds, { top: 50, bottom: 50, left: 50, right: 50 });
    } else if (this.mode === 'leaflet' && this.leafletMap) {
      this.routePolyline = L.polyline(coordinates, {
        color: '#c53b1c',
        weight: 6,
        opacity: 0.9,
        dashArray: '8, 8',
        lineCap: 'round'
      }).addTo(this.leafletMap);

      this.leafletMap.fitBounds(this.routePolyline.getBounds(), { padding: [50, 50] });
    }
  },

  clearRoute() {
    if (this.mode === 'google' && this.routePolyline) {
      this.routePolyline.setMap(null);
      this.routePolyline = null;
    } else if (this.mode === 'leaflet' && this.routePolyline) {
      this.leafletMap.removeLayer(this.routePolyline);
      this.routePolyline = null;
    }
  },

  showToast(msg, type = 'info') {
    if (window.showAppToast) {
      window.showAppToast(msg, type);
    }
  }
};
