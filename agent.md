# Flight Simulator - Agent Documentation

## Project Overview
**Flight Simulator** - A browser-based Boeing 787-9 flight simulator with CesiumJS globe, realistic physics, and Web Audio engine.

**Tech Stack**: TypeScript, Vite, CesiumJS, Leaflet, Web Audio API, gl-matrix

---

## Project Structure

```
Flightsim/
├── public/
│   ├── models/
│   │   ├── b787-9/
│   │   │   ├── b787-9-Singapore-Airline.glb    # Aircraft 3D model
│   │   │   ├── audio/
│   │   │   │   ├── scripts/
│   │   │   │   │   └── engine-processor.js     # Compiled AudioWorklet
│   │   │   │   ├── engine-config.ts            # GEnX-1B engine parameters
│   │   │   │   ├── StartcombX.wav              # Reference recording (18.23s, 44.1kHz)
│   │   │   │   └── README.md
│   │   │   └── audio/
│   │   │       └── music/
│   │   │           └── menu-theme.mp3          # Background music
│   ├── models/                                 # Copied from public/models (vite-plugin-static-copy)
│   └── audio/
│       └── music/
│           └── menu-theme.mp3
│
├── src/
│   ├── main.ts                                 # Application entry point
│   ├── style.css                               # Global styles
│   ├── vite-env.d.ts
│   │
│   ├── audio/
│   │   ├── index.ts                            # Audio exports
│   │   ├── AircraftAudioEngine.ts              # High-level audio engine
│   │   ├── MenuMusicManager.ts                 # Background music with fade in/out
│   │   ├── AircraftAudioEngine.ts              # Audio engine wrapper
│   │   ├── worklet/
│   │   │   └── engine-processor.ts             # AudioWorkletProcessor (GEnX-1B synthesis)
│   │   ├── aircraft/
│   │   │   └── b787-9/
│   │   │       ├── index.ts                    # B787 audio factory
│   │   │       └── engine-config.ts            # GEnX-1B physics parameters
│   │   ├── synthesis/
│   │   │   ├── oscillators.ts
│   │   │   ├── filters.ts
    │   │   ├── noise.ts
    │   │   └── envelopes.ts
    │   ├── utils/
    │   │   ├── math.ts
    │   │   └── params.ts
    │   ├── AudioWorklet/
    │   │   ├── register.ts                     # Legacy audio worklet
    │   │   └── engine-processor.ts             # Legacy processor
    │   └── test/
    │       └── AudioTestHarness.ts
    │
    ├── cockpit/
    │   ├── index.ts
    │   ├── controls.ts                         # Flight controls (keyboard/mouse)
    │   ├── pfd.ts                              # Primary Flight Display
    │   ├── chaseHud.ts                         # Chase view HUD with engine gauges
    │   ├── utils/
    │   │   └── units.ts                        # Unit conversions
    │   └── input/
    │       └── MouseYoke.ts
    │
    ├── core/
    │   ├── index.ts
    │   ├── SimLoop.ts                          # Fixed timestep simulation loop
    │   ├── StateManager.ts                     # Aircraft state management
    │   └── EventBus.ts                         # Event system
    │
    ├── data/
    │   ├── index.ts
    │   ├── spawner.ts                          # Airport/runway spawn logic
    │   └── airports-index.json                 # Airport database
    │
    ├── globe/
    │   ├── index.ts
    │   ├── viewer.ts                           # Cesium viewer setup
    │   ├── camera.ts                           # Camera controller
    │   ├── aircraftEntity.ts                   # 3D aircraft with animations
    │   ├── terrain.ts                          # Terrain sampling
    │   ├── coordinates.ts                      # Coordinate conversions
    │   └── airports/
    │       └── vhhh.ts                         # VHHH airport data
    │
    ├── physics/
    │   ├── index.ts
    │   ├── engine.ts                           # 6-DoF physics engine
    │   ├── aircraft/
    │   │   └── b787.ts                         # B787-9 specifications
    │   └── atmosphere.ts                       # Atmosphere model
    │
    ├── ui/
    │   ├── index.ts
    │   ├── styles.css                          # UI styles (CSS variables, animations)
    │   ├── UIManager.ts                        # State machine: START → SPAWN → AIRCRAFT → LOADING → SIM
    │   ├── StartScreen.ts                      # Landing page with animated title
    │   ├── SpawnSelector.ts                    # Airport selection with map + list
    │   ├── AircraftSelector.ts                 # Aircraft/livery selection
    │   ├── LoadingScreen.ts                    # Progress with aviation tips
    │   └── LoadingScreen.ts
    │
    └── cockpit/
        ├── index.ts
        └── ... (see above)
```

