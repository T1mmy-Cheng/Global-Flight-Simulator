/**
 * Aircraft 3D Model & Animations
 *
 * Loads the GLB model and uses its built-in animations where possible.
 * Manual animation only for:
 * - Rudder (yaw control)
 * - Elevator (pitch control) 
 * - Undercarriage/landing gear (gear extension/retraction)
 * All other animations (engine fans, flaps, gear doors, tire rotation) use GLB built-in animations.
 */

import {
  Viewer,
  Cartesian3,
  Quaternion,
  Transforms,
  Matrix3,
  Matrix4,
  HeadingPitchRoll,
  Model,
  ModelAnimationLoop,
  type ModelNode,
  Entity,
  BoxGraphics,
  Color,
} from 'cesium';

import type { AircraftState } from '../physics/engine.ts';

export interface AircraftEntityOptions {
  modelUri: string;
  scale?: number;
  minimumPixelSize?: number;
  maximumScale?: number;
  name?: string;
  modelHeadingOffsetDeg?: number;
  modelPitchOffsetDeg?: number;
  modelRollOffsetDeg?: number;
  verticalOffsetM?: number;
}

export interface SyncedAircraftEntity {
  ready: Promise<void>;
  updateFromPhysics(state: AircraftState, dt?: number): void;
  interpolate(alpha: number): void;
  setVisible(visible: boolean): void;
  setModelOffset(headingDeg: number, pitchDeg: number, rollDeg: number, verticalOffsetM?: number): void;
  destroy(): void;
}

function buildModelOffsetQuat(headingDeg: number, pitchDeg: number, rollDeg: number): Quaternion {
  const hpr = new HeadingPitchRoll(
    (headingDeg * Math.PI) / 180,
    (pitchDeg * Math.PI) / 180,
    (rollDeg * Math.PI) / 180
  );
  return Quaternion.fromHeadingPitchRoll(hpr, new Quaternion());
}

