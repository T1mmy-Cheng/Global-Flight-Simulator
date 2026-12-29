/**
 * Settings Screen - Configuration page for user preferences
 * Allows changing key bindings, Cesium token, fullscreen mode, audio settings, etc.
 */

import './styles.css';
import { menuMusicManager } from '../audio/index.js';

export interface SettingsData {
  keyBindings: Record<string, string>;
  cesiumToken: string;
  fullscreen: boolean;
  masterVolume: number;
  musicEnabled: boolean;
  worldTerrain: boolean;
  osmBuildings: boolean;
  ionImagery: boolean;
  worldSource: 'cesium' | 'google';
}

export interface SettingsScreenCallbacks {
  onBack: () => void;
  onSave: (settings: SettingsData) => void;
}

const STORAGE_KEY = 'flightsim-settings';

const DEFAULT_SETTINGS: SettingsData = {
  keyBindings: {
    'pitchUp': 'KeyW',
    'pitchDown': 'KeyS',
    'rollLeft': 'KeyA',
    'rollRight': 'KeyD',
    'yawLeft': 'KeyQ',
    'yawRight': 'KeyE',
    'throttleUp': 'KeyW',
    'throttleDown': 'KeyS',
    'flapsUp': 'KeyF',
    'flapsDown': 'ShiftKey',
    'gearToggle': 'KeyG',
    'brake': 'KeyB',
    'pause': 'KeyP',
    'reset': 'KeyR',
    'cameraCycle': 'KeyC',
    'cameraChase': 'KeyV',
    'cameraCockpit': 'KeyX',
    'cameraFree': 'KeyZ',
  },
  cesiumToken: '',
  fullscreen: false,
  masterVolume: 0.5,
  musicEnabled: true,
  worldTerrain: true,
  osmBuildings: true,
  ionImagery: true,
  worldSource: 'cesium',
};

function loadSettings(): SettingsData {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      return { ...DEFAULT_SETTINGS, ...JSON.parse(stored) };
    }
  } catch (e) {
    console.warn('Failed to load settings:', e);
  }
  return { ...DEFAULT_SETTINGS };
}

function saveSettingsToStorage(settings: SettingsData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (e) {
    console.warn('Failed to save settings:', e);
  }
}

const keyNames: Record<string, string> = {
  'KeyW': 'W', 'KeyA': 'A', 'KeyS': 'S', 'KeyD': 'D',
  'KeyQ': 'Q', 'KeyE': 'E', 'KeyR': 'R', 'KeyF': 'F',
  'KeyG': 'G', 'KeyB': 'B', 'KeyP': 'P', 'KeyX': 'X',
  'KeyZ': 'Z', 'KeyC': 'C', 'KeyV': 'V',
  'ShiftLeft': 'LShift', 'ShiftRight': 'RShift',
  'ControlLeft': 'LCtrl', 'ControlRight': 'RCtrl',
  'AltLeft': 'LAlt', 'AltRight': 'RAlt',
  'Space': 'Space', 'Enter': 'Enter', 'Escape': 'Esc',
  'Tab': 'Tab', 'Backspace': 'Backspace', 'Delete': 'Del',
  'ArrowUp': 'Up', 'ArrowDown': 'Down', 'ArrowLeft': 'Left', 'ArrowRight': 'Right',
  'Digit0': '0', 'Digit1': '1', 'Digit2': '2', 'Digit3': '3',
  'Digit4': '4', 'Digit5': '5', 'Digit6': '6', 'Digit7': '7',
  'Digit8': '8', 'Digit9': '9',
  'F1': 'F1', 'F2': 'F2', 'F3': 'F3', 'F4': 'F4',
  'F5': 'F5', 'F6': 'F6', 'F7': 'F7', 'F8': 'F8',
  'F9': 'F9', 'F10': 'F10', 'F11': 'F11', 'F12': 'F12',
};

function getKeyDisplayName(key: string): string {
  return keyNames[key] || key;
}

