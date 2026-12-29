/**
 * UIManager - Orchestrates the pre-flight UI flow
 */

import './styles.css';
import { StartScreen } from './StartScreen.js';
import { SpawnSelector, type SpawnSelection, type AirportData, type RunwayData } from './SpawnSelector.js';
import { AircraftSelector, type AircraftSelection } from './AircraftSelector.js';
import { LoadingScreen } from './LoadingScreen.js';
import { SettingsScreen, type SettingsData } from './SettingsScreen.js';
import { loadSettings, saveSettingsToStorage } from './SettingsScreen.js';
import { CesiumTokenScreen } from './CesiumTokenScreen.js';
import { CreditsScreen } from './CreditsScreen.js';

export type UIState = 'START' | 'CESIUM_TOKEN' | 'CREDITS' | 'SPAWN_SELECT' | 'AIRCRAFT_SELECT' | 'LOADING' | 'SIMULATION' | 'SETTINGS';

export interface SimConfig {
  airport: AirportData;
  runway: RunwayData;
  runwayEnd: 'le' | 'he';
  aircraftType: string;
  livery: string;
  glbPath: string;
  // Settings that affect simulation
  cesiumToken?: string;
  worldTerrain?: boolean;
  osmBuildings?: boolean;
  ionImagery?: boolean;
  worldSource?: 'cesium' | 'google';
}

export interface UIManagerCallbacks {
  onInitialize: (config: SimConfig, updateProgress: (stageId: string, progress?: number) => Promise<void>) => Promise<void>;
  onCancelLoading: () => void;
  onSimulationReady?: () => void | Promise<void>;
  onSettingsChanged?: (settings: SettingsData) => void;
}

const STORAGE_KEY = 'flightsim-last-selection';

function isUsableCesiumToken(token: string | undefined): boolean {
  const normalized = token?.trim() ?? '';
  return Boolean(normalized && normalized !== 'YOUR_CESIUM_ION_TOKEN_HERE' && !/^<.*>$/.test(normalized));
}

interface StoredSelection {
  airport?: { icao: string; runwayIdent: string; end: 'le' | 'he' };
  aircraft?: { type: string; livery: string };
}

export class UIManager {
  private state: UIState = 'START';
  private callbacks: UIManagerCallbacks;
  private startScreen: StartScreen | null = null;
  private spawnSelector: SpawnSelector | null = null;
  private aircraftSelector: AircraftSelector | null = null;
  private loadingScreen: LoadingScreen | null = null;
  private settingsScreen: SettingsScreen | null = null;
  private cesiumTokenScreen: CesiumTokenScreen | null = null;
  private creditsScreen: CreditsScreen | null = null;
  private storedSelection: StoredSelection = {};
  private currentConfig: Partial<SimConfig> = {};
  private previousState: UIState = 'START';

  constructor(callbacks: UIManagerCallbacks) {
    this.callbacks = callbacks;
    this.loadStoredSelection();
    // Load settings and apply to config
    const settings = loadSettings();
    this.applySettingsToConfig(settings);
  }

