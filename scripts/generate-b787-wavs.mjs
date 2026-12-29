#!/usr/bin/env node
/**
 * Generates seamless-looping physics-synthesized GEnX-1B (Boeing 787-9) .wav files
 * calibrated to StartcombX.wav spectral features:
 *   - Core rumble: 60-120 Hz (peak ~86 Hz)
 *   - Fan BPF: 18 blades * RPM / 60 (165 Hz idle, 290 Hz @ 38% N1, 750 Hz @ 100% N1)
 *   - Turbine whine: 1.8-4.0 kHz (peak 2.6-3.0 kHz)
 *   - Jet exhaust: 120-400 Hz roar + 1.5-5.0 kHz broadband rush
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const SAMPLE_RATE = 44100;
const OUT_DIR = resolve('public/models/b787-9/audio');

function createRng(seed) {
  let s = seed | 0;
  return () => {
    s = (s * 1664525 + 1013904223) | 0;
    return s / 2147483648;
  };
}

function createPinkNoise(rng) {
  const b = new Float64Array(7);
  return () => {
    const white = rng();
    b[0] = 0.99886 * b[0] + white * 0.0555179;
    b[1] = 0.99332 * b[1] + white * 0.0750759;
    b[2] = 0.96900 * b[2] + white * 0.1538520;
    b[3] = 0.86650 * b[3] + white * 0.3104856;
    b[4] = 0.55000 * b[4] + white * 0.5329522;
    b[5] = -0.7616 * b[5] - white * 0.0168980;
    const sum = b[0] + b[1] + b[2] + b[3] + b[4] + b[5] + b[6];
    b[6] = white * 0.115926;
    return sum * 0.11;
  };
}

function createBiquad(type, freq, q, sr) {
  const w0 = (2 * Math.PI * freq) / sr;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * q);
  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;

  if (type === 'lp') {
    b0 = (1 - cosW0) * 0.5;
    b1 = 1 - cosW0;
    b2 = (1 - cosW0) * 0.5;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  } else if (type === 'bp') {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cosW0;
    a2 = 1 - alpha;
  }

  const nb0 = b0 / a0, nb1 = b1 / a0, nb2 = b2 / a0;
  const na1 = a1 / a0, na2 = a2 / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = nb0 * x + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

/** Make a buffer seamlessly loopable via equal-power crossfade at the boundary */
function makeSeamlessLoop(raw, targetSamples, fadeSamples) {
  const out = new Float32Array(targetSamples);
  for (let i = 0; i < targetSamples; i++) {
    out[i] = raw[i];
  }
  for (let i = 0; i < fadeSamples; i++) {
    const t = i / fadeSamples;
    const gOut = Math.cos(t * Math.PI * 0.5);
    const gIn = Math.sin(t * Math.PI * 0.5);
    out[i] = raw[i] * gIn + raw[targetSamples + i] * gOut;
  }
  return out;
}

function normalize(samples, peakTarget = 0.85) {
  let max = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = Math.abs(samples[i]);
    if (a > max) max = a;
  }
  if (max > 1e-6) {
    const scale = peakTarget / max;
    for (let i = 0; i < samples.length; i++) {
      samples[i] *= scale;
    }
  }
  return samples;
}

function writeWavMono(filePath, samples, sampleRate = SAMPLE_RATE) {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buf = Buffer.alloc(44 + dataBytes);

  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // PCM
  buf.writeUInt16LE(1, 20);  // AudioFormat = 1
  buf.writeUInt16LE(1, 22);  // Mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }

  writeFileSync(filePath, buf);
  console.log(`✓ Generated ${filePath} (${(buf.length / 1024).toFixed(1)} KB, ${(numSamples / sampleRate).toFixed(2)}s)`);
}

