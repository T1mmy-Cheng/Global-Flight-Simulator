import { MouseYoke } from './input/MouseYoke.ts';

export interface FlightControlInputs {
  /** Normalized elevator: -1 (pitch down / push) to +1 (pitch up / pull) */
  elevator: number;
  /** Normalized aileron: -1 (roll left) to +1 (roll right) */
  aileron: number;
  /** Normalized rudder: -1 (yaw left) to +1 (yaw right) */
  rudder: number;
  /** Throttle lever position: 0.0 (idle) to 1.0 (TO/GA max thrust) */
  throttle: number;
  /** Engine ignition state (toggled via Ctrl + E) */
  enginesRunning: boolean;
  /** Discrete increments: 0 = clean, 1 = Flaps 5, 2 = Flaps 15, 3 = Flaps 30 */
  flapDetent: number;
  /** Landing gear toggle */
  gearDown: boolean;
  /** Wheel brakes / speedbrakes */
  brakes: boolean;
}

export class FlightControls {
  private keysDown = new Set<string>();
  private state: FlightControlInputs = {
    elevator: 0,
    aileron: 0,
    rudder: 0,
    throttle: 0,
    enginesRunning: false,
    flapDetent: 1, // Default Flaps 5 for takeoff
    gearDown: true,
    brakes: true,  // Parking brake set at spawn
  };

  // Tuning rates (per second)
  private readonly SURFACE_RATE = 1.8;
  private readonly RETURN_RATE = 2.5;
  private readonly THROTTLE_RATE = 0.35;
  private readonly DEADZONE = 0.08;

  private onEngineToggleCallback?: (running: boolean) => void;
  private mouseYoke: MouseYoke | null = null;

  constructor(onEngineToggle?: (running: boolean) => void, yokeElement?: HTMLElement | null) {
    this.onEngineToggleCallback = onEngineToggle;
    if (yokeElement) {
      this.mouseYoke = new MouseYoke(yokeElement);
    }
    this.bindEvents();
  }

  public attachMouseYoke(element: HTMLElement): void {
    this.mouseYoke?.destroy();
    this.mouseYoke = new MouseYoke(element);
  }

  public setMouseYokeEnabled(enabled: boolean): void {
    this.mouseYoke?.setEnabled(enabled);
  }

  public reset(): void {
    this.state = {
      elevator: 0,
      aileron: 0,
      rudder: 0,
      throttle: 0,
      enginesRunning: false,
      flapDetent: 1,
      gearDown: true,
      brakes: true,
    };
  }