export function createSyncedAircraftEntity(
  viewer: Viewer,
  options: AircraftEntityOptions
): SyncedAircraftEntity {
  const {
    modelUri,
    scale = 1.0,
    minimumPixelSize = 64,
    maximumScale = 20000,
    modelHeadingOffsetDeg = 90,
    modelPitchOffsetDeg = 0,
    modelRollOffsetDeg = 180,
    verticalOffsetM = -2.2,
  } = options;

  let qModelOffset = buildModelOffsetQuat(modelHeadingOffsetDeg, modelPitchOffsetDeg, modelRollOffsetDeg);
  let vertOffset = verticalOffsetM;

  let prevPose: { pos: Cartesian3; quat: Quaternion } | null = null;
  let currPose: { pos: Cartesian3; quat: Quaternion } | null = null;

  let model: Model | null = null;
  let visible = true;
  let destroyed = false;
  let resolveReady!: () => void;
  let rejectReady!: (error: unknown) => void;
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });

  // Cached GLB nodes (only for manual animation: rudder, elevator, undercarriage)
  let rudder: ModelNode | undefined;
  let elevatorLeft: ModelNode | undefined;
  let elevatorRight: ModelNode | undefined;
  let fanLeft: ModelNode | undefined;
  let fanRight: ModelNode | undefined;
  let noseGearObject183: ModelNode | undefined;
  let noseGearObject176: ModelNode | undefined;
  
  // Animation state for manual controls
  let rudderAngle = 0;
  let elevatorAngle = 0;
  let gearRetractProgress = 0;    // 0 = gear down, 1 = gear retracted
  let gearDoorProgress = 0;       // 0 = closed, 1 = open
  let fanAngle = 0;

  // Store original node matrices for manual animations
  const originalMatrices = new Map<ModelNode, Matrix4>();

  function getOriginalMatrix(node: ModelNode): Matrix4 | undefined {
    return originalMatrices.get(node);
  }

  function setOriginalMatrix(node: ModelNode, matrix: Matrix4): void {
    originalMatrices.set(node, Matrix4.clone(matrix, new Matrix4()));
  }

  const rotMat3 = new Matrix3();
  const nedToFixed = new Matrix4();
  const qNedToFixed = new Quaternion();
  const qBodyToNed = new Quaternion();
  const qBodyToFixed = new Quaternion();
  const qFinal = new Quaternion();
  const scaleVec = new Cartesian3(scale, scale, scale);
  const modelMatrix = new Matrix4();

  // Reusable scratch matrices for node animations
  const quat = new Quaternion();
  const xAxis = new Cartesian3(1, 0, 0);
  const yAxis = new Cartesian3(0, 1, 0);
  const zAxis = new Cartesian3(0, 0, 1);

  // Helper to create rotation Matrix4 from axis/angle using Quaternion
  const makeRotation = (axis: Cartesian3, angle: number): Matrix4 => {
    Quaternion.fromAxisAngle(axis, angle, quat);
    Matrix3.fromQuaternion(quat, rotMat3);
    return Matrix4.fromRotationTranslation(rotMat3, Cartesian3.ZERO, new Matrix4());
  };

  void Model.fromGltfAsync({
    url: modelUri,
    modelMatrix: Matrix4.IDENTITY,
    scale,
    minimumPixelSize,
    maximumScale,
  }).then((loaded) => {
    if (destroyed || viewer.isDestroyed()) {
      loaded.destroy();
      return;
    }
    model = loaded;
    model.show = visible;
    viewer.scene.primitives.add(model);

    let nodesBound = false;
    const bindNodes = () => {
      if (!model || nodesBound) return;
      nodesBound = true;
      
      // Only bind nodes that need manual animation
      // Rudder (yaw control)
      rudder = model.getNode('Tail Rudder Singapore_104')
        || model.getNode('Object_196')
        || model.getNode('Rudder')
        || model.getNode('rudder')
        || model.getNode('Vertical_Tail_Rudder');
      
      // Elevator (pitch control) - left and right
      elevatorLeft = model.getNode('Elevator_Left')
        || model.getNode('ElevatorLeft')
        || model.getNode('Left_Elevator')
        || model.getNode('Horizontal_Tail_Left');
      
      elevatorRight = model.getNode('Elevator_Right')
        || model.getNode('ElevatorRight')
        || model.getNode('Right_Elevator')
        || model.getNode('Horizontal_Tail_Right');

      fanLeft = model.getNode('Engine Left_63');
      fanRight = model.getNode('Engine Right_66');
      noseGearObject183 = model.getNode('Object_183');
      noseGearObject176 = model.getNode('Object_176');

      // Store original matrices for manually animated nodes
      if (rudder) setOriginalMatrix(rudder, rudder.matrix);
      if (elevatorLeft) setOriginalMatrix(elevatorLeft, elevatorLeft.matrix);
      if (elevatorRight) setOriginalMatrix(elevatorRight, elevatorRight.matrix);
      [fanLeft, fanRight, noseGearObject183, noseGearObject176].forEach((node) => {
        if (node) setOriginalMatrix(node, node.matrix);
      });

      // Enable built-in animations to run while paused (for scrubbing)
      model.activeAnimations.animateWhilePaused = true;
      
      // Check what animations are available in the GLB
      // Use type assertion since Cesium Model type may not expose animations
      const availableAnimations = (model as any).animations || [];
      console.log('[AircraftEntity] Available animations:', availableAnimations.map((a: any, i: number) => `${i}: ${a.name}`));
      
      // Scrub the GLB's built-in landing gear animation (0 = down, 1 = retracted)
      // This controls gear extension/retraction, gear doors, tire rotation, etc.
      if (availableAnimations.length > 0) {
        model.activeAnimations.add({
          index: 0,  // Animation index 0 is landing gear
          loop: ModelAnimationLoop.REPEAT,
          animationTime: () => gearRetractProgress,
        });
      }
      
      resolveReady();
    };

    if (model.ready) {
      bindNodes();
    } else {
      model.readyEvent.addEventListener(bindNodes);
    }
  }).catch((err: unknown) => {
    console.error('Failed to load 3D aircraft GLB:', err);
    console.log('[AircraftEntity] Creating fallback primitive model...');
    
    // Create a simple fallback primitive model (box shape representing aircraft)
    if (!destroyed && !viewer.isDestroyed()) {
      const fallbackEntity = new Entity({
        name: 'Aircraft Fallback',
        position: Cartesian3.ZERO,
        box: new BoxGraphics({
          dimensions: new Cartesian3(50, 6, 2), // ~aircraft shape
          material: Color.WHITE.withAlpha(0.8),
          outline: true,
          outlineColor: Color.CYAN,
          outlineWidth: 2,
        }),
      });
      viewer.entities.add(fallbackEntity);
      
      // Create a minimal model-like object for compatibility
      model = {
        show: visible,
        ready: true,
        readyEvent: { addEventListener: () => { return () => {} } },
        activeAnimations: { 
          add: () => { return { cancel: () => {} }; }, 
          animateWhilePaused: true 
        },
        getNode: () => undefined,
        modelMatrix: Matrix4.IDENTITY,
        destroy: () => { viewer.entities.remove(fallbackEntity); },
      } as any;
      
      // Resolve ready so simulation can continue
      resolveReady();
    } else {
      rejectReady(err);
    }
  });

  // Built-in animation progress values (controlled by GLB animations)
  function stateToEcef(state: AircraftState): { pos: Cartesian3; quat: Quaternion } {
    const pos = Cartesian3.fromRadians(state.lon, state.lat, state.alt + vertOffset);

    Transforms.northEastDownToFixedFrame(pos, undefined, nedToFixed);
    Matrix4.getMatrix3(nedToFixed, rotMat3);
    Quaternion.fromRotationMatrix(rotMat3, qNedToFixed);

    qBodyToNed.x = state.q[0];
    qBodyToNed.y = state.q[1];
    qBodyToNed.z = state.q[2];
    qBodyToNed.w = state.q[3];

    Quaternion.multiply(qNedToFixed, qBodyToNed, qBodyToFixed);
    Quaternion.multiply(qBodyToFixed, qModelOffset, qFinal);

    return {
      pos,
      quat: Quaternion.clone(qFinal, new Quaternion()),
    };
  }

  function applyNodeRotation(node: ModelNode | undefined, axis: Cartesian3, angleRad: number): void {
    if (!node) return;
    const originalMatrix = getOriginalMatrix(node);
    if (!originalMatrix) return;
    const rot = makeRotation(axis, angleRad);
    node.matrix = Matrix4.multiply(originalMatrix, rot, new Matrix4());
  }

  function updateAnimations(state: AircraftState, dt: number): void {
    if (!model || !model.ready) return;

    // ============================================================
    // 1. Gear Up/Down (uses GLB built-in animation via scrubbing)
    // gearRetractProgress: 0 = gear down (extended), 1 = gear up (retracted)
    // ============================================================
    const targetGearRetract = state.gearDown ? 0 : 1;
    const gearSpeed = 1 / 3.5; // ~3.5 seconds transition
    const gearMoving = Math.abs(gearRetractProgress - targetGearRetract) > 0.001;
    if (gearMoving) {
      const dir = Math.sign(targetGearRetract - gearRetractProgress);
      gearRetractProgress = Math.max(0, Math.min(1, gearRetractProgress + dir * gearSpeed * dt));
    } else {
      gearRetractProgress = targetGearRetract;
    }

    // Gear doors open/close automatically via GLB animation scrubbing
    // But we can also manually control door progress if needed
    const targetDoorOpen = gearMoving || (gearRetractProgress > 0 && gearRetractProgress < 1) ? 1 : 0;
    const doorSpeed = 1 / 1.5;
    if (Math.abs(gearDoorProgress - targetDoorOpen) > 0.001) {
      const dir = Math.sign(targetDoorOpen - gearDoorProgress);
      gearDoorProgress = Math.max(0, Math.min(1, gearDoorProgress + dir * doorSpeed * dt));
    } else {
      gearDoorProgress = targetDoorOpen;
    }

    // Procedural engine fans: gear animation may share engine tracks, so reapply
    // these rotations after the gear mixer update in this frame.
    const runningN1 = state.enginesRunning ? Math.max(0, state.rpm) / 100 : 0;
    fanAngle = (fanAngle + runningN1 * 45 * dt) % (Math.PI * 2);
    applyNodeRotation(fanLeft, zAxis, fanAngle);
    applyNodeRotation(fanRight, zAxis, fanAngle);

    // ============================================================
    // 4. Rudder (MANUAL - yaw control surface)
    // Only the rudder is manually animated via node rotation
    // ============================================================
    // Rudder deflection: state.rudder is -1 to +1, max ~25 degrees
    const maxRudderRad = 25 * Math.PI / 180;
    rudderAngle = state.rudder * maxRudderRad;
    applyNodeRotation(rudder, yAxis, rudderAngle);
    applyNodeRotation(noseGearObject183, yAxis, state.rudder * (35 * Math.PI / 180));
    applyNodeRotation(noseGearObject176, yAxis, state.rudder * (35 * Math.PI / 180));

    // ============================================================
    // 5. Elevator (MANUAL - pitch control surface)
    // Both left and right elevators move together
    // ============================================================
    // Elevator deflection: state.elevator is -1 to +1, max ~25 degrees
    // Note: Negative elevator = nose down (trailing edge up)
    const maxElevatorRad = 25 * Math.PI / 180;
    elevatorAngle = -state.elevator * maxElevatorRad;  // Negative because +elevator pulls nose up
    applyNodeRotation(elevatorLeft, xAxis, elevatorAngle);
    applyNodeRotation(elevatorRight, xAxis, elevatorAngle);

    // ============================================================
    // 6. Undercarriage/Landing Gear (MANUAL - via GLB animation scrubbing)
    // The gear extension/retraction is handled by the GLB animation
    // We just control the progress (gearRetractProgress)
    // Gear doors, tire rotation, strut compression all handled by GLB
    // ============================================================
    // No additional manual work needed - handled by animation index 0 scrubbing
  }

  return {
    ready,
    updateFromPhysics(state: AircraftState, dt: number = 1 / 120): void {
      const next = stateToEcef(state);
      prevPose = prevPose ? currPose : next;
      currPose = next;
      updateAnimations(state, dt);
    },

    interpolate(alpha: number): void {
      if (!currPose || !model) return;
      const targetPos = prevPose
        ? Cartesian3.lerp(prevPose.pos, currPose.pos, Math.max(0, Math.min(1, alpha)), new Cartesian3())
        : currPose.pos;
      const targetQuat = prevPose
        ? Quaternion.slerp(prevPose.quat, currPose.quat, Math.max(0, Math.min(1, alpha)), new Quaternion())
        : currPose.quat;

      Matrix4.fromTranslationQuaternionRotationScale(targetPos, targetQuat, scaleVec, modelMatrix);
      Matrix4.clone(modelMatrix, model.modelMatrix);
    },

    setVisible(nextVisible: boolean): void {
      visible = nextVisible;
      if (model) {
        model.show = nextVisible;
      }
    },

    setModelOffset(headingDeg: number, pitchDeg: number, rollDeg: number, nextVertOffsetM?: number): void {
      qModelOffset = buildModelOffsetQuat(headingDeg, pitchDeg, rollDeg);
      if (nextVertOffsetM !== undefined) {
        vertOffset = nextVertOffsetM;
      }
    },

    destroy(): void {
      destroyed = true;
      if (model && !viewer.isDestroyed()) {
        viewer.scene.primitives.remove(model);
      }
      model = null;
    },
  };
}