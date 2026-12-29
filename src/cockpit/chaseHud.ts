/**
 * Chase Mode HUD - MSFS-style third-person overlay
 * 
 * Top Center: Heading tape / compass
 * Bottom Left: Dual engine N1% semi-circular gauges with integrated digital readout + IAS/Mach
 * Bottom Right: Flaps visual indicator with text label
 */

export interface ChaseHudState {
  headingDeg: number;
  trackDeg: number;
  iasKnots: number;
  mach: number;
  enginesRunning: boolean;
  engine: {
    n1PctLeft: number;
    n1PctRight: number;
    throttlePctLeft: number;
    throttlePctRight: number;
    flapDetent: number;
    flapAngleDeg: number;
  };
  gearDown: boolean;
  brakes: boolean;
  audioStatus?: 'initialized' | 'suspended' | 'running' | 'blocked' | 'error';
}

export class ChaseHUD {
  private container: HTMLElement;
  private engineLeftCanvas: HTMLCanvasElement;
  private engineRightCanvas: HTMLCanvasElement;
  private flapsMarker: HTMLElement;
  private flapsFill: HTMLElement;
  private flapsLabel: HTMLElement;
  private iasDisplay: HTMLElement;
  private machDisplay: HTMLElement;
  private headingValue: HTMLElement;
  private trackMarker: HTMLElement;
  private trackValue: HTMLElement;
  private audioStatusEl: HTMLElement;
  private throttleSlider: HTMLInputElement;
  private throttleValue: HTMLElement;
  private throttlePanel: HTMLElement;
  private throttleDragging = false;
  private onThrottleChange?: (throttle: number) => void;

