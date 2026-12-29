/**
 * AudioWorklet registration and factory for AircraftAudioEngine
 */

// Type definitions for worklet communication
export interface Telemetry {
  n1: number;
  n2: number;
  airspeedKnots: number;
  flapsPosition: number;
  flapsMoving: boolean;
  gearPosition: number;
  gearMoving: boolean;
  isCockpitView: boolean;
  throttle: number;
  altitudeFt: number;
  mach: number;
  isPaused: boolean;
}

export interface AudioEngineConfig {
  masterGain: number;
  cockpitLPFFrequency: number;
  cockpitLPFQ: number;
  reverbSend: number;
  layersEnabled: {
    engineCore: boolean;
    engineFan: boolean;
    engineTurbine: boolean;
    engineExhaust: boolean;
    airframeWind: boolean;
    gearFlapDrag: boolean;
    flapsActuator: boolean;
    landingGear: boolean;
  };
  distanceAttenuation: boolean;
}

export interface AircraftAudioEngineOptions {
  /** AudioContext to use (creates new if not provided) */
  audioContext?: AudioContext;
  /** Initial configuration */
  config?: Partial<AudioEngineConfig>;
  /** Callback when engine is ready */
  onReady?: () => void;
  /** Callback on error */
  onError?: (error: Error) => void;
}

/**
 * Main Aircraft Audio Engine class
 * Manages the AudioWorklet and provides high-level API
 */
export class AircraftAudioEngine {
  private audioContext: AudioContext | null = null;
  private audioWorkletNode: AudioWorkletNode | null = null;
  private telemetryBuffer: SharedArrayBuffer | null = null;
  private telemetryView: Float32Array | null = null;
  private telemetryIntView: Int32Array | null = null;
  private config: Required<AudioEngineConfig>;
  private isInitialized = false;
  private isRunning = false;
  private lastTelemetry: Required<Telemetry> | null = null;

  // Default configuration
  private static readonly DEFAULT_CONFIG: Required<AudioEngineConfig> = {
    masterGain: 0.5,
    cockpitLPFFrequency: 1000,
    cockpitLPFQ: 1.5,
    reverbSend: 0.15,
    layersEnabled: {
      engineCore: true,
      engineFan: true,
      engineTurbine: true,
      engineExhaust: true,
      airframeWind: true,
      gearFlapDrag: true,
      flapsActuator: true,
      landingGear: true,
    },
    distanceAttenuation: true,
  };

  constructor(options: AircraftAudioEngineOptions = {}) {
    this.config = { ...AircraftAudioEngine.DEFAULT_CONFIG, ...options.config };
    this.audioContext = options.audioContext ?? null;
  }

  /**
   * Initialize the audio engine
   * Must be called after user gesture (click/touch) due to browser autoplay policy
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      // Create or reuse AudioContext
      if (!this.audioContext) {
        this.audioContext = new AudioContext({
          sampleRate: 48000,
          latencyHint: 'interactive',
        });
      }

      // Resume context if suspended (autoplay policy)
      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }

      // Create shared memory buffer for telemetry
      // 128 floats = 512 bytes
      this.telemetryBuffer = new SharedArrayBuffer(128 * 4);
      this.telemetryView = new Float32Array(this.telemetryBuffer);
      this.telemetryIntView = new Int32Array(this.telemetryBuffer);

      // Load and register the AudioWorklet module (compiled JS from public folder)
      await this.audioContext.audioWorklet.addModule(
        '/models/b787-9/audio/scripts/engine-processor.js'
      );

      // Create the worklet node
      this.audioWorkletNode = new AudioWorkletNode(
        this.audioContext,
        'b787-9-genx-engine',
        {
          numberOfInputs: 0,
          numberOfOutputs: 1,
          outputChannelCount: [2], // Stereo
          processorOptions: {
            telemetryBuffer: this.telemetryBuffer,
          },
        }
      );

      // Connect to destination
      this.audioWorkletNode.connect(this.audioContext.destination);

      // Set initial parameters
      this.setMasterGain(this.config.masterGain);
      this.setCockpitLPF(this.config.cockpitLPFFrequency, this.config.cockpitLPFQ);
      this.setLayersEnabled(this.config.layersEnabled);

      this.isInitialized = true;
      this.isRunning = true;

      console.log('[AircraftAudioEngine] Initialized successfully');
    } catch (error) {
      console.error('[AircraftAudioEngine] Initialization failed:', error);
      throw error;
    }
  }

  /**
   * Update telemetry (call every frame from main thread)
   */
  updateTelemetry(telemetry: Partial<Telemetry>): void {
    if (!this.telemetryView || !this.telemetryIntView) return;

    // Merge with last telemetry
    const merged = { ...this.getDefaultTelemetry(), ...this.lastTelemetry, ...telemetry };
    this.lastTelemetry = merged as Required<Telemetry>;

    // Write to shared buffer
    // Float32 indices
    this.telemetryView[0] = merged.n1;
    this.telemetryView[1] = merged.n2;
    this.telemetryView[2] = merged.airspeedKnots;
    this.telemetryView[3] = merged.flapsPosition;
    this.telemetryView[4] = merged.gearPosition;
    this.telemetryView[5] = merged.throttle;
    this.telemetryView[6] = merged.altitudeFt;
    this.telemetryView[7] = merged.mach;

    // Int32 flags
    this.telemetryIntView[0] = merged.flapsMoving ? 1 : 0;
    this.telemetryIntView[1] = merged.gearMoving ? 1 : 0;
    this.telemetryIntView[2] = merged.isCockpitView ? 1 : 0;
    this.telemetryIntView[10] = merged.isPaused ? 1 : 0; // FLAG_IS_PAUSED
  }

