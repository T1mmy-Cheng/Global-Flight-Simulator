/**
 * Camera Controller
 *
 * Manages camera views: chase, orbit, cockpit, free.
 * - Right-mouse drag (or pointer-lock via double-click) controls view angles in all modes.
 * - Left-mouse drag also controls view in free mode (when MouseYoke is disabled).
 * - Scroll wheel smoothly controls camera distance in chase, orbit, and free modes.
 */

import { Viewer, Cartesian3, HeadingPitchRoll, Transforms, Matrix4 } from 'cesium';

export type CameraMode = 'chase' | 'orbit' | 'cockpit' | 'free';

export interface CameraConfig {
  mode: CameraMode;
  chaseDistance: number;
  chaseHeight: number;
  chasePitch: number;
  chaseMinDistance: number;
  chaseMaxDistance: number;
  orbitDistance: number;
  orbitHeading: number;
  orbitPitch: number;
  orbitMinDistance: number;
  orbitMaxDistance: number;
  cockpitForwardM: number;
  cockpitUpM: number;
  freeDistance: number;
  freeMinDistance: number;
  freeMaxDistance: number;
  smoothing: number;
}

export interface CameraTargetState {
  longitudeDeg: number;
  latitudeDeg: number;
  heightMeters: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
}

export const DEFAULT_CAMERA_CONFIG: CameraConfig = {
  mode: 'chase',
  chaseDistance: 120,
  chaseHeight: 16,
  chasePitch: -10,
  chaseMinDistance: 30,
  chaseMaxDistance: 500,
  orbitDistance: 150,
  orbitHeading: 0,
  orbitPitch: -15,
  orbitMinDistance: 40,
  orbitMaxDistance: 800,
  cockpitForwardM: 27,
  cockpitUpM: 2.0,
  freeDistance: 110,
  freeMinDistance: 15,
  freeMaxDistance: 1000,
  smoothing: 0.14,
};

const EARTH_RADIUS_M = 6371000;

export class CameraController {
  private viewer: Viewer;
  private config: CameraConfig;
  private currentMode: CameraMode;
  private targetPosition: Cartesian3 = new Cartesian3();
  private targetOrientation: HeadingPitchRoll = new HeadingPitchRoll(0, 0, 0);
  private smoothedPosition: Cartesian3 = new Cartesian3();
  private smoothedOrientation: HeadingPitchRoll = new HeadingPitchRoll(0, 0, 0);
  private initialized = false;
  private onModeChange?: (mode: CameraMode) => void;

  // Mouse look / drag state
  private freeModeHeadingDeg = 200;
  private freeModePitchDeg = -15;
  private lookHeadingOffset = 0;
  private lookPitchOffset = 0;
  private dragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private readonly dragSensitivity = 0.25;
  private readonly pointerLockSensitivity = 0.15;
  private pointerLocked = false;

  private aircraftState: CameraTargetState | null = null;

  constructor(
    viewer: Viewer,
    config: Partial<CameraConfig> = {},
    onModeChange?: (mode: CameraMode) => void
  ) {
    this.viewer = viewer;
    this.config = { ...DEFAULT_CAMERA_CONFIG, ...config };
    this.currentMode = this.config.mode;
    this.onModeChange = onModeChange;
    this.disableCesiumCameraController();
    this.bindEvents();
  }

  private disableCesiumCameraController(): void {
    const ctrl = this.viewer.scene.screenSpaceCameraController;
    ctrl.enableRotate = false;
    ctrl.enableTranslate = false;
    ctrl.enableZoom = false;
    ctrl.enableTilt = false;
    ctrl.enableLook = false;
  }