  private bindEvents(): void {
    window.addEventListener('keydown', (e) => {
      // Ctrl + E: Engine Start / Cutoff
      if (e.ctrlKey && e.code === 'KeyE') {
        e.preventDefault();
        this.state.enginesRunning = !this.state.enginesRunning;
        if (!this.state.enginesRunning) {
          this.state.throttle = 0;
        }
        this.onEngineToggleCallback?.(this.state.enginesRunning);
        return;
      }

      // Prevent browser scrolling with Arrow keys or Space
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }

      // Discrete toggles on initial press (ignore key repeat)
      if (!e.repeat) {
        if (e.code === 'KeyG') {
          this.state.gearDown = !this.state.gearDown;
        } else if (e.code === 'KeyF') {
          this.state.flapDetent = (this.state.flapDetent + 1) % 4;
        } else if (e.code === 'KeyB') {
          this.state.brakes = !this.state.brakes;
        }
      }

      this.keysDown.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    // Clear stuck keys if window loses focus
    window.addEventListener('blur', () => {
      this.keysDown.clear();
    });
  }

  /**
   * Call once per physics tick (dt in seconds) to update control deflections.
   * 
   * Elevator (pitch): NO spring return - maintains position like real aircraft yoke
   * Aileron (roll): Spring return to center when keys released
   * Rudder (yaw): Spring return to center when keys released
   */
  public update(dt: number): FlightControlInputs {
    // 1. Pitch (Up / Down Arrows)
    // Standard flight sim convention: Down Arrow pulls back on yoke (+elevator / nose up),
    // Up Arrow pushes forward (-elevator / nose down).
    let pitchCmd = 0;
    if (this.keysDown.has('ArrowDown')) pitchCmd += 1;
    if (this.keysDown.has('ArrowUp')) pitchCmd -= 1;

    // 2. Roll (Left / Right Arrows)
    let rollCmd = 0;
    if (this.keysDown.has('ArrowRight')) rollCmd += 1;
    if (this.keysDown.has('ArrowLeft')) rollCmd -= 1;

    // 3. Yaw / Rudder (A / D)
    let yawCmd = 0;
    if (this.keysDown.has('KeyD')) yawCmd += 1;
    if (this.keysDown.has('KeyA')) yawCmd -= 1;

    // 4. Throttle (W / S) - Only advances if engines are started
    if (this.state.enginesRunning) {
      if (this.keysDown.has('KeyW')) {
        this.state.throttle = Math.min(1, this.state.throttle + this.THROTTLE_RATE * dt);
        // Automatically release parking brake when advancing thrust above 30%
        if (this.state.throttle > 0.3 && this.state.brakes) {
          this.state.brakes = false;
        }
      }
      if (this.keysDown.has('KeyS')) {
        this.state.throttle = Math.max(0, this.state.throttle - this.THROTTLE_RATE * dt);
      }
    }

    // Elevator: spring return to center after Up/Down is released
    this.state.elevator = this.stepElevator(this.state.elevator, pitchCmd, dt);
    
    // Aileron and Rudder: Spring return to center
    this.state.aileron = this.stepAxis(this.state.aileron, rollCmd, dt);
    this.state.rudder = this.stepAxis(this.state.rudder, yawCmd, dt);

    // 5. Merge MouseYoke if actively dragging
    const yoke = this.mouseYoke?.getValues();
    if (yoke?.active) {
      this.state.aileron = yoke.aileron;
      this.state.elevator = yoke.elevator;
    }

    // 6. Merge Gamepad / Flight Stick input if connected
    this.pollGamepad();

    return { ...this.state };
  }

  /**
   * Elevator control - spring return to center.
   * Arrow Up/Down changes elevator while held, then releases to neutral.
   */
  private stepElevator(current: number, target: number, dt: number): number {
    if (target !== 0) {
      const next = current + target * this.SURFACE_RATE * dt;
      return Math.max(-1, Math.min(1, next));
    }
    if (Math.abs(current) < 0.005) return 0;
    const sign = Math.sign(current);
    const next = current - sign * this.RETURN_RATE * dt;
    return Math.sign(next) !== sign ? 0 : next;
  }

  /**
   * Standard spring-return axis for aileron and rudder.
   */
  private stepAxis(current: number, target: number, dt: number): number {
    if (target !== 0) {
      const next = current + target * this.SURFACE_RATE * dt;
      return Math.max(-1, Math.min(1, next));
    }
    // Spring return to center
    if (Math.abs(current) < 0.005) return 0;
    const sign = Math.sign(current);
    const next = current - sign * this.RETURN_RATE * dt;
    return Math.sign(next) !== sign ? 0 : next;
  }

  private pollGamepad(): void {
    const gamepads = navigator.getGamepads?.();
    if (!gamepads) return;

    const pad = gamepads[0];
    if (!pad) return;

    const applyDeadzone = (val: number): number =>
      Math.abs(val) < this.DEADZONE ? 0 : (val - Math.sign(val) * this.DEADZONE) / (1 - this.DEADZONE);

    // Standard flight stick / gamepad mapping:
    // Axis 0: Roll, Axis 1: Pitch, Axis 2 or 3: Rudder / Throttle
    const gpRoll = applyDeadzone(pad.axes[0] ?? 0);
    const gpPitch = applyDeadzone(pad.axes[1] ?? 0);
    const gpRudder = applyDeadzone(pad.axes[2] ?? 0);

    if (gpRoll !== 0) this.state.aileron = gpRoll;
    if (gpPitch !== 0) this.state.elevator = gpPitch;
    if (gpRudder !== 0) this.state.rudder = gpRudder;

    // Optional throttle slider on Axis 3 (often inverted on joysticks: -1 is full forward)
    if (pad.axes.length > 3 && this.state.enginesRunning) {
      const rawThrottle = pad.axes[3];
      if (Math.abs(rawThrottle) > this.DEADZONE) {
        this.state.throttle = Math.max(0, Math.min(1, (1 - rawThrottle) * 0.5));
      }
    }
  }

  public getState(): FlightControlInputs {
    return { ...this.state };
  }

  public setThrottle(throttle: number): void {
    if (!this.state.enginesRunning) return;
    this.state.throttle = Math.max(0, Math.min(1, throttle));
    if (this.state.throttle > 0.3 && this.state.brakes) {
      this.state.brakes = false;
    }
  }
}