function formatActionName(action: string): string {
  return action
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, c => c.toUpperCase())
    .replace(/([A-Z])([A-Z])/g, '$1 $2');
}

function getActionDescription(action: string): string {
  const descriptions: Record<string, string> = {
    pitchUp: 'Pitch nose up',
    pitchDown: 'Pitch nose down',
    rollLeft: 'Roll left',
    rollRight: 'Roll right',
    yawLeft: 'Yaw left',
    yawRight: 'Yaw right',
    throttleUp: 'Increase throttle',
    throttleDown: 'Decrease throttle',
    flapsUp: 'Retract flaps',
    flapsDown: 'Extend flaps',
    gearToggle: 'Toggle landing gear',
    brake: 'Apply brakes',
    pause: 'Pause simulation',
    reset: 'Reset simulation',
    cameraCycle: 'Cycle camera mode',
    cameraChase: 'Chase camera',
    cameraCockpit: 'Cockpit camera',
    cameraFree: 'Free camera',
  };
  return descriptions[action] || '';
}

export class SettingsScreen {
  private container: HTMLElement;
  private callbacks: SettingsScreenCallbacks;
  private settings: SettingsData;
  private mounted = false;
  private currentCategory = 'controls';
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;

  constructor(callbacks: SettingsScreenCallbacks) {
    this.callbacks = callbacks;
    this.settings = loadSettings();
    this.container = this.createContainer();
  }

  private createContainer(): HTMLElement {
    const div = document.createElement('div');
    div.className = 'menu-root menu-fade-in';
    div.innerHTML = this.getHTML();
    return div;
  }

  private getHTML(): string {
    return `
      <!-- Background Layers -->
      <div class="menu-bg-layer">
        <div class="menu-grid"></div>
        <div class="menu-glow-orbs"></div>
      </div>

      <!-- Header -->
      <header style="position: relative; z-index: 10; padding: 1rem 1.5rem; border-bottom: 1px solid var(--menu-border); background: rgba(17, 24, 39, 0.9); backdrop-filter: blur(8px);">
        <div style="display: flex; align-items: center; justify-content: space-between; max-width: 1800px; margin: 0 auto;">
          <div style="display: flex; align-items: center; gap: 1rem;">
            <button id="btn-back" class="menu-btn menu-btn--ghost menu-btn--sm" aria-label="Back">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="15 18 9 12 15 6"></polyline>
              </svg>
              Back
            </button>
            <div>
              <h1 class="menu-title" style="font-size: 1.25rem;">Settings</h1>
              <p class="menu-caption">Configure your flight simulator preferences</p>
            </div>
          </div>
        </div>
      </header>

      <!-- Main Content -->
      <main style="flex: 1; display: flex; position: relative; z-index: 1; overflow: hidden; padding: 1.5rem;">
        <div style="display: flex; gap: 1.5rem; width: 100%; max-width: 1800px; margin: 0 auto; height: 100%;">
          <!-- Settings Categories Sidebar -->
          <aside id="settings-sidebar" style="
            width: 260px;
            flex-shrink: 0;
            background: rgba(17, 24, 39, 0.98);
            border-right: 1px solid var(--menu-border);
            display: flex;
            flex-direction: column;
            overflow: hidden;
          ">
            <div style="padding: 1.5rem; border-bottom: 1px solid var(--menu-border);">
              <h2 class="menu-title" style="font-size: 1rem;">Categories</h2>
            </div>
            <nav id="settings-nav" style="flex: 1; overflow-y: auto; padding: 0.5rem;"></nav>
          </aside>

          <!-- Settings Content Panels -->
          <div id="settings-content" style="
            flex: 1;
            min-width: 0;
            overflow-y: auto;
            padding: 1rem;
          "></div>
        </div>
      </main>
    `;
  }