---

## Key Features Implemented

### 1. Start Screen → Spawn Selector → Aircraft Selector → Loading → Simulation
**State Machine** (`UIManager.ts`):
```
START → SPAWN_SELECT → AIRCRAFT_SELECT → LOADING → SIMULATION
```

### 2. Spawn Selector (`SpawnSelector.ts`)
- **Map**: OpenStreetMap tiles (free, no API key)
- **Airport List Panel**: Right-side panel showing filtered airports
- **Search**: Debounced (150ms) filter by ICAO, IATA, or name
- **Enter Key Logic**:
  - If exactly 1 match & no airport selected → auto-select
  - If airport + runway selected → confirm
  - Else → no action
- **No Default Airport**: Never stores/restores previous selection
- **Side Panel**: Runway selection with individual end selection
- **Error Recovery**: On failure, auto-returns to appropriate selector after 3s

### 3. Aircraft Selector (`AircraftSelector.ts`)
- Livery selection with images
- Keyboard navigation (arrows, enter, escape)
- Persists last selection to localStorage

### 4. Loading Screen (`LoadingScreen.ts`)
- Progress stages: terrain → airports → aircraft → physics → terrain-sync → ready
- Aviation tips rotation
- Cancel button returns to aircraft selector

### 4. Cesium 3D World (`viewer.ts`, `aircraftEntity.ts`)
- **Viewer**: CesiumJS with World Terrain + Ion Imagery + OSM Buildings
- **Fallback**: Ellipsoid terrain + OSM imagery when no Ion token
- **Aircraft Entity**:
  - GLB model loading with fallback (box primitive)
  - Animations: gear, tyres, fan blades, flaps, rudder
  - Interpolation for smooth rendering
- **Camera**: Orbit, Chase, Cockpit, Free modes

### 5. Physics Engine (`physics/engine.ts`)
- 6-DoF rigid body dynamics
- Atmosphere model (ISA + variations)
- Aerodynamic forces: lift, drag, thrust, weight
- Ground interaction with terrain sampling

### 5. Audio Engine (`audio/`)
- **Web Audio Worklet** (`engine-processor.ts`):
  - GEnX-1B physics-based synthesis
  - Core rumble (60-120 Hz), Fan BPF (290 Hz), Turbine whine (2.6-3 kHz)
  - Jet exhaust, wind, gear/flap sounds
  - SharedArrayBuffer telemetry (lock-free main ↔ audio thread)
- **Menu Music** (`MenuMusicManager.ts`):
  - Web Audio API with GainNode fading
  - Auto-starts on first user interaction
  - Loops on menus, fades out on simulation start
  - Pauses/resumes with simulation pause (P key)

---

## Build & Development

```bash
# Install
npm install

# Development
npm run dev

# Build
npm run build

# Preview
npm run preview

# Build AudioWorklet
node scripts/build-worklet.mjs
```

---

## Configuration Files

### `.env.local` (Required for Cesium Ion)
```bash
VITE_CESIUM_ION_TOKEN=your_token_here
# Get free token at https://cesium.com/ion/tokens
```

### `vite.config.ts`
- Cesium static assets copying
- COEP/COOP headers for SharedArrayBuffer + AudioWorklet
- CartoDB/OpenStreetMap COEP allowlist
- AudioWorklet compilation (esbuild → public/models/b787-9/audio/scripts/engine-processor.js)

### `tsconfig.json`
- Strict TypeScript with bundler module resolution
- Target ES2023, module ESNext

---

## Asset Locations

| Asset | Path |
|-------|------|
| Aircraft GLB | `public/models/b787-9/b787-9-Singapore-Airline.glb` |
| Engine Config | `src/audio/aircraft/b787-9/engine-config.ts` |
| AudioWorklet Source | `src/audio/worklet/engine-processor.ts` |
| Compiled Worklet | `public/models/b787-9/audio/scripts/engine-processor.js` |
| Menu Music | `public/audio/music/menu-theme.mp3` |
| Airport Data | `public/data/airports-index.json` |
| Aircraft Specs | `src/physics/aircraft/b787.ts` |

