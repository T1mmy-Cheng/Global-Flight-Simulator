/**
 * Audio Test Harness - Interactive UI for tuning the aircraft audio engine
 * Run this in a browser to audition and tune the audio synthesis
 */

import { AircraftAudioEngine, type Telemetry } from '../AircraftAudioEngine.js';
import { FLAP_DETENTS } from '../utils/params.js';

interface TestHarnessState {
  engine: AircraftAudioEngine | null;
  telemetry: Telemetry;
  isPlaying: boolean;
  animationId: number | null;
  lastTime: number;
}

/** Global state */
let state: TestHarnessState = {
  engine: null,
  telemetry: {
    n1: 0,
    n2: 0,
    airspeedKnots: 0,
    flapsPosition: 0,
    flapsMoving: false,
    gearPosition: 1,
    gearMoving: false,
    isCockpitView: false,
    throttle: 0,
    altitudeFt: 0,
    mach: 0,
    isPaused: false,
  },
  isPlaying: false,
  animationId: null,
  lastTime: 0,
};

/** DOM Elements */
let elements: {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  n1Slider: HTMLInputElement;
  n2Slider: HTMLInputElement;
  airspeedSlider: HTMLInputElement;
  throttleSlider: HTMLInputElement;
  flapsSelect: HTMLSelectElement;
  gearSelect: HTMLSelectElement;
  cockpitCheckbox: HTMLInputElement;
  startBtn: HTMLButtonElement;
  stopBtn: HTMLButtonElement;
  presetBtns: HTMLButtonElement[];
  n1Value: HTMLSpanElement;
  n2Value: HTMLSpanElement;
  airspeedValue: HTMLSpanElement;
  throttleValue: HTMLSpanElement;
  statusEl: HTMLDivElement;
  spectrumCanvas: HTMLCanvasElement;
  spectrumCtx: CanvasRenderingContext2D;
} | null = null;

/** Audio Analyser for spectrum display */
let analyser: AnalyserNode | null = null;
let dataArray: Uint8Array<ArrayBuffer> | null = null;

/** Initialize the test harness */
async function initTestHarness(): Promise<void> {
  // Get DOM elements
  elements = {
    canvas: document.getElementById('waveform-canvas') as HTMLCanvasElement,
    ctx: (document.getElementById('waveform-canvas') as HTMLCanvasElement).getContext('2d')!,
    n1Slider: document.getElementById('n1-slider') as HTMLInputElement,
    n2Slider: document.getElementById('n2-slider') as HTMLInputElement,
    airspeedSlider: document.getElementById('airspeed-slider') as HTMLInputElement,
    throttleSlider: document.getElementById('throttle-slider') as HTMLInputElement,
    flapsSelect: document.getElementById('flaps-select') as HTMLSelectElement,
    gearSelect: document.getElementById('gear-select') as HTMLSelectElement,
    cockpitCheckbox: document.getElementById('cockpit-checkbox') as HTMLInputElement,
    startBtn: document.getElementById('start-btn') as HTMLButtonElement,
    stopBtn: document.getElementById('stop-btn') as HTMLButtonElement,
    presetBtns: Array.from(document.querySelectorAll('.preset-btn')) as HTMLButtonElement[],
    n1Value: document.getElementById('n1-value') as HTMLSpanElement,
    n2Value: document.getElementById('n2-value') as HTMLSpanElement,
    airspeedValue: document.getElementById('airspeed-value') as HTMLSpanElement,
    throttleValue: document.getElementById('throttle-value') as HTMLSpanElement,
    statusEl: document.getElementById('status') as HTMLDivElement,
    spectrumCanvas: document.getElementById('spectrum-canvas') as HTMLCanvasElement,
    spectrumCtx: (document.getElementById('spectrum-canvas') as HTMLCanvasElement).getContext('2d')!,
  };

  if (!elements.canvas || !elements.ctx) {
    console.error('Canvas not found');
    return;
  }

  // Set up event listeners
  setupEventListeners();

  // Initialize canvas
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  // Update display values
  updateDisplayValues();

  // Set initial status
  setStatus('Ready. Click "Start Engine" to begin.');
}

