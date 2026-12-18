# AMBIT Campus Navigator
### Anuvartik Mirji Bharatesh Institute of Technology, Belagavi, Karnataka
**Official Mobile-First Campus & Indoor Navigation System**

[![Node.js](https://img.shields.io/badge/Node.js-v20%2B-green.svg)](https://nodejs.org/)
[![Express](https://img.shields.io/badge/Express-4.22-blue.svg)](https://expressjs.com/)
[![Google Maps](https://img.shields.io/badge/Google%20Maps-JS%20API-red.svg)](https://developers.google.com/maps)
[![AICTE & VTU](https://img.shields.io/badge/Approved-AICTE%20%7C%20VTU-orange.svg)](https://ambit.edu.in/)

---

## 🏛️ Project Overview

**AMBIT Campus Navigator** is a complete, mobile-first campus navigation platform designed for **Anuvartik Mirji Bharatesh Institute of Technology (AMBIT)**, located at Bharatesh Candragiri Campus, Basavan Kudachi Extension, Shindolli Road, Belagavi - 591124, Karnataka.

Managed by the **Bharatesh Education Trust (BET, Estd. 1962)** and affiliated with **Visvesvaraya Technological University (VTU), Belagavi**, AMBIT spans extensive academic blocks, laboratories, workshops, and facilities. This application helps students, faculty, staff, parents, and first-time campus visitors quickly discover locations, plan walking paths, track their live position, and transition seamlessly from outdoor paths into building floor plans.

---

## ✨ Key Features

### 1. Home Page (`/`)
- **Brand Identity**: Features AMBIT's official crest logo, deep navy (`#0B1D34`), vermilion rust (`#C53B1C`), and teal accents (`#0D9488`).
- **College Motto**: *तेजस्वि नावधीतमस्तु* (Tejasvi Navadhitamastu).
- **Satellite Map Preview**: Visual overview of gates and academic blocks.
- **Direct Links**: Official college website ([ambit.edu.in](https://ambit.edu.in/)) and [Google Maps location](https://maps.app.goo.gl/Z8tVd5TKiapB78G68).
- **Quick Links**: Instant one-tap navigation to Principal Cabin, Central Library, Computer Labs, Incubation Hub, Canteen, and Xerox Shop.

### 2. Campus Map & Navigation (`/campus`)
- **Mobile-First Interface**: Split view on desktop; full-screen map with swipeable/expandable bottom drawer on mobile matching modern navigation mockups.
- **Dual Map Engine**:
  - **Google Maps JavaScript API**: Supports Satellite and Hybrid view with street labels.
  - **High-Fidelity Satellite Fallback**: If `GOOGLE_MAPS_API_KEY` is not configured, automatically runs a high-contrast satellite map with the authentic campus satellite plan overlay.
- **9 Core Verified Landmarks**:
  1. `Gate 1 (Main Entrance)` - Shindoli Road
  2. `Gate 2 (North-West Gate)` - Polytechnic block & student parking
  3. `Gate 3 (East Gate)` - BHMC Hospital & emergency transit
  4. `Entrance 1 (Main Lobby & Admin)` - BIT Main Block Reception & Right Stairs
  5. `Entrance 2 (North Wing & Labs)` - BIT North Wing & Left Stairs
  6. `Flag Post` - Central ceremonial courtyard
  7. `Sitting Area` - Circular shaded stone seating and gazebo
  8. `AMBIT Canteen` - Dining cafeteria and refreshments
  9. `Xerox & Stationery Shop` - Printing and academic course supplies
- **Search & Filters**: Search by place name, department, or room number (e.g. `203`, `Chemistry`, `Library`, `Canteen`). Quick filter chips for *Gates*, *Entrances*, *Facilities*, *Departments*, and *Classrooms*.
- **Live Geolocation (`navigator.geolocation.watchPosition`)**:
  - High-accuracy blue-dot marker with real-time pulsating accuracy circle.
  - Graceful handling for denied permissions, weak signal, and timeouts.
  - Recenter and Stop Location controls.
  - Session-only storage: no location tracking history is stored.
- **Walking Directions Engine**:
  - Dijkstra shortest path algorithm calculated across campus walkways.
  - Displays total walking distance (meters), estimated walking time (minutes), and turn-by-turn guidance with cardinal directions (North, South, East, West).
  - Live Location snapping: snaps user position if within 90m of campus paths; prompts gate selection if further away.
  - Missing route handling: displays *"Walking route not yet mapped"* with an instant link to Google Maps.

### 3. Indoor Classrooms & Floor Maps
- **High-Resolution Architectural Layouts**:
  - **Second Floor Plan (3,040 m²)**: Rooms 201 to 232 (Chemistry Lab, Physics Lab, Seminar Hall, Startup Hub, CADD Lab, Computer Centre, Classrooms 1–3, Principal Cabin, Board Room, Admission Room, Boys & Girls Common Rooms).
  - **Third Floor Plan (3,040 m²)**: Rooms 301 to 328 (Research Center, Central Library 400 m², MCA Seminar Hall, MCA Lecture Halls 1–6, EC Labs 1 & 2, Computer Lab MCA, Language Lab).
- **Interactive Room Pins**: Clickable marker beacons positioned directly on the floor plans with pan & pinch-to-zoom controls.
- **Room Inspector**: Displays room number, title, square meters, department, nearest staircase, elevator/lift, and indoor corridor directions.
- **Seamless Outdoor-to-Indoor Transition**: When routing to a classroom, the outdoor path directs you to the closest building entrance (Entrance 1 or 2), shows stair/lift guidance, and provides a *"View on Floor Plan"* button that highlights the room.

### 4. Authentication (`/login`)
- Role-based access control (`user` and `admin`).
- Secure bcrypt password hashing and JWT session tokens.
- Password reset workflow with temporary verification codes.
- Guest access supported: anyone can view the map, search, and navigate without logging in.

### 5. Admin Portal (`/admin`)
- Protected by backend middleware (`requireRole('admin')`).
- **Interactive Pin Picker**: Click anywhere on the map to set outdoor coordinates or update campus center.
- **Tap-to-Place Room Pins**: Tap directly on the floor plan image to place or move classroom pins.
- **Walkway Graph Editor**: Add nodes, connect walking edges, specify surface types (paved, concrete, asphalt, paver blocks).
- **Floor Plan Upload**: Upload new architectural floor plans (.png, .jpeg, .webp).
- **Audit Checklist**: Live audit of missing coordinates, unplaced room markers, unconnected nodes, and draft status.
- **Drafts vs Published**: Keep unverified locations in drafts; publish all with one click.
- **Persistent Storage**: All changes persist in `data/campus.json`.

---

## 🚀 Quick Start Guide

### Prerequisites
- Node.js v18+ (Node.js v20 LTS recommended)
- npm v9+

### 1. Installation
```bash
# Clone or navigate into the repository
cd "e:/AMBIT Campus Navigation"

# Install dependencies
npm install
```

### 2. Environment Configuration
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
Contents of `.env`:
```env
PORT=3000
NODE_ENV=development
JWT_SECRET=ambit_campus_belagavi_super_secret_jwt_key_2026
GOOGLE_MAPS_API_KEY=YOUR_GOOGLE_MAPS_API_KEY_HERE
```
> **Note**: If `GOOGLE_MAPS_API_KEY` is not provided, the application will automatically run in high-fidelity Satellite Map Mode using Leaflet and the high-resolution campus satellite plan.

### 3. First-Time Administrator Setup
Run the secure administrator CLI setup command:
```bash
npm run setup-admin
```
Follow the interactive prompts or press Enter to accept the defaults:
- **Email**: `admin@ambit.edu.in`
- **Password**: `Admin@AMBIT2026!`

Default Demo Accounts:
| Role | Email | Password |
|---|---|---|
| **Administrator** | `admin@ambit.edu.in` | `Admin@AMBIT2026!` |
| **Student (User)** | `student@ambit.edu.in` | `Student@AMBIT2026!` |

### 4. Launch the Server
```bash
npm start
# Or for development:
npm run dev
```
Open your browser and visit:
- **Home**: [http://localhost:3000/](http://localhost:3000/)
- **Campus Map**: [http://localhost:3000/campus](http://localhost:3000/campus)
- **Login**: [http://localhost:3000/login](http://localhost:3000/login)
- **Admin Portal**: [http://localhost:3000/admin](http://localhost:3000/admin)

---

## 🗺️ Google Maps API Setup & Key Restrictions

To use the Google Maps JavaScript API:
1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Create or select a project and ensure **Billing** is enabled.
3. In **APIs & Services > Library**, enable:
   - **Maps JavaScript API**
   - **Places API** (optional, for place search)
   - **Geocoding API** (optional)
4. Go to **APIs & Services > Credentials** and click **Create Credentials > API Key**.
5. Click **Edit API Key** to secure it:
   - **Set Application Restrictions**: Choose **Websites (HTTP referrers)** and add:
     - `https://your-production-domain.com/*`
     - `http://localhost:3000/*` (for local development)
   - **Set API Restrictions**: Restrict the key specifically to **Maps JavaScript API**.
6. Copy the key and paste it into `.env` as `GOOGLE_MAPS_API_KEY`.
7. Restart the server.

---

## 🔒 HTTPS & Production Deployment Guide

Geolocation (`navigator.geolocation.watchPosition`) requires a secure context (**HTTPS** or `localhost`). Follow these steps for production deployment on Ubuntu/Debian Linux:

### 1. Run Node.js with PM2 Process Manager
```bash
# Install PM2 globally
npm install -g pm2

# Start the application
pm2 start server/index.js --name "ambit-navigator"

# Save PM2 process list to start automatically on system reboot
pm2 save
pm2 startup
```

### 2. Configure NGINX Reverse Proxy
Create `/etc/nginx/sites-available/ambit`:
```nginx
server {
    server_name campus.ambit.edu.in;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    client_max_body_size 25M;
}
```
Enable the site:
```bash
sudo ln -s /etc/nginx/sites-available/ambit /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx
```

### 3. Enable Free SSL via Let's Encrypt (Certbot)
```bash
sudo apt install certbot python3-certbot-nginx -y
sudo certbot --nginx -d campus.ambit.edu.in
```
Certbot will configure SSL certificates and auto-renewal.

---

## 📂 Project Directory Structure

```
AMBIT Campus Navigation/
├── .env.example             # Example environment variables
├── .env                     # Local environment configuration
├── package.json             # Node dependencies and NPM scripts
├── README.md                # Documentation & deployment guide
├── data/
│   └── campus.json          # Persistent database (landmarks, rooms, walkways, users)
├── scripts/
│   └── setup-admin.js       # Secure first-admin CLI setup script
├── server/
│   ├── index.js             # Main Express server & SPA fallback
│   ├── db.js                # Atomic database read/write engine
│   ├── auth.js              # JWT authentication & role-based middleware
│   ├── seed.js              # Initial database seed script
│   └── routes/
│       ├── auth.js          # Login, Register, Forgot Password APIs
│       ├── campus.js        # Public Landmarks, Rooms, Walkways & Routing APIs
│       └── admin.js         # Protected Admin CRUD, Pin Picker & Audit APIs
├── public/
│   ├── index.html           # Single Page Application HTML (Home, Campus, Login, Admin)
│   ├── css/
│   │   ├── styles.css       # Core design system & typography
│   │   └── map.css          # Map controls, floor plan viewer, mobile drawer styles
│   ├── js/
│   │   ├── api.js           # REST API client with JWT support
│   │   ├── auth.js          # Authentication controller
│   │   ├── map.js           # Dual map engine (Google Maps + Leaflet fallback)
│   │   ├── routing.js       # Dijkstra routing & turn-by-turn guidance
│   │   ├── floorplan.js     # Pan-zoom floor plan viewer & room beacons
│   │   ├── admin.js         # Admin portal controller & pin-picker
│   │   └── app.js           # Main coordinator & SPA router
│   ├── assets/
│   │   ├── logo.jpeg        # AMBIT official crest logo
│   │   ├── campus-satellite.png # High-res campus satellite plan
│   │   ├── floor2.jpeg      # Architectural Second Floor Plan
│   │   ├── floor3.jpeg      # Architectural Third Floor Plan
│   │   └── front-design.webp# Mobile UI design reference
│   └── uploads/             # Admin floor plan & photo uploads
└── test/
    └── test-server.js       # Automated end-to-end API test suite
```

---

## 🧪 Testing

Run the automated test suite anytime:
```bash
# In one terminal:
npm start

# In another terminal:
node test/test-server.js
```
The test suite verifies:
- Health check & server status
- Campus configuration and official URLs
- 11 published landmarks
- 35 published rooms across floors 2 & 3
- Dijkstra outdoor walking route calculation
- Outdoor-to-indoor guidance transition
- Admin authentication & JWT issuing
- 401 protection on admin endpoints
- Admin audit summary