---

## GEnX-1B Audio Parameters (from reference recording)

| Feature | Frequency | Source |
|---------|-----------|--------|
| Core Rumble | 86 Hz | StartcombX.wav |
| Fan BPF (38% N1) | 290 Hz | StartcombX.wav |
| Turbine Band | 2.6-3 kHz | StartcombX.wav |
| Fan Max BPF | 750 Hz (18 blades × 2500 RPM / 60) | Physics |

---

## Controls Reference

| Key | Action |
|-----|--------|
| W/S | Throttle up/down |
| A/D | Rudder left/right |
| ↑/↓ | Pitch down/up |
| ←/→ | Roll left/right |
| F | Flaps cycle (0→5→15→30) |
| G | Gear toggle |
| B | Brakes |
| C | Camera cycle |
| P | Pause |
| R | Reset |
| Ctrl+E | Engine start/stop |
| Scroll | Camera zoom |
| Left-drag | Yoke (pitch/roll) |
| Right-drag | Camera look |
| Space/Enter | Start flight (on start screen) |

---

## Known Issues / TODOs

- [ ] Cesium Ion token required for World Terrain + OSM Buildings
- [ ] AudioWorklet fallback for unsupported browsers
- [ ] Mobile touch controls for yoke
- [ ] Multiplayer sync
- [ ] Weather system integration
- [ ] ATC/Navigation aids

---

## Debug Commands

```javascript
// In browser console after load:
sim.viewer           // Cesium Viewer
sim.physics          // Physics engine
sim.simLoop          // Simulation loop
sim.stateManager     // State manager
sim.aircraft         // Synced aircraft entity
sim.controls         // Flight controls
sim.camera           // Camera controller
sim.audioEngine      // AudioWorkletNode
sim.audioContext     // AudioContext
sim.uiManager        // UI state machine
```

---

## Audio Architecture

```
Main Thread                          Audio Thread (Worklet)
─────────────────────────────────────────────────────────────
SharedArrayBuffer (128 floats)  ◄───►  TelemetryBuffer
  Float32[8]: n1, n2, airspeed,    │   Float32: n1, n2, airspeed,
  flaps, gear, throttle,           │   flaps, gear, throttle,
  altitude, mach                   │   altitude, mach
  Int32[11]: flags                 │   Int32: flags
                                  ▼
                         B787EngineProcessor.process()
                         - Reads telemetry
                         - Generates audio
                         - Writes to output
```

---

## Data Flow

```
User Input → FlightControls → PhysicsEngine → StateManager
                ↓                    ↓
            AudioEngine          SyncedAircraft → Cesium Model
                ↓                    ↓
         AudioWorklet          Camera Controller
            ↓                    ↓
        Audio Output         Render Loop
```

---

## Important Classes

| Class | Purpose |
|-------|---------|
| `UIManager` | State machine for UI flow |
| `SpawnSelector` | Airport selection with map + list |
| `AircraftSelector` | Aircraft/livery picker |
| `LoadingScreen` | Progress with aviation tips |
| `createViewer` | Cesium world + terrain + imagery |
| `createSyncedAircraftEntity` | 3D model + animations |
| `createPhysicsEngine` | 6-DoF dynamics |
| `B787EngineProcessor` | GEnX-1B audio synthesis |
| `MenuMusicManager` | Background music with fading |
| `AircraftAudioEngine` | High-level audio API |

---

## Build Process

1. `tsc` - TypeScript compilation
2. `vite build` - Bundle + minify
3. `vite-plugin-static-copy` copies:
   - Cesium Workers, Assets, Widgets, ThirdParty
   - `public/models` → `dist/models`
   - AudioWorklet → `dist/models/b787-9/audio/scripts/engine-processor.js`
4. `node scripts/build-worklet.mjs` - Compiles AudioWorklet with esbuild

---

## Deployment Notes

- Requires HTTPS for AudioContext + SharedArrayBuffer
- Cesium Ion token needed for production terrain/buildings
- Set `Cross-Origin-Embedder-Policy: require-corp` and `Cross-Origin-Opener-Policy: same-origin` on server
- AudioWorklet must be served with correct COEP headers