/**
 * Start Screen - Initial landing page
 */

import './styles.css';
import { menuMusicManager } from '../audio/index.js';

export interface StartScreenCallbacks {
  onStart: () => void;
  onSettings?: () => void;
  onCredits?: () => void;
}

export class StartScreen {
  private container: HTMLElement;
  private callbacks: StartScreenCallbacks;
  private mounted = false;
  private aircraftCycleInterval: number | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;

  // Famous aircraft models to cycle through
  private readonly aircraftModels = [
    'A320neo',
    'B737 MAX',
    'A350-900',
    'B787-9',
    'A330neo',
    'B777X',
    'A321XLR',
    'B747-8',
  ];

  constructor(callbacks: StartScreenCallbacks) {
    this.callbacks = callbacks;
    this.container = this.createContainer();
  }

  private createContainer(): HTMLElement {
    const div = document.createElement('div');
    div.className = 'menu-root menu-fade-in';
    div.innerHTML = `
      <!-- Background Layers -->
      <div class="menu-bg-layer">
        <!-- Background Photo -->
        <div class="menu-bg-photo" aria-hidden="true"></div>
        <!-- Dark overlay for text readability -->
        <div class="menu-bg-overlay"></div>
        <!-- Existing animated elements -->
        <div class="menu-grid"></div>
        <div class="menu-glow-orbs"></div>
      </div>

      <!-- Foreground Content -->
      <div class="menu-flex-center" style="flex: 1; position: relative; z-index: 1; padding: 2rem;">
        <div class="menu-max-w-lg" style="width: 100%; text-align: center;">
          <!-- Logo/Title Section -->
          <div class="menu-slide-up" style="margin-bottom: 3rem;">
            <h1 class="menu-title" style="font-size: clamp(2.5rem, 7vw, 4rem); margin-bottom: 0.5rem; background: linear-gradient(135deg, var(--menu-text) 0%, var(--menu-accent) 100%); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text;">
              Global Flight Simulator
            </h1>
            <!-- Dynamic Aircraft Name (cycles through famous models) -->
            <div class="menu-aircraft-cycle" style="margin-bottom: 1.5rem; min-height: 2.5rem;">
              <span id="aircraft-name" class="menu-aircraft-name" style="
                font-size: clamp(1.1rem, 2.5vw, 1.5rem);
                font-weight: 500;
                letter-spacing: 0.08em;
                text-transform: uppercase;
                color: var(--menu-accent);
                font-family: 'Space Grotesk', 'Segoe UI', sans-serif;
                display: inline-block;
                opacity: 1;
                transform: translateY(0);
                transition: opacity 0.3s ease, transform 0.3s ease;
              ">${this.aircraftModels[0]}</span>
            </div>
            <p class="menu-body" style="color: var(--menu-text-dim); max-width: 400px; margin: 0 auto;">High-fidelity 6-DoF physics, worldwide terrain, and realistic systems simulation.</p>
          </div>

          <!-- Buttons -->
          <div class="menu-slide-up" style="display: flex; flex-direction: column; gap: 1rem; align-items: center; margin-bottom: 3rem; animation-delay: 0.6s;">
            <button id="btn-start" class="menu-btn menu-btn--primary" style="min-width: 280px;">
              <svg class="menu-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                <polygon points="5 3 19 12 5 21 5 3"></polygon>
              </svg>
              Start Flight
            </button>
            <button id="btn-settings" class="menu-btn menu-btn--ghost" style="min-width: 280px;">
              <svg class="menu-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="3"></circle>
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
              </svg>
              Settings
            </button>
            <button id="btn-credits" class="menu-btn menu-btn--ghost" style="min-width: 280px;">
              <svg class="menu-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"></path>
                <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"></path>
              </svg>
              Credits
            </button>
          </div>

          <!-- Version/Info -->
          <div class="menu-slide-up" style="opacity: 0.5; animation-delay: 0.8s;">
            <p class="menu-caption">v0.1.0 &bull; Built with CesiumJS & TypeScript</p>
          </div>
        </div>
      </div>

      <!-- Keyboard Hint -->
      <div style="position: absolute; bottom: 1.5rem; left: 50%; transform: translateX(-50%); display: flex; gap: 1.5rem; opacity: 0.4;">
        <kbd style="font-family: inherit; font-size: 0.7rem; padding: 0.25rem 0.5rem; background: var(--menu-surface); border: 1px solid var(--menu-border); border-radius: 4px;">Enter</kbd>
        <span class="menu-caption">Start</span>
      </div>
    `;

    // Bind events
    const startBtn = div.querySelector('#btn-start')!;
    const settingsBtn = div.querySelector('#btn-settings')!;
    const creditsBtn = div.querySelector('#btn-credits')!;

    startBtn.addEventListener('click', () => {
      console.log('[StartScreen] Start button clicked');
      this.triggerMusic();
      this.callbacks.onStart();
    });
    settingsBtn.addEventListener('click', () => {
      console.log('[StartScreen] Settings button clicked');
      this.triggerMusic();
      this.callbacks.onSettings?.();
    });
    creditsBtn.addEventListener('click', () => {
      console.log('[StartScreen] Credits button clicked');
      this.triggerMusic();
      this.callbacks.onCredits?.();
    });

    // Keyboard support for all buttons when focused
    this.keyHandler = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      const startBtnEl = this.container.querySelector('#btn-start');
      const settingsBtnEl = this.container.querySelector('#btn-settings');
      const creditsBtnEl = this.container.querySelector('#btn-credits');
      
      if (e.key === 'Enter' || e.key === ' ') {
        if (activeEl === startBtnEl) {
          e.preventDefault();
          this.triggerMusic();
          this.callbacks.onStart();
        } else if (activeEl === settingsBtnEl) {
          e.preventDefault();
          this.triggerMusic();
          this.callbacks.onSettings?.();
        } else if (activeEl === creditsBtnEl) {
          e.preventDefault();
          this.triggerMusic();
          this.callbacks.onCredits?.();
        }
      }
    };

