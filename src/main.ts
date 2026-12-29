/**
 * Main Application Entry Point
 *
 * Flow: UIManager (Start → Spawn Select → Aircraft Select → Loading) → Simulation
 */

import { vec3 } from 'gl-matrix';
import type { Viewer } from 'cesium';
import {
  BOEING_787_9,
  bodyToNED,
  createPhysicsEngine,
  quatToEuler,
  type AircraftState,
  type PhysicsEngine,
} from './physics/index.ts';
import {
  createSimLoop,
  createStateManager,
  eventBus,
  type SimLoop,
} from './core/index.ts';
import { createSpawnState } from './data/index.ts';
import {
  bindCameraKeys,
  CameraController,
  createSyncedAircraftEntity,
  createViewer,
  destroyViewer,
  getTerrainHeight,
  type CameraMode,
  type SyncedAircraftEntity,
  type ViewerResult,
} from './globe/index.ts';
import { FlightControls, type FlightControlInputs } from './cockpit/controls.ts';
import { Boeing787PFD, type PfdState } from './cockpit/pfd.ts';
import { ChaseHUD, type ChaseHudState } from './cockpit/chaseHud.ts';
import {
  kgpsToPph,
  metersToFeet,
  mpsToFpm,
  mpsToKnots,
  radToDeg,
} from './cockpit/utils/units.ts';
import { UIManager, type SimConfig } from './ui/index.ts';
import { B787WavAudioEngine } from './audio/aircraft/b787-9/index.js';
import { menuMusicManager } from './audio/index.js';
import './style.css';
import './ui/styles.css';

// Global references
let viewer: Viewer | null = null;
let simLoop: SimLoop | null = null;
let controls: FlightControls | null = null;
let unbindCameraKeys: (() => void) | null = null;
let chaseHud: ChaseHUD | null = null;
let cameraController: CameraController | null = null;
let uiManager: UIManager | null = null;
let audioEngine: B787WavAudioEngine | null = null;
let audioContext: AudioContext | null = null;

// Simulation components (initialized after UI)
let physicsEngine: PhysicsEngine | null = null;
let stateManager: ReturnType<typeof createStateManager> | null = null;
let syncedAircraft: SyncedAircraftEntity | null = null;
let pfd: Boeing787PFD | null = null;
let initialSnapshot: AircraftState | null = null;
let latestControlInputs: FlightControlInputs = { elevator: 0, aileron: 0, rudder: 0, throttle: 0, enginesRunning: false, flapDetent: 1, gearDown: true, brakes: true };

// DOM Elements
let cesiumContainer: HTMLElement | null = null;
let pfdWrapper: HTMLElement | null = null;
let pfdCanvas: HTMLCanvasElement | null = null;
let telemetryEl: HTMLElement | null = null;
let btnCamera: HTMLButtonElement | null = null;
let btnPause: HTMLButtonElement | null = null;
let btnReset: HTMLButtonElement | null = null;
let btnChangeAirport: HTMLButtonElement | null = null;

async function initApp(): Promise<void> {
  const unlockAudio = () => {
    if (uiManager?.getState() !== 'SIMULATION' && uiManager?.getState() !== 'LOADING') {
      void menuMusicManager.resume();
    }
    if (audioContext?.state === 'suspended') {
      void audioContext.resume();
    }
  };
  document.addEventListener('pointerdown', unlockAudio, { once: false, passive: true });
  document.addEventListener('keydown', unlockAudio, { once: false });

  // Get DOM elements
  cesiumContainer = document.getElementById('cesium-container');
  pfdWrapper = document.getElementById('pfd-wrapper');
  pfdCanvas = document.getElementById('pfd-canvas') as HTMLCanvasElement | null;
  telemetryEl = document.getElementById('hud-telemetry');
  btnCamera = document.getElementById('btn-camera') as HTMLButtonElement | null;
  btnPause = document.getElementById('btn-pause') as HTMLButtonElement | null;
  btnReset = document.getElementById('btn-reset') as HTMLButtonElement | null;
  btnChangeAirport = document.getElementById('btn-change-airport') as HTMLButtonElement | null;

  if (!cesiumContainer || !pfdCanvas) {
    throw new Error('Required DOM containers (#cesium-container, #pfd-canvas) not found');
  }

  // Create UI Manager and start the flow
  uiManager = new UIManager({
    onInitialize: async (config, updateProgress) => {
      await initializeSimulation(config, updateProgress);
    },
    onSimulationReady: async () => {
      // Start the simulation immediately; fading the menu music must not
      // delay the Cesium render loop or leave the page at the initial globe.
      simLoop?.start();
      viewer?.scene.requestRender();
      void menuMusicManager.stop();
      void audioContext?.resume();
    },
    onCancelLoading: () => {
      console.log('Loading cancelled');
    },
    onSettingsChanged: (settings) => {
      console.log('[Main] Settings changed:', settings);
      // Apply settings that affect runtime
      if (settings.fullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      }
      if (!settings.musicEnabled) {
        menuMusicManager.pause();
      }
    },
  });

  uiManager.start(document.body);
}

