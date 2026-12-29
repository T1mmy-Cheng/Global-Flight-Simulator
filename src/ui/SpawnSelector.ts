/**
 * Spawn Selector - Leaflet map with airport selection
 */

import './styles.css';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface AirportData {
  icao: string;
  iata?: string;
  name: string;
  country: string;
  lat: number;
  lon: number;
  elevFt: number;
  runways: RunwayData[];
}

export interface RunwayData {
  ident: string;
  lat: number;
  lon: number;
  elevFt: number;
  headingDeg: number;
  lengthFt: number;
  widthFt: number;
  surface: string;
  end: 'le' | 'he';
}

export interface SpawnSelection {
  airport: AirportData;
  runway: RunwayData;
  runwayEnd: 'le' | 'he';
}

export interface SpawnSelectorCallbacks {
  onSelect: (selection: SpawnSelection) => void;
  onBack: () => void;
}

export interface SpawnSelectorOptions {
  // No initial airport - never store previous selection
}

// interface AirportMarkerData extends AirportData {
//   marker: L.Marker;
//   isMajor: boolean;
// }

export class SpawnSelector {
  private _container: HTMLElement;
  private callbacks: SpawnSelectorCallbacks;
  private map: L.Map | null = null;
  private markers: L.LayerGroup | null = null;
  private airports: AirportData[] = [];
  private filteredAirports: AirportData[] = [];
  private selectedAirport: AirportData | null = null;
  private selectedRunway: RunwayData | null = null;
  private selectedEnd: 'le' | 'he' = 'le';
  private searchDebounce: ReturnType<typeof setTimeout> | null = null;
  private mounted = false;

  get container(): HTMLElement {
    return this._container;
  }

  constructor(callbacks: SpawnSelectorCallbacks, _options: SpawnSelectorOptions = {}) {
    this.callbacks = callbacks;
    this._container = this.createContainer();
  }

  private createContainer(): HTMLElement {
    const div = document.createElement('div');
    div.className = 'menu-root';
    div.innerHTML = `
      <!-- Background -->
      <div class="menu-bg-layer">
        <div class="menu-grid"></div>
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
              <h1 class="menu-title" style="font-size: 1.25rem;">Select Departure Airport</h1>
              <p class="menu-caption">Click an airport marker, then choose a runway</p>
            </div>
          </div>
          <div id="selection-summary" style="display: none; align-items: center; gap: 1rem; min-width: 300px; justify-content: flex-end;"></div>
        </div>

        <!-- Search Bar -->
        <div style="margin-top: 1rem; max-width: 600px; margin-left: auto; margin-right: auto;">
          <div class="menu-input-wrapper">
            <input type="text" id="search-input" class="menu-input" placeholder="Search by ICAO, IATA, or name..." autocomplete="off" spellcheck="false">
            <svg class="menu-input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="8"></circle>
              <path d="M21 21l-4.35-4.35"></path>
            </svg>
          </div>
        </div>
      </header>

      <!-- Main Content: Map + Airport List + Side Panel -->
      <main style="flex: 1; display: flex; position: relative; z-index: 1; overflow: hidden;">
        <!-- Map Container -->
        <div id="map-container" class="menu-map-container" style="flex: 1; min-width: 0;"></div>

        <!-- Airport List Panel -->
        <aside id="airport-list-panel" style="
          width: 320px;
          max-width: 100%;
          background: rgba(17, 24, 39, 0.98);
          border-left: 1px solid var(--menu-border);
          display: flex;
          flex-direction: column;
          overflow: hidden;
        ">
          <div style="padding: 1rem; border-bottom: 1px solid var(--menu-border); display: flex; align-items: center; justify-content: space-between;">
            <h2 class="menu-title" style="font-size: 1rem;">Airports</h2>
            <span id="airport-list-count" class="menu-caption">0 airports</span>
          </div>
          <div id="airport-list" style="flex: 1; overflow-y: auto; padding: 0.5rem 1rem;" class="menu-scroll"></div>
        </aside>

        <!-- Side Panel (Runway Selection) -->
        <aside id="side-panel" style="
          width: 380px;
          max-width: 100%;
          background: rgba(17, 24, 39, 0.98);
          border-left: 1px solid var(--menu-border);
          display: flex;
          flex-direction: column;
          overflow: hidden;
          transform: translateX(100%);
          transition: transform var(--menu-transition-slow);
        ">
          <div style="padding: 1.5rem; border-bottom: 1px solid var(--menu-border); display: flex; align-items: center; justify-content: space-between;">
            <h2 class="menu-title" style="font-size: 1rem;">Runways</h2>
            <button id="btn-close-panel" class="menu-btn menu-btn--ghost menu-btn--sm" aria-label="Close panel" style="padding: 0.25rem;">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>
          <div id="runway-list" style="flex: 1; overflow-y: auto; padding: 1rem;" class="menu-scroll"></div>
          <div style="padding: 1rem; border-top: 1px solid var(--menu-border);">
            <button id="btn-confirm" class="menu-btn menu-btn--primary menu-w-full" disabled>
              Confirm Selection
            </button>
          </div>
        </aside>
      </main>

      <!-- Footer Stats -->
      <footer style="position: relative; z-index: 10; padding: 0.75rem 1.5rem; border-top: 1px solid var(--menu-border); background: rgba(17, 24, 39, 0.9); backdrop-filter: blur(8px);">
        <div style="display: flex; align-items: center; justify-content: space-between; max-width: 1800px; margin: 0 auto; font-size: 0.7rem; color: var(--menu-text-muted);">
          <span id="airport-count">Loading airports...</span>
          <span>Click marker to select &rarr; Choose runway &rarr; Confirm</span>
        </div>
      </footer>
    `;

    return div;
  }