  mount(parent: HTMLElement = document.body): void {
    if (this.mounted) return;
    parent.appendChild(this.container);
    this.mounted = true;

    this.renderNavigation();
    this.renderContent(this.currentCategory);
    this.bindEvents();

    // Trigger entrance animations
    requestAnimationFrame(() => {
      this.container.classList.add('menu-fade-in');
    });
  }

  private renderNavigation(): void {
    const nav = this.container.querySelector('#settings-nav')!;
    const categories = [
      { id: 'controls', label: 'Controls', icon: '⌨' },
      { id: 'graphics', label: 'Graphics', icon: '🖥' },
      { id: 'audio', label: 'Audio', icon: '🔊' },
      { id: 'cesium', label: 'Cesium', icon: '🌐' },
      { id: 'advanced', label: 'Advanced', icon: '⚙' },
    ];

    nav.innerHTML = categories.map((cat, i) => `
      <button 
        class="menu-settings-nav-item ${i === 0 ? 'active' : ''}" 
        data-category="${cat.id}"
        style="
          display: flex;
          align-items: center;
          gap: 0.75rem;
          width: 100%;
          padding: 0.625rem 0.875rem;
          border: none;
          background: transparent;
          color: var(--menu-text);
          font-family: inherit;
          font-size: 0.8125rem;
          font-weight: 500;
          text-align: left;
          cursor: pointer;
          border-radius: var(--menu-radius);
          transition: all var(--menu-transition);
          border-left: 3px solid transparent;
          white-space: nowrap;
        "
      >
        <span style="font-size: 1.125rem; flex-shrink: 0;">${cat.icon}</span>
        <span style="overflow: hidden; text-overflow: ellipsis;">${cat.label}</span>
      </button>
    `).join('');

    // Add active state styles dynamically
    const styleEl = document.createElement('style');
    styleEl.textContent = `
      .menu-settings-nav-item.active {
        background: var(--menu-surface-hover) !important;
        border-left-color: var(--menu-accent) !important;
        color: var(--menu-accent) !important;
      }
      .menu-settings-nav-item:hover:not(.active) {
        background: var(--menu-surface-hover);
      }
    `;
    nav.appendChild(styleEl);

    // Bind nav click events - just toggle the active class
    nav.querySelectorAll('.menu-settings-nav-item').forEach(btn => {
      btn.addEventListener('click', () => {
        nav.querySelectorAll('.menu-settings-nav-item').forEach(b => {
          b.classList.remove('active');
        });
        btn.classList.add('active');
        this.renderContent((btn as HTMLElement).dataset.category!);
      });
    });
  }

  private renderContent(category: string): void {
    const contentEl = this.container.querySelector('#settings-content')!;
    this.currentCategory = category;

    switch (category) {
      case 'controls':
        contentEl.innerHTML = this.renderControlsPanel();
        break;
      case 'graphics':
        contentEl.innerHTML = this.renderGraphicsPanel();
        break;
      case 'audio':
        contentEl.innerHTML = this.renderAudioPanel();
        break;
      case 'cesium':
        contentEl.innerHTML = this.renderCesiumPanel();
        break;
      case 'advanced':
        contentEl.innerHTML = this.renderAdvancedPanel();
        break;
    }

    this.bindContentEvents(category);
  }

  private renderControlsPanel(): string {
    const categories = {
      'Flight Controls': ['pitchUp', 'pitchDown', 'rollLeft', 'rollRight', 'yawLeft', 'yawRight'],
      'Engine': ['throttleUp', 'throttleDown'],
      'Systems': ['flapsUp', 'flapsDown', 'gearToggle', 'brake'],
      'Camera': ['pause', 'reset', 'cameraCycle', 'cameraChase', 'cameraCockpit', 'cameraFree'],
    };

    return `
      <div style="display: flex; flex-direction: column; gap: 1.5rem;">
        ${Object.entries(categories).map(([catName, keys]) => `
          <section>
            <h3 class="menu-subtitle" style="margin-bottom: 1rem;">${catName}</h3>
            <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 0.75rem;">
              ${keys.map(key => this.renderKeyBindingRow(key)).join('')}
            </div>
          </section>
        `).join('')}
      </div>
    `;
  }

