/**
 * Boeing 787 Primary Flight Display (PFD) - Canvas Renderer
 * 
 * Based on Collins Pegasus / Boeing 787 PFD layout
 */

export interface PfdState {
  pitchDeg: number;           // + up, - down
  rollDeg: number;            // + right wing down, - left wing down
  headingDeg: number;         // 0..360 magnetic/true
  trackDeg: number;           // Ground track angle (0..360)
  iasKnots: number;           // Indicated airspeed
  mach: number;               // Mach number (e.g., 0.842)
  altitudeFt: number;         // Barometric altitude
  verticalSpeedFpm: number;   // Feet per minute
  radioAltFt: number | null;  // Radar altitude when < 2500 ft AGL
  flightDirector: {
    active: boolean;
    pitchCmdDeg: number;
    rollCmdDeg: number;
  };
  targets: {
    airspeedKnots: number;
    altitudeFt: number;
    headingDeg: number;
  };
  fma: {
    thrust: string;           // e.g., 'THR REF', 'SPD', 'IDLE'
    roll: string;             // e.g., 'LNAV', 'HDG SEL', 'LOC'
    pitch: string;            // e.g., 'VNAV PTH', 'ALT', 'G/S'
  };
  engine?: {
    n1Pct: number;
    throttlePct: number;
    fuelFlowPph: number;
    flapDetent: number;
    gearDown: boolean;
    brakes: boolean;
    enginesRunning: boolean;
  };
}

export class Boeing787PFD {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private visible = true;

