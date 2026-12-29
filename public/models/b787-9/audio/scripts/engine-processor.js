// src/audio/worklet/engine-processor.ts
var TelemetryBuffer = class _TelemetryBuffer {
  buffer;
  view;
  intView;
  constructor(existingBuffer) {
    if (existingBuffer) {
      this.buffer = existingBuffer;
      this.view = new Float32Array(this.buffer);
      this.intView = new Int32Array(this.buffer);
    } else {
      this.buffer = new SharedArrayBuffer(128 * 4);
      this.view = new Float32Array(this.buffer);
      this.intView = new Int32Array(this.buffer);
    }
    this.clear();
  }
  getBuffer() {
    return this.buffer;
  }
  clear() {
    this.view.fill(0);
    this.intView.fill(0);
  }
  // Float32 indices
  static IDX_N1 = 0;
  static IDX_N2 = 1;
  static IDX_AIRSPEED = 2;
  static IDX_FLAPS_POS = 3;
  static IDX_GEAR_POS = 4;
  static IDX_THROTTLE = 5;
  static IDX_ALTITUDE = 6;
  static IDX_MACH = 7;
  // Int32 flag indices (placed at >= 16 so they never overlap Float32 indices 0..15)
  static FLAG_FLAPS_MOVING = 16;
  static FLAG_GEAR_MOVING = 17;
  static FLAG_COCKPIT_VIEW = 18;
  static FLAG_IS_PAUSED = 19;
  writeTelemetry(t) {
    this.view[_TelemetryBuffer.IDX_N1] = t.n1;
    this.view[_TelemetryBuffer.IDX_N2] = t.n2;
    this.view[_TelemetryBuffer.IDX_AIRSPEED] = t.airspeedKnots;
    this.view[_TelemetryBuffer.IDX_FLAPS_POS] = t.flapsPosition;
    this.view[_TelemetryBuffer.IDX_GEAR_POS] = t.gearPosition;
    this.view[_TelemetryBuffer.IDX_THROTTLE] = t.throttle;
    this.view[_TelemetryBuffer.IDX_ALTITUDE] = t.altitudeFt;
    this.view[_TelemetryBuffer.IDX_MACH] = t.mach;
    this.intView[_TelemetryBuffer.FLAG_FLAPS_MOVING] = t.flapsMoving ? 1 : 0;
    this.intView[_TelemetryBuffer.FLAG_GEAR_MOVING] = t.gearMoving ? 1 : 0;
    this.intView[_TelemetryBuffer.FLAG_COCKPIT_VIEW] = t.isCockpitView ? 1 : 0;
  }
  readTelemetry() {
    return {
      n1: this.view[_TelemetryBuffer.IDX_N1],
      n2: this.view[_TelemetryBuffer.IDX_N2],
      airspeedKnots: this.view[_TelemetryBuffer.IDX_AIRSPEED],
      flapsPosition: this.view[_TelemetryBuffer.IDX_FLAPS_POS],
      flapsMoving: this.intView[_TelemetryBuffer.FLAG_FLAPS_MOVING] === 1,
      gearPosition: this.view[_TelemetryBuffer.IDX_GEAR_POS],
      gearMoving: this.intView[_TelemetryBuffer.FLAG_GEAR_MOVING] === 1,
      isCockpitView: this.intView[_TelemetryBuffer.FLAG_COCKPIT_VIEW] === 1,
      throttle: this.view[_TelemetryBuffer.IDX_THROTTLE],
      altitudeFt: this.view[_TelemetryBuffer.IDX_ALTITUDE],
      mach: this.view[_TelemetryBuffer.IDX_MACH],
      isPaused: this.intView[_TelemetryBuffer.FLAG_IS_PAUSED] === 1
    };
  }
};
var FastRandom = class {
  seed;
  constructor(seed) {
    this.seed = seed | 0;
  }
  next() {
    this.seed = this.seed * 1664525 + 1013904223 | 0;
    return this.seed / 2147483648;
  }
  nextFloat() {
    this.seed = this.seed * 1664525 + 1013904223 | 0;
    return (this.seed >>> 0) / 4294967296;
  }
};
var PinkNoise = class {
  next(rng, state) {
    const white = rng.next();
    state[0] = 0.99886 * state[0] + white * 0.0555179;
    state[1] = 0.99332 * state[1] + white * 0.0750759;
    state[2] = 0.969 * state[2] + white * 0.153852;
    state[3] = 0.8665 * state[3] + white * 0.3104856;
    state[4] = 0.55 * state[4] + white * 0.5329522;
    state[5] = -0.7616 * state[5] - white * 0.016898;
    const sum = state[0] + state[1] + state[2] + state[3] + state[4] + state[5] + state[6];
    state[6] = white * 0.115926;
    return sum * 0.11;
  }
};
var Biquad = class {
  b0 = 1;
  b1 = 0;
  b2 = 0;
  a1 = 0;
  a2 = 0;
  x1 = 0;
  x2 = 0;
  y1 = 0;
  y2 = 0;
  setLP(freq, q, sr) {
    const w0 = 2 * Math.PI * freq / sr;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const alpha = sinW0 / (2 * q);
    const b0 = (1 - cosW0) * 0.5;
    const b1 = 1 - cosW0;
    const b2 = (1 - cosW0) * 0.5;
    const a0 = 1 + alpha;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = -2 * cosW0 / a0;
    this.a2 = (1 - alpha) / a0;
  }
  setHP(freq, q, sr) {
    const w0 = 2 * Math.PI * freq / sr;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const alpha = sinW0 / (2 * q);
    const b0 = (1 + cosW0) * 0.5;
    const b1 = -(1 + cosW0);
    const b2 = (1 + cosW0) * 0.5;
    const a0 = 1 + alpha;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = -2 * cosW0 / a0;
    this.a2 = (1 - alpha) / a0;
  }
  setBP(freq, q, sr) {
    const w0 = 2 * Math.PI * freq / sr;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const alpha = sinW0 / (2 * q);
    const b0 = alpha;
    const b1 = 0;
    const b2 = -alpha;
    const a0 = 1 + alpha;
    this.b0 = b0 / a0;
    this.b1 = b1 / a0;
    this.b2 = b2 / a0;
    this.a1 = -2 * cosW0 / a0;
    this.a2 = (1 - alpha) / a0;
  }
  process(input) {
    const out = this.b0 * input + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1;
    this.x1 = input;
    this.y2 = this.y1;
    this.y1 = out;
    return out;
  }
  reset() {
    this.x1 = this.x2 = this.y1 = this.y2 = 0;
  }
};
var OnePole = class {
  y = 0;
  coeff = 0.99;
  setFreq(freq, sr) {
    this.coeff = Math.exp(-2 * Math.PI * freq / sr);
  }
  process(input) {
    return this.y = input + this.coeff * (this.y - input);
  }
  setValue(v) {
    this.y = v;
  }
};
var GENX = {
  FAN_BLADES: 18,
  FAN_MAX_RPM: 2500,
  FAN_MAX_BPF: 750,
  // 18 * 2500 / 60
  CORE_MAX_RPM: 1e4,
  TURBINE_STAGES: 3,
  MASTER_GAIN: 0.35,
  COCKPIT_LPF: 950,
  COCKPIT_Q: 1.5
};
var SR = 48e3;
var PHYS = {
  getBladePassFreq: (n1) => n1 * GENX.FAN_MAX_BPF,
  getCoreFreq: (n2) => 60 + n2 * 60,
  getTurbineFreq: (n2) => 1800 + n2 * 1800,
  getExhaustFreq: (n1) => 1500 + n1 * 3e3,
  getWindFreq: (airspeed) => 150 + Math.min(1, airspeed / 500) ** 2 * 3e3,
  coreGain: (n2) => Math.pow(n2, 1.5) * 0.18,
  fanGain: (n1) => Math.pow(n1, 1.1) * 0.28,
  turbineGain: (n2) => Math.pow(n2, 1.8) * 0.1,
  exhaustGain: (n1) => Math.exp(n1 * 2.5 - 2.5) * 0.18,
  windGain: (airspeed) => Math.pow(Math.min(1, airspeed / 500), 1.8) * 0.15,
  dragGain: (gearPos, flapsPos, airspeed) => (gearPos + flapsPos) * 0.5 * Math.pow(airspeed / 500, 2) * 0.1,
  exhaustBW: (n1) => 800 + n1 * 1200
};
var B787EngineProcessor = class {
  sampleRate = SR;
  telemetryBuffer;
  rng;
  pinkNoise;
  // Filters - Physics-based frequencies
  cockpitLPF;
  engineCoreLPF;
  fanBPF;
  turbineLPF;
  exhaustBPF;
  windLPF;
  dragBPF;
  actuatorBPF;
  gearDoorBPF;
  gearHydraulicBPF;
  flapsThudLpf = null;
  gearClunkBPF = null;
  gearClunkLPF = null;
  // Smoothers - Physics-based time constants
  n1Smoother;
  // 15 Hz (67ms)
  n2Smoother;
  // 12 Hz (83ms)
  airspeedSmoother;
  // 5 Hz
  flapsPosSmoother;
  // 8 Hz
  gearPosSmoother;
  // 6 Hz
  masterGainSmoother;
  // Oscillator phases - 18 fan blades + 3 turbine stages + continuous harmonics
  fanPhases;
  turbinePhases;
  corePhase = 0;
  fanHarmonicPhase = 0;
  turbineHarmonicPhase = 0;
  lfoPhase = 0;
  actuatorPhase = 0;
  gearHydraulicPhase = 0;
  // Pink noise states per layer
  pinkStates = {};
  // Transition detection state (timers start >= duration so no spurious thud on init)
  prevFlapsMoving = false;
  prevGearMoving = false;
  prevGearPos = 1;
  flapsThudTimer = 1;
  gearClunkTimer = 1;
  gearDoorTriggered = false;
  static get parameterDescriptors() {
    return [
      { name: "masterGain", defaultValue: GENX.MASTER_GAIN, minValue: 0, maxValue: 2 },
      { name: "cockpitLPFFreq", defaultValue: GENX.COCKPIT_LPF, minValue: 200, maxValue: 5e3 },
      { name: "cockpitLPFQ", defaultValue: GENX.COCKPIT_Q, minValue: 0.5, maxValue: 10 }
    ];
  }
  constructor(options) {
    this.sampleRate = sampleRate || SR;
    const sab = options.processorOptions?.telemetryBuffer;
    this.telemetryBuffer = new TelemetryBuffer(sab);
    this.rng = new FastRandom(Date.now() + Math.random() * 1e4);
    this.pinkNoise = new PinkNoise();
    this.cockpitLPF = new Biquad();
    this.engineCoreLPF = new Biquad();
    this.fanBPF = new Biquad();
    this.turbineLPF = new Biquad();
    this.exhaustBPF = new Biquad();
    this.windLPF = new Biquad();
    this.dragBPF = new Biquad();
    this.actuatorBPF = new Biquad();
    this.gearDoorBPF = new Biquad();
    this.gearHydraulicBPF = new Biquad();
    this.n1Smoother = new OnePole();
    this.n1Smoother.setFreq(15, this.sampleRate);
    this.n2Smoother = new OnePole();
    this.n2Smoother.setFreq(12, this.sampleRate);
    this.airspeedSmoother = new OnePole();
    this.airspeedSmoother.setFreq(5, this.sampleRate);
    this.flapsPosSmoother = new OnePole();
    this.flapsPosSmoother.setFreq(8, this.sampleRate);
    this.gearPosSmoother = new OnePole();
    this.gearPosSmoother.setFreq(6, this.sampleRate);
    this.masterGainSmoother = new OnePole();
    this.masterGainSmoother.setFreq(30, this.sampleRate);
    this.fanPhases = new Float32Array(18);
    for (let i = 0; i < 18; i++) this.fanPhases[i] = Math.random() * 2 * Math.PI;
    this.turbinePhases = new Float32Array(3);
    for (let i = 0; i < 3; i++) this.turbinePhases[i] = Math.random() * 2 * Math.PI;
    const layers = ["core1", "core2", "fan", "turbine", "exhaust", "exhaustDetail", "wind", "turb", "drag", "actuator", "gearDoor", "gearHydraulic", "flapsThud", "gearClunk"];
    for (const layer of layers) this.pinkStates[layer] = new Float32Array(7);
    this.updateFilters(GENX.COCKPIT_LPF, GENX.COCKPIT_Q);
  }
  updateFilters(cockpitFreq, cockpitQ) {
    this.cockpitLPF.setLP(cockpitFreq, cockpitQ, this.sampleRate);
    this.engineCoreLPF.setLP(120, 2.5, this.sampleRate);
    this.fanBPF.setBP(290, 3, this.sampleRate);
    this.turbineLPF.setLP(3500, 1.5, this.sampleRate);
    this.exhaustBPF.setBP(2500, 1.5, this.sampleRate);
    this.windLPF.setLP(500, 1, this.sampleRate);
    this.dragBPF.setBP(250, 2, this.sampleRate);
    this.actuatorBPF.setBP(260, 3, this.sampleRate);
    this.gearDoorBPF.setBP(4e3, 2, this.sampleRate);
    this.gearHydraulicBPF.setBP(500, 2, this.sampleRate);
  }
  parameterChanged(_name, _index, _newValue) {
  }
  process(_inputs, outputs, parameters) {
    const output = outputs[0];
    const channelCount = output.length;
    const blockSize = output[0].length;
    const telemetry = this.telemetryBuffer.readTelemetry();
    const n1 = this.n1Smoother.process(telemetry.n1);
    const n2 = this.n2Smoother.process(telemetry.n2);
    const airspeed = this.airspeedSmoother.process(telemetry.airspeedKnots);
    const flapsPos = this.flapsPosSmoother.process(telemetry.flapsPosition);
    const gearPos = this.gearPosSmoother.process(telemetry.gearPosition);
    const masterGain = parameters.masterGain?.[0] ?? GENX.MASTER_GAIN;
    const cockpitFreq = parameters.cockpitLPFFreq?.[0] ?? GENX.COCKPIT_LPF;
    const cockpitQ = parameters.cockpitLPFQ?.[0] ?? GENX.COCKPIT_Q;
    this.cockpitLPF.setLP(cockpitFreq, cockpitQ, this.sampleRate);
    const flapsMoving = telemetry.flapsMoving;
    const gearMoving = telemetry.gearMoving;
    const flapsTransition = this.prevFlapsMoving && !flapsMoving;
    const gearTransition = this.prevGearMoving && !gearMoving;
    const gearDoorsClosing = this.prevGearPos > 0.05 && gearPos <= 0.05 && !gearMoving;
    const gearDoorsOpening = this.prevGearPos <= 0.05 && gearPos > 0.05 && !gearMoving;
    const gearUplock = this.prevGearPos > 0.01 && gearPos <= 0.01 && !gearMoving;
    const gearDownlock = this.prevGearPos < 0.99 && gearPos >= 0.99 && !gearMoving;
    this.prevFlapsMoving = flapsMoving;
    this.prevGearMoving = gearMoving;
    this.prevGearPos = gearPos;
    if (flapsTransition) this.flapsThudTimer = 0;
    if (gearTransition || gearUplock || gearDownlock) this.gearClunkTimer = 0;
    if (gearDoorsClosing || gearDoorsOpening) this.gearDoorTriggered = true;
    else this.gearDoorTriggered = false;
    const twoPiOverSr = 2 * Math.PI / this.sampleRate;
    const coreFreq = PHYS.getCoreFreq(n2);
    this.engineCoreLPF.setLP(Math.min(coreFreq * 2, this.sampleRate * 0.45), 2.5, this.sampleRate);
    const bladePassFreq = PHYS.getBladePassFreq(n1);
    this.fanBPF.setBP(Math.max(40, Math.min(bladePassFreq * 2, this.sampleRate * 0.45)), 3, this.sampleRate);
    const baseTurbineFreq = PHYS.getTurbineFreq(n2);
    this.turbineLPF.setLP(4e3, 1.5, this.sampleRate);
    const exhaustCenter = PHYS.getExhaustFreq(n1);
    const exhaustBW = PHYS.exhaustBW(n1);
    this.exhaustBPF.setBP(Math.min(exhaustCenter, this.sampleRate * 0.4), exhaustCenter / exhaustBW, this.sampleRate);
    const windFreq = PHYS.getWindFreq(airspeed);
    this.windLPF.setLP(Math.min(windFreq, this.sampleRate * 0.4), 1, this.sampleRate);
    for (let i = 0; i < blockSize; i++) {
      if (telemetry.isPaused) {
        for (let ch = 0; ch < channelCount; ch++) output[ch][i] = 0;
        continue;
      }
      this.lfoPhase += 5e-3;
      if (this.lfoPhase >= 2 * Math.PI) this.lfoPhase -= 2 * Math.PI;
      let sample = 0;
      if (n2 > 0.01) {
        this.corePhase += coreFreq * twoPiOverSr;
        if (this.corePhase >= 2 * Math.PI) this.corePhase -= 2 * Math.PI;
        const pink1 = this.getPinkNoise("core1");
        const pink2 = this.getPinkNoise("core2");
        const core = this.engineCoreLPF.process(pink1 * 0.7 + pink2 * 0.3) * PHYS.coreGain(n2);
        const h1 = Math.sin(this.corePhase) * 0.04 * n2;
        const h2 = Math.sin(this.corePhase * 2) * 0.05 * n2;
        const h3 = Math.sin(this.corePhase * 3) * 0.03 * n2;
        sample += core + h1 + h2 + h3;
      }
      if (n1 > 0.1) {
        const fadeIn = Math.min(1, Math.max(0, (n1 - 0.1) / 0.3));
        if (fadeIn > 0) {
          this.fanHarmonicPhase += bladePassFreq * twoPiOverSr;
          if (this.fanHarmonicPhase >= 2 * Math.PI) this.fanHarmonicPhase -= 2 * Math.PI;
          let fanSum = 0;
          for (let b = 0; b < 18; b++) {
            const detune = 1 + (b - 8.5) * 8e-4;
            const phaseInc = bladePassFreq * detune * twoPiOverSr;
            this.fanPhases[b] += phaseInc;
            if (this.fanPhases[b] >= 2 * Math.PI) this.fanPhases[b] -= 2 * Math.PI;
            const pulseWidth = 0.15;
            const pulse = this.fanPhases[b] < pulseWidth * 2 * Math.PI ? 1 : -0.15;
            fanSum += pulse * detune * Math.pow(fadeIn, 1.2);
          }
          fanSum /= 18;
          const buzzDrive = 2.5 + Math.max(0, n1 - 0.65) * 4;
          fanSum = Math.tanh(fanSum * buzzDrive) * 0.4;
          const fanOut = this.fanBPF.process(fanSum) * PHYS.fanGain(n1);
          const h2 = Math.sin(this.fanHarmonicPhase * 2) * 0.07 * n1 * fadeIn;
          const h3 = Math.sin(this.fanHarmonicPhase * 3) * 0.04 * n1 * fadeIn;
          sample += fanOut + h2 + h3;
        }
      }
      if (n2 > 0.08) {
        this.turbineHarmonicPhase += baseTurbineFreq * twoPiOverSr;
        if (this.turbineHarmonicPhase >= 2 * Math.PI) this.turbineHarmonicPhase -= 2 * Math.PI;
        let turbineSum = 0;
        for (let t = 0; t < 3; t++) {
          const freq = baseTurbineFreq * (1 + t * 0.02) * (1 + n2 * 0.25);
          this.turbinePhases[t] += freq * twoPiOverSr;
          if (this.turbinePhases[t] >= 2 * Math.PI) this.turbinePhases[t] -= 2 * Math.PI;
          turbineSum += Math.sin(this.turbinePhases[t]) * (1 + 0.1 * Math.sin(this.lfoPhase + t));
        }
        const turbine = this.turbineLPF.process(turbineSum / 3) * PHYS.turbineGain(n2);
        const h2 = Math.sin(this.turbineHarmonicPhase * 2) * 0.04 * Math.pow(n2, 2);
        const h3 = Math.sin(this.turbineHarmonicPhase * 3) * 0.025 * Math.pow(n2, 2);
        sample += turbine + h2 + h3;
      }
      if (n1 > 0.03) {
        const pink = this.getPinkNoise("exhaust");
        const exhaustGain = PHYS.exhaustGain(n1);
        const exhaust = this.exhaustBPF.process(pink) * exhaustGain;
        const detail = this.getPinkNoise("exhaustDetail") * 0.04 * n1;
        sample += exhaust + detail;
      }
      if (airspeed > 5) {
        const pink = this.getPinkNoise("wind");
        const speedRatio = Math.min(1, airspeed / 500);
        const windGain = PHYS.windGain(airspeed);
        const wind = this.windLPF.process(pink) * windGain;
        const turbAmount = (gearPos + flapsPos) * 0.5;
        if (turbAmount > 0.01) {
          const turb = this.getPinkNoise("turb") * 0.02 * turbAmount * speedRatio;
          sample += turb;
        }
        sample += wind;
      }
      const dragPos = (gearPos + flapsPos) * 0.5;
      if (dragPos > 0.01 && airspeed > 10) {
        const pink = this.getPinkNoise("drag");
        const dragGain = PHYS.dragGain(gearPos, flapsPos, airspeed);
        const turb = 1 + 0.2 * Math.sin(this.lfoPhase * 2);
        const drag = this.dragBPF.process(pink) * dragGain * turb;
        sample += drag;
      }
      if (flapsMoving) {
        this.actuatorPhase += 260 * twoPiOverSr;
        if (this.actuatorPhase >= 2 * Math.PI) this.actuatorPhase -= 2 * Math.PI;
        const motor = Math.sin(this.actuatorPhase);
        const am = 0.85 + 0.15 * Math.sin(this.lfoPhase);
        const motorOut = this.actuatorBPF.process(motor * am * 0.12);
        sample += motorOut;
      }
      if (this.flapsThudTimer < 0.05) {
        this.flapsThudTimer += 1 / this.sampleRate;
        const progress = this.flapsThudTimer / 0.05;
        const envelope = Math.exp(-progress * 10);
        const thudSine = Math.sin(2 * Math.PI * 140 * this.flapsThudTimer) * envelope;
        const thudClick = this.getPinkNoise("flapsThud") * envelope * 0.5;
        if (!this.flapsThudLpf) this.flapsThudLpf = new Biquad();
        this.flapsThudLpf.setLP(500, 0.707, this.sampleRate);
        const thud = this.flapsThudLpf.process((thudSine + thudClick) * 0.18);
        sample += thud;
      }
      if (gearMoving) {
        const cyclePos = gearPos;
        if (cyclePos < 0.05 || cyclePos > 0.95) {
          const doorIntensity = cyclePos < 0.05 ? cyclePos / 0.05 : (1 - cyclePos) / 0.05;
          const pink = this.getPinkNoise("gearDoor");
          this.gearDoorBPF.setBP(4e3, 2, this.sampleRate);
          const doorHiss = this.gearDoorBPF.process(pink) * doorIntensity * 0.08;
          sample += doorHiss;
        }
        if (cyclePos >= 0.05 && cyclePos <= 0.95) {
          const loadFactor = 1 - gearPos * 0.3;
          const hydFreq = 400 + 250 * loadFactor;
          const phaseInc = hydFreq * 2 * Math.PI / this.sampleRate;
          this.gearHydraulicPhase += phaseInc;
          if (this.gearHydraulicPhase >= 2 * Math.PI) this.gearHydraulicPhase -= 2 * Math.PI;
          const pink = this.getPinkNoise("gearHydraulic");
          this.gearHydraulicBPF.setBP(hydFreq, 2, this.sampleRate);
          const hydraulic = this.gearHydraulicBPF.process(
            Math.sin(this.gearHydraulicPhase) * 0.08 + pink * 0.04
          );
          sample += hydraulic;
        }
      }
      if (this.gearDoorTriggered) {
        const pink = this.getPinkNoise("gearDoor");
        this.gearDoorBPF.setBP(4e3, 2, this.sampleRate);
        const door = this.gearDoorBPF.process(pink) * 0.15;
        sample += door;
      }
      if (this.gearClunkTimer < 0.04) {
        this.gearClunkTimer += 1 / this.sampleRate;
        const progress = this.gearClunkTimer / 0.04;
        const envelope = Math.exp(-progress * 12);
        const clunkSine = Math.sin(2 * Math.PI * 95 * this.gearClunkTimer) * envelope;
        const clunkNoise = this.getPinkNoise("gearClunk") * envelope * 0.4;
        if (!this.gearClunkBPF) this.gearClunkBPF = new Biquad();
        if (!this.gearClunkLPF) this.gearClunkLPF = new Biquad();
        this.gearClunkBPF.setBP(95, 3, this.sampleRate);
        this.gearClunkLPF.setLP(800, 0.707, this.sampleRate);
        const clunk = this.gearClunkLPF.process(this.gearClunkBPF.process(clunkSine + clunkNoise) * 0.25);
        sample += clunk;
      }
      if (telemetry.isCockpitView) {
        sample = this.cockpitLPF.process(sample);
      }
      sample *= masterGain;
      for (let ch = 0; ch < channelCount; ch++) {
        output[ch][i] = sample;
      }
    }
    return true;
  }
  getPinkNoise(layer) {
    let state = this.pinkStates[layer];
    if (!state) {
      state = new Float32Array(7);
      this.pinkStates[layer] = state;
    }
    return this.pinkNoise.next(this.rng, state);
  }
};
registerProcessor("b787-9-genx-engine", B787EngineProcessor);