  private renderKeyBindingRow(action: string): string {
    return `
      <div class="menu-key-binding" data-action="${action}" style="
        display: flex;
        align-items: center;
        gap: 1rem;
        padding: 0.75rem 1rem;
        background: var(--menu-surface);
        border: 1px solid var(--menu-border);
        border-radius: var(--menu-radius);
        transition: all var(--menu-transition);
      ">
        <div style="flex: 1; min-width: 0;">
          <div style="font-weight: 500; color: var(--menu-text); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${formatActionName(action)}</div>
          <div class="menu-caption" style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${getActionDescription(action)}</div>
        </div>
        <input 
          type="text" 
          class="menu-input menu-key-input" 
          value="${getKeyDisplayName(this.settings.keyBindings[action])}"
          data-action="${action}"
          readonly
          style="min-width: 100px; max-width: 140px; text-align: center; flex-shrink: 0;"
        >
      </div>
    `;
  }

  private renderGraphicsPanel(): string {
    return `
      <div style="display: flex; flex-direction: column; gap: 1.5rem;">
        <div class="menu-panel">
          <h3 class="menu-title" style="margin-bottom: 1.5rem;">Display Settings</h3>
          
          <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 1.5rem;">
            <label class="menu-checkbox" style="display: flex; align-items: center; gap: 0.75rem; cursor: pointer; padding: 1rem; background: var(--menu-surface); border: 1px solid var(--menu-border); border-radius: var(--menu-radius); transition: all var(--menu-transition); min-width: 0;">
              <input type="checkbox" id="fullscreen" ${this.settings.fullscreen ? 'checked' : ''} style="width: 1.25rem; height: 1.25rem; accent-color: var(--menu-accent); flex-shrink: 0;">
              <span style="font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Fullscreen Mode</span>
            </label>
            
            <label class="menu-checkbox" style="display: flex; align-items: center; gap: 0.75rem; cursor: pointer; padding: 1rem; background: var(--menu-surface); border: 1px solid var(--menu-border); border-radius: var(--menu-radius); transition: all var(--menu-transition); min-width: 0;">
              <input type="checkbox" id="vsync" checked style="width: 1.25rem; height: 1.25rem; accent-color: var(--menu-accent); flex-shrink: 0;">
              <span style="font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">V-Sync</span>
            </label>
            
            <label class="menu-checkbox" style="display: flex; align-items: center; gap: 0.75rem; cursor: pointer; padding: 1rem; background: var(--menu-surface); border: 1px solid var(--menu-border); border-radius: var(--menu-radius); transition: all var(--menu-transition); min-width: 0;">
              <input type="checkbox" id="antialias" checked style="width: 1.25rem; height: 1.25rem; accent-color: var(--menu-accent); flex-shrink: 0;">
              <span style="font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Anti-aliasing</span>
            </label>
          </div>
        </div>

        <div class="menu-panel" style="margin-top: 1rem;">
          <h3 class="menu-title" style="margin-bottom: 1.5rem;">Quality Presets</h3>
          <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
            <button class="menu-btn menu-btn--ghost" data-quality="low" style="flex: 1; min-width: 80px;">Low</button>
            <button class="menu-btn menu-btn--ghost" data-quality="medium" style="flex: 1; min-width: 80px;">Medium</button>
            <button class="menu-btn menu-btn--ghost" data-quality="high" style="flex: 1; min-width: 80px;">High</button>
            <button class="menu-btn menu-btn--primary" data-quality="ultra" style="flex: 1; min-width: 80px;">Ultra</button>
          </div>
        </div>
      </div>
    `;
  }