function synthesizeEngineLoop({
  durationSec = 4.0,
  n1,
  n2,
  seed,
  buzzDrive = 2.0,
  coreWeight = 0.5,
  fanWeight = 0.4,
  turbineWeight = 0.25,
  exhaustWeight = 0.35,
}) {
  const targetSamples = Math.floor(durationSec * SAMPLE_RATE);
  const fadeSamples = Math.floor(0.25 * SAMPLE_RATE);
  const totalSamples = targetSamples + fadeSamples;
  const raw = new Float32Array(totalSamples);

  const rng = createRng(seed);
  const pinkCore = createPinkNoise(rng);
  const pinkExhaust = createPinkNoise(rng);
  const pinkRoar = createPinkNoise(rng);

  const coreFreq = 60 + n2 * 60;          // 60-120 Hz (86 Hz @ ~43% N2)
  const fanBpf = n1 * 750;                // 18 * 2500 / 60 = 750 Hz @ 100% N1
  const turbineFreq = 1800 + n2 * 1800;   // 1.8-3.6 kHz
  const exhaustFreq = 1500 + n1 * 3000;

  const coreLP = createBiquad('lp', coreFreq * 2.1, 2.2, SAMPLE_RATE);
  const fanBP = createBiquad('bp', Math.max(80, fanBpf * 1.4), 2.5, SAMPLE_RATE);
  const turbLP = createBiquad('lp', 4200, 1.4, SAMPLE_RATE);
  const exhaustBP = createBiquad('bp', exhaustFreq, 1.3, SAMPLE_RATE);
  const roarLP = createBiquad('lp', 180 + n1 * 180, 1.2, SAMPLE_RATE);

  const fanPhases = new Float64Array(18);
  for (let b = 0; b < 18; b++) fanPhases[b] = (b / 18) * 2 * Math.PI;
  const turbPhases = new Float64Array(3);
  let corePhase = 0;
  let fanHarmPhase = 0;

  const twoPiOverSr = (2 * Math.PI) / SAMPLE_RATE;

  for (let i = 0; i < totalSamples; i++) {
    corePhase += coreFreq * twoPiOverSr;
    if (corePhase >= 2 * Math.PI) corePhase -= 2 * Math.PI;

    fanHarmPhase += fanBpf * twoPiOverSr;
    if (fanHarmPhase >= 2 * Math.PI) fanHarmPhase -= 2 * Math.PI;

    // 1. Core rumble
    const coreNoise = coreLP(pinkCore());
    const coreTones = Math.sin(corePhase) * 0.16 + Math.sin(corePhase * 2) * 0.10 + Math.sin(corePhase * 3) * 0.05;
    const coreSample = (coreNoise * 0.8 + coreTones) * coreWeight;

    // 2. 18-blade fan BPF + buzzsaw
    let fanSum = 0;
    for (let b = 0; b < 18; b++) {
      const detune = 1 + (b - 8.5) * 0.0009;
      fanPhases[b] += fanBpf * detune * twoPiOverSr;
      if (fanPhases[b] >= 2 * Math.PI) fanPhases[b] -= 2 * Math.PI;
      fanSum += fanPhases[b] < 0.15 * 2 * Math.PI ? 1 : -0.15;
    }
    fanSum = Math.tanh((fanSum / 18) * buzzDrive) * 0.5;
    const fanSample = (fanBP(fanSum) + Math.sin(fanHarmPhase) * 0.15 + Math.sin(fanHarmPhase * 2) * 0.08) * fanWeight;

    // 3. 3-stage turbine whine
    let turbSum = 0;
    for (let t = 0; t < 3; t++) {
      const f = turbineFreq * (1 + t * 0.025);
      turbPhases[t] += f * twoPiOverSr;
      if (turbPhases[t] >= 2 * Math.PI) turbPhases[t] -= 2 * Math.PI;
      turbSum += Math.sin(turbPhases[t]);
    }
    const turbSample = turbLP(turbSum / 3) * 0.35 * turbineWeight;

    // 4. Jet exhaust roar + broadband rush
    const exhaustSample = (exhaustBP(pinkExhaust()) * 0.55 + roarLP(pinkRoar()) * 0.9) * exhaustWeight;

    raw[i] = coreSample + fanSample + turbSample + exhaustSample;
  }

  return normalize(makeSeamlessLoop(raw, targetSamples, fadeSamples), 0.85);
}