/** Set up event listeners */
function setupEventListeners(): void {
  if (!elements) return;

  // Sliders
  elements.n1Slider.addEventListener('input', () => {
    state.telemetry.n1 = parseFloat(elements!.n1Slider.value);
    updateDisplayValues();
  });

  elements.n2Slider.addEventListener('input', () => {
    state.telemetry.n2 = parseFloat(elements!.n2Slider.value);
    updateDisplayValues();
  });

  elements.airspeedSlider.addEventListener('input', () => {
    state.telemetry.airspeedKnots = parseFloat(elements!.airspeedSlider.value);
    updateDisplayValues();
  });

  elements.throttleSlider.addEventListener('input', () => {
    state.telemetry.throttle = parseFloat(elements!.throttleSlider.value);
    updateDisplayValues();
  });

  // Flaps select
  elements.flapsSelect.addEventListener('change', () => {
    const value = parseFloat(elements!.flapsSelect.value);
    state.telemetry.flapsPosition = value;
    state.telemetry.flapsMoving = value !== state.telemetry.flapsPosition;

    // Simulate movement time
    if (state.telemetry.flapsMoving) {
      setTimeout(() => {
        state.telemetry.flapsMoving = false;
        updateFlapsSelect();
      }, 5000);
    }
    updateFlapsSelect();
  });

  // Gear select
  elements.gearSelect.addEventListener('change', () => {
    const value = parseFloat(elements!.gearSelect.value);
    state.telemetry.gearPosition = value;
    state.telemetry.gearMoving = value !== state.telemetry.gearPosition;

    if (state.telemetry.gearMoving) {
      setTimeout(() => {
        state.telemetry.gearMoving = false;
        updateGearSelect();
      }, 15000);
    }
    updateGearSelect();
  });

  // Cockpit checkbox
  elements.cockpitCheckbox.addEventListener('change', () => {
    state.telemetry.isCockpitView = elements!.cockpitCheckbox.checked;
    if (state.engine) {
      state.engine.setCockpitView(state.telemetry.isCockpitView);
    }
  });

  // Start/Stop buttons
  elements.startBtn.addEventListener('click', startEngine);
  elements.stopBtn.addEventListener('click', stopEngine);

  // Preset buttons
  elements.presetBtns.forEach(btn => {
    btn.addEventListener('click', () => applyPreset(btn.dataset.preset!));
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    switch (e.key) {
      case ' ': e.preventDefault(); toggleEngine(); break;
      case '1': setPreset('idle'); break;
      case '2': setPreset('takeoff'); break;
      case '3': setPreset('cruise'); break;
      case '4': setPreset('approach'); break;
      case '5': setPreset('landing'); break;
      case 'f': toggleFlaps(); break;
      case 'g': toggleGear(); break;
      case 'c': toggleCockpit(); break;
    }
  });
}

