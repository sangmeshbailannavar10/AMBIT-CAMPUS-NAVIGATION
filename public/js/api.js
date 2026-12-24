// ========================================================
// AMBIT Campus Navigator - API Client
// ========================================================

const API = {
  TOKEN_KEY: 'ambit_auth_token',
  USER_KEY: 'ambit_auth_user',

  getToken() {
    return localStorage.getItem(this.TOKEN_KEY);
  },

  setToken(token) {
    if (token) {
      localStorage.setItem(this.TOKEN_KEY, token);
    } else {
      localStorage.removeItem(this.TOKEN_KEY);
    }
  },

  getUser() {
    try {
      const u = localStorage.getItem(this.USER_KEY);
      return u ? JSON.parse(u) : null;
    } catch (e) {
      return null;
    }
  },

  setUser(user) {
    if (user) {
      localStorage.setItem(this.USER_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(this.USER_KEY);
    }
  },

  clearAuth() {
    localStorage.removeItem(this.TOKEN_KEY);
    localStorage.removeItem(this.USER_KEY);
  },

  async request(endpoint, options = {}) {
    const url = endpoint.startsWith('http') ? endpoint : endpoint;
    const headers = {
      ...(options.headers || {})
    };

    // Attach token if present and not multipart
    const token = this.getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    if (!(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      if (options.body && typeof options.body === 'object') {
        options.body = JSON.stringify(options.body);
      }
    }

    try {
      const res = await fetch(url, { ...options, headers });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || data.message || `Request failed (${res.status})`);
      }
      return data;
    } catch (err) {
      console.error(`API Error on [${options.method || 'GET'}] ${endpoint}:`, err);
      throw err;
    }
  },

  // Public Campus Endpoints
  getCampusConfig() {
    return this.request('/api/campus/config');
  },

  getLandmarks() {
    return this.request('/api/campus/landmarks');
  },

  getRooms(params = {}) {
    const query = new URLSearchParams(params).toString();
    return this.request(`/api/campus/rooms${query ? '?' + query : ''}`);
  },

  getWalkwayPaths() {
    return this.request('/api/campus/walkway-paths');
  },

  getPaths() {
    return this.request('/api/campus/paths');
  },

  getIndoorPaths() {
    return this.request('/api/campus/indoor-paths');
  },

  getFloorPlans() {
    return this.request('/api/campus/floorplans');
  },

  calculateRoute(fromId, toId, userLocation = null) {
    return this.request('/api/campus/route', {
      method: 'POST',
      body: { fromId, toId, userLocation }
    });
  },

  // Auth Endpoints
  login(email, password) {
    return this.request('/api/auth/login', {
      method: 'POST',
      body: { email, password }
    });
  },

  register(name, email, password, department) {
    return this.request('/api/auth/register', {
      method: 'POST',
      body: { name, email, password, department }
    });
  },

  getCurrentUser() {
    return this.request('/api/auth/me');
  },

  forgotPassword(email) {
    return this.request('/api/auth/forgot-password', {
      method: 'POST',
      body: { email }
    });
  },

  resetPassword(email, code, newPassword) {
    return this.request('/api/auth/reset-password', {
      method: 'POST',
      body: { email, code, newPassword }
    });
  },

  logout() {
    this.clearAuth();
    return this.request('/api/auth/logout', { method: 'POST' }).catch(() => ({}));
  },

  // Admin Endpoints
  getAdminAudit() {
    return this.request('/api/admin/audit');
  },

  updateCampusConfig(configData) {
    return this.request('/api/admin/config', {
      method: 'POST',
      body: configData
    });
  },

  getAdminLandmarks() {
    return this.request('/api/admin/landmarks');
  },

  saveLandmark(landmark, id = null) {
    return this.request(id ? `/api/admin/landmarks/${id}` : '/api/admin/landmarks', {
      method: id ? 'PUT' : 'POST',
      body: landmark
    });
  },

  getLandmarkDependencies(id) {
    return this.request(`/api/admin/landmarks/${id}/dependencies`);
  },

  deleteLandmark(id, force = false) {
    return this.request(`/api/admin/landmarks/${id}${force ? '?force=true' : ''}`, {
      method: 'DELETE'
    });
  },

  getAdminRooms() {
    return this.request('/api/admin/rooms');
  },

  getRoomDependencies(id) {
    return this.request(`/api/admin/rooms/${id}/dependencies`);
  },

  saveRoom(room, id = null) {
    return this.request(id ? `/api/admin/rooms/${id}` : '/api/admin/rooms', {
      method: id ? 'PUT' : 'POST',
      body: room
    });
  },

  deleteRoom(id, force = false) {
    return this.request(`/api/admin/rooms/${id}${force ? '?force=true' : ''}`, {
      method: 'DELETE'
    });
  },

  getCategories() {
    return this.request('/api/campus/categories');
  },

  getEntranceConnections() {
    return this.request('/api/campus/entrance-connections');
  },

  resetCampusData() {
    return this.request('/api/admin/reset-campus-data', {
      method: 'POST'
    });
  },

  getAdminWalkwayPaths() {
    return this.request('/api/admin/walkway-paths');
  },

  getWalkwayPathDiagnostics() {
    return this.request('/api/admin/walkway-paths/diagnostics');
  },

  saveWalkwayPath(pathData, id = null) {
    return this.request(id ? `/api/admin/walkway-paths/${id}` : '/api/admin/walkway-paths', {
      method: id ? 'PUT' : 'POST',
      body: pathData
    });
  },

  deleteWalkwayPath(id) {
    return this.request(`/api/admin/walkway-paths/${id}`, {
      method: 'DELETE'
    });
  },

  getAdminPaths() {
    return this.request('/api/admin/paths');
  },

  getAdminIndoorPaths() {
    return this.request('/api/admin/indoor-paths');
  },

  uploadFloorPlan(formData) {
    return this.request('/api/admin/upload-floorplan', {
      method: 'POST',
      body: formData
    });
  },

  uploadLocationPhoto(formData) {
    return this.request('/api/admin/upload-location-photo', {
      method: 'POST',
      body: formData
    });
  },

  publishAll() {
    return this.request('/api/admin/publish-all', {
      method: 'POST'
    });
  }
};