  // Boeing 787 / Collins avionics palette
  private readonly COLORS = {
    bg: '#080a0d',
    sky: '#1d75c8',
    ground: '#7a4920',
    white: '#f4f6f8',
    magenta: '#ff42f5',
    green: '#24e058',
    amber: '#ffaa00',
    cyan: '#32d8f0',
    tapeBg: 'rgba(28, 34, 42, 0.78)',
    border: '#5a6573',
  };

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not initialize 2D context for PFD');
    this.ctx = context;
  }

  public render(state: PfdState): void {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    const width = rect.width || 520;
    const height = rect.height || 520;

    if (this.canvas.width !== width * dpr || this.canvas.height !== height * dpr) {
      this.canvas.width = width * dpr;
      this.canvas.height = height * dpr;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(dpr, dpr);

    // Clear background
    ctx.fillStyle = this.COLORS.bg;
    ctx.fillRect(0, 0, width, height);

    const cx = width * 0.48;
    const cy = height * 0.47;
    const adiSize = Math.min(width, height) * 0.46;

    this.drawFMA(ctx, width, state.fma);
    this.drawAttitudeIndicator(ctx, cx, cy, adiSize, state);
    this.drawAirspeedTape(ctx, cx - adiSize * 0.5 - 66, cy, 56, adiSize * 1.15, state);
    this.drawAltitudeTape(ctx, cx + adiSize * 0.5 + 10, cy, 66, adiSize * 1.15, state);
    this.drawVerticalSpeed(ctx, cx + adiSize * 0.5 + 82, cy, 28, adiSize * 0.95, state.verticalSpeedFpm);
    this.drawHeadingRose(ctx, cx, height - 32, adiSize * 0.85, state);
    if (state.engine) {
      this.drawEngineStrip(ctx, width, height, state.engine);
    }

    ctx.restore();
  }

  private drawEngineStrip(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    eng: NonNullable<PfdState['engine']>
  ): void {
    const stripH = 22;
    const y = height - stripH - 4;
    const padX = 6;
    const innerW = width - padX * 2;
    ctx.fillStyle = 'rgba(14, 18, 25, 0.9)';
    ctx.fillRect(padX, y, innerW, stripH);
    ctx.strokeStyle = this.COLORS.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(padX, y, innerW, stripH);

    const flapsMap = ['UP', '5', '15', '30'];
    const flapLabel = flapsMap[eng.flapDetent] ?? '0';

    const items = [
      { text: `N1 ${eng.n1Pct.toFixed(1)}%`, color: eng.enginesRunning ? this.COLORS.green : this.COLORS.amber },
      { text: `THR ${Math.round(eng.throttlePct)}%`, color: this.COLORS.cyan },
      { text: `FF ${Math.round(eng.fuelFlowPph)} PPH`, color: this.COLORS.white },
      { text: `FLAP ${flapLabel}`, color: this.COLORS.green },
      { text: `GEAR ${eng.gearDown ? 'DN' : 'UP'}`, color: eng.gearDown ? this.COLORS.green : this.COLORS.amber },
      { text: eng.brakes ? 'BRK SET' : 'BRK REL', color: eng.brakes ? this.COLORS.amber : this.COLORS.green },
    ];

    const fontSize = width < 440 ? 9.5 : 11;
    ctx.font = `bold ${fontSize}px "Consolas", "Roboto Mono", monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    const colW = innerW / items.length;
    items.forEach((item, i) => {
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, padX + colW * (i + 0.5), y + stripH * 0.5);
    });
  }

  private drawFMA(ctx: CanvasRenderingContext2D, width: number, fma: PfdState['fma']): void {
    const boxW = width * 0.74;
    const x0 = (width - boxW) * 0.48;
    const y0 = 10;
    const h = 24;
    const colW = boxW / 3;

    ctx.fillStyle = 'rgba(20, 25, 32, 0.85)';
    ctx.fillRect(x0, y0, boxW, h);
    ctx.strokeStyle = this.COLORS.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(x0, y0, boxW, h);

    ctx.font = 'bold 13px "Consolas", "Roboto Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = this.COLORS.green;

    const modes = [fma.thrust, fma.roll, fma.pitch];
    modes.forEach((mode, i) => {
      if (i > 0) {
        ctx.beginPath();
        ctx.moveTo(x0 + colW * i, y0);
        ctx.lineTo(x0 + colW * i, y0 + h);
        ctx.stroke();
      }
      ctx.fillText(mode, x0 + colW * (i + 0.5), y0 + h * 0.5);
    });
  }

  private drawAttitudeIndicator(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    size: number,
    state: PfdState
  ): void {
    const half = size * 0.5;
    const pxPerDeg = size / 48; // ±24 deg visible vertical span

    ctx.save();
    // Rounded-square ADI clipping mask
    ctx.beginPath();
    ctx.roundRect(cx - half, cy - half, size, size, 18);
    ctx.clip();

    // Rotate & translate for pitch and roll
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((-state.rollDeg * Math.PI) / 180);
    ctx.translate(0, state.pitchDeg * pxPerDeg);

    // Sky & Ground
    const big = size * 3;
    ctx.fillStyle = this.COLORS.sky;
    ctx.fillRect(-big, -big, big * 2, big);
    ctx.fillStyle = this.COLORS.ground;
    ctx.fillRect(-big, 0, big * 2, big);

    // Horizon line
    ctx.strokeStyle = this.COLORS.white;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-big, 0);
    ctx.lineTo(big, 0);
    ctx.stroke();

    // Pitch ladder (-30 to +40 deg)
    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = this.COLORS.white;
    ctx.textBaseline = 'middle';

    for (let deg = -30; deg <= 40; deg += 2.5) {
      if (deg === 0) continue;
      const y = -deg * pxPerDeg;
      const isMajor = deg % 10 === 0;
      const isMid = deg % 5 === 0;
      const halfSpan = isMajor ? 44 : isMid ? 22 : 11;

      ctx.lineWidth = isMajor ? 1.8 : 1.2;
      ctx.beginPath();
      ctx.moveTo(-halfSpan, y);
      ctx.lineTo(halfSpan, y);
      ctx.stroke();

      if (isMajor) {
        const label = Math.abs(deg).toString();
        ctx.textAlign = 'right';
        ctx.fillText(label, -halfSpan - 5, y);
        ctx.textAlign = 'left';
        ctx.fillText(label, halfSpan + 5, y);
      }
    }
    ctx.restore();

    // Bank angle arc & pointer (top of ADI)
    const bankRadius = half - 14;
    ctx.strokeStyle = this.COLORS.white;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(cx, cy, bankRadius, (-150 * Math.PI) / 180, (-30 * Math.PI) / 180);
    ctx.stroke();

    const bankTicks = [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60];
    for (const angle of bankTicks) {
      const rad = ((angle - 90) * Math.PI) / 180;
      const len = angle % 30 === 0 ? 9 : 5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(rad) * bankRadius, cy + Math.sin(rad) * bankRadius);
      ctx.lineTo(cx + Math.cos(rad) * (bankRadius + len), cy + Math.sin(rad) * (bankRadius + len));
      ctx.stroke();
    }

    // Moving roll triangle
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((-state.rollDeg * Math.PI) / 180);
    ctx.fillStyle = this.COLORS.white;
    ctx.beginPath();
    ctx.moveTo(0, -bankRadius + 2);
    ctx.lineTo(-6, -bankRadius + 12);
    ctx.lineTo(6, -bankRadius + 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Flight Director crossbars (Magenta)
    if (state.flightDirector.active) {
      const fdPitchOffset = (state.pitchDeg - state.flightDirector.pitchCmdDeg) * pxPerDeg;
      const fdRollOffset = (state.flightDirector.rollCmdDeg - state.rollDeg) * 1.4;

      ctx.strokeStyle = this.COLORS.magenta;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      // Pitch bar
      ctx.moveTo(cx - 42, cy + fdPitchOffset);
      ctx.lineTo(cx + 42, cy + fdPitchOffset);
      // Roll bar
      ctx.moveTo(cx + fdRollOffset, cy - 42);
      ctx.lineTo(cx + fdRollOffset, cy + 42);
      ctx.stroke();
    }

    // Fixed Boeing aircraft boresight symbol
    ctx.fillStyle = this.COLORS.bg;
    ctx.strokeStyle = this.COLORS.white;
    ctx.lineWidth = 2;
    // Center square
    ctx.fillRect(cx - 4, cy - 4, 8, 8);
    ctx.strokeRect(cx - 4, cy - 4, 8, 8);
    // Left & right wings
    ctx.beginPath();
    ctx.moveTo(cx - 58, cy);
    ctx.lineTo(cx - 22, cy);
    ctx.lineTo(cx - 22, cy + 10);
    ctx.moveTo(cx + 58, cy);
    ctx.lineTo(cx + 22, cy);
    ctx.lineTo(cx + 22, cy + 10);
    ctx.stroke();

    // Radio altitude digital readout at bottom of ADI
    if (state.radioAltFt !== null && state.radioAltFt <= 2500) {
      ctx.fillStyle = 'rgba(8, 10, 13, 0.75)';
      ctx.fillRect(cx - 28, cy + half - 28, 56, 20);
      ctx.fillStyle = state.radioAltFt < 200 ? this.COLORS.amber : this.COLORS.white;
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(Math.round(state.radioAltFt).toString(), cx, cy + half - 18);
    }

    ctx.restore();
  }

  private drawAirspeedTape(
    ctx: CanvasRenderingContext2D,
    x: number,
    cy: number,
    w: number,
    h: number,
    state: PfdState
  ): void {
    const top = cy - h * 0.5;
    const pxPerKnot = h / 110; // 110 knots visible range

    // Selected speed bug header
    ctx.fillStyle = this.COLORS.magenta;
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(Math.round(state.targets.airspeedKnots).toString(), x + w - 4, top - 8);

    ctx.save();
    ctx.beginPath();
    ctx.rect(x, top, w, h);
    ctx.clip();

    ctx.fillStyle = this.COLORS.tapeBg;
    ctx.fillRect(x, top, w, h);

    const minSpd = Math.max(0, Math.floor((state.iasKnots - 65) / 10) * 10);
    const maxSpd = Math.ceil((state.iasKnots + 65) / 10) * 10;

    ctx.strokeStyle = this.COLORS.white;
    ctx.fillStyle = this.COLORS.white;
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (let spd = minSpd; spd <= maxSpd; spd += 10) {
      const y = cy - (spd - state.iasKnots) * pxPerKnot;
      ctx.beginPath();
      ctx.moveTo(x + w - 10, y);
      ctx.lineTo(x + w, y);
      ctx.stroke();

      if (spd % 20 === 0) {
        ctx.fillText(spd.toString(), x + w - 14, y);
      }
    }

    // Target speed magenta bug
    const bugY = cy - (state.targets.airspeedKnots - state.iasKnots) * pxPerKnot;
    ctx.strokeStyle = this.COLORS.magenta;
    ctx.lineWidth = 2;
    ctx.strokeRect(x + w - 6, bugY - 6, 8, 12);

    ctx.restore();

    // Current IAS digital readout box
    ctx.fillStyle = this.COLORS.bg;
    ctx.strokeStyle = this.COLORS.white;
    ctx.lineWidth = 1.8;
    ctx.fillRect(x - 4, cy - 15, w + 2, 30);
    ctx.strokeRect(x - 4, cy - 15, w + 2, 30);

    ctx.fillStyle = this.COLORS.white;
    ctx.font = 'bold 16px monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(Math.max(0, Math.round(state.iasKnots)).toString(), x + w - 8, cy);
    // Mach readout below speed tape
    if (state.mach >= 0.4) {
      ctx.fillStyle = this.COLORS.white;
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`.${Math.round(state.mach * 1000).toString().padStart(3, '0')}`, x + w * 0.5, top + h + 16);
    }
  }

  private drawAltitudeTape(
    ctx: CanvasRenderingContext2D,
    x: number,
    cy: number,
    w: number,
    h: number,
    state: PfdState
  ): void {
    const top = cy - h * 0.5;
    const pxPerFt = h / 900; // 900 ft visible range
    // Selected altitude header
    ctx.fillStyle = this.COLORS.magenta;
    ctx.font = 'bold 14px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(Math.round(state.targets.altitudeFt).toString(), x + 4, top - 8);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, top, w, h);
    ctx.clip();
    ctx.fillStyle = this.COLORS.tapeBg;
    ctx.fillRect(x, top, w, h);
    const minAlt = Math.floor((state.altitudeFt - 550) / 100) * 100;
    const maxAlt = Math.ceil((state.altitudeFt + 550) / 100) * 100;
    ctx.strokeStyle = this.COLORS.white;
    ctx.fillStyle = this.COLORS.white;
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let alt = minAlt; alt <= maxAlt; alt += 100) {
      const y = cy - (alt - state.altitudeFt) * pxPerFt;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 9, y);
      ctx.stroke();
      if (alt % 200 === 0) {
        ctx.fillText(alt.toString(), x + 12, y);
      }
    }
    // Target altitude magenta bug
    const bugY = cy - (state.targets.altitudeFt - state.altitudeFt) * pxPerFt;
    ctx.strokeStyle = this.COLORS.magenta;
    ctx.lineWidth = 2;
    ctx.strokeRect(x - 2, bugY - 7, 8, 14);
    ctx.restore();
    // Current Altitude digital readout box
    ctx.fillStyle = this.COLORS.bg;
    ctx.strokeStyle = this.COLORS.white;
    ctx.lineWidth = 1.8;
    ctx.fillRect(x + 2, cy - 15, w + 4, 30);
    ctx.strokeRect(x + 2, cy - 15, w + 4, 30);
    ctx.fillStyle = this.COLORS.white;
    ctx.font = 'bold 15px monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(Math.round(state.altitudeFt).toString(), x + w + 2, cy);
  }

  private drawVerticalSpeed(
    ctx: CanvasRenderingContext2D,
    x: number,
    cy: number,
    w: number,
    h: number,
    vsFpm: number
  ): void {
    const half = h * 0.5;
    ctx.fillStyle = this.COLORS.tapeBg;
    ctx.fillRect(x, cy - half, w, h);
    // Non-linear Boeing VSI scale (±1000, ±2000, ±6000 fpm)
    const mapVsToY = (fpm: number): number => {
      const clamped = Math.max(-6000, Math.min(6000, fpm));
      const sign = Math.sign(clamped);
      const abs = Math.abs(clamped);
      let norm = 0;
      if (abs <= 1000) norm = (abs / 1000) * 0.45;
      else if (abs <= 2000) norm = 0.45 + ((abs - 1000) / 1000) * 0.3;
      else norm = 0.75 + ((abs - 2000) / 4000) * 0.25;
      return cy - sign * norm * (half - 10);
    };
    ctx.strokeStyle = this.COLORS.white;
    ctx.fillStyle = this.COLORS.white;
    ctx.font = '10px monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    [0, 1000, -1000, 2000, -2000, 6000, -6000].forEach((val) => {
      const y = mapVsToY(val);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 6, y);
      ctx.stroke();
      if (val !== 0) {
        ctx.fillText(Math.abs(val / 1000).toString(), x + 8, y);
      }
    });
    // VSI pointer needle
    const needleY = mapVsToY(vsFpm);
    ctx.strokeStyle = this.COLORS.white;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + w + 8, cy);
    ctx.lineTo(x + 4, needleY);
    ctx.stroke();
    // Digital VSI readout when |VS| >= 400 fpm
    if (Math.abs(vsFpm) >= 400) {
      const readoutY = vsFpm > 0 ? cy - half - 10 : cy + half + 10;
      ctx.fillStyle = this.COLORS.white;
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(Math.round(vsFpm / 50) * 50 + '', x - 4, readoutY);
    }
  }

  private drawHeadingRose(
    ctx: CanvasRenderingContext2D,
    cx: number,
    bottomY: number,
    width: number,
    state: PfdState
  ): void {
    const radius = 140;
    const roseCy = bottomY + radius - 34;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - width * 0.5, bottomY - 44, width, 46);
    ctx.clip();
    ctx.fillStyle = this.COLORS.tapeBg;
    ctx.beginPath();
    ctx.arc(cx, roseCy, radius, Math.PI, 2 * Math.PI);
    ctx.fill();
    ctx.strokeStyle = this.COLORS.white;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // Rotating compass ticks
    ctx.save();
    ctx.translate(cx, roseCy);
    ctx.rotate((-state.headingDeg * Math.PI) / 180);
    ctx.font = 'bold 11px monospace';
    ctx.fillStyle = this.COLORS.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let deg = 0; deg < 360; deg += 5) {
      const rad = ((deg - 90) * Math.PI) / 180;
      const isMajor = deg % 30 === 0;
      const isMid = deg % 10 === 0;
      const tickLen = isMajor ? 10 : isMid ? 7 : 4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(rad) * radius, Math.sin(rad) * radius);
      ctx.lineTo(Math.cos(rad) * (radius - tickLen), Math.sin(rad) * (radius - tickLen));
      ctx.stroke();
      if (isMajor) {
        ctx.save();
        ctx.translate(Math.cos(rad) * (radius - 13), Math.sin(rad) * (radius - 13));
        ctx.rotate((deg * Math.PI) / 180);
        ctx.fillText((deg / 10).toString().padStart(2, '0'), 0, 0);
        ctx.restore();
      }
    }
    // Selected heading magenta bug
    const bugRad = ((state.targets.headingDeg - 90) * Math.PI) / 180;
    ctx.save();
    ctx.translate(Math.cos(bugRad) * radius, Math.sin(bugRad) * radius);
    ctx.rotate((state.targets.headingDeg * Math.PI) / 180);
    ctx.strokeStyle = this.COLORS.magenta;
    ctx.lineWidth = 2;
    ctx.strokeRect(-6, -4, 12, 6);
    ctx.restore();
    ctx.restore();
    // Fixed lubber triangle at top of compass
    ctx.fillStyle = this.COLORS.white;
    ctx.beginPath();
    ctx.moveTo(cx, roseCy - radius - 1);
    ctx.lineTo(cx - 5, roseCy - radius - 9);
    ctx.lineTo(cx + 5, roseCy - radius - 9);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  public setVisible(visible: boolean): void {
    this.visible = visible;
    this.canvas.style.display = visible ? 'block' : 'none';
  }

  public isVisible(): boolean {
    return this.visible;
  }
}