  async mount(parent: HTMLElement = document.body): Promise<void> {
    if (this.mounted) return;
    parent.appendChild(this._container);
    this.mounted = true;

    // Load airport data
    await this.loadAirports();

    // Initialize map
    this.initMap();

    // Bind events
    this.bindEvents();

    // Show initial filtered airports list
    this.renderAirportList();
  }

  private async loadAirports(): Promise<void> {
    try {
      const response = await fetch('/data/airports-index.json');
      if (!response.ok) throw new Error('Failed to load airports');
      const data = await response.json();

      // Convert to array and filter for major airports (has runways > 5000ft)
      this.airports = Object.values(data)
        .filter((apt: any) => apt.runways?.some((r: any) => r.lengthFt >= 3000))
        .map((apt: any) => ({
          icao: apt.icao,
          iata: apt.iata,
          name: apt.name,
          country: apt.country,
          lat: apt.lat,
          lon: apt.lon,
          elevFt: apt.elevFt,
          runways: apt.runways.map((r: any) => ({
            ident: r.le.ident,
            lat: r.le.lat,
            lon: r.le.lon,
            elevFt: r.le.elevFt,
            headingDeg: r.le.headingDeg,
            lengthFt: r.lengthFt,
            widthFt: r.widthFt,
            surface: r.surface,
            end: 'le' as const,
            he: {
              ident: r.he.ident,
              lat: r.he.lat,
              lon: r.he.lon,
              elevFt: r.he.elevFt,
              headingDeg: r.he.headingDeg,
              lengthFt: r.lengthFt,
              widthFt: r.widthFt,
              surface: r.surface,
              end: 'he' as const,
            }
          })).flat()
        }));

      this.filteredAirports = [...this.airports];
      this.addMarkers();
      this.updateAirportCount();
    } catch (error) {
      console.error('Failed to load airports:', error);
      this._container.querySelector('#airport-count')!.textContent = 'Failed to load airports';
    }
  }