/** Start the audio engine */
async function startEngine(): Promise<void> {
  if (!elements || state.isPlaying) return;

  setStatus('Initializing audio engine...');
  elements.startBtn.disabled = true;

  try {
    const { AircraftAudioEngine } = await import('../AircraftAudioEngine.js');
    const engine = new AircraftAudioEngine();
    await engine.initialize();

    state.engine = engine;
    state.isPlaying = true;

    // Create analyser for spectrum
    const audioContext = engine.getAudioContext();
    if (audioContext) {
      const analyserNode = audioContext.createAnalyser();
      analyserNode.fftSize = 2048;
      analyserNode.smoothingTimeConstant = 0.3;
      analyser = analyserNode;
      dataArray = new Uint8Array(analyser.frequencyBinCount);

      // Connect engine output to analyser
      const workletNode = engine.getWorkletNode();
      if (workletNode) {
        workletNode.disconnect();
        workletNode.connect(analyser);
        analyser.connect(audioContext.destination);
      }
    }

    // Start animation loop
    state.lastTime = performance.now();
    state.animationId = requestAnimationFrame(animationLoop);

    elements.startBtn.disabled = true;
    elements.stopBtn.disabled = false;
    setStatus('Engine running. Adjust controls to hear changes.');

  } catch (error) {
    console.error('Failed to start engine:', error);
    setStatus(`Error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    elements.startBtn.disabled = false;
  }
}

/** Stop the audio engine */
function stopEngine(): void {
  if (!state.engine) return;

  state.isPlaying = false;
  if (state.animationId) {
    cancelAnimationFrame(state.animationId);
    state.animationId = null;
  }

  state.engine.destroy();
  state.engine = null;

  if (elements) {
    elements.startBtn.disabled = false;
    elements.stopBtn.disabled = true;
  }

  setStatus('Engine stopped. Click "Start Engine" to restart.');
}

/** Toggle engine */
function toggleEngine(): void {
  if (state.isPlaying) stopEngine();
  else startEngine();
}

/** Apply a preset */
function applyPreset(preset: string): void {
  const presets: Record<string, Partial<Telemetry>> = {
    idle: {
      n1: 0.22, n2: 0.55, airspeedKnots: 0, throttle: 0,
      flapsPosition: 0.167, gearPosition: 1,
    },
    takeoff: {
      n1: 0.98, n2: 0.99, airspeedKnots: 160, throttle: 1,
      flapsPosition: 0.5, gearPosition: 0,
    },
    cruise: {
      n1: 0.85, n2: 0.92, airspeedKnots: 450, throttle: 0.75,
      flapsPosition: 0, gearPosition: 0, altitudeFt: 35000, mach: 0.82,
    },
    approach: {
      n1: 0.55, n2: 0.75, airspeedKnots: 140, throttle: 0.3,
      flapsPosition: 1.0, gearPosition: 1,
    },
    landing: {
      n1: 0.45, n2: 0.65, airspeedKnots: 130, throttle: 0.2,
      flapsPosition: 1.0, gearPosition: 1,
    },
    shutdown: {
      n1: 0, n2: 0, airspeedKnots: 0, throttle: 0,
      flapsPosition: 0, gearPosition: 1,
    },
  };

  const presetData = presets[preset];
  if (!presetData) return;

  Object.assign(state.telemetry, presetData);
  updateSlidersFromTelemetry();
  updateFlapsSelect();
  updateGearSelect();

  // Animate N1/N2 transitions
  if (state.engine) {
    state.engine.updateTelemetry(presetData);
  }

  setStatus(`Preset applied: ${preset.charAt(0).toUpperCase() + preset.slice(1)}`);
}

function setPreset(preset: string): void {
  applyPreset(preset);
}

function toggleFlaps(): void {
  const current = state.telemetry.flapsPosition;
  const index = FLAP_DETENTS.indexOf(current);
  const nextIndex = (index + 1) % FLAP_DETENTS.length;
  state.telemetry.flapsPosition = FLAP_DETENTS[nextIndex];
  state.telemetry.flapsMoving = true;
  setTimeout(() => { state.telemetry.flapsMoving = false; updateFlapsSelect(); }, 5000);
  updateFlapsSelect();
  updateSlidersFromTelemetry();
  if (state.engine) state.engine.updateTelemetry(state.telemetry);
}

function toggleGear(): void {
  state.telemetry.gearPosition = state.telemetry.gearPosition === 0 ? 1 : 0;
  state.telemetry.gearMoving = true;
  setTimeout(() => { state.telemetry.gearMoving = false; updateGearSelect(); }, 15000);
  updateGearSelect();
  updateSlidersFromTelemetry();
  if (state.engine) state.engine.updateTelemetry(state.telemetry);
}

function toggleCockpit(): void {
  if (!elements) return;
  state.telemetry.isCockpitView = !state.telemetry.isCockpitView;
  elements.cockpitCheckbox.checked = state.telemetry.isCockpitView;
  if (state.engine) state.engine.setCockpitView(state.telemetry.isCockpitView);
}

function updateSlidersFromTelemetry(): void {
  if (!elements) return;
  elements.n1Slider.value = state.telemetry.n1.toString();
  elements.n2Slider.value = state.telemetry.n2.toString();
  elements.airspeedSlider.value = state.telemetry.airspeedKnots.toString();
  elements.throttleSlider.value = state.telemetry.throttle.toString();
  updateDisplayValues();
}

function updateFlapsSelect(): void {
  if (!elements) return;
  elements.flapsSelect.value = state.telemetry.flapsPosition.toString();
}

function updateGearSelect(): void {
  if (!elements) return;
  elements.gearSelect.value = state.telemetry.gearPosition.toString();
}

function updateDisplayValues(): void {
  if (!elements) return;
  elements.n1Value.textContent = `${(state.telemetry.n1 * 100).toFixed(0)}%`;
  elements.n2Value.textContent = `${(state.telemetry.n2 * 100).toFixed(0)}%`;
  elements.airspeedValue.textContent = `${state.telemetry.airspeedKnots.toFixed(0)} kts`;
  elements.throttleValue.textContent = `${(state.telemetry.throttle * 100).toFixed(0)}%`;
}

function setStatus(message: string): void {
  if (!elements) return;
  elements.statusEl.textContent = message;
}

/** Animation loop */
function animationLoop(timestamp: number): void {
  if (!state.isPlaying || !state.engine) return;

  state.lastTime = timestamp;

  // Update engine with current telemetry
  if (state.engine) {
    state.engine.updateTelemetry(state.telemetry);
  }

  // Update spectrum display
  drawSpectrum();

  // Draw waveform
  drawWaveform();

  // Continue loop
  state.animationId = requestAnimationFrame(animationLoop);
}

/** Draw spectrum analyzer */
function drawSpectrum(): void {
  if (!elements || !analyser || !dataArray) return;

  analyser.getByteFrequencyData(dataArray);

  const ctx = elements.spectrumCtx;
  const canvas = elements.spectrumCanvas;
  const width = canvas.width;
  const height = canvas.height;

  ctx.fillStyle = '#0a0a12';
  ctx.fillRect(0, 0, width, height);

  const barWidth = width / dataArray.length * 2;
  let x = 0;

  for (let i = 0; i < dataArray.length; i += 2) {
    const value = dataArray[i] / 255;
    const barHeight = value * height * 0.8;
    const hue = 180 + value * 60; // Cyan to yellow

    ctx.fillStyle = `hsl(${hue}, 80%, 50%)`;
    ctx.fillRect(x, height - barHeight, barWidth, barHeight);
    x += barWidth * 1.2;
  }
}

/** Draw waveform */
function drawWaveform(): void {
  if (!elements) return;

  const ctx = elements.ctx;
  const canvas = elements.canvas;
  const width = canvas.width;
  const height = canvas.height;

  // Clear with dark background
  ctx.fillStyle = '#0a0a12';
  ctx.fillRect(0, 0, width, height);

  // Draw grid
  ctx.strokeStyle = '#1a1a2e';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i++) {
    const y = (i / 10) * height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
  for (let i = 0; i <= 20; i++) {
    const x = (i / 20) * width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }

  // Draw center line
  ctx.strokeStyle = '#00ffcc44';
  ctx.lineWidth = 1;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Draw a representative waveform based on current telemetry
  drawSimulatedWaveform(ctx, width, height);
}

/** Draw a simulated waveform based on current parameters */
function drawSimulatedWaveform(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const { telemetry } = state;
  const centerY = height / 2;
  const amplitude = height * 0.35;

  // Base frequency from N1 (fan) and N2 (core)
  const fanFreq = telemetry.n1 * 0.5; // 0-0.5 cycles per pixel
  const coreFreq = telemetry.n2 * 0.3;
  const windAmp = telemetry.airspeedKnots / 500 * 0.3;

  ctx.strokeStyle = '#00ffcc';
  ctx.lineWidth = 2;
  ctx.beginPath();

  for (let x = 0; x < width; x++) {
    const t = x / width * 10 * Math.PI;

    // Fan component (higher freq, sawtooth-like)
    let fanWave = 0;
    if (telemetry.n1 > 0.3) {
      fanWave = Math.sin(t * fanFreq * 4);
      // Add harmonics for buzzsaw character
      fanWave += 0.5 * Math.sin(t * fanFreq * 8);
      fanWave += 0.25 * Math.sin(t * fanFreq * 12);
    }

    // Core rumble
    let coreWave = 0;
    if (telemetry.n2 > 0.1) {
      coreWave = Math.sin(t * coreFreq * 2) * 0.5;
      coreWave += 0.3 * Math.sin(t * coreFreq * 6);
    }

    // Wind noise (simplified)
    let windWave = 0;
    if (telemetry.airspeedKnots > 10) {
      windWave = (Math.random() * 2 - 1) * windAmp;
    }

    // Combine
    const combined = (fanWave * telemetry.n1 * 0.7 + coreWave * telemetry.n2 * 0.5 + windWave) * amplitude;
    const y = centerY + combined;

    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }

  ctx.stroke();
}

/** Resize canvas */
function resizeCanvas(): void {
  if (!elements) return;

  const canvas = elements.canvas;
  const container = canvas.parentElement;
  if (container) {
    canvas.width = container.clientWidth;
    canvas.height = Math.min(200, container.clientHeight * 0.6);
  }

  const spectrumCanvas = elements.spectrumCanvas;
  const spectrumContainer = spectrumCanvas.parentElement;
  if (spectrumContainer) {
    spectrumCanvas.width = spectrumContainer.clientWidth;
    spectrumCanvas.height = 150;
  }
}

/** Clean up on unload */
window.addEventListener('beforeunload', () => {
  stopEngine();
});

/** Export for module usage */
export { initTestHarness, state as testState };