export interface AeroCoefficients {
  // Lift
  CL0: number;
  CLa: number;        // Lift curve slope (per rad)
  CLq: number;        // Pitch rate damping
  CLde: number;       // Elevator lift effectiveness
  CL_flap: number;    // Max flap lift increment
  alpha_stall: number;// Stall AoA (rad)

  // Drag
  CD0: number;        // Parasitic drag
  K: number;          // Induced drag factor (1 / (pi * e * AR))
  CD_flap: number;    // Flap drag increment
  CD_gear: number;    // Landing gear drag increment
  CD_spoiler: number; // Speedbrake drag increment

  // Side force
  CYb: number;        // Sideslip derivative
  CYdr: number;       // Rudder side force

  // Roll moment
  Clb: number;        // Dihedral effect
  Clp: number;        // Roll damping
  Clr: number;        // Roll due to yaw rate
  Clda: number;       // Aileron effectiveness
  Cldr: number;       // Rudder roll coupling

  // Pitch moment
  Cm0: number;        // Zero-AoA pitch moment
  Cma: number;        // Pitch static stability (must be < 0)
  Cmq: number;        // Pitch damping
  Cmde: number;       // Elevator pitch effectiveness
  Cm_flap: number;    // Flap pitch moment

  // Yaw moment
  Cnb: number;        // Weathercock stability (must be > 0)
  Cnp: number;        // Yaw due to roll rate
  Cnr: number;        // Yaw damping
  Cnda: number;       // Adverse yaw
  Cndr: number;       // Rudder effectiveness
}

export interface AircraftConfig {
  id: string;
  name: string;
  mass: {
    emptyKg: number;
    defaultFuelKg: number;
    maxTakeoffKg: number;
    inertia: {
      Ixx: number; // kg*m^2 (Roll)
      Iyy: number; // kg*m^2 (Pitch)
      Izz: number; // kg*m^2 (Yaw)
      Ixz: number; // kg*m^2 (Product of inertia)
      Ixy?: number; // kg*m^2 (Product of inertia)
      Iyz?: number; // kg*m^2 (Product of inertia)
    };
  };
  geometry: {
    wingAreaM2: number;      // S
    wingSpanM: number;       // b
    meanChordM: number;      // c_bar
    gearHeightM?: number;    // CG height above runway when gear extended
  };
  propulsion: {
    engineCount: number;
    maxStaticThrustPerEngineN: number; // ~280-320 kN (GEnx-1B)
    fuelBurnKgPerSecAtMax: number;
    spoolTimeConstantSec: number;
  };
  limits: {
    maxElevatorRad: number;
    maxAileronRad: number;
    maxRudderRad: number;
    vmoMps: number;          // Max operating speed (~360 KIAS -> 185 m/s)
    mmo: number;             // Max Mach (0.85)
  };
  aero: AeroCoefficients;
}

export const BOEING_787_8: AircraftConfig = {
  id: 'b787-8',
  name: 'Boeing 787-8 Dreamliner',
  mass: {
    emptyKg: 119950,
    defaultFuelKg: 45000,
    maxTakeoffKg: 227930,
    inertia: {
      Ixx: 1.45e7,
      Iyy: 2.85e7,
      Izz: 4.10e7,
      Ixz: 4.50e5,
    },
  },
  geometry: {
    wingAreaM2: 325.0,
    wingSpanM: 60.12,
    meanChordM: 6.28,
    gearHeightM: 4.2,
  },
  propulsion: {
    engineCount: 2,
    maxStaticThrustPerEngineN: 280000,
    fuelBurnKgPerSecAtMax: 1.85,
    spoolTimeConstantSec: 3.5,
  },
  limits: {
    maxElevatorRad: 0.436, // ±25 deg
    maxAileronRad: 0.349,  // ±20 deg
    maxRudderRad: 0.524,   // ±30 deg
    vmoMps: 175.0,
    mmo: 0.85,
  },
  aero: {
    // Lift
    CL0: 0.22,
    CLa: 5.15,
    CLq: 7.80,
    CLde: 0.38,
    CL_flap: 0.95,
    alpha_stall: 0.279, // ~16 deg

    // Drag
    CD0: 0.0185,
    K: 0.036,
    CD_flap: 0.065,
    CD_gear: 0.022,
    CD_spoiler: 0.045,

    // Side force
    CYb: -0.82,
    CYdr: 0.19,

    // Roll
    Clb: -0.14,
    Clp: -0.46,
    Clr: 0.16,
    Clda: 0.095,
    Cldr: 0.014,

    // Pitch
    Cm0: 0.04,
    Cma: -1.15,
    Cmq: -22.5,
    Cmde: -1.45,
    Cm_flap: -0.18,

    // Yaw
    Cnb: 0.165,
    Cnp: -0.045,
    Cnr: -0.24,
    Cnda: -0.012,
    Cndr: -0.105,
  },
};

export const BOEING_787_9: AircraftConfig = {
  id: 'b787-9',
  name: 'Boeing 787-9 Dreamliner',
  mass: {
    emptyKg: 128850,
    defaultFuelKg: 50000,
    maxTakeoffKg: 254011,
    inertia: {
      Ixx: 1.65e7,
      Iyy: 3.45e7,
      Izz: 4.95e7,
      Ixz: 5.20e5,
    },
  },
  geometry: {
    wingAreaM2: 377.0,
    wingSpanM: 60.12,
    meanChordM: 6.80,
    gearHeightM: 4.2,
  },
  propulsion: {
    engineCount: 2,
    maxStaticThrustPerEngineN: 320000, // GEnx-1B74/75 / Trent 1000
    fuelBurnKgPerSecAtMax: 2.10,
    spoolTimeConstantSec: 3.5,
  },
  limits: {
    maxElevatorRad: 0.436, // ±25 deg
    maxAileronRad: 0.349,  // ±20 deg
    maxRudderRad: 0.524,   // ±30 deg
    vmoMps: 185.0,
    mmo: 0.85,
  },
  aero: {
    // Lift
    CL0: 0.23,
    CLa: 5.25,
    CLq: 8.10,
    CLde: 0.40,
    CL_flap: 0.98,
    alpha_stall: 0.279, // ~16 deg

    // Drag
    CD0: 0.0180,
    K: 0.035,
    CD_flap: 0.062,
    CD_gear: 0.022,
    CD_spoiler: 0.045,

    // Side force
    CYb: -0.85,
    CYdr: 0.20,

    // Roll
    Clb: -0.145,
    Clp: -0.48,
    Clr: 0.16,
    Clda: 0.10,
    Cldr: 0.015,

    // Pitch
    Cm0: 0.035,
    Cma: -1.18,
    Cmq: -24.0,
    Cmde: -1.55,
    Cm_flap: -0.16,

    // Yaw
    Cnb: 0.175,
    Cnp: -0.048,
    Cnr: -0.26,
    Cnda: -0.012,
    Cndr: -0.11,
  },
};