  private initMap(): void {
    const mapContainer = this._container.querySelector('#map-container') as HTMLElement;

    // Create map centered on world view
    this.map = L.map(mapContainer, {
      center: [20, 0],
      zoom: 2,
      minZoom: 1.5,
      maxZoom: 18,
      zoomControl: true,
      scrollWheelZoom: true,
      doubleClickZoom: true,
      touchZoom: true,
      boxZoom: true,
      keyboard: true,
      dragging: true,
      attributionControl: false,
    });

    // Add OpenStreetMap tile layer (free, no API key required)
    // Using crossOrigin: true for CORS compatibility
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      subdomains: 'abc',
      maxZoom: 19,
      crossOrigin: true,
    }).addTo(this.map);

    // Create marker layer group
    this.markers = L.layerGroup().addTo(this.map);
  }

  private addMarkers(): void {
    if (!this.map || !this.markers) return;

    this.filteredAirports.forEach(airport => {
      // Determine if major airport (has runway > 8000ft)
      const isMajor = airport.runways.some(r => r.lengthFt >= 8000);

      const marker = L.marker([airport.lat, airport.lon], {
        icon: L.divIcon({
          className: `menu-airport-marker ${isMajor ? 'menu-airport-marker--major' : ''}`,
          html: `
            <div class="menu-airport-marker__dot"></div>
            <div class="menu-airport-marker__label">${airport.icao}${airport.iata ? ` / ${airport.iata}` : ''}</div>
          `,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
        }),
        interactive: true,
      });

      marker.on('click', () => this.selectAirport(airport));
      this.markers?.addLayer(marker);

      (marker as any)._airportData = airport;
    });
  }

  private selectAirport(airport: AirportData): void {
    this.selectedAirport = airport;
    this.selectedRunway = null;
    this.selectedEnd = 'le';
    this.renderRunwayList();
    this.updateSidePanelVisibility();
    this.updateSelectionSummary();

    // Pan map to airport
    if (this.map) {
      this.map.flyTo([airport.lat, airport.lon], 10, { duration: 1.5 });
    }
  }

  private renderRunwayList(): void {
    const listEl = this._container.querySelector('#runway-list')!;
    const confirmBtn = this._container.querySelector('#btn-confirm') as HTMLButtonElement;

    if (!this.selectedAirport) {
      listEl.innerHTML = '<p class="menu-caption" style="text-align: center; padding: 2rem;">Click an airport on the map to see runways</p>';
      confirmBtn.disabled = true;
      return;
    }

    // Group runways by ident
    const runwayMap = new Map<string, { le?: RunwayData; he?: RunwayData }>();

    this.selectedAirport.runways.forEach(rwy => {
      const fullIdent = rwy.ident;
      if (!runwayMap.has(fullIdent)) {
        runwayMap.set(fullIdent, { le: undefined, he: undefined });
      }
      const entry = runwayMap.get(fullIdent)!;
      if (rwy.end === 'le') entry.le = rwy;
      else entry.he = rwy;
    });

    listEl.innerHTML = '';

    runwayMap.forEach((ends, ident) => {
      const le = ends.le;
      const he = ends.he;
      const lengthFt = le?.lengthFt || he?.lengthFt || 0;

      const card = document.createElement('div');
      card.className = 'menu-card';
      card.style.cursor = 'pointer';
      // Determine selected end indicator
      const endLabel = this.selectedRunway === le ? 'LE' : this.selectedRunway === he ? 'HE' : (le ? 'LE' : 'HE');
      const endColor = this.selectedRunway === le || this.selectedRunway === he ? 'var(--menu-accent)' : 'var(--menu-text-dim)';

      card.innerHTML = `
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 1rem;">
          <div>
            <div style="display: flex; align-items: baseline; gap: 0.5rem;">
              <span class="menu-mono" style="font-size: 1.25rem; font-weight: 700; color: var(--menu-accent);">${ident}</span>
              <span class="menu-badge menu-badge--accent">${Math.round(lengthFt / 1000)}km</span>
              <span class="menu-badge" style="font-size: 0.6rem; background: ${endColor}; color: var(--menu-bg); padding: 0.125rem 0.375rem;">${endLabel}</span>
            </div>
            <div style="display: flex; gap: 1rem; margin-top: 0.25rem; font-size: 0.7rem; color: var(--menu-text-dim);">
              ${le ? `<span>↑ ${le.headingDeg}°</span>` : ''}
              ${he ? `<span>↑ ${he.headingDeg}°</span>` : ''}
              <span>${lengthFt.toLocaleString()}ft × ${le?.widthFt || he?.widthFt}ft</span>
              <span>${le?.surface || he?.surface}</span>
            </div>
          </div>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--menu-text-muted)" stroke-width="2" style="flex-shrink: 0;">
            <polyline points="9 18 15 12 9 6"></polyline>
          </svg>
        </div>
      `;

      card.addEventListener('click', () => {
        // Default to LE (low end) if available, else HE
        // Clear any previous selection first
        this.selectedRunway = null;
        this.selectedEnd = 'le';
        this.selectedRunway = le || he!;
        this.selectedEnd = le ? 'le' : 'he';
        this.updateRunwaySelection(card, ident);
        confirmBtn.disabled = false;
      });

      // Also allow clicking individual ends
      if (le && he) {
        const endsContainer = document.createElement('div');
        endsContainer.style.display = 'flex';
        endsContainer.style.gap = '0.5rem';
        endsContainer.style.marginTop = '0.75rem';
        endsContainer.style.paddingTop = '0.75rem';
        endsContainer.style.borderTop = '1px solid var(--menu-border)';

        [le, he].forEach(end => {
          const isSelected = this.selectedRunway === end;
          const btn = document.createElement('button');
          btn.style.flex = '1';
          btn.style.padding = '0.625rem 0.75rem';
          btn.style.border = '2px solid';
          btn.style.borderRadius = 'var(--menu-radius)';
          btn.style.background = isSelected ? 'var(--menu-accent)' : 'var(--menu-surface)';
          btn.style.color = isSelected ? 'var(--menu-bg)' : 'var(--menu-text)';
          btn.style.borderColor = isSelected ? 'var(--menu-accent)' : 'var(--menu-border)';
          btn.style.fontWeight = isSelected ? '700' : '500';
          btn.style.transition = 'all var(--menu-transition)';
          btn.style.cursor = 'pointer';
          btn.innerHTML = `
            <div style="font-weight: ${isSelected ? '700' : '600'}; font-size: 0.875rem;">${end.ident}</div>
            <div style="font-size: 0.6875rem; opacity: ${isSelected ? '1' : '0.7'};">${end.headingDeg}°</div>
            ${isSelected ? '<div style="margin-top: 0.25rem; font-size: 0.5rem; text-transform: uppercase; letter-spacing: 0.05em;">SELECTED</div>' : ''}
          `;
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            // Clear any previous runway selection first
            this.selectedRunway = null;
            this.selectedEnd = 'le';
            // Then set the new selection
            this.selectedRunway = end;
            this.selectedEnd = end.end;
            this.updateRunwaySelection(card, ident);
            confirmBtn.disabled = false;
            // Re-render to update button states
            this.renderRunwayList();
          });
          endsContainer.appendChild(btn);
        });

        card.appendChild(endsContainer);
      }

      listEl.appendChild(card);
    });
  }

  private updateRunwaySelection(selectedCard: HTMLElement, _ident: string): void {
    // Remove previous selection
    this._container.querySelectorAll('#runway-list .menu-card').forEach(card => {
      const c = card as HTMLElement;
      c.style.borderColor = 'var(--menu-border)';
      c.style.boxShadow = 'none';
      c.style.background = 'transparent';
    });
    // Add selection to clicked card - strong visual indication
    selectedCard.style.borderColor = 'var(--menu-accent)';
    selectedCard.style.borderWidth = '2px';
    selectedCard.style.boxShadow = '0 0 0 2px var(--menu-accent), 0 4px 12px rgba(0, 212, 255, 0.15)';
    selectedCard.style.background = 'rgba(0, 212, 255, 0.05)';
    selectedCard.style.transition = 'all var(--menu-transition)';
  }

  private updateSidePanelVisibility(): void {
    const panel = this._container.querySelector('#side-panel') as HTMLElement;
    const airportListPanel = this._container.querySelector('#airport-list-panel') as HTMLElement;
    if (this.selectedAirport) {
      panel.style.transform = 'translateX(0)';
      // Keep airport list visible but narrower when runway panel is open
      if (airportListPanel) {
        airportListPanel.style.width = '280px';
      }
    } else {
      panel.style.transform = 'translateX(100%)';
      // Full width airport list when no airport selected
      if (airportListPanel) {
        airportListPanel.style.width = '320px';
      }
    }
  }

    private updateSelectionSummary(): void {
    const summaryEl = this._container.querySelector('#selection-summary') as HTMLElement;
    const confirmBtn = this._container.querySelector('#btn-confirm') as HTMLButtonElement;

    if (this.selectedAirport && this.selectedRunway) {
      const endLabel = this.selectedEnd === 'le' ? 'LE' : 'HE';
      summaryEl.style.display = 'flex';
      summaryEl.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 0.25rem;">
          <span class="menu-caption">SELECTED</span>
          <span class="menu-mono" style="font-size: 1.125rem; color: var(--menu-accent);">
            ${this.selectedAirport.icao} / RWY ${this.selectedRunway.ident} ${endLabel}
          </span>
        </div>
      `;
      confirmBtn.disabled = false;
    } else if (this.selectedAirport) {
      summaryEl.style.display = 'flex';
      summaryEl.innerHTML = `
        <div style="display: flex; flex-direction: column; gap: 0.25rem;">
          <span class="menu-caption">AIRPORT SELECTED</span>
          <span class="menu-mono" style="font-size: 1.125rem; color: var(--menu-accent);">
            ${this.selectedAirport.icao} - ${this.selectedAirport.name}
          </span>
        </div>
      `;
      confirmBtn.disabled = true;
    } else {
      summaryEl.style.display = 'none';
      confirmBtn.disabled = true;
    }
  }

  private updateAirportCount(): void {
    const countEl = this._container.querySelector('#airport-count')!;
    countEl.textContent = `${this.filteredAirports.length.toLocaleString()} airports • ${this.airports.length.toLocaleString()} total`;
  }

  private bindEvents(): void {
    // Back button
    this._container.querySelector('#btn-back')!.addEventListener('click', () => this.callbacks.onBack());

    // Close panel
    this._container.querySelector('#btn-close-panel')!.addEventListener('click', () => {
      this.selectedAirport = null;
      this.selectedRunway = null;
      this.updateSidePanelVisibility();
      this.updateSelectionSummary();
    });

    // Search input with debounce
    const searchInput = this._container.querySelector('#search-input') as HTMLInputElement;
    searchInput.addEventListener('input', (e) => {
      if (this.searchDebounce) clearTimeout(this.searchDebounce);
      this.searchDebounce = setTimeout(() => {
        this.filterAirports((e.target as HTMLInputElement).value);
      }, 150);
    });

    // Confirm button
    this._container.querySelector('#btn-confirm')!.addEventListener('click', () => {
      if (this.selectedAirport && this.selectedRunway) {
        this.callbacks.onSelect({
          airport: this.selectedAirport,
          runway: this.selectedRunway,
          runwayEnd: this.selectedEnd,
        });
      }
    });

    // Keyboard: Escape to go back, Enter to confirm or auto-select single match
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (this.selectedAirport) {
          this.selectedAirport = null;
          this.selectedRunway = null;
          this.updateSidePanelVisibility();
          this.updateSelectionSummary();
          this.renderRunwayList();
        } else {
          this.callbacks.onBack();
        }
      } else if (e.key === 'Enter') {
        // If exactly one airport matches the search, auto-select it
        if (this.filteredAirports.length === 1 && !this.selectedAirport) {
          e.preventDefault();
          this.selectAirport(this.filteredAirports[0]);
        }
        // Confirm selection if both airport and runway are selected
        else if (this.selectedAirport && this.selectedRunway) {
          e.preventDefault();
          this.callbacks.onSelect({
            airport: this.selectedAirport,
            runway: this.selectedRunway,
            runwayEnd: this.selectedEnd,
          });
        }
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    (this._container as any)._keyHandler = handleKeyDown;
  }

  private filterAirports(query: string): void {
    const q = query.trim().toLowerCase();

    if (!q) {
      this.filteredAirports = [...this.airports];
    } else {
      this.filteredAirports = this.airports.filter(apt =>
        apt.icao.toLowerCase().includes(q) ||
        (apt.iata && apt.iata.toLowerCase().includes(q)) ||
        apt.name.toLowerCase().includes(q)
      );
    }

    // Re-render markers
    this.markers!.clearLayers();
    this.addMarkers();
    this.updateAirportCount();
    this.renderAirportList();
  }

  private renderAirportList(): void {
    const listEl = this._container.querySelector('#airport-list') as HTMLElement;
    const countEl = this._container.querySelector('#airport-list-count') as HTMLElement;
    if (!listEl || !countEl) return;

    countEl.textContent = `${this.filteredAirports.length} airport${this.filteredAirports.length !== 1 ? 's' : ''}`;

    if (this.filteredAirports.length === 0) {
      listEl.innerHTML = '<p class="menu-caption" style="text-align: center; padding: 2rem; color: var(--menu-text-muted);">No airports found</p>';
      return;
    }

    listEl.innerHTML = this.filteredAirports.map(apt => `
      <button class="menu-airport-list-item" data-icao="${apt.icao}" style="
        display: flex;
        align-items: center;
        justify-content: space-between;
        width: 100%;
        padding: 0.625rem 0.75rem;
        border-radius: var(--menu-radius);
        background: transparent;
        border: 1px solid transparent;
        color: var(--menu-text);
        font-family: inherit;
        font-size: 0.8125rem;
        cursor: pointer;
        transition: all var(--menu-transition);
        text-align: left;
      " onmouseover="this.style.background='var(--menu-surface-hover)'; this.style.borderColor='var(--menu-border)';" onmouseout="this.style.background='transparent'; this.style.borderColor='transparent';">
        <div style="display: flex; flex-direction: column; gap: 0.125rem; min-width: 0;">
          <div style="display: flex; align-items: baseline; gap: 0.5rem; min-width: 0;">
            <span class="menu-mono" style="font-weight: 600; font-size: 0.875rem; color: var(--menu-accent); white-space: nowrap;">${apt.icao}</span>
            ${apt.iata ? `<span class="menu-badge menu-badge--accent" style="font-size: 0.625rem; padding: 0.125rem 0.375rem;">${apt.iata}</span>` : ''}
          </div>
          <span class="menu-caption" style="font-size: 0.7rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${apt.name}</span>
        </div>
        <span class="menu-mono" style="font-size: 0.7rem; color: var(--menu-text-muted); white-space: nowrap;">${apt.country}</span>
      </button>
    `).join('');

    // Add click handlers
    listEl.querySelectorAll('.menu-airport-list-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const icao = btn.getAttribute('data-icao');
        const airport = this.filteredAirports.find(a => a.icao === icao);
        if (airport) this.selectAirport(airport);
      });
    });
  }

  unmount(): void {
    if (!this.mounted) return;

    const handler = (this._container as any)._keyHandler;
    if (handler) document.removeEventListener('keydown', handler);
    if (this.searchDebounce) clearTimeout(this.searchDebounce);

    if (this.map) {
      this.map.remove();
      this.map = null;
    }

    this._container.remove();
    this.mounted = false;
  }

  isMounted(): boolean {
    return this.mounted;
  }
}