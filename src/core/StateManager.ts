/**
 * State Manager
 * 
 * Single source of truth for aircraft state.
 * Provides immutable updates, observers, and history for replay/debugging.
 */

import type { AircraftState } from '../physics/engine.js';
import { emit } from './EventBus.js';

// ============================================================================
// Types
// ============================================================================

export interface StateSnapshot {
  timestamp: number;        // Simulation time (seconds)
  state: AircraftState;
}

export interface StateManagerConfig {
  /** Maximum history size (0 = unlimited) */
  maxHistory?: number;
  /** Enable history recording */
  recordHistory?: boolean;
}

// ============================================================================
// State Manager Class
// ============================================================================

export class StateManager {
  private _state: AircraftState;
  private _config: Required<StateManagerConfig>;
  private _history: StateSnapshot[] = [];
  private _observers = new Set<(state: AircraftState) => void>();
  private _simTime = 0;
  private _paused = false;
  
  constructor(initialState: AircraftState, config: StateManagerConfig = {}) {
    this._state = { ...initialState };
    this._config = {
      maxHistory: config.maxHistory ?? 10000,
      recordHistory: config.recordHistory ?? true,
    };
  }
  
  // ============================================================================
  // State Access
  // ============================================================================
  
  /** Get current state (immutable copy) */
  getState(): AircraftState {
    return { ...this._state };
  }
  
  /** Get current simulation time */
  getSimTime(): number {
    return this._simTime;
  }
  
  /** Check if paused */
  isPaused(): boolean {
    return this._paused;
  }
  
  // ============================================================================
  // State Updates
  // ============================================================================
  
  /**
   * Update state from physics step
   * Called by physics engine after each fixed timestep
   */
  setState(newState: AircraftState, simTime: number): void {
    this._state = { ...newState };
    this._simTime = simTime;
    
    // Record history
    if (this._config.recordHistory) {
      this._history.push({
        timestamp: simTime,
        state: { ...newState },
      });
      
      // Trim history
      if (this._config.maxHistory > 0 && this._history.length > this._config.maxHistory) {
        this._history.shift();
      }
    }
    
    // Notify observers
    this._notifyObservers();
    
    // Emit event
    emit('physics:step', { state: this._state, dt: 1/120 });
  }
  
  /**
   * Partial state update (for control inputs, etc.)
   */
  patchState(patch: Partial<AircraftState>): void {
    this._state = { ...this._state, ...patch };
    this._notifyObservers();
  }
  
  /**
   * Reset to initial state
   */
  reset(initialState: AircraftState, simTime: number = 0): void {
    this._state = { ...initialState };
    this._simTime = simTime;
    this._history = [];
    this._notifyObservers();
    // Do NOT emit 'sim:reset' here to avoid infinite loop with SimLoop
    // SimLoop calls StateManager.reset() directly and handles its own reset
  }
  
  // ============================================================================
  // Pause/Resume
  // ============================================================================
  
  pause(): void {
    if (!this._paused) {
      this._paused = true;
      emit('sim:pause', undefined);
    }
  }
  
  resume(): void {
    if (this._paused) {
      this._paused = false;
      emit('sim:resume', undefined);
    }
  }
  
  togglePause(): void {
    if (this._paused) this.resume(); else this.pause();
  }
  
  // ============================================================================
  // History & Replay
  // ============================================================================
  
  /** Get state at specific simulation time (interpolated) */
  getStateAt(time: number): AircraftState | null {
    if (this._history.length === 0) return null;
    
    // Find closest snapshots
    let before = this._history[0];
    let after = this._history[this._history.length - 1];
    
    for (let i = 0; i < this._history.length - 1; i++) {
      if (this._history[i].timestamp <= time && this._history[i + 1].timestamp >= time) {
        before = this._history[i];
        after = this._history[i + 1];
        break;
      }
    }
    
    if (before.timestamp === after.timestamp) return before.state;
    
    // Interpolate
    const t = (time - before.timestamp) / (after.timestamp - before.timestamp);
    return this._interpolateStates(before.state, after.state, t);
  }
  
