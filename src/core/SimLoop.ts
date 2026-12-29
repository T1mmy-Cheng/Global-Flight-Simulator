/**
 * Fixed-Timestep Simulation Loop
 * 
 * Runs physics at constant 120 Hz (dt = 1/120s) independent of render frame rate.
 * Uses accumulator pattern with interpolation for smooth rendering.
 */

import { PhysicsEngine } from '../physics/engine.js';
import type { AircraftState } from '../physics/engine.js';
import { createStateManager, StateManager } from './StateManager.js';
import { on } from './EventBus.js';

// ============================================================================
// Configuration
// ============================================================================

export const PHYSICS_DT = 1 / 120;  // 8.333 ms = 120 Hz
export const MAX_SUBSTEPS = 5;      // Max physics steps per frame (prevents spiral of death)

export interface SimLoopConfig {
  /** Physics timestep (default: 1/120) */
  physicsDt?: number;
  /** Max substeps per frame (default: 5) */
  maxSubsteps?: number;
  /** Enable automatic pause when tab hidden */
  pauseOnHidden?: boolean;
  /** Callback when physics steps */
  onPhysicsStep?: (state: AircraftState, dt: number) => void;
  /** Callback when render frame */
  onRenderFrame?: (alpha: number) => void;
}

// ============================================================================
// Sim Loop Class
// ============================================================================

export class SimLoop {
  private physics: PhysicsEngine;
  private stateManager: StateManager;
  private config: Required<SimLoopConfig>;
  
  private running = false;
  private lastFrameTime = 0;
  private accumulator = 0;
  private frameId = 0;
  
  // Statistics
  private stats = {
    fps: 0,
    physicsStepsPerFrame: 0,
    frameTime: 0,
    simTime: 0,
  };

  constructor(
    physicsEngine: PhysicsEngine,
    stateManager?: StateManager,
    config: SimLoopConfig = {}
  ) {
    this.physics = physicsEngine;
    this.stateManager = stateManager ?? createStateManager(physicsEngine.getState());
    this.config = {
      physicsDt: config.physicsDt ?? PHYSICS_DT,
      maxSubsteps: config.maxSubsteps ?? MAX_SUBSTEPS,
      pauseOnHidden: config.pauseOnHidden ?? true,
      onPhysicsStep: config.onPhysicsStep ?? (() => {}),
      onRenderFrame: config.onRenderFrame ?? (() => {}),
    };
    
    // Bind visibility change
    if (this.config.pauseOnHidden) {
      document.addEventListener('visibilitychange', this.handleVisibilityChange.bind(this));
    }
    
    // Subscribe to sim control events
    on('sim:pause', () => this.pause());
    on('sim:resume', () => this.resume());
    // on('sim:reset', () => this.reset()); // Disabled to avoid infinite loop with StateManager
  }
  
  // ============================================================================
  // Control
  // ============================================================================
  
  /** Start the simulation loop */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.lastFrameTime = performance.now();
    this.frameId = requestAnimationFrame(this.frame.bind(this));
  }
  
  /** Stop the simulation loop */
  stop(): void {
    this.running = false;
    if (this.frameId) {
      cancelAnimationFrame(this.frameId);
      this.frameId = 0;
    }
  }
  
  /** Pause physics (render continues) */
  pause(): void {
    this.stateManager.pause();
    this.accumulator = 0;
    this.lastFrameTime = performance.now();
  }
  
  /** Resume physics */
  resume(): void {
    this.stateManager.resume();
    this.accumulator = 0;
    this.lastFrameTime = performance.now();
  }
  
  /** Toggle pause */
  togglePause(): void {
    this.stateManager.togglePause();
  }
  
  /** Reset simulation */
  reset(): void {
    this.physics.reset();
    this.stateManager.reset(this.physics.getState(), 0);
    this.accumulator = 0;
  }
  
  /** Step simulation manually (for testing) */
  step(): AircraftState {
    const state = this.physics.step();
    this.stateManager.setState(state, this.physics.time);
    this.config.onPhysicsStep(state, this.config.physicsDt);
    return state;
  }
  
  // ============================================================================
  // Main Loop
  // ============================================================================
  
  private frame(now: number): void {
    if (!this.running) return;
    
    const frameTime = (now - this.lastFrameTime) / 1000; // seconds
    this.lastFrameTime = now;
    
    this.stats.frameTime = frameTime;
    this.stats.fps = 1 / frameTime;
    
    // Update visibility pause
    if (this.config.pauseOnHidden && document.hidden) {
      this.pause();
    }
    
    // Fixed-timestep physics
    if (!this.stateManager.isPaused()) {
      this.accumulator += Math.min(frameTime, 0.25);
      
      let substeps = 0;
      while (this.accumulator >= this.config.physicsDt && substeps < this.config.maxSubsteps) {
        const state = this.physics.step();
        this.stateManager.setState(state, this.physics.time);
        this.config.onPhysicsStep(state, this.config.physicsDt);
        this.accumulator -= this.config.physicsDt;
        substeps++;
      }
      
      this.stats.physicsStepsPerFrame = substeps;
      this.stats.simTime = this.physics.time;
    }
    
    // Interpolation alpha for rendering
    const alpha = Math.min(1, this.accumulator / this.config.physicsDt);
    
    // Render callback
    this.config.onRenderFrame(alpha);
    
    // Next frame
    this.frameId = requestAnimationFrame(this.frame.bind(this));
  }
  
  private handleVisibilityChange(): void {
    if (document.hidden) {
      this.pause();
    }
  }
  
  // ============================================================================
  // Getters
  // ============================================================================
  
  getPhysicsEngine(): PhysicsEngine {
    return this.physics;
  }
  
  getStateManager(): StateManager {
    return this.stateManager;
  }
  
  getStats(): typeof this.stats {
    return { ...this.stats };
  }
  
  isRunning(): boolean {
    return this.running;
  }
  
  // ============================================================================
  // Cleanup
  // ============================================================================
  
  destroy(): void {
    this.stop();
    document.removeEventListener('visibilitychange', this.handleVisibilityChange.bind(this));
  }
}

// ============================================================================
// Factory Function
// ============================================================================

export function createSimLoop(
  physicsEngine: PhysicsEngine,
  stateManager?: StateManager,
  config?: SimLoopConfig
): SimLoop {
  return new SimLoop(physicsEngine, stateManager, config);
}