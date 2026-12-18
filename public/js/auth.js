// ========================================================
// AMBIT Campus Navigator - Authentication Controller
// User & Admin Login, Password Reset, Registration, Session State
// ========================================================

const AuthController = {
  currentUser: null,

  async init() {
    this.bindEvents();
    await this.checkCurrentSession();
  },

  async checkCurrentSession() {
    try {
      const data = await API.getCurrentUser();
      if (data && data.authenticated && data.user) {
        this.currentUser = data.user;
        API.setUser(data.user);
        this.updateNavUI(data.user);
      } else {
        this.currentUser = null;
        this.updateNavUI(null);
      }
    } catch (e) {
      this.currentUser = null;
      this.updateNavUI(null);
    }
  },

  updateNavUI(user) {
    const loginLink = document.getElementById('nav-login-link');
    const logoutLink = document.getElementById('nav-logout-link');
    const userContainer = document.getElementById('nav-user-container');
    const adminLink = document.getElementById('nav-admin-link');

    if (user) {
      if (loginLink) loginLink.style.display = 'none';
      if (logoutLink) logoutLink.style.display = 'inline-block';
      if (userContainer) {
        userContainer.style.display = 'flex';
        document.getElementById('nav-user-name').textContent = user.name.split(' ')[0];
        document.getElementById('nav-user-role').textContent = user.role.toUpperCase();
      }
      if (adminLink) {
        adminLink.style.display = user.role === 'admin' ? 'inline-block' : 'none';
      }
    } else {
      if (loginLink) loginLink.style.display = 'inline-block';
      if (logoutLink) logoutLink.style.display = 'none';
      if (userContainer) userContainer.style.display = 'none';
      if (adminLink) adminLink.style.display = 'none';
    }

    if (window.App && window.App.updateAdminUIVisibility) {
      window.App.updateAdminUIVisibility();
    }
  },

  renderLogoutPage() {
    const nameEl = document.getElementById('logout-display-name');
    const emailEl = document.getElementById('logout-display-email');
    const roleEl = document.getElementById('logout-display-role');

    if (this.currentUser) {
      if (nameEl) nameEl.textContent = this.currentUser.name;
      if (emailEl) emailEl.textContent = this.currentUser.email;
      if (roleEl) {
        roleEl.textContent = this.currentUser.role.toUpperCase();
        roleEl.className = this.currentUser.role === 'admin' ? 'badge badge-success' : 'badge badge-info';
      }
    } else {
      if (nameEl) nameEl.textContent = 'Guest / Not Signed In';
      if (emailEl) emailEl.textContent = 'None';
      if (roleEl) {
        roleEl.textContent = 'GUEST';
        roleEl.className = 'badge badge-warning';
      }
    }
  },

  bindEvents() {
    // Auth Tab Switchers
    document.querySelectorAll('.auth-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.auth-tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.auth-form-pane').forEach(p => p.style.display = 'none');

        btn.classList.add('active');
        const target = btn.dataset.tab;
        const pane = document.getElementById(`auth-pane-${target}`);
        if (pane) pane.style.display = 'block';

        this.clearAlerts();
      });
    });

    // Login Form Submit
    const loginForm = document.getElementById('form-login');
    if (loginForm) {
      loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('login-email').value.trim();
        const password = document.getElementById('login-password').value;

        this.clearAlerts();
        try {
          const res = await API.login(email, password);
          if (res.success && res.user) {
            API.setToken(res.token);
            API.setUser(res.user);
            this.currentUser = res.user;
            this.updateNavUI(res.user);

            this.showAlert('login', 'Login successful! Redirecting...', 'success');
            setTimeout(() => {
              if (res.user.role === 'admin') {
                window.navigateTo('/admin');
              } else {
                window.navigateTo('/campus');
              }
            }, 600);
          }
        } catch (err) {
          this.showAlert('login', err.message || 'Login failed. Please check credentials.', 'danger');
        }
      });
    }

    // Register Form Submit
    const registerForm = document.getElementById('form-register');
    if (registerForm) {
      registerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('reg-name').value.trim();
        const email = document.getElementById('reg-email').value.trim();
        const password = document.getElementById('reg-password').value;
        const dept = document.getElementById('reg-dept').value;

        this.clearAlerts();
        try {
          const res = await API.register(name, email, password, dept);
          if (res.success && res.user) {
            API.setToken(res.token);
            API.setUser(res.user);
            this.currentUser = res.user;
            this.updateNavUI(res.user);

            this.showAlert('register', 'Account created! Redirecting to campus map...', 'success');
            setTimeout(() => {
              window.navigateTo('/campus');
            }, 700);
          }
        } catch (err) {
          this.showAlert('register', err.message || 'Registration failed.', 'danger');
        }
      });
    }

    // Forgot Password Form Submit
    const forgotForm = document.getElementById('form-forgot');
    if (forgotForm) {
      forgotForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('forgot-email').value.trim();

        this.clearAlerts();
        try {
          const res = await API.forgotPassword(email);
          this.showAlert('forgot', res.message, 'info');

          // Reveal reset verification code input
          document.getElementById('reset-stage-code').style.display = 'block';
          if (res.demoCode) {
            document.getElementById('reset-code').value = res.demoCode;
          }
        } catch (err) {
          this.showAlert('forgot', err.message || 'Error processing request.', 'danger');
        }
      });
    }

    // Reset Password Form Submit
    const resetForm = document.getElementById('form-reset-action');
    if (resetForm) {
      resetForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('forgot-email').value.trim();
        const code = document.getElementById('reset-code').value.trim();
        const newPassword = document.getElementById('reset-new-password').value;

        try {
          const res = await API.resetPassword(email, code, newPassword);
          this.showAlert('forgot', res.message, 'success');

          setTimeout(() => {
            // Switch to login tab
            document.querySelector('[data-tab="login"]')?.click();
            document.getElementById('login-email').value = email;
          }, 1500);
        } catch (err) {
          this.showAlert('forgot', err.message || 'Reset failed.', 'danger');
        }
      });
    }

    // Logout Button (Header user badge)
    const logoutBtn = document.getElementById('nav-logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', (e) => {
        e.preventDefault();
        window.navigateTo('/logout');
      });
    }

    // Logout Button (Dedicated /logout Page)
    const btnConfirmLogout = document.getElementById('btn-confirm-logout-page');
    if (btnConfirmLogout) {
      btnConfirmLogout.addEventListener('click', async (e) => {
        e.preventDefault();
        await API.logout();
        this.currentUser = null;
        this.updateNavUI(null);
        if (window.showAppToast) {
          window.showAppToast('You have been signed out successfully.', 'info');
        }
        window.navigateTo('/');
      });
    }
  },

  showAlert(pane, msg, type = 'danger') {
    const alertBox = document.getElementById(`auth-alert-${pane}`);
    if (alertBox) {
      alertBox.className = `alert alert-${type}`;
      alertBox.textContent = msg;
      alertBox.style.display = 'block';
    }
  },

  clearAlerts() {
    document.querySelectorAll('.auth-alert-box').forEach(b => {
      b.style.display = 'none';
      b.textContent = '';
    });
  }
};