    return div;
  }

  private async triggerMusic(): Promise<void> {
    // Only trigger music if not already playing
    const state = menuMusicManager.getState();
    if (!state.playing) {
      menuMusicManager.is_clicked = true;
      menuMusicManager.setSource('/audio/music/menu-theme.mp3');
      menuMusicManager.setVolume(0.25);
      await menuMusicManager.play();
    }
  }

  mount(parent: HTMLElement = document.body): void {
    if (this.mounted) return;
    parent.appendChild(this.container);
    this.mounted = true;
    // Trigger entrance animations
    requestAnimationFrame(() => {
      this.container.classList.add('menu-fade-in');
    });
    // Start aircraft name cycling
    this.startAircraftCycle();
    // Music will start on first user interaction (click/key press)
    // Add keyboard handler only when start screen is active
    if (this.keyHandler) {
      document.addEventListener('keydown', this.keyHandler);
    }
  }

  private startAircraftCycle(): void {
    const aircraftNameEl = this.container.querySelector('#aircraft-name') as HTMLElement;
    if (!aircraftNameEl) return;

    let index = 0;
    const cycle = () => {
      if (!this.mounted) return;
      
      index = (index + 1) % this.aircraftModels.length;
      const nextModel = this.aircraftModels[index];
      
      // Fade out
      aircraftNameEl.style.opacity = '0';
      aircraftNameEl.style.transform = 'translateY(-10px)';
      
      setTimeout(() => {
        if (!this.mounted) return;
        aircraftNameEl.textContent = nextModel;
        // Fade in
        aircraftNameEl.style.opacity = '1';
        aircraftNameEl.style.transform = 'translateY(0)';
      }, 300);
    };

    // Initial delay before first cycle
    this.aircraftCycleInterval = window.setInterval(cycle, 3500);
    // Run first cycle after initial delay
    setTimeout(cycle, 3500);
  }

  private stopAircraftCycle(): void {
    if (this.aircraftCycleInterval) {
      clearInterval(this.aircraftCycleInterval);
      this.aircraftCycleInterval = null;
    }
  }

  unmount(): void {
    if (!this.mounted) return;
    this.stopAircraftCycle();
    if (this.keyHandler) {
      document.removeEventListener('keydown', this.keyHandler);
    }
    this.container.remove();
    this.mounted = false;
  }

  isMounted(): boolean {
    return this.mounted;
  }
}
