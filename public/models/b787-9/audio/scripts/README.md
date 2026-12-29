# Boeing 787-9 GEnX-1B Audio Module

## Overview
Procedural audio synthesis for the Boeing 787-9's GEnX-1B engines, implemented as an AudioWorkletProcessor running at 48 kHz on the audio thread.

## Directory Structure
```
public/models/b787-9/
├── b787-9-Singapore-Airline.glb    # 3D model
└── audio/
    ├── StartcombX.wav              # Reference recording (18.2s, 44.1kHz, stereo, 16-bit)
    └── scripts/
        ├── index.ts                # Main exports & metadata
        ├── engine-config.ts        # Physics & spectral parameters
        ├── engine-processor.ts     # AudioWorkletProcessor (48 kHz)
        └── README.md               # This file
```

## Reference Recording Analysis
The `StartcombX.wav` reference recording was analyzed to extract spectral signatures:

| Component | Frequency | Amplitude (dB) | Notes |
|-----------|-----------|----------------|-------|
| Core rumble | 86 Hz | 0 dB | Strongest peak, 60-120 Hz band |
| Fan BPF | 290 Hz | -2.6 dB | 18 blades at ~38% N1 |
| Turbine whine | 2.6-3 kHz | -47 to -52 dB | Strongest 2.6-3 kHz |
| Harmonics | 2x, 3x BPF | -6 to -12 dB | Visible in spectrum |

## Physics-Based Parameters

### Engine Geometry (GEnX-1B)
```typescript
fanBlades: 18
fanDiameter: 2.84 m
fanMaxRPM: 2500
fanTipSpeedMach: 1.3
coreMaxRPM: 10000
turbineStages: 3
```

### Blade Passing Frequency
```typescript
BPF = N1 × 750 Hz  // 18 blades × 2500 RPM / 60
// At recorded N1 (~38%): 290 Hz
```

### Spectral Mapping
| Layer | Frequency Range | Gain Curve | Reference Peak |
|-------|----------------|------------|----------------|
| Core Rumble | 60-120 Hz | ∝ n2^1.5 | 86 Hz (0 dB) |
| Fan BPF | 290 Hz (at rec. N1) | ∝ n1^1.1 | 290 Hz (-2.6 dB) |
| Fan Harmonics | 2×, 3× BPF | ∝ n1^1.1 | Visible |
| Turbine Whine | 1.8-3.6 kHz | ∝ n2^1.8 | 2.6-3 kHz |
| Exhaust | 1.5-4.5 kHz | exp(2.5×n1-2.5) | Broadband |

## AudioWorkletProcessor
- **Name**: `b787-9-genx-engine`
- **Sample Rate**: 48 kHz (AudioWorklet standard)
- **Output**: Stereo (2 channels)
- **Architecture**: Lock-free SharedArrayBuffer telemetry

### Layers (all enableable)
| Layer | Frequency | Type | Trigger |
|-------|-----------|------|---------|
| Core Rumble | 60-120 Hz | PinkNoise + LPF | n2 > 0.01 |
| Fan BPF | 290 Hz × N1 | 18× Pulse + BPF | n1 > 0.15 |
| Turbine Whine | 1.8-3.6 kHz | 3× Sine + LPF | n2 > 0.08 |
| Exhaust | 1.5-4.5 kHz | PinkNoise + BPF | n1 > 0.03 |
| Wind | 150 Hz - 3.15 kHz | PinkNoise + LPF | airspeed > 5 kts |
| Gear/Flap Drag | 250 Hz | PinkNoise + BPF | gear/flaps + speed |
| Flaps Actuator | 260 Hz | Sine + BPF | flapsMoving |
| Flaps Thud | 140 Hz | Decaying Sine | flapsMoving → false |
| Gear Doors | 4 kHz | PinkNoise + BPF | gearPos ≈ 0.05 |
| Gear Hydraulic | 400-650 Hz | Sine + BPF | gearMoving |
| Gear Clunk | 95 Hz | Decaying Sine + Noise | gear uplock/downlock |

## Cockpit Acoustic Model
```typescript
cockpitLPF: 950 Hz, Q=1.5  // Applied when isCockpitView=true
```

## Usage

### In Main Application
```typescript
import { createB787AudioEngine, createB787Telemetry } 
  from '/models/b787-9/audio/scripts/index.js';

// Create AudioContext (requires user gesture)
const audioContext = new AudioContext({ sampleRate: 48000 });
await audioContext.resume();

// Create engine
const engineNode = await createB787AudioEngine(audioContext);

// Update telemetry each frame (from main thread)
function updateTelemetry(telemetry) {
  // Write to SharedArrayBuffer (lock-free)
  // ... (handled by AircraftAudioEngine class)
}

// Or use the helper
engineNode.port.postMessage(createB787Telemetry({
  n1: 0.85,
  n2: 0.75,
  airspeedKnots: 250,
  flapsPosition: 0,
  flapsMoving: false,
  gearPosition: 0,
  gearMoving: false,
  isCockpitView: true,
}));
```

### Telemetry Schema
```typescript
interface Telemetry {
  n1: number;           // Fan speed 0-1
  n2: number;           // Core speed 0-1
  airspeedKnots: number;
  flapsPosition: number; // 0-1
  flapsMoving: boolean;
  gearPosition: number;  // 0=up, 1=down
  gearMoving: boolean;
  isCockpitView: boolean;
  throttle: number;
  altitudeFt: number;
  mach: number;
  isPaused: boolean;
}
```

## Calibration Notes
- Master gain: 0.35 (calibrated to match reference RMS)
- Reference recording: 18.2s, 44.1 kHz, stereo, 16-bit
- Recorded at ~38% N1 (290 Hz BPF peak)
- Cockpit LPF: 950 Hz (matches cabin insulation)

## Files Not Included
- Python prototype scripts (deleted - prototype phase complete)
- Test WAV files (generated during development)

## Future Aircraft
To add another aircraft:
1. Create `public/models/<aircraft-name>/audio/`
2. Add reference recording
3. Create `scripts/engine-config.ts` with new parameters
4. Create `scripts/engine-processor.ts` with new processor name
4. Register processor with unique name