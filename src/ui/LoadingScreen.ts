/**
 * Loading Screen - Progress overlay with stages
 */

import './styles.css';

export interface LoadingScreenCallbacks {
  onCancel?: () => void;
  onComplete?: () => void;
}

export interface LoadingStage {
  id: string;
  message: string;
  progress: number; // 0-100
}

const AVIATION_TIPS = [
  "The Boeing 787 uses 50% composite materials by weight.",
  "GEnx engines on the 787 produce up to 76,000 lbf thrust each.",
  "The 787's raked wingtips improve fuel efficiency by 3-4%.",
  "Cabin altitude is maintained at 6,000 ft for passenger comfort.",
  "The 787 has no bleed air system - all pneumatic systems are electric.",
  "Raked wingtips reduce vortex drag and increase effective aspect ratio.",
  "The 787's nose gear has twin wheels; main gear has 4 wheels each.",
  "FADEC automatically manages engine parameters throughout the flight.",
  "The 787 can fly 330 minutes (5.5 hours) on a single engine (ETOPS).",
  "Cabin humidity is 10-15% vs 3-5% on conventional aircraft.",
  "The 787's electrical system generates 1.45 MW of power.",
  "Wing flex can reach 26 feet (8m) at wingtip during flight.",
  "The 787 uses lithium-ion main batteries for weight savings.",
  "Head-up displays (HUD) are standard on all 787 flight decks.",
  "The 787-9 stretches the -8 by 20 feet (6m) for more capacity.",
];

export class LoadingScreen {
  private container: HTMLElement;
  private callbacks: LoadingScreenCallbacks;
  private stages: LoadingStage[] = [
    { id: 'terrain', message: 'Loading world terrain...', progress: 10 },
    { id: 'airports', message: 'Loading airport data...', progress: 25 },
    { id: 'aircraft', message: 'Loading aircraft model...', progress: 50 },
    { id: 'physics', message: 'Initializing physics engine...', progress: 70 },
    { id: 'terrain-sync', message: 'Syncing position with terrain...', progress: 85 },
    { id: 'ready', message: 'Ready for takeoff', progress: 100 },
  ];
  private currentStageIndex = 0;
  private tipIndex = 0;
  private tipInterval: ReturnType<typeof setInterval> | null = null;
  private mounted = false;

  constructor(callbacks: LoadingScreenCallbacks = {}) {
    this.callbacks = callbacks;
    this.container = this.createContainer();
  }

  private createContainer(): HTMLElement {
    const div = document.createElement('div');
    div.className = 'menu-root menu-fade-in';
    div.innerHTML = `
      <!-- Background -->
      <div class="menu-bg-layer">
        <div class="menu-grid"></div>
        <div class="menu-glow-orbs"></div>
      </div>

      <div class="menu-flex-center" style="flex: 1; position: relative; z-index: 1;">
        <div class="menu-panel menu-max-w-md menu-w-full menu-slide-up" style="max-width: 480px; padding: 3rem 2.5rem; text-align: center;">
          <!-- Animated Icon -->
          <div style="margin-bottom: 2rem;">
            <div id="loading-icon" style="
              width: 80px;
              height: 80px;
              margin: 0 auto 1.5rem;
              border: 3px solid var(--menu-border);
              border-top-color: var(--menu-accent);
              border-radius: 50%;
              animation: spin 1.2s linear infinite;
            "></div>
          </div>

          <!-- Title -->
          <h1 class="menu-title" style="font-size: 1.5rem; margin-bottom: 0.5rem;">Preparing Flight</h1>
          <p id="stage-message" class="menu-body" style="color: var(--menu-text-dim); margin-bottom: 2rem;">Initializing...</p>

          <!-- Progress Bar -->
          <div style="margin-bottom: 1.5rem;">
            <div class="menu-progress" style="height: 6px;">
              <div id="progress-bar" class="menu-progress__bar" style="width: 0%;"></div>
            </div>
            <div style="display: flex; justify-content: space-between; margin-top: 0.5rem; font-size: 0.7rem; color: var(--menu-text-muted);">
              <span id="progress-text">0%</span>
              <span id="stage-name">TERRAIN</span>
            </div>
          </div>

          <!-- Stage Indicators -->
          <div id="stage-indicators" style="display: flex; justify-content: center; gap: 0.5rem; margin-bottom: 2rem; flex-wrap: wrap;">
            ${this.stages.map((stage, _i) => `
              <div class="menu-stage-indicator" data-stage="${stage.id}" style="
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 0.375rem;
                padding: 0.5rem 0.75rem;
                border-radius: var(--menu-radius);
                background: var(--menu-bg);
                border: 1px solid var(--menu-border);
                transition: all var(--menu-transition);
                min-width: 80px;
              ">
                <div style="
                  width: 12px;
                  height: 12px;
                  border-radius: 50%;
                  background: var(--menu-border);
                  border: 2px solid var(--menu-border);
                  transition: all var(--menu-transition);
                "></div>
                <span class="menu-caption" style="text-transform: uppercase; letter-spacing: 0.05em; font-size: 0.55rem;">
                  ${stage.id.toUpperCase().replace('-', ' ')}
                </span>
              </div>
            `).join('')}
          </div>

          <!-- Cancel Button -->
          <button id="btn-cancel" class="menu-btn menu-btn--ghost" style="min-width: 160px;">
            Cancel
          </button>

          <!-- Aviation Tip -->
          <div id="tip-container" class="menu-tip" style="border-top: 1px solid var(--menu-border); margin-top: 1.5rem; padding-top: 1.5rem;">
            <span class="menu-caption" style="color: var(--menu-accent);">TIP</span>
            <p id="tip-text" style="margin-top: 0.5rem; font-size: 0.7rem;">${AVIATION_TIPS[0]}</p>
          </div>
        </div>
      </div>

      <style>
        @keyframes spin {
          to { transform: rotate(360deg); }
        }
        .menu-stage-indicator.active {
          border-color: var(--menu-accent) !important;
          background: rgba(0, 212, 255, 0.1) !important;
        }
        .menu-stage-indicator.active div {
          background: var(--menu-accent) !important;
          border-color: var(--menu-accent) !important;
          box-shadow: 0 0 12px var(--menu-accent-glow);
        }
        .menu-stage-indicator.complete div {
          background: var(--menu-success) !important;
          border-color: var(--menu-success) !important;
        }
      </style>
    `;

    return div;
  }