  constructor(parent: HTMLElement = document.body, onThrottleChange?: (throttle: number) => void) {
    this.onThrottleChange = onThrottleChange;
    this.container = this.createContainer();
    parent.appendChild(this.container);

    // Initialize sub-elements
    this.engineLeftCanvas = this.container.querySelector('#chase-engine-left')!;
    this.engineRightCanvas = this.container.querySelector('#chase-engine-right')!;
    this.flapsMarker = this.container.querySelector('#chase-flaps-marker')!;
    this.flapsFill = this.container.querySelector('#chase-flaps-fill')!;
    this.flapsLabel = this.container.querySelector('#chase-flaps-label')!;
    this.iasDisplay = this.container.querySelector('#chase-ias')!;
    this.machDisplay = this.container.querySelector('#chase-mach')!;
    this.headingValue = this.container.querySelector('#chase-heading-value')!;
    this.trackMarker = this.container.querySelector('#chase-track-marker')!;
    this.trackValue = this.container.querySelector('#chase-track-value')!;
    this.audioStatusEl = this.container.querySelector('#chase-audio-status')!;
    this.throttleSlider = this.container.querySelector('#chase-throttle')!;
    this.throttleValue = this.container.querySelector('#chase-throttle-value')!;
    this.throttlePanel = this.container.querySelector('#chase-throttle-panel')!;

    this.throttleSlider.addEventListener('input', () => {
      const throttle = Number(this.throttleSlider.value) / 100;
      this.throttleValue.textContent = `${Math.round(throttle * 100)}%`;
      this.onThrottleChange?.(throttle);
    });
    this.throttleSlider.addEventListener('pointerdown', () => {
      this.throttleDragging = true;
    });
    window.addEventListener('pointerup', () => {
      this.throttleDragging = false;
    });
    window.addEventListener('pointercancel', () => {
      this.throttleDragging = false;
    });
    this.throttleSlider.addEventListener('keydown', (event) => {
      if (['ArrowUp', 'ArrowRight', 'PageUp', 'ArrowDown', 'ArrowLeft', 'PageDown', 'Home', 'End'].includes(event.code)) {
        event.preventDefault();
        event.stopPropagation();
      }
    });

    // Initial render
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  private createContainer(): HTMLElement {
    const div = document.createElement('div');
    div.id = 'chase-hud';
    div.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      pointer-events: none;
      z-index: 100;
      font-family: "Segoe UI", "Roboto", "Helvetica Neue", sans-serif;
      display: none;
    `;
    div.innerHTML = `
      <style>
        #chase-throttle {
          appearance: none;
          -webkit-appearance: none;
          background: transparent;
          overflow: visible;
        }
        #chase-throttle::-webkit-slider-runnable-track {
          width: 8px;
          height: 150px;
          border: 1px solid rgba(255,255,255,.32);
          border-radius: 4px;
          background: linear-gradient(180deg, #32d8f0 0%, #6a7b82 45%, #20282b 100%);
          box-shadow: inset 0 0 5px rgba(0,0,0,.85), 0 0 5px rgba(50,216,240,.18);
        }
        #chase-throttle::-webkit-slider-thumb {
          -webkit-appearance: none;
          width: 38px;
          height: 18px;
          margin-left: -16px;
          border: 1px solid #cbd5d8;
          border-radius: 3px;
          background: linear-gradient(180deg, #eff7f8 0%, #87999d 48%, #526066 52%, #2e383b 100%);
          box-shadow: 0 2px 5px rgba(0,0,0,.8), inset 0 1px rgba(255,255,255,.7);
        }
        #chase-throttle::-moz-range-track {
          width: 8px;
          height: 150px;
          border: 1px solid rgba(255,255,255,.32);
          border-radius: 4px;
          background: linear-gradient(180deg, #32d8f0 0%, #6a7b82 45%, #20282b 100%);
        }
        #chase-throttle::-moz-range-thumb {
          width: 38px;
          height: 18px;
          border: 1px solid #cbd5d8;
          border-radius: 3px;
          background: linear-gradient(180deg, #eff7f8 0%, #87999d 48%, #526066 52%, #2e383b 100%);
          box-shadow: 0 2px 5px rgba(0,0,0,.8);
        }
        #chase-throttle:disabled { opacity: .45; cursor: default; }
      </style>
      <!-- Top Center: Heading Tape / Compass -->
      <div id="chase-heading-tape" style="
        position: absolute;
        top: 20px;
        left: 50%;
        transform: translateX(-50%);
        background: linear-gradient(180deg, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0.5) 100%);
        border-radius: 10px;
        padding: 12px 28px;
        min-width: 320px;
        text-align: center;
        box-shadow: 0 4px 24px rgba(0,0,0,0.4);
        border: 1px solid rgba(255,255,255,0.08);
      ">
        <!-- Audio Status Indicator -->
        <div id="chase-audio-status" style="
          position: absolute;
          top: -28px;
          right: 12px;
          background: rgba(0,0,0,0.8);
          border-radius: 6px;
          padding: 4px 10px;
          font-size: 10px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 1px;
          color: #aaa;
          border: 1px solid rgba(255,255,255,0.1);
          white-space: nowrap;
        ">AUDIO: INIT</div>
        <div style="display: flex; align-items: center; justify-content: center; gap: 8px;">
          <span id="chase-track-value" style="color: #32d8f0; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1.5px;">TRK 000</span>
          <span id="chase-heading-value" style="color: #fff; font-size: 36px; font-weight: 700; font-variant-numeric: tabular-nums; font-family: 'Segoe UI', monospace; text-shadow: 0 2px 8px rgba(0,0,0,0.5);">000</span>
          <span style="color: rgba(255,255,255,0.5); font-size: 14px; font-weight: 500;">°</span>
        </div>
        <div style="display: flex; justify-content: center; gap: 0; margin-top: 8px; height: 6px; position: relative;">
          <div style="flex: 1; max-width: 160px; background: rgba(255,255,255,0.1); border-radius: 3px; position: relative; overflow: hidden;">
            <div id="chase-track-marker" style="position: absolute; top: 0; bottom: 0; width: 4px; background: #32d8f0; transform: translateX(-50%); left: 50%; box-shadow: 0 0 8px #32d8f0;"></div>
          </div>
        </div>
      </div>

      <!-- Left throttle lever -->
      <div id="chase-throttle-panel" style="
        position: absolute;
        left: 28px;
        bottom: 184px;
        height: 270px;
        width: 96px;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 5px;
        padding: 10px 8px 8px;
        border-radius: 10px;
        background: linear-gradient(180deg, rgba(0,0,0,0.78) 0%, rgba(0,0,0,0.58) 100%);
        border: 1px solid rgba(255,255,255,0.1);
        box-shadow: 0 4px 24px rgba(0,0,0,0.45);
        pointer-events: auto;
        transition: opacity 120ms ease;
      ">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 3v9" stroke="#32d8f0" stroke-width="2" stroke-linecap="round"/>
          <path d="M7 7.5h10M8 12h8l-1 7H9l-1-7Z" stroke="#32d8f0" stroke-width="1.7" stroke-linejoin="round"/>
          <circle cx="12" cy="15" r="2" fill="#32d8f0"/>
        </svg>
        <div style="display:flex; align-items:center; justify-content:center; gap:6px; height:178px;">
          <div style="height:150px; display:flex; flex-direction:column-reverse; justify-content:space-between; color:rgba(255,255,255,.5); font-size:8px; font-family:'Segoe UI', monospace;">
            <span>0</span><span>25</span><span>50</span><span>75</span><span>100</span>
          </div>
          <input id="chase-throttle" type="range" min="0" max="100" step="1" value="0"
            aria-label="Throttle"
            style="
              width: 34px;
              height: 150px;
              margin: 0;
              writing-mode: vertical-lr;
              direction: rtl;
              accent-color: #32d8f0;
              cursor: pointer;
            ">
        </div>
        <div id="chase-throttle-value" style="
          color: #32d8f0;
          min-width: 44px;
          text-align: center;
          font-size: 12px;
          font-weight: 700;
          font-variant-numeric: tabular-nums;
        ">0%</div>
      </div>