async function initializeSimulation(
  config: SimConfig,
  updateProgress: (stageId: string, progress?: number) => void
): Promise<void> {
  console.log('[Main] Initializing simulation with config:', config);

  updateProgress('terrain', 10);

  // Create Cesium viewer with terrain, imagery, and OSM buildings
  // Pass settings from config
  const viewerResult: ViewerResult = await createViewer({
    container: cesiumContainer!,
    requestRenderMode: false,
    ionToken: config.cesiumToken?.trim() || undefined,
    enableWorldTerrain: config.worldSource !== 'google' && config.worldTerrain,
    enableOSMBuildings: config.worldSource !== 'google' && config.osmBuildings,
    enableIonImagery: config.worldSource !== 'google' && config.ionImagery,
    enableGoogleTiles: true,
    preferredWorldSource: config.worldSource,
    googleMapsApiKey: import.meta.env.VITE_GOOGLE_MAPS_API_KEY,
  });
  viewer = viewerResult.viewer;
  
  if (!viewerResult.hasValidToken) {
    console.warn('[Main] Running without Cesium Ion token - using Google 3D Tiles as fallback');
  }
  
  if (viewerResult.hasGoogleTiles) {
    console.log('[Main] Google Photorealistic 3D Tiles active');
  }

  updateProgress('airports', 25);

  // Determine spawn parameters from config
  const airport = config.airport;
  const runway = config.runway;
  const runwayEnd = config.runwayEnd;

  // Create spawn state at selected airport/runway
  const { state: spawnState, spawnInfo } = await createSpawnState({
    icao: airport.icao,
    runway: runway.ident,
    end: runwayEnd,
    offsetMeters: 60,
    flapsSetting: 1,
    throttle: 0,
    gearHeightM: BOEING_787_9.geometry.gearHeightM ?? 4.2,
    enginesRunning: false,
    brakes: true,
  });

  updateProgress('terrain-sync', 40);
  // Align ground altitude with Cesium terrain if available
  const terrainAlt = await getTerrainHeight(viewer, spawnInfo.lon, spawnInfo.lat);
  if (terrainAlt !== null && Number.isFinite(terrainAlt)) {
    const gearH = BOEING_787_9.geometry.gearHeightM ?? 4.2;
    spawnState.groundAltM = terrainAlt;
    spawnState.alt = terrainAlt + gearH;
  }

  updateProgress('physics', 55);
  // Create physics engine
  physicsEngine = createPhysicsEngine(BOEING_787_9);
  physicsEngine.setState(spawnState);
  initialSnapshot = physicsEngine.getState();

  // Create state manager
  stateManager = createStateManager(initialSnapshot);

  updateProgress('aircraft', 70);
  // Create aircraft entity with selected livery
  const modelUri = config.glbPath || '/models/b787-9/b787-9-Singapore-Airline.glb';
  console.log('[Main] Loading aircraft model from:', modelUri);
  syncedAircraft = createSyncedAircraftEntity(viewer, {
    modelUri,
    name: `Boeing 787-9 (${config.livery})`,
    scale: 1.0,
    minimumPixelSize: 64,
    maximumScale: 20000,
    modelHeadingOffsetDeg: 90,
    modelPitchOffsetDeg: 0,
    modelRollOffsetDeg: 180,
    verticalOffsetM: -2.2,
  });
  try {
    await syncedAircraft.ready;
    console.log('[Main] Aircraft model loaded successfully');
  } catch (err) {
    console.error('[Main] Failed to load aircraft model:', err);
    // Try fallback model
    const fallbackUri = '/models/b787-9/b787-9-Singapore-Airline.glb';
    console.log('[Main] Trying fallback model:', fallbackUri);
    syncedAircraft = createSyncedAircraftEntity(viewer, {
      modelUri: fallbackUri,
      name: `Boeing 787-9 (${config.livery})`,
      scale: 1.0,
      minimumPixelSize: 64,
      maximumScale: 20000,
      modelHeadingOffsetDeg: 90,
      modelPitchOffsetDeg: 0,
      modelRollOffsetDeg: 180,
      verticalOffsetM: -2.2,
    });
    await syncedAircraft.ready;
    console.log('[Main] Fallback model loaded successfully');
  }
  syncedAircraft.updateFromPhysics(initialSnapshot);
  syncedAircraft.interpolate(1);

  updateProgress('ready', 85);
  // Create PFD and Chase HUD
  pfd = new Boeing787PFD(pfdCanvas!);
  chaseHud = new ChaseHUD(document.body, (throttle) => {
    controls?.setThrottle(throttle);
  });

  // Initial visibility
  pfd.setVisible(false);
  if (pfdWrapper) pfdWrapper.style.display = 'none';
  chaseHud.setVisible(true);

  updateProgress('ready', 95);
  // Camera controller
  const updateCameraLabel = (mode: CameraMode) => {
    if (btnCamera) {
      const label = mode.charAt(0).toUpperCase() + mode.slice(1);
      btnCamera.textContent = `Cam: ${label}`;
    }
    controls?.setMouseYokeEnabled(mode !== 'free');

    const isCockpit = mode === 'cockpit';
    const isChaseOrOrbit = mode === 'chase' || mode === 'orbit';
    pfd?.setVisible(isCockpit);
    if (pfdWrapper) pfdWrapper.style.display = isCockpit ? 'block' : 'none';
    chaseHud?.setVisible(isChaseOrOrbit);
  };

  // Initialize B787 WAV audio engine (standard Web Audio API, no SharedArrayBuffer required)
  async function initAudio(): Promise<void> {
    try {
      if (!audioContext) {
        audioContext = new AudioContext({ sampleRate: 44100, latencyHint: 'interactive' });
      }
      if (audioContext.state === 'suspended') {
        await audioContext.resume();
      }
      audioEngine?.destroy();
      audioEngine = new B787WavAudioEngine(audioContext);
      await audioEngine.initialize();
      console.log('[Main] B787 WAV audio engine initialized');
    } catch (error) {
      console.warn('[Main] Audio engine initialization failed:', error);
      audioEngine = null;
    }
  }
  // Audio loading can be slow or blocked by browser autoplay/network policy.
  // Never block the flight initialization on optional aircraft audio.
  void initAudio();

  cameraController = new CameraController(viewer, { mode: 'orbit' }, updateCameraLabel);
  unbindCameraKeys = bindCameraKeys(cameraController);
  updateCameraLabel(cameraController.getMode());

  // Flight controls
  controls = new FlightControls((enginesRunning) => {
    console.log(`Engines: ${enginesRunning ? 'RUNNING' : 'CUTOFF'}`);
  }, cesiumContainer!);

  latestControlInputs = controls.getState();

  let lastTerrainQueryTime = 0;
  let terrainQueryInFlight = false;

  // Physics step callback
  eventBus.on('physics:step', (payload) => {
    const { state, dt } = payload as { state: AircraftState; dt: number };
    syncedAircraft!.updateFromPhysics(state, dt);

    const simTime = stateManager!.getSimTime();
    if (!terrainQueryInFlight && simTime - lastTerrainQueryTime > 0.5 && viewer) {
      lastTerrainQueryTime = simTime;
      terrainQueryInFlight = true;
      const latDeg = radToDeg(state.lat);
      const lonDeg = radToDeg(state.lon);
      void getTerrainHeight(viewer, lonDeg, latDeg)
        .then((h) => {
          if (h !== null && Number.isFinite(h)) {
            physicsEngine!.setGroundAltitude(h);
          }
        })
        .finally(() => {
          terrainQueryInFlight = false;
        });
    }
  });

  const applyControlsToPhysics = (input: FlightControlInputs) => {
    physicsEngine!.setControls({
      elevator: input.elevator,
      aileron: input.aileron,
      rudder: input.rudder,
      throttle: input.throttle,
      flaps: input.flapDetent / 3,
      gearDown: input.gearDown,
      brakes: input.brakes,
      enginesRunning: input.enginesRunning,
    });
  };

  const renderHud = (state: AircraftState, input: FlightControlInputs) => {
    const euler = quatToEuler(state.q);
    const velNed = bodyToNED(vec3.fromValues(state.u, state.v, state.w), state.q);
    const vsFpm = mpsToFpm(-velNed[2]);
    const altFt = metersToFeet(state.alt);
    const aglFt = Math.max(0, metersToFeet(state.radioAltM ?? (state.alt - state.groundAltM)));
    const iasKnots = mpsToKnots(state.Vtas * Math.sqrt(Math.max(0.05, state.rho / 1.225)));
    const hdgDeg = (radToDeg(euler.psi) + 360) % 360;
    const pitchDeg = radToDeg(euler.theta);
    const rollDeg = radToDeg(euler.phi);

    // Engine variation
    const baseN1 = input.enginesRunning ? state.rpm : 0;
    const n1Left = Math.max(0, Math.min(115, baseN1 + (baseN1 > 0 ? Math.sin(stateManager!.getSimTime() * 0.7) * 0.3 : 0)));
    const n1Right = Math.max(0, Math.min(115, baseN1 + (baseN1 > 0 ? Math.cos(stateManager!.getSimTime() * 0.7) * 0.3 : 0)));

    const pfdState: PfdState = {
      pitchDeg,
      rollDeg,
      headingDeg: hdgDeg,
      trackDeg: hdgDeg,
      iasKnots,
      mach: state.mach,
      altitudeFt: altFt,
      verticalSpeedFpm: vsFpm,
      radioAltFt: aglFt < 2500 ? aglFt : null,
      flightDirector: { active: false, pitchCmdDeg: 0, rollCmdDeg: 0 },
      targets: { airspeedKnots: 250, altitudeFt: 10000, headingDeg: 71 },
      fma: {
        thrust: input.enginesRunning ? (input.throttle > 0.85 ? 'TO/GA' : 'THR') : 'CUTOFF',
        roll: 'HDG',
        pitch: aglFt < 15 ? 'GND' : 'MAN',
      },
      engine: {
        n1Pct: input.enginesRunning ? state.rpm : 0,
        throttlePct: input.throttle * 100,
        fuelFlowPph: kgpsToPph(state.fuelFlow),
        flapDetent: input.flapDetent,
        gearDown: input.gearDown,
        brakes: input.brakes,
        enginesRunning: input.enginesRunning,
      },
    };

    pfd!.render(pfdState);

    // Determine audio status for HUD
    let audioStatus: ChaseHudState['audioStatus'] = 'initialized';
    if (audioContext) {
      if (audioContext.state === 'running') {
        audioStatus = 'running';
      } else if (audioContext.state === 'suspended') {
        audioStatus = 'suspended';
      }
    } else if (!audioContext) {
      audioStatus = 'blocked';
    }
    // Check if audio engine failed
    if (audioEngine === null && audioContext) {
      audioStatus = 'error';
    }

    // Update Chase HUD
    const chaseHudState: ChaseHudState = {
      headingDeg: hdgDeg,
      trackDeg: hdgDeg,
      iasKnots,
      mach: state.mach,
      enginesRunning: input.enginesRunning,
      engine: {
        n1PctLeft: n1Left,
        n1PctRight: n1Right,
        throttlePctLeft: input.throttle * 100,
        throttlePctRight: input.throttle * 100,
        flapDetent: input.flapDetent,
        flapAngleDeg: [0, 5, 15, 30][input.flapDetent] ?? 0,
      },
      gearDown: input.gearDown,
      brakes: input.brakes,
      audioStatus,
    };
    chaseHud?.update(chaseHudState);

    if (telemetryEl) {
      const pausedTag = stateManager!.isPaused() ? ' [PAUSED]' : '';
      telemetryEl.textContent =
        `IAS ${iasKnots.toFixed(0).padStart(3, ' ')} KT  ALT ${altFt.toFixed(0).padStart(5, ' ')} FT (AGL ${aglFt.toFixed(0)})\n` +
        `HDG ${hdgDeg.toFixed(0).padStart(3, '0')}°   VS ${vsFpm >= 0 ? '+' : ''}${vsFpm.toFixed(0)} FPM${pausedTag}`;
    }
  };

  // Create simulation loop
  simLoop = createSimLoop(physicsEngine, stateManager, {
    pauseOnHidden: false,
    onPhysicsStep: (_state: AircraftState, dt: number) => {
      if (!controls) return;
      latestControlInputs = controls.update(dt);
      applyControlsToPhysics(latestControlInputs);
    },
    onRenderFrame: (alpha: number) => {
      const state = stateManager!.getState();
      syncedAircraft!.interpolate(alpha);

      const euler = quatToEuler(state.q);
      cameraController?.update({
        longitudeDeg: radToDeg(state.lon),
        latitudeDeg: radToDeg(state.lat),
        heightMeters: state.alt,
        headingDeg: (radToDeg(euler.psi) + 360) % 360,
        pitchDeg: radToDeg(euler.theta),
        rollDeg: radToDeg(euler.phi),
      });

      // Update B787 WAV audio engine with physics telemetry
      if (audioEngine) {
        const n1 = Math.max(0, Math.min(100, state.rpm));
        const n2 = n1 > 0.5
          ? Math.min(100, n1 < 22 ? n1 * (60 / 22) : 60 + (n1 - 22) * (40 / 78))
          : 0;
        const airspeedKnots = state.Vtas * 1.94384;
        const isCockpitView = cameraController?.getMode() === 'cockpit';

        audioEngine.update({
          n1: n1 / 100,
          n2: n2 / 100,
          airspeedKnots,
          throttle: latestControlInputs.throttle,
          isCockpitView,
          isPaused: stateManager!.isPaused(),
          enginesRunning: latestControlInputs.enginesRunning,
        });
      }

      renderHud(state, latestControlInputs);
    },
  });

  // Reset simulation - re-spawn at same location
  const resetSim = async () => {
    controls?.reset();
    latestControlInputs = controls?.getState() ?? latestControlInputs;
    physicsEngine!.setState(initialSnapshot!);
    stateManager!.reset(initialSnapshot!, 0);
    syncedAircraft!.updateFromPhysics(initialSnapshot!);
    syncedAircraft!.interpolate(1);
    cameraController?.resetView();
    renderHud(initialSnapshot!, latestControlInputs);
    // Resume audio context if suspended
    if (audioContext?.state === 'suspended') {
      await audioContext.resume();
    }
  };

  const togglePause = () => {
    stateManager!.togglePause();
    const paused = stateManager!.isPaused();
    if (paused) {
      simLoop?.pause();
    } else {
      simLoop?.resume();
    }
    if (btnPause) {
      btnPause.textContent = paused ? 'Resume' : 'Pause';
      btnPause.classList.toggle('active', paused);
    }
    // Pause/resume audio context
    if (paused) {
      audioContext?.suspend();
    } else {
      audioContext?.resume();
    }
  };

  // Change airport button - pause sim and show spawn selector
  const changeAirport = async () => {
    stateManager!.pause();
    audioContext?.suspend();
    await menuMusicManager.resume(); // Resume menu music when returning to spawn selector
    uiManager?.destroy();
    uiManager = new UIManager({
      onInitialize: async (config, updateProgress) => {
        await initializeSimulation(config, updateProgress);
      },
      onSimulationReady: async () => {
        simLoop?.start();
        void menuMusicManager.stop();
      },
      onCancelLoading: () => {},
      onSettingsChanged: (settings) => {
        console.log('[Main] Settings changed:', settings);
        if (settings.fullscreen && !document.fullscreenElement) {
          document.documentElement.requestFullscreen().catch(() => {});
        }
        if (!settings.musicEnabled) {
          menuMusicManager.pause();
        }
      },
    });
    uiManager.start(document.body);
  };

  // Event listeners
  btnCamera?.addEventListener('click', () => cameraController?.cycleMode());
  btnPause?.addEventListener('click', togglePause);
  btnReset?.addEventListener('click', resetSim);
  btnChangeAirport?.addEventListener('click', changeAirport);

  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (e.code === 'KeyP') {
      togglePause();
    } else if (e.code === 'KeyR') {
      resetSim();
    }
  });

  // Expose debug handle
  (window as unknown as Record<string, unknown>).sim = {
    viewer,
    physics: physicsEngine,
    simLoop,
    stateManager,
    pfd,
    chaseHud,
    controls,
    camera: cameraController,
    aircraft: syncedAircraft,
    uiManager,
    audioEngine,
    audioContext,
  };

  updateProgress('ready', 100);
}

initApp().catch((err: unknown) => {
  console.error('Failed to initialize simulator:', err);
  const message = err instanceof Error ? err.message : String(err);
  document.body.innerHTML = `
    <div style="padding: 2rem; color: #ff42f5; font-family: monospace; background: #080a0d; min-height: 100vh;">
      <h1>Simulator Initialization Failed</h1>
      <pre>${message}</pre>
      <p>Check browser console for details.</p>
    </div>
  `;
});

window.addEventListener('resize', () => {
  viewer?.resize();
});

window.addEventListener('beforeunload', () => {
  simLoop?.destroy();
  unbindCameraKeys?.();
  chaseHud?.destroy();
  cameraController?.destroy();
  uiManager?.destroy();
  // Clean up audio engine
  audioEngine?.destroy();
  audioContext?.close();
  if (viewer) {
    destroyViewer(viewer);
  }
});
