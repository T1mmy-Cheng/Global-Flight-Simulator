# Boeing 787-9 Global Flight Simulator

A browser-based flight simulator featuring a **Boeing 787-9 Dreamliner** with realistic 6-DoF physics, global terrain via **CesiumJS**, and high-fidelity procedural audio — all running in the browser with **TypeScript + Vite**.

<p align="center">
  <img src="src/assets/hero.png" alt="Flight Simulator Screenshot" width="800"/>
</p>

---

## ✨ Features

### 🛫 Flight Physics (Custom 6-DoF Engine)
- **RK4 integration** at 120 Hz fixed timestep for numerical stability
- Full **rigid-body equations of motion** in body (FRD) and navigation (NED) frames
- **Quaternion-based orientation** (gl-matrix convention `[x, y, z, w]`) — no gimbal lock
- Realistic **aerodynamic coefficients** tuned for B787-9: lift, drag, side force, roll/pitch/yaw moments
- **Stall modeling** with post-stall lift curve degradation
- **Turbofan propulsion model** with N1 spool dynamics, thrust lapse vs. altitude/Mach, realistic idle-to-TOGA curve
- **Ground interaction**: spring-damper gear contact, braking, lateral tire friction, nosewheel steering
- **Atmosphere model** (ICAO ISA): density, temperature, pressure, speed of sound vs. altitude
- **Earth rotation effects** (Coriolis)

### 🌍 Global Scenery (CesiumJS)
- **Photorealistic 3D Tiles** via Google Maps Platform / Cesium Ion
- **World terrain** (Cesium World Terrain) with real-time height sampling under the aircraft
- **OSM Buildings** layer for urban areas
- **Dynamic runway spawner** — spawn at any runway threshold from global CSV data (10,000+ airports)
- WGS84 ↔ ECEF ↔ NED coordinate conversions

### 🎮 Cockpit & HUD
- **Primary Flight Display (PFD)** — attitude indicator, airspeed/Mach/altitude tapes, HSI, FMA, engine instruments
- **Chase HUD** — external view with flight data, engine N1/N2, flap/gear/brake status
- **Multiple camera modes**: Cockpit, Chase, Orbit, Free
- **Mouse yoke** (left-drag) + keyboard fallback (WASD/Arrows)
- Real-time **telemetry panel** (IAS, ALT, HDG, VS, AGL)

### 🔊 Procedural Audio Engine
- **AudioWorklet-based** synthesis (runs off main thread)
- **Turbine fan synthesis**: N1/N2 harmonics, variable blade-pass frequency, broadband jet noise
- **Wind noise** scaled by true airspeed
- **Cockpit attenuation** (low-pass filter when in cockpit view)
- **Engine startup/shutdown** transients with realistic spool-up sound
- No `SharedArrayBuffer` / COOP/COEP headers required — works on static hosting

### 🖥️ UI Flow
1. **Start Screen** — enter Cesium Ion token (optional; falls back to Google 3D Tiles)
2. **Spawn Selector** — search airports by ICAO/IATA/name, pick runway & threshold
3. **Aircraft Selector** — currently B787-9 with livery selection (Singapore Airlines)
4. **Loading Screen** — progressive initialization with progress stages
5. **Simulation** — full-screen with HUD overlays

---

## 🏗️ Architecture

```
src/
├── main.ts                      # Application entry point, orchestrates all systems
├── core/                        # Simulation infrastructure
│   ├── SimLoop.ts               # Fixed-timestep loop (physics @ 120 Hz, render @ vsync)
│   ├── StateManager.ts          # Time, pause/reset, interpolation alpha
│   └── EventBus.ts              # Pub/sub for physics→render events
├── physics/                     # Headless flight dynamics (no rendering deps)
│   ├── engine.ts                # RK4 6-DoF integrator, aero/propulsion/ground forces
│   ├── atmosphere.ts            # ICAO ISA atmosphere model
│   └── aircraft/
│       └── b787.ts              # B787-8/9 configs (mass, inertia, aero, propulsion, limits)
├── globe/                       # CesiumJS integration
│   ├── viewer.ts                # Viewer factory (terrain, imagery, OSM, Google tiles)
│   ├── terrain.ts               # Terrain height sampling (async, throttled)
│   ├── camera.ts                # CameraController with 4 modes + key bindings
│   ├── aircraftEntity.ts        # glTF model sync + interpolation
│   ├── coordinates.ts           # WGS84/ECEF/NED math
│   └── airports/vhhh.ts         # Static VHHH fallback data
├── cockpit/
│   ├── controls.ts              # FlightControls: mouse yoke, keyboard, gamepad-ready
│   ├── pfd.ts                   # Primary Flight Display (Canvas 2D)
│   ├── chaseHud.ts              # External HUD overlay
│   └── utils/units.ts           # Unit conversions (m→ft, m/s→kts, etc.)
├── audio/
│   ├── AircraftAudioEngine.ts   # Base class for audio engines
│   ├── AudioWorklet/
│   │   ├── engine-processor.ts  # AudioWorkletProcessor (synthesis)
│   │   └── register.ts          # Worklet registration
│   ├── aircraft/b787-9/
│   │   ├── B787WavAudioEngine.ts  # Sample-based engine (WAV loops + synthesis)
│   │   ├── engine-config.ts       # Audio parameters
│   │   └── index.ts
│   ├── synthesis/               # Oscillators, envelopes, filters, noise
│   └── MenuMusicManager.ts      # Background music with fade
├── ui/                          # Screen-based UI state machine
│   ├── UIManager.ts             # Orchestrates screen transitions
│   ├── StartScreen.ts
│   ├── SpawnSelector.ts         # Airport/runway search & selection
│   ├── AircraftSelector.ts
│   ├── LoadingScreen.ts         # Progress callbacks from main.ts
│   ├── SettingsScreen.ts
│   └── CreditsScreen.ts
└── data/
    ├── index.ts                 # Re-exports spawner
    └── spawner.ts               # CSV/JSON runway loader, spawn state builder
```