      <!-- Bottom Left: Engine N1 Gauges + IAS/Mach -->
      <div style="
        position: absolute;
        bottom: 28px;
        left: 28px;
        display: flex;
        flex-direction: column;
        align-items: flex-start;
        gap: 16px;
      ">
        <!-- Dual Engine N1 Gauges (with integrated digital readout) -->
        <div style="display: flex; gap: 24px; align-items: flex-end;">
          <!-- Engine 1 -->
          <div style="position: relative; text-align: center; filter: drop-shadow(0 4px 16px rgba(0,0,0,0.5));">
            <canvas id="chase-engine-left" width="160" height="112" style="display: block; width: 160px; height: 112px;"></canvas>
          </div>
          <!-- Engine 2 -->
          <div style="position: relative; text-align: center; filter: drop-shadow(0 4px 16px rgba(0,0,0,0.5));">
            <canvas id="chase-engine-right" width="160" height="112" style="display: block; width: 160px; height: 112px;"></canvas>
          </div>
        </div>
        <!-- IAS / Mach Display -->
        <div style="
          background: linear-gradient(180deg, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0.5) 100%);
          border-radius: 10px;
          padding: 10px 20px;
          min-width: 160px;
          text-align: center;
          box-shadow: 0 4px 24px rgba(0,0,0,0.4);
          border: 1px solid rgba(255,255,255,0.08);
        ">
          <div id="chase-ias" style="color: #fff; font-size: 32px; font-weight: 700; font-variant-numeric: tabular-nums; font-family: 'Segoe UI', monospace; text-shadow: 0 2px 8px rgba(0,0,0,0.5);">0</div>
          <div style="display: flex; justify-content: center; gap: 12px; margin-top: 4px;">
            <span style="color: rgba(255,255,255,0.6); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 1px;">KIAS</span>
            <span id="chase-mach" style="color: #32d8f0; font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums;"></span>
          </div>
        </div>
      </div>

      <!-- Bottom Right: Flaps Indicator -->
      <div style="
        position: absolute;
        bottom: 28px;
        right: 28px;
        background: linear-gradient(180deg, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0.5) 100%);
        border-radius: 10px;
        padding: 16px 20px;
        text-align: center;
        min-width: 200px;
        box-shadow: 0 4px 24px rgba(0,0,0,0.4);
        border: 1px solid rgba(255,255,255,0.08);
      ">
        <div style="color: rgba(255,255,255,0.8); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 2px; margin-bottom: 10px;">FLAPS</div>
        <div style="
          width: 100%;
          height: 20px;
          background: rgba(255,255,255,0.08);
          border-radius: 10px;
          position: relative;
          overflow: hidden;
          box-shadow: inset 0 2px 8px rgba(0,0,0,0.3);
        ">
          <div id="chase-flaps-fill" style="
            height: 100%;
            background: linear-gradient(90deg, #24e058 0%, #32d8f0 100%);
            border-radius: 10px;
            width: 0%;
            transition: width 0.4s cubic-bezier(0.25, 0.46, 0.45, 0.94);
            box-shadow: 0 0 12px rgba(36, 224, 88, 0.4);
          "></div>
          <div id="chase-flaps-marker" style="
            position: absolute;
            top: -6px;
            bottom: -6px;
            width: 4px;
            background: #fff;
            transform: translateX(-50%);
            left: 0%;
            pointer-events: none;
            box-shadow: 0 0 8px rgba(255,255,255,0.8);
            z-index: 2;
          "></div>
          <!-- Detent markers -->
          <div id="chase-flaps-detents" style="
            position: absolute;
            top: 0;
            bottom: 0;
            left: 0;
            right: 0;
            pointer-events: none;
          "></div>
        </div>
        <div id="chase-flaps-label" style="color: #fff; font-size: 16px; font-weight: 700; margin-top: 8px; font-variant-numeric: tabular-nums; text-shadow: 0 2px 8px rgba(0,0,0,0.5);">FLAPS UP</div>
      </div>
    `;
    return div;
  }

  private resize(): void {
    this.updateCanvasResolution(this.engineLeftCanvas);
    this.updateCanvasResolution(this.engineRightCanvas);
    this.createFlapDetents();
  }

  private updateCanvasResolution(canvas: HTMLCanvasElement): void {
    const dpr = window.devicePixelRatio || 1;
    const displayWidth = canvas.clientWidth || 160;
    const displayHeight = canvas.clientHeight || 112;
    
    if (canvas.width !== displayWidth * dpr || canvas.height !== displayHeight * dpr) {
      canvas.width = displayWidth * dpr;
      canvas.height = displayHeight * dpr;
    }
  }

  private createFlapDetents(): void {
    const detentsContainer = this.container.querySelector('#chase-flaps-detents');
    if (!detentsContainer) return;
    
    const flapDetents = [0, 5, 15, 30];
    detentsContainer.innerHTML = '';
    
    flapDetents.forEach((angle, index) => {
      const maxDetent = flapDetents.length - 1;
      const percent = (index / maxDetent) * 100;
      const marker = document.createElement('div');
      marker.style.cssText = `
        position: absolute;
        top: -4px;
        bottom: -4px;
        width: 2px;
        background: rgba(255,255,255,0.4);
        left: ${percent}%;
        transform: translateX(-50%);
        pointer-events: none;
      `;
      if (angle === 0) {
        marker.style.background = 'rgba(255,255,255,0.2)';
        marker.style.width = '1px';
      }
      detentsContainer.appendChild(marker);
    });
  }

  /**
   * Draw semi-circular N1 gauge (MSFS style) with integrated digital readout
   * Green arc: 0-100%, Amber at 95%, Magenta at 100%+
   * Digital N1% displayed in center of gauge
   */
  private drawEngineGauge(canvas: HTMLCanvasElement, n1Pct: number, label: string): void {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    // Canvas resolution already set by updateCanvasResolution; use CSS size for drawing coords
    const w = canvas.clientWidth || 160;
    const h = canvas.clientHeight || 112;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h - 14; // Bottom-aligned semi-circle
    const radius = 56;
    const lineWidth = 12;

    // Background arc (dark grey) - ALWAYS visible, even at 0% N1
    ctx.beginPath();
    ctx.arc(cx, cy, radius, Math.PI, 2 * Math.PI);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';  // More visible
    ctx.lineWidth = lineWidth;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Subtle tick marks at 25%, 50%, 75%, 100%
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.5;
    [0.25, 0.5, 0.75, 1.0].forEach(frac => {
      const angle = Math.PI + Math.PI * frac;
      const innerR = radius - lineWidth / 2 - 8;
      const outerR = radius - lineWidth / 2 + 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
      ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
      ctx.stroke();
    });

    // N1 arc (color based on N1%) - only draw if > 0
    if (n1Pct > 0) {
      const startAngle = Math.PI;
      const endAngle = Math.PI + (Math.PI * Math.min(n1Pct / 100, 1.15));
      
      // Gradient for the arc
      const gradient = ctx.createLinearGradient(
        cx - radius, cy - radius,
        cx + radius, cy - radius
      );
      
      let strokeColor: string | CanvasGradient = '#24e058'; // Green
      if (n1Pct >= 100) {
        gradient.addColorStop(0, '#ff42f5');
        gradient.addColorStop(1, '#ff6bf7');
        strokeColor = gradient;
      } else if (n1Pct >= 95) {
        gradient.addColorStop(0, '#ffaa00');
        gradient.addColorStop(1, '#ffcc44');
        strokeColor = gradient;
      } else {
        gradient.addColorStop(0, '#24e058');
        gradient.addColorStop(1, '#4af078');
        strokeColor = gradient;
      }
      
      ctx.beginPath();
      ctx.arc(cx, cy, radius, startAngle, endAngle);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Glow effect for high N1
      if (n1Pct >= 90) {
        ctx.shadowColor = n1Pct >= 100 ? '#ff42f5' : (n1Pct >= 95 ? '#ffaa00' : '#24e058');
        ctx.shadowBlur = 15;
        ctx.stroke();
        ctx.shadowBlur = 0;
      }
    }

    // 100% reference mark (small tick)
    const refAngle = Math.PI + Math.PI; // 100% = full semi-circle
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(refAngle) * (radius - lineWidth/2), cy + Math.sin(refAngle) * (radius - lineWidth/2));
    ctx.lineTo(cx + Math.cos(refAngle) * (radius + lineWidth/2 + 6), cy + Math.sin(refAngle) * (radius + lineWidth/2 + 6));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Center dot
    ctx.beginPath();
    ctx.arc(cx, cy, 5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.fill();

    // ---- Integrated Digital N1% Readout (inside gauge) ----
    // Background box for digital readout
    const readoutWidth = 70;
    const readoutHeight = 28;
    const readoutX = cx - readoutWidth / 2;
    const readoutY = cy - radius + 8; // Just above center
    
    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.fillRect(readoutX, readoutY, readoutWidth, readoutHeight);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.strokeRect(readoutX, readoutY, readoutWidth, readoutHeight);

    // N1% value - show actual value even at 0%
    let textColor = '#24e058';
    if (n1Pct >= 100) textColor = '#ff42f5';
    else if (n1Pct >= 95) textColor = '#ffaa00';
    
    ctx.fillStyle = textColor;
    ctx.font = 'bold 20px "Segoe UI", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(n1Pct)}%`, cx, readoutY + readoutHeight / 2);

    // Engine label below gauge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.font = '500 10px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(label, cx, cy + 8);
  }

  public update(state: ChaseHudState): void {
    const throttlePct = Math.round(state.engine.throttlePctLeft);
    this.throttleSlider.disabled = !state.enginesRunning;
    this.throttlePanel.style.opacity = state.enginesRunning ? '1' : '0.55';
    if (!this.throttleDragging) {
      this.throttleSlider.value = String(throttlePct);
    }
    this.throttleValue.textContent = `${throttlePct}%`;

    // Heading tape
    if (this.headingValue) {
      this.headingValue.textContent = Math.round(state.headingDeg).toString().padStart(3, '0');
    }

    // Track marker on heading tape
    if (this.trackMarker && this.trackValue) {
      const trackDiff = ((state.trackDeg - state.headingDeg + 180) % 360) - 180;
      const percent = 50 + (trackDiff / 30) * 50; // ±30° = full scale
      this.trackMarker.style.left = `${Math.max(0, Math.min(100, percent))}%`;
      this.trackValue.textContent = `TRK ${Math.round(state.trackDeg).toString().padStart(3, '0')}`;
    }

    // Engine N1 gauges (with integrated digital readout)
    this.drawEngineGauge(this.engineLeftCanvas, state.engine.n1PctLeft, 'ENG 1');
    this.drawEngineGauge(this.engineRightCanvas, state.engine.n1PctRight, 'ENG 2');

    // IAS
    if (this.iasDisplay) {
      this.iasDisplay.textContent = Math.max(0, Math.round(state.iasKnots)).toString();
    }

    // Mach
    if (this.machDisplay && state.mach >= 0.4) {
      this.machDisplay.textContent = `M${state.mach.toFixed(3).slice(1)}`;
    } else if (this.machDisplay) {
      this.machDisplay.textContent = '';
    }

    // Flaps
    const flapDetents = [0, 5, 15, 30];
    const maxDetent = flapDetents.length - 1;
    const currentDetent = Math.min(state.engine.flapDetent, maxDetent);
    const percent = (currentDetent / maxDetent) * 100;

    if (this.flapsFill) {
      this.flapsFill.style.width = `${percent}%`;
    }
    if (this.flapsMarker) {
      this.flapsMarker.style.left = `${percent}%`;
    }
    if (this.flapsLabel) {
      const flapAngle = flapDetents[currentDetent];
      if (flapAngle === 0) {
        this.flapsLabel.textContent = 'FLAPS UP';
      } else {
        this.flapsLabel.textContent = `FLAPS ${flapAngle}°`;
      }
    }

    // Audio status indicator
    if (this.audioStatusEl && state.audioStatus) {
      const status = state.audioStatus;
      const statusMap: Record<string, { text: string; color: string }> = {
        initialized: { text: 'AUDIO: INIT', color: '#aaa' },
        suspended: { text: 'AUDIO: SUSPENDED', color: '#ffaa00' },
        running: { text: 'AUDIO: RUNNING', color: '#24e058' },
        blocked: { text: 'AUDIO: BLOCKED', color: '#ff42f5' },
        error: { text: 'AUDIO: ERROR', color: '#ff4242' },
      };
      const s = statusMap[status] || { text: 'AUDIO: UNKNOWN', color: '#aaa' };
      this.audioStatusEl.textContent = s.text;
      this.audioStatusEl.style.color = s.color;
      this.audioStatusEl.style.borderColor = s.color;
    }
  }

  public setVisible(visible: boolean): void {
    this.container.style.display = visible ? 'block' : 'none';
  }

  public destroy(): void {
    this.container.remove();
    window.removeEventListener('resize', () => this.resize());
  }
}