  private renderAudioPanel(): string {
    return `
      <div style="display: flex; flex-direction: column; gap: 1.5rem;">
        <div class="menu-panel">
          <h3 class="menu-title" style="margin-bottom: 1.5rem;">Audio Settings</h3>
          
          <div style="display: flex; flex-direction: column; gap: 1.5rem;">
            <div>
              <label style="display: flex; align-items: center; gap: 1rem; margin-bottom: 0.5rem;">
                <span style="min-width: 120px; font-weight: 500;">Master Volume</span>
                <input type="range" id="master-volume" min="0" max="1" step="0.05" value="${this.settings.masterVolume}" style="flex: 1; accent-color: var(--menu-accent);">
                <span id="volume-display" style="min-width: 40px; text-align: right; font-variant-numeric: tabular-nums;">${Math.round(this.settings.masterVolume * 100)}%</span>
              </label>
            </div>
            
            <label class="menu-checkbox" style="display: flex; align-items: center; gap: 0.75rem; cursor: pointer; padding: 1rem; background: var(--menu-surface); border: 1px solid var(--menu-border); border-radius: var(--menu-radius); transition: all var(--menu-transition); min-width: 0;">
              <input type="checkbox" id="music-enabled" ${this.settings.musicEnabled ? 'checked' : ''} style="width: 1.25rem; height: 1.25rem; accent-color: var(--menu-accent); flex-shrink: 0;">
              <span style="font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Menu Music</span>
            </label>
          </div>
        </div>
      </div>
    `;
  }

  private renderCesiumPanel(): string {
    const token = this.settings.cesiumToken;
    const maskedToken = token ? token.slice(0, 8) + '...' + token.slice(-4) : '';

    return `
      <div style="display: flex; flex-direction: column; gap: 1.5rem;">
        <div class="menu-panel">
          <h3 class="menu-title" style="margin-bottom: 1.5rem;">Cesium Ion Token</h3>
          
          <p class="menu-body" style="margin-bottom: 1.5rem; color: var(--menu-text-dim);">
            A Cesium Ion token is required for World Terrain, OSM Buildings, and Ion imagery.
            Get a free token at <a href="https://cesium.com/ion/tokens" target="_blank" style="color: var(--menu-accent); text-decoration: underline;">cesium.com/ion/tokens</a>.
          </p>
          
          <div class="menu-input-wrapper" style="margin-bottom: 1rem;">
            <input 
              type="text" 
              id="cesium-token-input" 
              class="menu-input" 
              placeholder="Enter your Cesium Ion token (optional)"
              value="${this.settings.cesiumToken}"
              autocomplete="off"
              spellcheck="false"
              style="font-family: 'JetBrains Mono', monospace; font-size: 0.75rem;"
            >
            <svg class="menu-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"></circle>
              <path d="M21 21l-4.35-4.35"></path>
            </svg>
          </div>
          
          ${token ? `
            <div style="padding: 0.75rem; background: rgba(0, 212, 255, 0.1); border: 1px solid var(--menu-accent); border-radius: var(--menu-radius); font-size: 0.75rem; font-family: 'JetBrains Mono', monospace;">
              Current token: ${maskedToken}
            </div>
          ` : ''}
        </div>

        <div class="menu-panel">
          <h3 class="menu-title" style="margin-bottom: 1.5rem;">Terrain & Imagery</h3>
          <div style="margin-bottom: 1rem; padding: 1rem; background: rgba(0, 212, 255, 0.08); border: 1px solid var(--menu-border); border-radius: var(--menu-radius);">
            <label for="world-source" style="display:block; font-weight:600; margin-bottom:0.5rem;">3D World Source</label>
            <select id="world-source" class="menu-input" style="width:100%;">
              <option value="cesium" ${this.settings.worldSource === 'cesium' ? 'selected' : ''}>Cesium 3D World (World Terrain + OSM Buildings)</option>
              <option value="google" ${this.settings.worldSource === 'google' ? 'selected' : ''}>Google Photorealistic 3D World</option>
            </select>
            <p class="menu-body" style="margin-top:0.75rem; color: var(--menu-text-dim);">
              Tip: if the selected 3D source fails to load (token, network, or tileset error), switch to the other source and try again.
            </p>
          </div>
          <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 1rem;">
            <label class="menu-checkbox" style="display: flex; align-items: center; gap: 0.75rem; cursor: pointer; padding: 1rem; background: var(--menu-surface); border: 1px solid var(--menu-border); border-radius: var(--menu-radius); transition: all var(--menu-transition); min-width: 0;">
              <input type="checkbox" id="world-terrain" ${this.settings.worldTerrain ? 'checked' : ''} style="width: 1.25rem; height: 1.25rem; accent-color: var(--menu-accent); flex-shrink: 0;">
              <span style="font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">World Terrain</span>
            </label>
            
            <label class="menu-checkbox" style="display: flex; align-items: center; gap: 0.75rem; cursor: pointer; padding: 1rem; background: var(--menu-surface); border: 1px solid var(--menu-border); border-radius: var(--menu-radius); transition: all var(--menu-transition); min-width: 0;">
              <input type="checkbox" id="osm-buildings" ${this.settings.osmBuildings ? 'checked' : ''} style="width: 1.25rem; height: 1.25rem; accent-color: var(--menu-accent); flex-shrink: 0;">
              <span style="font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">OSM Buildings</span>
            </label>
            
            <label class="menu-checkbox" style="display: flex; align-items: center; gap: 0.75rem; cursor: pointer; padding: 1rem; background: var(--menu-surface); border: 1px solid var(--menu-border); border-radius: var(--menu-radius); transition: all var(--menu-transition); min-width: 0;">
              <input type="checkbox" id="ion-imagery" ${this.settings.ionImagery ? 'checked' : ''} style="width: 1.25rem; height: 1.25rem; accent-color: var(--menu-accent); flex-shrink: 0;">
              <span style="font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Ion Imagery</span>
            </label>
          </div>
        </div>
      </div>
    `;
  }