  mount(parent: HTMLElement = document.body): void {
    if (this.mounted) return;
    parent.appendChild(this.container);
    this.mounted = true;
    this.startTipRotation();
    this.container.querySelector('#btn-cancel')!.addEventListener('click', () => this.callbacks.onCancel?.());
  }

  private startTipRotation(): void {
    this.tipInterval = setInterval(() => {
      this.tipIndex = (this.tipIndex + 1) % AVIATION_TIPS.length;
      const tipEl = this.container.querySelector('#tip-text') as HTMLElement | null;
      if (tipEl) {
        tipEl.style.opacity = '0';
        setTimeout(() => {
          tipEl.textContent = AVIATION_TIPS[this.tipIndex];
          tipEl.style.opacity = '1';
        }, 200);
      }
    }, 4000);
  }

  updateStage(stageId: string, progress?: number): void {
    const stage = this.stages.find(s => s.id === stageId);
    if (!stage) return;

    this.currentStageIndex = this.stages.findIndex(s => s.id === stageId);

    // Update message
    const msgEl = this.container.querySelector('#stage-message');
    if (msgEl) msgEl.textContent = stage.message;

    // Update progress bar
    const p = progress ?? stage.progress;
    const barEl = this.container.querySelector('#progress-bar');
    if (barEl) (barEl as HTMLElement).style.width = `${p}%`;

    const progressText = this.container.querySelector('#progress-text');
    if (progressText) progressText.textContent = `${Math.round(p)}%`;

    const stageName = this.container.querySelector('#stage-name');
    if (stageName) stageName.textContent = stageId.toUpperCase().replace('-', ' ');

    // Update stage indicators
    this.container.querySelectorAll('.menu-stage-indicator').forEach((el, i) => {
      el.classList.remove('active', 'complete');
      const dot = el.querySelector('div') as HTMLElement | null;
      if (i < this.currentStageIndex) {
        el.classList.add('complete');
        if (dot) dot.style.background = 'var(--menu-success)';
      } else if (i === this.currentStageIndex) {
        el.classList.add('active');
      }
    });

    // Complete callback
    if (stageId === 'ready' && progress !== undefined && progress >= 100) {
      this.callbacks.onComplete?.();
    }
  }

  setProgress(progress: number): void {
    const barEl = this.container.querySelector('#progress-bar');
    if (barEl) (barEl as HTMLElement).style.width = `${Math.min(100, Math.max(0, progress))}%`;

    const progressText = this.container.querySelector('#progress-text');
    if (progressText) progressText.textContent = `${Math.round(progress)}%`;
  }

  showError(message: string): void {
    const messageEl = this.container.querySelector('#stage-message');
    if (messageEl) {
      messageEl.textContent = `Initialization failed: ${message}`;
      (messageEl as HTMLElement).style.color = '#ff6b6b';
    }
    const icon = this.container.querySelector('#loading-icon') as HTMLElement | null;
    if (icon) icon.style.animation = 'none';
  }

  unmount(): void {
    if (!this.mounted) return;
    if (this.tipInterval) clearInterval(this.tipInterval);
    this.container.remove();
    this.mounted = false;
  }

  isMounted(): boolean {
    return this.mounted;
  }
}