---

## 🚀 Quick Start

### Prerequisites
- **Node.js 20+** (tested on 20/22)
- **Cesium Ion token** (optional but recommended for best terrain/imagery) — [get one free](https://cesium.com/ion/)
- **Google Maps API Key** (optional; enables Photorealistic 3D Tiles fallback)

### Installation

```bash
# Clone
git clone https://github.com/T1mmy-Cheng/Global-Flight-Simulator.git
cd Global-Flight-Simulator

# Install dependencies
npm install

# Development server (hot reload)
npm run dev

# Production build
npm run build

# Preview production build
npm run preview
```

### Environment Variables (Optional)

Create a `.env` file for API keys (not committed):

```env
VITE_CESIUM_ION_TOKEN=your_cesium_ion_token_here
VITE_GOOGLE_MAPS_API_KEY=your_google_maps_api_key_here
```

> **Note**: The app works without tokens! It falls back to Google Photorealistic 3D Tiles (requires `VITE_GOOGLE_MAPS_API_KEY`) or a minimal globe. For full terrain + OSM buildings, a Cesium Ion token is recommended.

---

## 🎮 Controls

| Action | Mouse / Touch | Keyboard |
|--------|---------------|----------|
| **Pitch / Roll (Yoke)** | Left-drag on canvas | `W`/`S` (pitch), `A`/`D` (roll) — *or* Arrow keys |
| **Rudder** | — | `A`/`D` (yaw), `←`/`→` (yaw) |
| **Throttle** | — | `W`/`S` (when not pitching), `↑`/`↓` |
| **Flaps** | — | `F` (cycle 0→1→2→3), `Shift+F` (reverse) |
| **Landing Gear** | — | `G` (toggle) |
| **Brakes** | — | `B` (hold), `Space` (toggle) |
| **Engines** | — | `Ctrl+E` (start/stop) |
| **Trim** | — | `T`/`Shift+T` (nose up/down) |
| **Camera Cycle** | — | `C` |
| **Pause / Resume** | — | `P` |
| **Reset to Runway** | — | `R` |
| **Change Airport** | Button in HUD | — |
| **Free Look (Chase/Orbit)** | Right-drag | — |
| **Zoom (Chase/Orbit)** | Scroll wheel | — |

> **Tip**: In **Cockpit** camera mode, mouse controls the yoke. In **Chase/Orbit/Free**, mouse controls the camera.

---

## 🔧 Configuration

### Settings Screen (in-sim)
Access via the Start Screen or Settings button. Persisted to `localStorage`:
- **Cesium Ion Token** — overrides `.env`
- **Google Maps API Key** — enables Photorealistic 3D Tiles
- **World Source** — `cesium` (default) or `google`
- **World Terrain** — on/off
- **OSM Buildings** — on/off
- **Ion Imagery** — on/off
- **Fullscreen** — on/off
- **Menu Music** — on/off

### Physics Tuning (`src/physics/aircraft/b787.ts`)
Modify `BOEING_787_9` config for:
- Mass properties (empty weight, fuel, MTOW, inertia tensor)
- Geometry (wing area, span, chord, gear height)
- Propulsion (engine count, max thrust, fuel burn, spool time)
- Limits (VMO, MMO, control surface deflections)
- Aerodynamic coefficients (CL, CD, CY, Cl, Cm, Cn derivatives)

---

## 📦 Dependencies

| Package | Purpose |
|---------|---------|
| `cesium` | 3D globe, terrain, 3D Tiles, imagery |
| `gl-matrix` | High-performance vector/matrix/quaternion math |
| `leaflet` | Airport search map in Spawn Selector |
| `csv-parse` | Build-time CSV → JSON conversion (scripts) |
| `vite` | Dev server, bundler, HMR |
| `typescript` | Type checking, transpilation |
| `esbuild` | Fast bundling for worklet scripts |

---

## 🏗️ Build Pipeline

```bash
npm run build
# 1. tsc           → Type-check (no emit)
# 2. vite build    → Bundle ES modules, copy assets
```

**Output**: `dist/` — ready for static hosting (Netlify, Vercel, GitHub Pages, Cloudflare Pages, any static CDN).

### Vercel / Netlify
- **Framework Preset**: Vite
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Install Command**: `npm install`

---

## 🌐 Deployment Notes

| Host | Notes |
|------|-------|
| **Vercel** | Works out of the box. Add `VITE_CESIUM_ION_TOKEN` & `VITE_GOOGLE_MAPS_API_KEY` in Project Settings → Environment Variables. |
| **Netlify** | Same as Vercel. |
| **GitHub Pages** | Enable Pages from `dist/` folder. Set `base: '/repo-name/'` in `vite.config.ts` if not at root. |
| **Cloudflare Pages** | Works. Add env vars in Pages dashboard. |
| **Static CDN (S3, etc.)** | Upload `dist/`. Ensure CORS headers for `.wasm`, `.mjs`, `.glb`, audio files. |

### Required Headers for AudioWorklet
If hosting on a static CDN, ensure these MIME types are served correctly:
- `.js` / `.mjs` → `application/javascript`
- `.wasm` → `application/wasm`
- `.glb` → `model/gltf-binary`
- `.wav` / `.mp3` → `audio/wav` / `audio/mpeg`

> The simulator **does not require** `Cross-Origin-Opener-Policy` or `Cross-Origin-Embedder-Policy` — it uses standard Web Audio API with `AudioWorklet` (no `SharedArrayBuffer`).

---

## 📁 Data Sources

| Data | Source | License |
|------|--------|---------|
| **Runways / Airports** | [OurAirports CSV](https://ourairports.com/data/) | CC BY 4.0 |
| **Terrain / Imagery** | Cesium Ion / Google Maps Platform | Respective ToS |
| **OSM Buildings** | OpenStreetMap | ODbL |
| **B787-9 3D Model** | Included (Singapore Airlines livery) | Custom / CC0 — see `public/models/` |
| **Audio Samples** | Custom recordings + synthesis | Project assets |

---

## 🧪 Development

### Project Scripts
```bash
npm run dev          # Vite dev server (HMR)
npm run build        # Type-check + production build
npm run preview      # Serve dist/ locally
```

### Adding Airports
1. Place airport/runway CSVs in `raw-data/`
2. Run `node scripts/build-airports.mjs` to generate `public/data/airports-index.json`
3. The Spawn Selector will auto-load the index

### Debug Console
Open DevTools → Console. The simulator exposes a debug handle:
```js
window.sim.viewer       // Cesium Viewer
window.sim.physics      // PhysicsEngine instance
window.sim.simLoop      // SimLoop (pause/resume/step)
window.sim.stateManager // Time, pause, interpolation
window.sim.aircraft     // SyncedAircraftEntity (model, position)
window.sim.controls     // FlightControls
window.sim.camera       // CameraController
window.sim.audioEngine  // B787WavAudioEngine
window.sim.audioContext // AudioContext
```

### Testing Physics in Isolation
```ts
import { createPhysicsEngine, BOEING_787_9 } from './src/physics/index.ts';

const engine = createPhysicsEngine(BOEING_787_9);
engine.setPosition(1.37, 103.99, 0, 70); // VHHH 07R
engine.setControls({ enginesRunning: true, throttle: 0.9, flaps: 1/3, brakes: false });

for (let i = 0; i < 1200; i++) { // 10 seconds @ 120 Hz
  const state = engine.step();
  if (i % 120 === 0) console.log(state.u * 1.94384, state.alt * 3.28084); // kts, ft
}
```

---

## 📄 License

**MIT License** — see [LICENSE](LICENSE) for details.

> **Third-party licenses**: This project bundles assets (3D model, audio samples, CSVs) that may have their own licenses. See `public/models/`, `public/audio/`, `raw-data/` for attribution files.

---

## 🙏 Acknowledgments

- **CesiumJS** team for the incredible 3D globe platform
- **gl-matrix** for fast, lightweight linear algebra
- **OurAirports** for free, open airport/runway data
- **OpenStreetMap** contributors for building footprints
- **Google Maps Platform** for Photorealistic 3D Tiles
- **Web Audio API / AudioWorklet** spec authors for enabling real-time audio in the browser

---

## 🤝 Contributing

1. Fork the repo: [https://github.com/T1mmy-Cheng/Global-Flight-Simulator/fork](https://github.com/T1mmy-Cheng/Global-Flight-Simulator/fork)
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

**Areas welcome for contribution:**
- Additional aircraft configs (A350, B777, etc.)
- More liveries / 3D models
- Improved aerodynamic coefficients (flight test data)
- ATC / traffic simulation
- Weather integration (METAR, winds aloft)
- VR / WebXR support
- Multiplayer / shared skies

---

## 📞 Support

- **Issues**: [GitHub Issues](https://github.com/T1mmy-Cheng/Global-Flight-Simulator/issues)
- **Discussions**: [GitHub Discussions](https://github.com/T1mmy-Cheng/Global-Flight-Simulator/discussions)

---

<p align="center">
  Made with ❤️ for aviation enthusiasts and developers alike.
</p>