  /** Get recent history */
  getHistory(maxCount?: number): StateSnapshot[] {
    const count = maxCount ?? this._history.length;
    return this._history.slice(-count);
  }
  
  /** Clear history */
  clearHistory(): void {
    this._history = [];
  }
  
  // ============================================================================
  // Observers
  // ============================================================================
  
  /** Subscribe to state changes */
  subscribe(observer: (state: AircraftState) => void): () => void {
    this._observers.add(observer);
    return () => this._observers.delete(observer);
  }
  
  private _notifyObservers(): void {
    this._observers.forEach(obs => obs(this._state));
  }
  
  // ============================================================================
  // Helpers
  // ============================================================================
  
  private _interpolateStates(a: AircraftState, b: AircraftState, t: number): AircraftState {
    const lerp = (x: number, y: number) => x + (y - x) * t;
    
    // Quaternion nlerp
    const qa = a.q, qb = b.q;
    const q = [
      lerp(qa[0], qb[0]),
      lerp(qa[1], qb[1]),
      lerp(qa[2], qb[2]),
      lerp(qa[3], qb[3]),
    ];
    // Normalize
    const len = Math.sqrt(q[0]*q[0] + q[1]*q[1] + q[2]*q[2] + q[3]*q[3]);
    q[0] /= len; q[1] /= len; q[2] /= len; q[3] /= len;
    
    return {
      lat: lerp(a.lat, b.lat),
      lon: lerp(a.lon, b.lon),
      alt: lerp(a.alt, b.alt),
      u: lerp(a.u, b.u),
      v: lerp(a.v, b.v),
      w: lerp(a.w, b.w),
      q: q as any,
      p: lerp(a.p, b.p),
      q_: lerp(a.q_, b.q_),
      r: lerp(a.r, b.r),
      rpm: lerp(a.rpm, b.rpm),
      throttle: lerp(a.throttle, b.throttle),
      elevator: lerp(a.elevator, b.elevator),
      aileron: lerp(a.aileron, b.aileron),
      rudder: lerp(a.rudder, b.rudder),
      flaps: lerp(a.flaps, b.flaps),
      spoiler: lerp(a.spoiler, b.spoiler),
      gearDown: t < 0.5 ? a.gearDown : b.gearDown,
      brakes: t < 0.5 ? a.brakes : b.brakes,
      trim: lerp(a.trim, b.trim),
      enginesRunning: t < 0.5 ? a.enginesRunning : b.enginesRunning,
      thrust: lerp(a.thrust, b.thrust),
      fuelFlow: lerp(a.fuelFlow, b.fuelFlow),
      groundAltM: lerp(a.groundAltM, b.groundAltM),
      Vtas: lerp(a.Vtas, b.Vtas),
      alpha: lerp(a.alpha, b.alpha),
      beta: lerp(a.beta, b.beta),
      mach: lerp(a.mach, b.mach),
      rho: lerp(a.rho, b.rho),
      sos: lerp(a.sos, b.sos),
      qbar: lerp(a.qbar, b.qbar),
      phi: lerp(a.phi, b.phi),
      theta: lerp(a.theta, b.theta),
      psi: lerp(a.psi, b.psi),
      pitchDeg: lerp(a.pitchDeg, b.pitchDeg),
      rollDeg: lerp(a.rollDeg, b.rollDeg),
      headingDeg: lerp(a.headingDeg, b.headingDeg),
      trackDeg: lerp(a.trackDeg, b.trackDeg),
      radioAltM: lerp(a.radioAltM ?? 0, b.radioAltM ?? 0),
    };
  }
}

// ============================================================================
// Singleton Instance (optional - can create multiple)
// ============================================================================

let _defaultManager: StateManager | null = null;

export function getDefaultStateManager(): StateManager | null {
  return _defaultManager;
}

export function setDefaultStateManager(manager: StateManager): void {
  _defaultManager = manager;
}

export function createStateManager(initialState: AircraftState, config?: StateManagerConfig): StateManager {
  return new StateManager(initialState, config);
}