  /**
   * Get current telemetry state
   */
  getTelemetry(): Required<Telemetry> | null {
    return this.lastTelemetry;
  }

  /**
   * Set master gain (0-1)
   */
  setMasterGain(gain: number): void {
    this.config.masterGain = Math.max(0, Math.min(1, gain));
    if (this.audioWorkletNode) {
      this.audioWorkletNode.parameters.get('masterGain')?.setValueAtTime(
        this.config.masterGain,
        this.audioContext!.currentTime
      );
    }
  }

  /**
   * Set cockpit low-pass filter
   */
  setCockpitLPF(frequency: number, q: number = 1.5): void {
    this.config.cockpitLPFFrequency = Math.max(200, Math.min(5000, frequency));
    this.config.cockpitLPFQ = Math.max(0.5, Math.min(10, q));

    if (this.audioWorkletNode) {
      this.audioWorkletNode.parameters.get('cockpitLPFFreq')?.setValueAtTime(
        this.config.cockpitLPFFrequency,
        this.audioContext!.currentTime
      );
      this.audioWorkletNode.parameters.get('cockpitLPFQ')?.setValueAtTime(
        this.config.cockpitLPFQ,
        this.audioContext!.currentTime
      );
    }
  }

  /**
   * Enable/disable individual layers
   */
  setLayersEnabled(layers: Partial<AudioEngineConfig['layersEnabled']>): void {
    this.config.layersEnabled = { ...this.config.layersEnabled, ...layers };
    // Note: Layer enabling would require worklet parameter updates
    // For now, we handle this in the worklet via telemetry flags
  }

  /**
   * Set reverb send amount
   */
  setReverbSend(amount: number): void {
    this.config.reverbSend = Math.max(0, Math.min(1, amount));
    // Would need worklet parameter for this
  }

  /**
   * Set cockpit view mode (applies LPF)
   */
  setCockpitView(isCockpit: boolean): void {
    if (this.telemetryIntView) {
      this.telemetryIntView[2] = isCockpit ? 1 : 0;
    }
    if (this.lastTelemetry) {
      this.lastTelemetry.isCockpitView = isCockpit;
    }
  }

  /**
   * Set distance attenuation (for exterior view)
   */
  setDistanceAttenuation(enabled: boolean): void {
    this.config.distanceAttenuation = enabled;
  }

  /**
   * Get current configuration
   */
  getConfig(): Readonly<Required<AudioEngineConfig>> {
    return { ...this.config };
  }

  /**
   * Check if engine is initialized and running
   */
  isReady(): boolean {
    return this.isInitialized && this.isRunning;
  }

  /**
   * Get AudioContext for external connections
   */
  getAudioContext(): AudioContext | null {
    return this.audioContext;
  }

  /**
   * Get AudioWorkletNode for direct connection
   */
  getWorkletNode(): AudioWorkletNode | null {
    return this.audioWorkletNode;
  }

  /**
   * Start the engine (resume context if needed)
   */
  async start(): Promise<void> {
    if (!this.isInitialized) {
      await this.initialize();
    }
    if (this.audioContext?.state === 'suspended') {
      await this.audioContext.resume();
    }
    this.isRunning = true;
  }

  /**
   * Pause audio generation (keep context running)
   */
  pause(): void {
    if (this.telemetryIntView) {
      this.telemetryIntView[10] = 1; // Use flag index 10 for pause state
    }
    if (this.lastTelemetry) {
      this.lastTelemetry.isPaused = true;
    }
  }

  /**
   * Resume audio generation
   */
  resume(): void {
    if (this.telemetryIntView) {
      this.telemetryIntView[10] = 0;
    }
    if (this.lastTelemetry) {
      this.lastTelemetry.isPaused = false;
    }
  }

  /**
   * Stop the engine (suspend context)
   */
  async stop(): Promise<void> {
    if (this.audioContext?.state === 'running') {
      await this.audioContext.suspend();
    }
    this.isRunning = false;
  }

  /**
   * Destroy the engine and clean up
   */
  destroy(): void {
    this.stop();
    if (this.audioWorkletNode) {
      this.audioWorkletNode.disconnect();
      this.audioWorkletNode = null;
    }
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
    this.telemetryBuffer = null;
    this.telemetryView = null;
    this.telemetryIntView = null;
    this.isInitialized = false;
    this.lastTelemetry = null;
  }

  private getDefaultTelemetry(): Required<Telemetry> {
    return {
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
    };
  }
}

/**
 * Factory function to create and initialize the engine
 */
export async function createAircraftAudioEngine(
  options: AircraftAudioEngineOptions = {}
): Promise<AircraftAudioEngine> {
  const engine = new AircraftAudioEngine(options);
  await engine.initialize();
  return engine;
}

/**
 * Telemetry helper - creates properly typed telemetry object
 */
export function createTelemetry(partial: Partial<Telemetry>): Telemetry {
  return {
    n1: partial.n1 ?? 0,
    n2: partial.n2 ?? 0,
    airspeedKnots: partial.airspeedKnots ?? 0,
    flapsPosition: partial.flapsPosition ?? 0,
    flapsMoving: partial.flapsMoving ?? false,
    gearPosition: partial.gearPosition ?? 1,
    gearMoving: partial.gearMoving ?? false,
    isCockpitView: partial.isCockpitView ?? false,
    throttle: partial.throttle ?? 0,
    altitudeFt: partial.altitudeFt ?? 0,
    mach: partial.mach ?? 0,
    isPaused: partial.isPaused ?? false,
  };
}