function synthesizeWindLoop(durationSec = 4.0) {
  const targetSamples = Math.floor(durationSec * SAMPLE_RATE);
  const fadeSamples = Math.floor(0.25 * SAMPLE_RATE);
  const totalSamples = targetSamples + fadeSamples;
  const raw = new Float32Array(totalSamples);

  const rng = createRng(9001);
  const pink = createPinkNoise(rng);
  const lp = createBiquad('lp', 900, 0.8, SAMPLE_RATE);

  for (let i = 0; i < totalSamples; i++) {
    raw[i] = lp(pink());
  }

  return normalize(makeSeamlessLoop(raw, targetSamples, fadeSamples), 0.75);
}

function createBrownNoise(rng) {
  let last = 0;
  return () => {
    const white = rng();
    last = (last + 0.025 * white) / 1.025;
    return last * 3.2;
  };
}

function synthesizeCoreIdleLoop(durationSec = 10.0) {
  const targetSamples = Math.floor(durationSec * SAMPLE_RATE);
  const fadeSamples = Math.floor(0.5 * SAMPLE_RATE);
  const totalSamples = targetSamples + fadeSamples;
  const raw = new Float32Array(totalSamples);

  const rng = createRng(1001);
  const pinkSub = createPinkNoise(rng);
  const brownCore = createBrownNoise(rng);
  const pinkAir = createPinkNoise(rng);

  // Heavy 45-95 Hz chest-thumping core rumble + subtle warm airflow, zero harsh white noise
  const subLP = createBiquad('lp', 95, 1.4, SAMPLE_RATE);
  const chestBP = createBiquad('bp', 68, 1.3, SAMPLE_RATE);
  const airLP = createBiquad('lp', 340, 0.7, SAMPLE_RATE);
  const warmTurbLP = createBiquad('lp', 2400, 0.9, SAMPLE_RATE);

  let corePhase1 = 0; // ~56 Hz fundamental
  let corePhase2 = 0; // ~84 Hz chest peak
  let fanPhase = 0;   // ~165 Hz (22% N1 * 750)
  let turbPhase = 0;  // ~2150 Hz subtle clean turbine whine
  let lfoPhase = 0;
  const twoPiOverSr = (2 * Math.PI) / SAMPLE_RATE;

  for (let i = 0; i < totalSamples; i++) {
    lfoPhase += 0.35 * twoPiOverSr;
    const flutter = 1 + 0.08 * Math.sin(lfoPhase) + 0.04 * Math.sin(lfoPhase * 2.7);

    corePhase1 += 56 * twoPiOverSr;
    corePhase2 += 84 * twoPiOverSr;
    fanPhase += 165 * twoPiOverSr;
    turbPhase += 2150 * twoPiOverSr;

    if (corePhase1 >= 2 * Math.PI) corePhase1 -= 2 * Math.PI;
    if (corePhase2 >= 2 * Math.PI) corePhase2 -= 2 * Math.PI;
    if (fanPhase >= 2 * Math.PI) fanPhase -= 2 * Math.PI;
    if (turbPhase >= 2 * Math.PI) turbPhase -= 2 * Math.PI;

    const subRumble = subLP(brownCore()) * 0.65 + chestBP(pinkSub()) * 0.55;
    const chestTones = Math.sin(corePhase1) * 0.22 + Math.sin(corePhase2) * 0.18;
    const fanHum = Math.sin(fanPhase) * 0.045 + Math.sin(fanPhase * 2) * 0.018;
    const airFlow = airLP(pinkAir()) * 0.14;
    const turbineWhine = warmTurbLP(Math.sin(turbPhase)) * 0.018;

    raw[i] = Math.tanh((subRumble * flutter + chestTones + fanHum + airFlow + turbineWhine) * 1.15) * 0.72;
  }

  return normalize(makeSeamlessLoop(raw, targetSamples, fadeSamples), 0.72);
}

