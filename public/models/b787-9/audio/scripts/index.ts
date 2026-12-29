/**
 * Boeing 787-9 Audio Module
 * Exports all audio-related modules for the b787-9 aircraft
 * 
 * Directory structure:
 * public/models/b787-9/
 * ├── b787-9-Singapore-Airline.glb
 * └── audio/
 *     ├── StartcombX.wav           # Reference recording (18.2s, 44.1kHz, stereo)
 *     └── scripts/
 *         ├── index.ts             # This file - main exports
 *         ├── engine-config.ts     # GEnX-1B physics & spectral parameters
 *         ├── engine-processor.ts  # AudioWorkletProcessor (48 kHz)
 *         └── README.md            # Documentation
 */

// Re-export configuration
export * from './engine-config.js';

// Re-export processor (for direct use)
export { } from './engine-processor.js';

/**
 * Aircraft audio metadata
 */
export const B787_AUDIO_META = {
  aircraft: 'Boeing 787-9',
  engineModel: 'GEnX-1B',
  referenceRecording: 'StartcombX.wav',
  recordingDuration: 18.23,
  recordingSampleRate: 44100,
  recordingChannels: 2,
  
  // Key spectral features from reference
  spectralFeatures: {
    coreRumblePeak: 86,        // Hz - strongest peak
    fanBPFRecorded: 290,       // Hz - at ~38% N1
    turbineBand: [2600, 3000], // Hz - strongest turbine band
    coreBand: [60, 120],       // Hz
    fanBPFMax: 750,            // Hz at 100% N1
    turbineBandRange: [1800, 4000], // Hz
    exhaustBandRange: [1500, 5000], // Hz
  },
  
  // Engine parameters
  engine: {
    model: 'GEnX-1B',
    fanBlades: 18,
    fanDiameter: 2.84,
    fanMaxRPM: 2500,
    fanTipSpeedMach: 1.3,
    coreMaxRPM: 10000,
    turbineStages: 3,
  },
  
  // Cockpit acoustic
  cockpit: {
    lpfFrequency: 950,
    lpfQ: 1.5,
  },
  
  // Master volume
  masterGain: 0.35,
};

/**
 * Create a configured audio engine for this aircraft
 */
export async function createB787AudioEngine(
  audioContext: AudioContext,
  telemetryBuffer?: SharedArrayBuffer
): Promise<AudioWorkletNode> {
  // Create shared telemetry buffer if not provided
  const buffer = telemetryBuffer ?? new SharedArrayBuffer(128 * 4);
  
  // Load and register the processor (compiled by Vite from src/audio/worklet)
  await audioContext.audioWorklet.addModule(
    new URL('../../../src/audio/worklet/engine-processor.ts', import.meta.url).toString()
  );
  
  // Create the worklet node
  const node = new AudioWorkletNode(
    audioContext,
    'b787-9-genx-engine',
    {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2], // Stereo
      processorOptions: { telemetryBuffer: buffer },
    }
  );
  
  // Store buffer reference on node for later access
  (node as any).telemetryBuffer = buffer;
  
  // Connect to destination
  node.connect(audioContext.destination);
  
  return node;
}

/**
 * Telemetry helper for this aircraft
 */
export function createB787Telemetry(partial: {
  n1?: number; n2?: number; airspeedKnots?: number;
  flapsPosition?: number; flapsMoving?: boolean;
  gearPosition?: number; gearMoving?: boolean;
  isCockpitView?: boolean; throttle?: number;
  altitudeFt?: number; mach?: number; isPaused?: boolean;
}): {
  n1: number; n2: number; airspeedKnots: number;
  flapsPosition: number; flapsMoving: boolean;
  gearPosition: number; gearMoving: boolean;
  isCockpitView: boolean; throttle: number;
  altitudeFt: number; mach: number; isPaused: boolean;
} {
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