  private renderAdvancedPanel(): string {
    return `
      <div style="display: flex; flex-direction: column; gap: 1.5rem;">
        <div class="menu-panel">
          <h3 class="menu-title" style="margin-bottom: 1.5rem;">Debug & Diagnostics</h3>
          
          <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 1rem;">
            <label class="menu-checkbox" style="display: flex; align-items: center; gap: 0.75rem; cursor: pointer; padding: 1rem; background: var(--menu-surface); border: 1px solid var(--menu-border); border-radius: var(--menu-radius); transition: all var(--menu-transition); min-width: 0;">
              <input type="checkbox" id="show-fps" checked style="width: 1.25rem; height: 1.25rem; accent-color: var(--menu-accent); flex-shrink: 0;">
              <span style="font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Show FPS Counter</span>
            </label>
            
            <label class="menu-checkbox" style="display: flex; align-items: center; gap: 0.75rem; cursor: pointer; padding: 1rem; background: var(--menu-surface); border: 1px solid var(--menu-border); border-radius: var(--menu-radius); transition: all var(--menu-transition); min-width: 0;">
              <input type="checkbox" id="show-debug" style="width: 1.25rem; height: 1.25rem; accent-color: var(--menu-accent); flex-shrink: 0;">
              <span style="font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Debug Overlay</span>
            </label>
            
            <label class="menu-checkbox" style="display: flex; align-items: center; gap: 0.75rem; cursor: pointer; padding: 1rem; background: var(--menu-surface); border: 1px solid var(--menu-border); border-radius: var(--menu-radius); transition: all var(--menu-transition); min-width: 0;">
              <input type="checkbox" id="show-wireframe" style="width: 1.25rem; height: 1.25rem; accent-color: var(--menu-accent); flex-shrink: 0;">
              <span style="font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">Wireframe Mode</span>
            </label>
          </div>
        </div>

        <div class="menu-panel">
          <h3 class="menu-title" style="margin-bottom: 1.5rem;">Data Management</h3>
          
          <div style="display: flex; flex-direction: column; gap: 0.75rem;">
            <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
              <button class="menu-btn menu-btn--warn" id="clear-cache" style="flex: 1; min-width: 140px;">Clear Cache</button>
              <button class="menu-btn menu-btn--warn" id="reset-settings" style="flex: 1; min-width: 140px;">Reset All Settings</button>
            </div>
            <div style="display: flex; gap: 0.75rem; flex-wrap: wrap;">
              <button class="menu-btn menu-btn--ghost" id="export-settings" style="flex: 1; min-width: 140px;">Export Settings</button>
              <button class="menu-btn menu-btn--ghost" id="import-settings" style="flex: 1; min-width: 140px;">Import Settings</button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  private bindEvents(): void {
    // Back button
    this.container.querySelector('#btn-back')!.addEventListener('click', () => {
      this.callbacks.onBack();
    });

    // Key binding inputs
    this.container.querySelectorAll('.menu-key-input').forEach(inputEl => {
      const input = inputEl as HTMLInputElement;
      const action = input.dataset.action!;
      let recording = false;

      input.addEventListener('click', () => {
        if (recording) return;
        recording = true;
        input.value = 'Press key...';
        input.style.background = 'rgba(0, 212, 255, 0.1)';
        input.style.borderColor = 'var(--menu-accent)';

        const handler = (e: KeyboardEvent) => {
          e.preventDefault();
          const key = e.code;

          // Check for conflicts
          const existingAction = Object.entries(this.settings.keyBindings)
            .find(([a, k]) => k === key && a !== action);

          if (existingAction) {
            if (!confirm(`Key "${getKeyDisplayName(key)}" is already bound to "${formatActionName(existingAction[0])}". Override?`)) {
              recording = false;
              this.updateKeyInputDisplay(action);
              return;
            }
          }

          this.settings.keyBindings[action] = key;
          this.updateKeyInputDisplay(action);
          this.saveSettings();

          recording = false;
          document.removeEventListener('keydown', handler);
          input.blur();
        };

        document.addEventListener('keydown', handler, { once: true });
      });

      input.addEventListener('blur', () => {
        this.updateKeyInputDisplay(action);
      });
    });

    // Keyboard handler for Esc
    this.keyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        this.callbacks.onBack();
      }
    };
    document.addEventListener('keydown', this.keyHandler);
  }

  private bindContentEvents(category: string): void {
    switch (category) {
      case 'graphics':
        this.bindGraphicsEvents();
        break;
      case 'audio':
        this.bindAudioEvents();
        break;
      case 'cesium':
        this.bindCesiumEvents();
        break;
      case 'advanced':
        this.bindAdvancedEvents();
        break;
    }
  }

  private bindGraphicsEvents(): void {
    const fullscreenInput = this.container.querySelector('#fullscreen') as HTMLInputElement;
    if (fullscreenInput) {
      fullscreenInput.addEventListener('change', () => {
        this.settings.fullscreen = fullscreenInput.checked;
        this.saveSettings();
        this.toggleFullscreen();
      });
    }

    // Quality preset buttons
    this.container.querySelectorAll('[data-quality]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.container.querySelectorAll('[data-quality]').forEach(b => {
          b.classList.remove('menu-btn--primary');
          b.classList.add('menu-btn--ghost');
        });
        btn.classList.remove('menu-btn--ghost');
        btn.classList.add('menu-btn--primary');
      });
    });
  }

  private bindAudioEvents(): void {
    const volumeInput = this.container.querySelector('#master-volume') as HTMLInputElement;
    const volumeDisplay = this.container.querySelector('#volume-display')!;

    if (volumeInput) {
      volumeInput.addEventListener('input', () => {
        this.settings.masterVolume = parseFloat(volumeInput.value);
        this.saveSettings();
        menuMusicManager.setVolume(this.settings.masterVolume);
        volumeDisplay.textContent = `${Math.round(this.settings.masterVolume * 100)}%`;
      });
    }

    const musicInput = this.container.querySelector('#music-enabled') as HTMLInputElement;
    if (musicInput) {
      musicInput.addEventListener('change', () => {
        this.settings.musicEnabled = musicInput.checked;
        this.saveSettings();
        if (musicInput.checked) {
          menuMusicManager.play();
        } else {
          menuMusicManager.pause();
        }
      });
    }
  }

  private bindCesiumEvents(): void {
    const worldSource = this.container.querySelector('#world-source') as HTMLSelectElement;
    if (worldSource) {
      worldSource.addEventListener('change', () => {
        this.settings.worldSource = worldSource.value === 'google' ? 'google' : 'cesium';
        this.saveSettings();
      });
    }

    const tokenInput = this.container.querySelector('#cesium-token-input') as HTMLInputElement;
    if (tokenInput) {
      tokenInput.addEventListener('blur', () => {
        this.settings.cesiumToken = tokenInput.value;
        this.saveSettings();
        this.renderContent('cesium'); // Re-render to show masked token
      });
    }

    ['world-terrain', 'osm-buildings', 'ion-imagery'].forEach(id => {
      const input = this.container.querySelector(`#${id}`) as HTMLInputElement;
      if (input) {
        input.addEventListener('change', () => {
          const key = id === 'world-terrain' ? 'worldTerrain' : id === 'osm-buildings' ? 'osmBuildings' : 'ionImagery';
          (this.settings as any)[key] = input.checked;
          this.saveSettings();
        });
      }
    });
  }

  private bindAdvancedEvents(): void {
    this.container.querySelector('#clear-cache')?.addEventListener('click', () => {
      if (confirm('Clear all cached data? This will reset downloaded terrain and imagery.')) {
        // Clear Cesium cache
        localStorage.removeItem('cesium-cache');
        localStorage.removeItem('cesium-asset-cache');
        alert('Cache cleared. Restart the app to re-download terrain data.');
      }
    });

    this.container.querySelector('#reset-settings')?.addEventListener('click', () => {
      if (confirm('Reset all settings to defaults? This cannot be undone.')) {
        localStorage.removeItem(STORAGE_KEY);
        this.settings = { ...DEFAULT_SETTINGS };
        this.renderContent(this.currentCategory);
        this.saveSettings();
      }
    });

    this.container.querySelector('#export-settings')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(this.settings, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'flightsim-settings.json';
      a.click();
      URL.revokeObjectURL(url);
    });

    this.container.querySelector('#import-settings')?.addEventListener('click', () => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.json';
      input.onchange = (e) => {
        const file = (e.target as HTMLInputElement).files?.[0];
        if (file) {
          const reader = new FileReader();
          reader.onload = () => {
            try {
              const imported = JSON.parse(reader.result as string);
              this.settings = { ...DEFAULT_SETTINGS, ...imported };
              this.saveSettings();
              this.renderContent(this.currentCategory);
              alert('Settings imported successfully!');
            } catch (err) {
              alert('Failed to import settings: ' + err);
            }
          };
          reader.readAsText(file);
        }
      };
      input.click();
    });
  }

  private updateKeyInputDisplay(action: string): void {
    const input = this.container.querySelector(`.menu-key-input[data-action="${action}"]`) as HTMLInputElement;
    if (input) {
      input.value = getKeyDisplayName(this.settings.keyBindings[action]);
      input.style.background = '';
      input.style.borderColor = '';
    }
  }

  private saveSettings(): void {
    saveSettingsToStorage(this.settings);
    this.callbacks.onSave(this.settings);
  }

  private toggleFullscreen(): void {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen();
    }
  }

  unmount(): void {
    if (!this.mounted) return;
    if (this.keyHandler) {
      document.removeEventListener('keydown', this.keyHandler);
    }
    this.container.remove();
    this.mounted = false;
  }

  isMounted(): boolean {
    return this.mounted;
  }

  getSettings(): SettingsData {
    return { ...this.settings };
  }
}

export { loadSettings, saveSettingsToStorage, DEFAULT_SETTINGS };
