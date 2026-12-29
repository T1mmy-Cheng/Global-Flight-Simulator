/**
 * Boeing 787-9 Audio Module (compiled)
 * Re-exports configuration and provides factory for the compiled AudioWorkletProcessor
 */

// Re-export configuration from local copy
export * from './engine-config.js';
export { B787WavAudioEngine, type B787WavTelemetry } from './B787WavAudioEngine.js';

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
  
  // Load the compiled AudioWorklet processor from public folder
  // This is the esbuild-compiled JS file with registerProcessor at global scope
  const workletUrl = '/models/b787-9/audio/scripts/engine-processor.js';
  await audioContext.audioWorklet.addModule(workletUrl);
  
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

  const masterGain = audioContext.createGain();
  masterGain.gain.setValueAtTime(B787_AUDIO_META.masterGain, audioContext.currentTime);
  node.connect(masterGain);
  masterGain.connect(audioContext.destination);

  // Store buffer and gain references on node for later access
  (node as any).telemetryBuffer = buffer;
  (node as any).masterGain = masterGain;
  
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