function synthesizeStartup25s(idleLoop) {
  const durationSec = 25.0;
  const totalSamples = Math.floor(durationSec * SAMPLE_RATE);
  const out = new Float32Array(totalSamples);

  const rng = createRng(4242);
  const pinkStarter = createPinkNoise(rng);
  const brownCowl = createBrownNoise(rng);
  const pinkComb = createPinkNoise(rng);
  const pinkCore = createPinkNoise(rng);

  // Filters for the 3 distinct acoustic phases
  const starterBP = createBiquad('bp', 1450, 1.1, SAMPLE_RATE);
  const cowlResBP = createBiquad('bp', 48, 2.2, SAMPLE_RATE);
  const whoompLP = createBiquad('lp', 82, 1.6, SAMPLE_RATE);
  const coreLP = createBiquad('lp', 110, 1.4, SAMPLE_RATE);
  const growlBP = createBiquad('bp', 165, 1.4, SAMPLE_RATE);

  let bladeThumpPhase = 0;
  let cowlPhase = 0;
  let whoompPhase = 0;
  let corePhase1 = 0;
  let corePhase2 = 0;
  let fanPhase = 0;
  let turbPhase = 0;
  const twoPiOverSr = (2 * Math.PI) / SAMPLE_RATE;

  // Delay buffer for hollow echoing composite fan cowl resonance (~22ms)
  const cowlDelayLen = Math.floor(0.022 * SAMPLE_RATE);
  const cowlDelay = new Float32Array(cowlDelayLen);
  let cowlDelayIdx = 0;

  for (let i = 0; i < totalSamples; i++) {
    const tSec = i / SAMPLE_RATE; // 0 .. 25.0s
    // Follows physics spool curve: idleN1=22, spoolConstant=16s -> rpm(t) = 22*(1 - exp(-t/16))
    const n1Norm = 0.22 * (1 - Math.exp(-tSec / 16.0));

    // Phase 1: 0-7s Starter & Blade Rotation
    const starterEnv =
      Math.min(1, tSec / 1.2) *
      (tSec < 7.0 ? 1.0 : Math.max(0, 1.0 - (tSec - 7.0) / 5.0));
    const thumpFreq = 35 + Math.min(1, tSec / 7.0) * 25; // 35 -> 60 Hz slow blade thump
    bladeThumpPhase += thumpFreq * twoPiOverSr;
    cowlPhase += (44 + tSec * 1.5) * twoPiOverSr;
    if (bladeThumpPhase >= 2 * Math.PI) bladeThumpPhase -= 2 * Math.PI;
    if (cowlPhase >= 2 * Math.PI) cowlPhase -= 2 * Math.PI;

    const starterHiss = starterBP(pinkStarter()) * 0.14 * starterEnv;
    const bladePulse = Math.pow(Math.max(0, Math.sin(bladeThumpPhase)), 3) * 0.22;
    const rawCowl = cowlResBP(brownCowl()) * 0.45 + Math.sin(cowlPhase) * 0.14 + bladePulse;
    const echoedCowl = rawCowl + cowlDelay[cowlDelayIdx] * 0.42;
    cowlDelay[cowlDelayIdx] = echoedCowl;
    cowlDelayIdx = (cowlDelayIdx + 1) % cowlDelayLen;
    const phase1 = starterHiss + echoedCowl * 0.55 * starterEnv;

    // Phase 2: 7-11s Fuel Light-Off ('whoomp' 40-80 Hz + rising low-mid turbine growl)
    let phase2 = 0;
    if (tSec >= 6.8 && tSec <= 14.5) {
      const lt = tSec - 7.0;
      const whoompAttack = lt < 0 ? (lt + 0.2) / 0.2 : 1.0;
      const whoompDecay = lt > 0 ? Math.exp(-lt / 2.2) : 1.0;
      const whoompEnv = Math.max(0, whoompAttack * whoompDecay);

      const wFreq = 42 + Math.min(1, Math.max(0, lt / 4.0)) * 36; // 42 -> 78 Hz
      whoompPhase += wFreq * twoPiOverSr;
      if (whoompPhase >= 2 * Math.PI) whoompPhase -= 2 * Math.PI;

      const whoompSub = whoompLP(pinkComb()) * 0.85 + Math.sin(whoompPhase) * 0.36;
      const growlEnv = lt > 0.6 ? Math.min(1, (lt - 0.6) / 2.0) * Math.max(0, 1 - Math.max(0, lt - 4.0) / 3.5) : 0;
      const growl = growlBP(pinkComb()) * 0.32 * growlEnv;
      phase2 = whoompSub * whoompEnv * 0.72 + growl;
    }

    // Phase 3: 11-25s Stabilizing to Idle (50-110 Hz core rumble + subtle clean turbine whine)
    const p3Env = tSec < 9.5 ? 0 : Math.min(1, (tSec - 9.5) / 3.5);
    const stabProgress = Math.max(0, Math.min(1, (tSec - 11.0) / 14.0));
    const cFreq1 = 48 + stabProgress * 8;   // -> 56 Hz
    const cFreq2 = 74 + stabProgress * 10;  // -> 84 Hz
    const fFreq = 110 + n1Norm * 250;       // -> ~165 Hz
    const tFreq = 1550 + stabProgress * 600; // -> 2150 Hz

    corePhase1 += cFreq1 * twoPiOverSr;
    corePhase2 += cFreq2 * twoPiOverSr;
    fanPhase += fFreq * twoPiOverSr;
    turbPhase += tFreq * twoPiOverSr;

    if (corePhase1 >= 2 * Math.PI) corePhase1 -= 2 * Math.PI;
    if (corePhase2 >= 2 * Math.PI) corePhase2 -= 2 * Math.PI;
    if (fanPhase >= 2 * Math.PI) fanPhase -= 2 * Math.PI;
    if (turbPhase >= 2 * Math.PI) turbPhase -= 2 * Math.PI;

    const p3Core = coreLP(pinkCore()) * 0.7 + Math.sin(corePhase1) * 0.20 + Math.sin(corePhase2) * 0.16;
    const p3Fan = Math.sin(fanPhase) * 0.045;
    const p3Turb = Math.sin(turbPhase) * 0.018 * stabProgress;
    const phase3 = (p3Core + p3Fan + p3Turb) * p3Env * 0.65;

    let mixed = phase1 + phase2 + phase3;

    // Smoothly morph the final 4 seconds (21-25s) into the exact b787-core-idle.wav tone & volume
    if (tSec >= 21.0) {
      const m = (tSec - 21.0) / 4.0;
      const idleSample = idleLoop[i % idleLoop.length];
      mixed = mixed * Math.cos(m * Math.PI * 0.5) + idleSample * Math.sin(m * Math.PI * 0.5);
    }

    out[i] = Math.tanh(mixed);
  }

  return normalize(out, 0.72);
}

mkdirSync(OUT_DIR, { recursive: true });

const coreIdleSamples = synthesizeCoreIdleLoop(10.0);
writeWavMono(resolve(OUT_DIR, 'b787-core-idle.wav'), coreIdleSamples);

writeWavMono(
  resolve(OUT_DIR, 'b787-fan-cruise.wav'),
  synthesizeEngineLoop({
    n1: 0.55,
    n2: 0.78,
    seed: 2002,
    buzzDrive: 2.8,
    coreWeight: 0.45,
    fanWeight: 0.60,
    turbineWeight: 0.32,
    exhaustWeight: 0.40,
  })
);

writeWavMono(
  resolve(OUT_DIR, 'b787-takeoff-roar.wav'),
  synthesizeEngineLoop({
    n1: 0.95,
    n2: 0.98,
    seed: 3003,
    buzzDrive: 4.8,
    coreWeight: 0.50,
    fanWeight: 0.55,
    turbineWeight: 0.28,
    exhaustWeight: 0.75,
  })
);

writeWavMono(resolve(OUT_DIR, 'b787-wind.wav'), synthesizeWindLoop(4.0));
writeWavMono(resolve(OUT_DIR, 'b787-startup.wav'), synthesizeStartup25s(coreIdleSamples));