  private loadStoredSelection(): void {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        this.storedSelection = JSON.parse(stored);
      }
    } catch (e) {
      console.warn('Failed to load stored selection:', e);
    }
  }

  private saveSelection(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.storedSelection));
    } catch (e) {
      console.warn('Failed to save selection:', e);
    }
  }

  private applySettingsToConfig(settings: SettingsData): void {
    this.currentConfig.cesiumToken = settings.cesiumToken;
    this.currentConfig.worldTerrain = settings.worldTerrain;
    this.currentConfig.osmBuildings = settings.osmBuildings;
    this.currentConfig.ionImagery = settings.ionImagery;
    this.currentConfig.worldSource = settings.worldSource;
  }

  start(parent: HTMLElement = document.body): void {
    this.showStartScreen(parent);
  }

  private showStartScreen(parent: HTMLElement): void {
    this.setState('START');
    this.startScreen = new StartScreen({
      onStart: () => this.handleStart(parent),
      onSettings: () => this.showSettingsScreen(parent),
      onCredits: () => this.showCreditsScreen(parent),
    });
    this.startScreen.mount(parent);
  }

  private showCreditsScreen(parent: HTMLElement): void {
    this.setState('CREDITS');
    this.startScreen?.unmount();
    this.startScreen = null;

    this.creditsScreen = new CreditsScreen({
      onBack: () => {
        this.creditsScreen?.unmount();
        this.creditsScreen = null;
        this.showStartScreen(parent);
      },
    });
    this.creditsScreen.mount(parent);
  }

  private handleStart(parent: HTMLElement): void {
    const environmentToken = import.meta.env.VITE_CESIUM_ION_TOKEN as string | undefined;
    const hasToken = isUsableCesiumToken(this.currentConfig.cesiumToken)
      || isUsableCesiumToken(environmentToken);

    if (hasToken) {
      this.showSpawnSelector(parent);
      return;
    }

    this.showCesiumTokenScreen(parent);
  }

  private showCesiumTokenScreen(parent: HTMLElement): void {
    this.setState('CESIUM_TOKEN');
    this.startScreen?.unmount();
    this.startScreen = null;

    this.cesiumTokenScreen = new CesiumTokenScreen({
      onSubmit: (token) => {
        const settings = loadSettings();
        settings.cesiumToken = token;
        saveSettingsToStorage(settings);
        this.applySettingsToConfig(settings);
        this.cesiumTokenScreen?.unmount();
        this.cesiumTokenScreen = null;
        this.showSpawnSelector(parent);
      },
      onBack: () => {
        this.cesiumTokenScreen?.unmount();
        this.cesiumTokenScreen = null;
        this.showStartScreen(parent);
      },
    });
    this.cesiumTokenScreen.mount(parent);
  }

  private showSettingsScreen(parent: HTMLElement): void {
    // Store the previous state to return to
    this.previousState = this.state;
    this.setState('SETTINGS');
    
    // Don't unmount the current screen, just overlay settings
    // But we need to handle the back action properly
    this.settingsScreen = new SettingsScreen({
      onBack: () => this.onSettingsBack(),
      onSave: (settings) => this.onSettingsSaved(settings),
    });
    this.settingsScreen.mount(parent);
  }

  private onSettingsBack(): void {
    this.settingsScreen?.unmount();
    this.settingsScreen = null;
    // Return to previous state
    this.setState(this.previousState);
  }

  private onSettingsSaved(settings: SettingsData): void {
    this.applySettingsToConfig(settings);
    this.callbacks.onSettingsChanged?.(settings);
  }

  private showSpawnSelector(parent: HTMLElement): void {
    this.setState('SPAWN_SELECT');
    this.startScreen?.unmount();
    this.startScreen = null;

    this.spawnSelector = new SpawnSelector({
      onSelect: (selection) => this.onSpawnSelected(selection),
      onBack: () => this.showStartScreen(parent),
    }, {
      initialAirport: this.storedSelection.airport ? {
        icao: this.storedSelection.airport.icao,
        iata: '',
        name: '',
        country: '',
        lat: 0,
        lon: 0,
        elevFt: 0,
        runways: []
      } : undefined
    });
    this.spawnSelector.mount(parent);
  }

  private onSpawnSelected(selection: SpawnSelection): void {
    this.currentConfig.airport = selection.airport;
    this.currentConfig.runway = selection.runway;
    this.currentConfig.runwayEnd = selection.runwayEnd;

    // Store for persistence
    this.storedSelection.airport = {
      icao: selection.airport.icao,
      runwayIdent: selection.runway.ident,
      end: selection.runwayEnd,
    };
    this.saveSelection();

    this.showAircraftSelector();
  }

  private showAircraftSelector(): void {
    this.setState('AIRCRAFT_SELECT');
    this.spawnSelector?.unmount();
    this.spawnSelector = null;

    // Pre-select stored livery
    if (this.storedSelection.aircraft) {
      this.currentConfig.aircraftType = this.storedSelection.aircraft.type;
      this.currentConfig.livery = this.storedSelection.aircraft.livery;
    }

    this.aircraftSelector = new AircraftSelector({
      onSelect: (selection) => this.onAircraftSelected(selection),
      onBack: () => this.showSpawnSelector(this.spawnSelector?.container.parentElement || document.body),
    });
    this.aircraftSelector.mount();
  }

  private onAircraftSelected(selection: AircraftSelection): void {
    this.currentConfig.aircraftType = selection.aircraft.id;
    this.currentConfig.livery = selection.livery.id;
    this.currentConfig.glbPath = selection.livery.glbPath;

    this.storedSelection.aircraft = {
      type: selection.aircraft.id,
      livery: selection.livery.id,
    };
    this.saveSelection();

    this.showLoading();
  }

  private async showLoading(): Promise<void> {
    this.setState('LOADING');
    this.aircraftSelector?.unmount();
    this.aircraftSelector = null;

    this.loadingScreen = new LoadingScreen({
      onCancel: () => this.showAircraftSelector(),
      onComplete: async () => {
        // This is called when user clicks "Cancel" - shouldn't happen during normal init
        // The actual completion happens after initializeSimulation resolves
      },
    });
    this.loadingScreen.mount();

    // Run the actual initialization with progress reporting
    try {
      await this.callbacks.onInitialize(
        this.currentConfig as SimConfig,
        (stageId, progress) => {
          this.loadingScreen?.updateStage(stageId, progress);
          return Promise.resolve();
        }
      );
      // Initialization complete
      this.onLoadingComplete();
    } catch (error) {
      console.error('Initialization failed:', error);
      const message = error instanceof Error ? error.message : String(error);
      this.loadingScreen?.showError(message);
      // Wait a moment for user to read error, then go back to aircraft selector
      setTimeout(() => {
        this.showAircraftSelector();
      }, 3000);
    }
  }

  private async onLoadingComplete(): Promise<void> {
    this.setState('SIMULATION');
    this.loadingScreen?.unmount();
    this.loadingScreen = null;
    await this.callbacks.onSimulationReady?.();
  }

  // Public method to show loading (e.g., when Reset is pressed in sim)
  showLoadingForReset(config: Partial<SimConfig> = {}): void {
    this.currentConfig = { ...this.currentConfig, ...config };
    this.showLoadingForResetAsync(config);
  }

  private async showLoadingForResetAsync(config: Partial<SimConfig> = {}): Promise<void> {
    this.currentConfig = { ...this.currentConfig, ...config };
    this.setState('LOADING');
    this.loadingScreen = new LoadingScreen({
      onCancel: () => {},
      onComplete: async () => {},
    });
    this.loadingScreen.mount();

    try {
      await this.callbacks.onInitialize(
        this.currentConfig as SimConfig,
        (stageId, progress) => {
          this.loadingScreen?.updateStage(stageId, progress);
          return Promise.resolve();
        }
      );
      await this.onLoadingComplete();
    } catch (error) {
      console.error('Reset initialization failed:', error);
      const message = error instanceof Error ? error.message : String(error);
      this.loadingScreen?.showError(message);
      // Wait a moment for user to read error, then go back to spawn selector
      setTimeout(() => {
        this.showSpawnSelector(document.body);
      }, 3000);
    }
  }

  private setState(newState: UIState): void {
    this.state = newState;
    console.log(`[UIManager] State: ${newState}`);
  }

  getState(): UIState {
    return this.state;
  }

  getConfig(): Partial<SimConfig> {
    return { ...this.currentConfig };
  }

  destroy(): void {
    this.startScreen?.unmount();
    this.cesiumTokenScreen?.unmount();
    this.creditsScreen?.unmount();
    this.spawnSelector?.unmount();
    this.aircraftSelector?.unmount();
    this.loadingScreen?.unmount();
    this.settingsScreen?.unmount();
    this.startScreen = null;
    this.cesiumTokenScreen = null;
    this.creditsScreen = null;
    this.spawnSelector = null;
    this.aircraftSelector = null;
    this.loadingScreen = null;
    this.settingsScreen = null;
  }
}