  private bindEvents(): void {
    const canvas = this.viewer.canvas;
    canvas.addEventListener('pointerdown', this.onPointerDown);
    canvas.addEventListener('dblclick', this.onDoubleClick);
    canvas.addEventListener('contextmenu', this.onContextMenu);
    canvas.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    document.addEventListener('mousemove', this.onPointerLockMove);
  }

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
  };

  private onPointerDown = (e: PointerEvent): void => {
    // Right-drag in all modes; Left-drag also works in Free mode (MouseYoke is disabled in Free)
    const isRight = e.button === 2;
    const isLeftFree = e.button === 0 && this.currentMode === 'free';
    if (!isRight && !isLeftFree) return;

    this.dragging = true;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastMouseX;
    const dy = e.clientY - this.lastMouseY;
    this.lastMouseX = e.clientX;
    this.lastMouseY = e.clientY;
    this.applyLookDelta(dx * this.dragSensitivity, dy * this.dragSensitivity);
  };

  private onPointerUp = (): void => {
    this.dragging = false;
  };

  private onDoubleClick = (): void => {
    if (this.pointerLocked) {
      document.exitPointerLock?.();
    } else {
      this.viewer.canvas.requestPointerLock?.();
    }
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.viewer.canvas;
    this.updateCanvasCursor();
  };

  private onPointerLockMove = (e: MouseEvent): void => {
    if (!this.pointerLocked) return;
    this.applyLookDelta(
      e.movementX * this.pointerLockSensitivity,
      e.movementY * this.pointerLockSensitivity
    );
  };

  private applyLookDelta(dHeadingDeg: number, dPitchDeg: number): void {
    if (this.currentMode === 'free') {
      this.freeModeHeadingDeg = (this.freeModeHeadingDeg + dHeadingDeg) % 360;
      this.freeModePitchDeg = Math.max(-85, Math.min(85, this.freeModePitchDeg - dPitchDeg));
    } else if (this.currentMode === 'cockpit') {
      this.lookHeadingOffset = Math.max(-135, Math.min(135, this.lookHeadingOffset + dHeadingDeg));
      this.lookPitchOffset = Math.max(-45, Math.min(60, this.lookPitchOffset - dPitchDeg));
    } else {
      this.lookHeadingOffset = (this.lookHeadingOffset + dHeadingDeg) % 360;
      this.lookPitchOffset = Math.max(-75, Math.min(75, this.lookPitchOffset - dPitchDeg));
    }
  }

  private onWheel = (e: WheelEvent): void => {
    if (this.currentMode === 'cockpit') return;
    e.preventDefault();

    const factor = e.deltaY > 0 ? 1.1 : 0.9;
    switch (this.currentMode) {
      case 'chase':
        this.config.chaseDistance = Math.max(
          this.config.chaseMinDistance,
          Math.min(this.config.chaseMaxDistance, this.config.chaseDistance * factor)
        );
        break;
      case 'orbit':
        this.config.orbitDistance = Math.max(
          this.config.orbitMinDistance,
          Math.min(this.config.orbitMaxDistance, this.config.orbitDistance * factor)
        );
        break;
      case 'free':
        this.config.freeDistance = Math.max(
          this.config.freeMinDistance,
          Math.min(this.config.freeMaxDistance, this.config.freeDistance * factor)
        );
        break;
    }
  };

  private updateCanvasCursor(): void {
    const canvas = this.viewer.canvas;
    if (this.pointerLocked) {
      canvas.style.cursor = 'none';
    } else if (this.currentMode === 'free') {
      canvas.style.cursor = 'grab';
    } else {
      canvas.style.cursor = 'crosshair';
    }
  }

  setMode(mode: CameraMode): void {
    this.currentMode = mode;
    this.initialized = false;
    this.lookHeadingOffset = 0;
    this.lookPitchOffset = 0;

    if (mode === 'free' && this.aircraftState) {
      this.freeModeHeadingDeg = (this.aircraftState.headingDeg + 180) % 360;
      this.freeModePitchDeg = -15;
    }

    this.disableCesiumCameraController();
    this.updateCanvasCursor();
    this.onModeChange?.(mode);
  }

  getMode(): CameraMode {
    return this.currentMode;
  }

  isPointerLocked(): boolean {
    return this.pointerLocked;
  }

  cycleMode(): CameraMode {
    const modes: CameraMode[] = ['chase', 'orbit', 'cockpit', 'free'];
    const idx = modes.indexOf(this.currentMode);
    const next = modes[(idx + 1) % modes.length];
    this.setMode(next);
    return next;
  }

  /** Reset view offsets (mouse-look, zoom) to defaults for current mode */
  resetView(): void {
    this.lookHeadingOffset = 0;
    this.lookPitchOffset = 0;
    this.initialized = false;
    
    // Reset distance to default for current mode
    switch (this.currentMode) {
      case 'chase':
        this.config.chaseDistance = DEFAULT_CAMERA_CONFIG.chaseDistance;
        break;
      case 'orbit':
        this.config.orbitDistance = DEFAULT_CAMERA_CONFIG.orbitDistance;
        break;
      case 'free':
        this.config.freeDistance = DEFAULT_CAMERA_CONFIG.freeDistance;
        this.freeModeHeadingDeg = 0;
        this.freeModePitchDeg = -15;
        break;
    }
  }

  update(aircraft: CameraTargetState): void {
    this.aircraftState = aircraft;

    switch (this.currentMode) {
      case 'chase':
        this.updateChase(aircraft);
        break;
      case 'orbit':
        this.updateOrbit(aircraft);
        break;
      case 'cockpit':
        this.updateCockpit(aircraft);
        break;
      case 'free':
        this.updateFreeMode(aircraft);
        break;
    }

    if (!this.initialized || this.currentMode === 'cockpit') {
      this.smoothedPosition = Cartesian3.clone(this.targetPosition);
      this.smoothedOrientation = HeadingPitchRoll.clone(this.targetOrientation);
      this.initialized = true;
    } else {
      const s = this.config.smoothing;
      Cartesian3.lerp(this.smoothedPosition, this.targetPosition, s, this.smoothedPosition);
      this.smoothedOrientation.heading = this.lerpAngle(
        this.smoothedOrientation.heading,
        this.targetOrientation.heading,
        s
      );
      this.smoothedOrientation.pitch = this.lerp(
        this.smoothedOrientation.pitch,
        this.targetOrientation.pitch,
        s
      );
      this.smoothedOrientation.roll = this.lerpAngle(
        this.smoothedOrientation.roll,
        this.targetOrientation.roll,
        s
      );
    }

    this.viewer.camera.setView({
      destination: this.smoothedPosition,
      orientation: this.smoothedOrientation,
    });
  }

  private lookAtAircraft(camPos: Cartesian3, aircraft: CameraTargetState): HeadingPitchRoll {
    const aircraftPos = Cartesian3.fromDegrees(
      aircraft.longitudeDeg,
      aircraft.latitudeDeg,
      aircraft.heightMeters
    );
    const toAircraftEcef = Cartesian3.subtract(aircraftPos, camPos, new Cartesian3());
    const enuToFixed = Transforms.eastNorthUpToFixedFrame(camPos);
    const fixedToEnu = Matrix4.inverse(enuToFixed, new Matrix4());
    const enuVec = Matrix4.multiplyByPointAsVector(fixedToEnu, toAircraftEcef, new Cartesian3());

    const horiz = Math.sqrt(enuVec.x * enuVec.x + enuVec.y * enuVec.y);
    const heading = Math.atan2(enuVec.x, enuVec.y);
    const pitch = Math.atan2(enuVec.z, horiz);
    return new HeadingPitchRoll(heading, pitch, 0);
  }

  private updateChase(aircraft: CameraTargetState): void {
    const { chaseDistance, chaseHeight, chasePitch } = this.config;
    const orbitHeadingRad = ((aircraft.headingDeg + this.lookHeadingOffset) * Math.PI) / 180;
    const orbitPitchDeg = Math.max(-80, Math.min(75, chasePitch + this.lookPitchOffset));
    const orbitPitchRad = (orbitPitchDeg * Math.PI) / 180;

    const horizDist = chaseDistance * Math.cos(orbitPitchRad);
    const northM = -horizDist * Math.cos(orbitHeadingRad);
    const eastM = -horizDist * Math.sin(orbitHeadingRad);
    const upM = -chaseDistance * Math.sin(orbitPitchRad) + chaseHeight;

    const pos = this.offsetLatLon(aircraft.latitudeDeg, aircraft.longitudeDeg, northM, eastM);
    this.targetPosition = Cartesian3.fromDegrees(pos.lonDeg, pos.latDeg, aircraft.heightMeters + upM);
    this.targetOrientation = this.lookAtAircraft(this.targetPosition, aircraft);
  }

  private updateOrbit(aircraft: CameraTargetState): void {
    const { orbitDistance, orbitHeading, orbitPitch } = this.config;
    const orbitHeadingRad = ((aircraft.headingDeg + 180 + orbitHeading + this.lookHeadingOffset) * Math.PI) / 180;
    const orbitPitchDeg = Math.max(-80, Math.min(75, orbitPitch + this.lookPitchOffset));
    const orbitPitchRad = (orbitPitchDeg * Math.PI) / 180;

    const horizDist = orbitDistance * Math.cos(orbitPitchRad);
    const northM = horizDist * Math.cos(orbitHeadingRad);
    const eastM = horizDist * Math.sin(orbitHeadingRad);
    const upM = -orbitDistance * Math.sin(orbitPitchRad);

    const camGeo = this.offsetLatLon(aircraft.latitudeDeg, aircraft.longitudeDeg, northM, eastM);
    this.targetPosition = Cartesian3.fromDegrees(camGeo.lonDeg, camGeo.latDeg, aircraft.heightMeters + upM);
    this.targetOrientation = this.lookAtAircraft(this.targetPosition, aircraft);
  }

  private updateFreeMode(aircraft: CameraTargetState): void {
    const distance = this.config.freeDistance;
    const headingRad = (this.freeModeHeadingDeg * Math.PI) / 180;
    const pitchRad = (this.freeModePitchDeg * Math.PI) / 180;

    const horizDist = distance * Math.cos(pitchRad);
    const northM = horizDist * Math.cos(headingRad);
    const eastM = horizDist * Math.sin(headingRad);
    const upM = -distance * Math.sin(pitchRad);

    const camGeo = this.offsetLatLon(aircraft.latitudeDeg, aircraft.longitudeDeg, northM, eastM);
    this.targetPosition = Cartesian3.fromDegrees(camGeo.lonDeg, camGeo.latDeg, aircraft.heightMeters + upM);
    this.targetOrientation = this.lookAtAircraft(this.targetPosition, aircraft);
  }

  private updateCockpit(aircraft: CameraTargetState): void {
    const headingRad = (aircraft.headingDeg * Math.PI) / 180;
    const pitchRad = (aircraft.pitchDeg * Math.PI) / 180;
    const rollRad = (aircraft.rollDeg * Math.PI) / 180;

    const fwdHoriz = this.config.cockpitForwardM * Math.cos(pitchRad);
    const northM = fwdHoriz * Math.cos(headingRad);
    const eastM = fwdHoriz * Math.sin(headingRad);
    const upM = this.config.cockpitForwardM * Math.sin(pitchRad) + this.config.cockpitUpM;

    const pos = this.offsetLatLon(aircraft.latitudeDeg, aircraft.longitudeDeg, northM, eastM);
    this.targetPosition = Cartesian3.fromDegrees(pos.lonDeg, pos.latDeg, aircraft.heightMeters + upM);

    const viewHeading = ((aircraft.headingDeg + this.lookHeadingOffset) * Math.PI) / 180;
    const viewPitch = ((aircraft.pitchDeg + this.lookPitchOffset) * Math.PI) / 180;
    this.targetOrientation = new HeadingPitchRoll(viewHeading, viewPitch, rollRad);
  }

  private offsetLatLon(
    latDeg: number,
    lonDeg: number,
    northM: number,
    eastM: number
  ): { latDeg: number; lonDeg: number } {
    const latRad = (latDeg * Math.PI) / 180;
    const dLatDeg = (northM / EARTH_RADIUS_M) * (180 / Math.PI);
    const dLonDeg = (eastM / (EARTH_RADIUS_M * Math.max(0.01, Math.cos(latRad)))) * (180 / Math.PI);
    return {
      latDeg: latDeg + dLatDeg,
      lonDeg: lonDeg + dLonDeg,
    };
  }

  private lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    return a + diff * t;
  }

  destroy(): void {
    const canvas = this.viewer.canvas;
    canvas.removeEventListener('pointerdown', this.onPointerDown);
    canvas.removeEventListener('dblclick', this.onDoubleClick);
    canvas.removeEventListener('contextmenu', this.onContextMenu);
    canvas.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    document.removeEventListener('mousemove', this.onPointerLockMove);
    if (this.pointerLocked) {
      document.exitPointerLock?.();
    }
  }
}

export function bindCameraKeys(controller: CameraController): () => void {
  const handler = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      return;
    }

    switch (e.code) {
      case 'KeyC':
        controller.cycleMode();
        break;
      case 'Digit1':
        controller.setMode('chase');
        break;
      case 'Digit2':
        controller.setMode('orbit');
        break;
      case 'Digit3':
        controller.setMode('cockpit');
        break;
      case 'Digit4':
        controller.setMode('free');
        break;
    }
  };

  window.addEventListener('keydown', handler);
  return () => window.removeEventListener('keydown', handler);
}
