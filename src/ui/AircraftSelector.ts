/**
 * Aircraft Selector - Aircraft type and livery selection
 */

import './styles.css';

export interface AircraftType {
  id: string;
  name: string;
  manufacturer: string;
  description: string;
  specs: {
    mtow: string;
    range: string;
    engines: string;
    capacity: string;
    cruiseSpeed: string;
    ceiling: string;
  };
  liveries: Livery[];
  thumbnail: string;
}

export interface Livery {
  id: string;
  name: string;
  airline: string;
  thumbnail: string;
  glbPath: string;
}

export interface AircraftSelection {
  aircraft: AircraftType;
  livery: Livery;
}

export interface AircraftSelectorCallbacks {
  onSelect: (selection: AircraftSelection) => void;
  onBack: () => void;
}

export class AircraftSelector {
  private container: HTMLElement;
  private callbacks: AircraftSelectorCallbacks;
  private aircraftTypes: AircraftType[] = [];
  private selectedAircraftIndex = 0;
  private selectedLiveryIndex = 0;
  private mounted = false;

  constructor(callbacks: AircraftSelectorCallbacks) {
    this.callbacks = callbacks;
    this.initAircraftData();
    this.container = this.createContainer();
  }

  private initAircraftData(): void {
    this.aircraftTypes = [
      {
        id: 'b787-9',
        name: 'Boeing 787-9 Dreamliner',
        manufacturer: 'Boeing',
        description: 'The 787-9 is the stretched variant of the revolutionary Dreamliner, offering exceptional fuel efficiency, range, and passenger comfort through advanced composite construction and new-generation engines.',
        specs: {
          mtow: '254,000 kg (560,000 lb)',
          range: '14,140 km (7,635 nmi)',
          engines: '2 × GEnx-1B / Trent 1000',
          capacity: '296 passengers (2-class)',
          cruiseSpeed: 'Mach 0.85 (903 km/h)',
          ceiling: '43,100 ft',
        },
        thumbnail: '/aircraft/thumbs/b787-9.jpg',
        liveries: [
          {
            id: 'singapore',
            name: 'Singapore Airlines',
            airline: 'Singapore Airlines',
            thumbnail: '/aircraft/liveries/b787-9-singapore.jpg',
            glbPath: '/models/b787-9/b787-9-Singapore-Airline.glb',
          },
          {
            id: 'ana',
            name: 'All Nippon Airways',
            airline: 'ANA',
            thumbnail: '/aircraft/liveries/b787-9-ana.jpg',
            glbPath: '/models/b787-9/b787-9-Singapore-Airline.glb',
          },
          {
            id: 'british',
            name: 'British Airways',
            airline: 'British Airways',
            thumbnail: '/aircraft/liveries/b787-9-british.jpg',
            glbPath: '/models/b787-9/b787-9-Singapore-Airline.glb',
          },
          {
            id: 'united',
            name: 'United Airlines',
            airline: 'United Airlines',
            thumbnail: '/aircraft/liveries/b787-9-united.jpg',
            glbPath: '/models/b787-9/b787-9-Singapore-Airline.glb',
          },
          {
            id: 'generic',
            name: 'Generic White',
            airline: 'Boeing House Livery',
            thumbnail: '/aircraft/liveries/b787-9-generic.jpg',
            glbPath: '/models/b787-9/b787-9-Singapore-Airline.glb',
          },
        ],
      },
    ];
  }

  private createContainer(): HTMLElement {
    const div = document.createElement('div');
    div.className = 'menu-root';
    div.innerHTML = `
      <!-- Background -->
      <div class="menu-bg-layer">
        <div class="menu-grid"></div>
        <div class="menu-glow-orbs"></div>
      </div>

      <!-- Header -->
      <header style="position: relative; z-index: 10; padding: 1rem 1.5rem; border-bottom: 1px solid var(--menu-border); background: rgba(17, 24, 39, 0.9); backdrop-filter: blur(8px);">
        <div style="display: flex; align-items: center; justify-content: space-between; max-width: 1400px; margin: 0 auto;">
          <div style="display: flex; align-items: center; gap: 1rem;">
            <button id="btn-back" class="menu-btn menu-btn--ghost menu-btn--sm" aria-label="Back">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <polyline points="15 18 9 12 15 6"></polyline>
              </svg>
              Back
            </button>
            <div>
              <p class="menu-subtitle">Step 2 of 2</p>
              <h1 class="menu-title" style="font-size: 1.25rem;">Select Aircraft & Livery</h1>
            </div>
          </div>
        </div>
      </header>

      <!-- Main Content -->
      <main style="flex: 1; display: flex; position: relative; z-index: 1; overflow: hidden; padding: 1.5rem; max-width: 1400px; margin: 0 auto; width: 100%;">
        <!-- Aircraft Panel (Left) -->
        <section id="aircraft-panel" style="width: 50%; max-width: 600px; display: flex; flex-direction: column; gap: 1.5rem;">
          <!-- Aircraft Carousel -->
          <div style="flex: 1; display: flex; flex-direction: column; gap: 1rem;">
            <div style="display: flex; align-items: center; justify-content: space-between;">
              <h2 class="menu-title" style="font-size: 1rem;">Aircraft</h2>
              <div id="aircraft-indicator" style="display: flex; gap: 0.375rem;"></div>
            </div>
            <div id="aircraft-carousel" style="flex: 1; position: relative; border-radius: var(--menu-radius-lg); overflow: hidden; background: var(--menu-surface); border: 1px solid var(--menu-border);">
              <!-- Aircraft cards rendered here -->
            </div>
          </div>

          <!-- Aircraft Specs -->
          <div id="aircraft-specs" class="menu-panel" style="flex-shrink: 0;">
            <h3 class="menu-title" style="font-size: 0.875rem; margin-bottom: 1rem; color: var(--menu-text-dim);">Specifications</h3>
            <div id="specs-grid" style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 0.75rem;"></div>
          </div>
        </section>

        <!-- Divider -->
        <div style="width: 1px; background: linear-gradient(180deg, transparent, var(--menu-border), transparent); margin: 0 1.5rem;"></div>

        <!-- Livery Panel (Right) -->
        <section id="livery-panel" style="width: 50%; display: flex; flex-direction: column; gap: 1.5rem; max-width: 600px;">
          <div style="display: flex; align-items: center; justify-content: space-between;">
            <h2 class="menu-title" style="font-size: 1rem;">Livery</h2>
            <span id="livery-count" class="menu-badge menu-badge--accent">1 / 5</span>
          </div>
          <div id="livery-grid" style="flex: 1; display: grid; grid-template-columns: repeat(2, 1fr); gap: 1rem; overflow-y: auto;" class="menu-scroll">
            <!-- Livery cards rendered here -->
          </div>

          <!-- Confirm Button -->
          <button id="btn-confirm" class="menu-btn menu-btn--primary menu-w-full" style="flex-shrink: 0;">
            <svg class="menu-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
            Confirm & Start Flight
          </button>
        </section>
      </main>

      <!-- Footer -->
      <footer style="position: relative; z-index: 10; padding: 0.75rem 1.5rem; border-top: 1px solid var(--menu-border); background: rgba(17, 24, 39, 0.9); backdrop-filter: blur(8px);">
        <div style="display: flex; align-items: center; justify-content: space-between; max-width: 1400px; margin: 0 auto; font-size: 0.7rem; color: var(--menu-text-muted);">
          <span>← / → or Click to change aircraft • Click livery to select</span>
          <span>Esc to go back</span>
        </div>
      </footer>
    `;

    return div;
  }

  mount(parent: HTMLElement = document.body): void {
    if (this.mounted) return;
    parent.appendChild(this.container);
    this.mounted = true;
    this.renderAircraftCarousel();
    this.renderLiveryGrid();
    this.bindEvents();
    this.updateSelection();
  }

  private renderAircraftCarousel(): void {
    const carousel = this.container.querySelector('#aircraft-carousel')!;
    const indicator = this.container.querySelector('#aircraft-indicator')!;

    carousel.innerHTML = '';
    indicator.innerHTML = '';

    this.aircraftTypes.forEach((aircraft, index) => {
      // Carousel slide
      const slide = document.createElement('div');
      slide.className = `menu-slide ${index === this.selectedAircraftIndex ? 'active' : ''}`;
      slide.style.cssText = `
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        padding: 2rem;
        opacity: ${index === this.selectedAircraftIndex ? '1' : '0'};
        transform: translateX(${index === this.selectedAircraftIndex ? '0' : (index > this.selectedAircraftIndex ? '50px' : '-50px')});
        transition: all 400ms cubic-bezier(0.25, 0.46, 0.45, 0.94);
        pointer-events: ${index === this.selectedAircraftIndex ? 'auto' : 'none'};
      `;

      slide.innerHTML = `
        <div style="text-align: center;">
          <p class="menu-subtitle">${aircraft.manufacturer}</p>
          <h3 class="menu-title" style="font-size: 1.75rem; margin: 0.5rem 0;">${aircraft.name}</h3>
          <p class="menu-body" style="color: var(--menu-text-dim); max-width: 400px; margin: 1rem auto 0;">${aircraft.description}</p>
        </div>
      `;
      carousel.appendChild(slide);

      // Indicator dot
      const dot = document.createElement('button');
      dot.className = `menu-aircraft-dot ${index === this.selectedAircraftIndex ? 'active' : ''}`;
      dot.style.cssText = `
        width: 10px;
        height: 10px;
        border-radius: 50%;
        border: none;
        background: ${index === this.selectedAircraftIndex ? 'var(--menu-accent)' : 'var(--menu-border)'};
        cursor: pointer;
        transition: all var(--menu-transition);
      `;
      dot.addEventListener('click', () => this.selectAircraft(index));
      indicator.appendChild(dot);
    });

    // Add carousel styles
    const style = document.createElement('style');
    style.textContent = `
      #aircraft-carousel {
        position: relative;
        height: 280px;
      }
      .menu-slide {
        position: absolute !important;
      }
      .menu-aircraft-dot.active {
        background: var(--menu-accent) !important;
        box-shadow: 0 0 12px var(--menu-accent-glow);
        transform: scale(1.2);
      }
    `;
    carousel.appendChild(style);
  }

  private renderLiveryGrid(): void {
    const grid = this.container.querySelector('#livery-grid')!;
    const aircraft = this.aircraftTypes[this.selectedAircraftIndex];

    grid.innerHTML = '';

    aircraft.liveries.forEach((livery, index) => {
      const card = document.createElement('div');
      card.className = `menu-livery-card ${index === this.selectedLiveryIndex ? 'menu-livery-card--selected' : ''}`;
      card.dataset.liveryIndex = index.toString();

      // Use placeholder if thumbnail doesn't exist
      const thumbUrl = this.getThumbnailUrl(livery.thumbnail);

      card.innerHTML = `
        <img class="menu-livery-card__image" src="${thumbUrl}" alt="${livery.name}" loading="lazy" onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 16 9%22><rect fill=%22%231a2332%22 width=%2216%22 height=%229%22/><text x=%2250%22 y=%2250%22 dominant-baseline=%22middle%22 text-anchor=%22middle%22 fill=%22%235a6d82%22 font-size=%221.5%22 font-family=%22monospace%22>LIVERY</text></svg>'">
        <div class="menu-livery-card__overlay">
          <span class="menu-livery-card__name">${livery.name}</span>
        </div>
        <svg class="menu-livery-card__check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
          <polyline points="20 6 9 17 4 12"></polyline>
        </svg>
      `;

      card.addEventListener('click', () => this.selectLivery(index));
      grid.appendChild(card);
    });
  }

  private getThumbnailUrl(path: string): string {
    // Return placeholder since we don't have actual thumbnails
    return `data:image/svg+xml,${encodeURIComponent(`
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 9">
        <defs>
          <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" style="stop-color:#111827"/>
            <stop offset="100%" style="stop-color:#0a0e17"/>
          </linearGradient>
        </defs>
        <rect fill="url(#bg)" width="16" height="9"/>
        <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#5a6d82" font-size="1.2" font-family="monospace" font-weight="bold">${this.getLiveryInitial(path)}</text>
      </svg>
    `)}`;
  }

  private getLiveryInitial(path: string): string {
    const name = path.split('/').pop()?.split('.')[0] || 'LIV';
    return name.slice(-3).toUpperCase();
  }

  private selectAircraft(index: number): void {
    if (index === this.selectedAircraftIndex) return;
    this.selectedAircraftIndex = index;
    this.selectedLiveryIndex = 0; // Reset livery selection
    this.renderAircraftCarousel();
    this.renderLiveryGrid();
    this.updateSelection();
  }

  private selectLivery(index: number): void {
    if (index === this.selectedLiveryIndex) return;
    this.selectedLiveryIndex = index;
    this.renderLiveryGrid();
    this.updateSelection();
  }

  private updateSelection(): void {
    const aircraft = this.aircraftTypes[this.selectedAircraftIndex];

    // Update specs
    const specsGrid = this.container.querySelector('#specs-grid')!;
    specsGrid.innerHTML = Object.entries(aircraft.specs).map(([key, value]) => `
      <div style="padding: 0.75rem; background: var(--menu-bg); border: 1px solid var(--menu-border); border-radius: var(--menu-radius);">
        <div class="menu-caption" style="margin-bottom: 0.25rem; text-transform: uppercase;">${key.replace(/([A-Z])/g, ' $1').trim()}</div>
        <div class="menu-mono" style="font-size: 0.875rem; color: var(--menu-text);">${value}</div>
      </div>
    `).join('');

    // Update livery count
    this.container.querySelector('#livery-count')!.textContent = `${this.selectedLiveryIndex + 1} / ${aircraft.liveries.length}`;
  }

  private bindEvents(): void {
    // Back button
    this.container.querySelector('#btn-back')!.addEventListener('click', () => this.callbacks.onBack());

    // Confirm button
    this.container.querySelector('#btn-confirm')!.addEventListener('click', () => {
      const aircraft = this.aircraftTypes[this.selectedAircraftIndex];
      const livery = aircraft.liveries[this.selectedLiveryIndex];
      this.callbacks.onSelect({ aircraft, livery });
    });

    // Keyboard navigation
    const handleKeyDown = (e: KeyboardEvent) => {
      switch (e.key) {
        case 'Escape':
          this.callbacks.onBack();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          this.selectAircraft(Math.max(0, this.selectedAircraftIndex - 1));
          break;
        case 'ArrowRight':
          e.preventDefault();
          this.selectAircraft(Math.min(this.aircraftTypes.length - 1, this.selectedAircraftIndex + 1));
          break;
        case 'ArrowUp':
          e.preventDefault();
          this.selectLivery(Math.max(0, this.selectedLiveryIndex - 1));
          break;
        case 'ArrowDown':
          e.preventDefault();
          this.selectLivery(Math.min(this.aircraftTypes[this.selectedAircraftIndex].liveries.length - 1, this.selectedLiveryIndex + 1));
          break;
        case 'Enter':
          e.preventDefault();
          const selectedAircraft = this.aircraftTypes[this.selectedAircraftIndex];
          const selectedLivery = selectedAircraft.liveries[this.selectedLiveryIndex];
          this.callbacks.onSelect({ aircraft: selectedAircraft, livery: selectedLivery });
          break;
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    (this.container as any)._keyHandler = handleKeyDown;
  }

  unmount(): void {
    if (!this.mounted) return;
    const handler = (this.container as any)._keyHandler;
    if (handler) document.removeEventListener('keydown', handler);
    this.container.remove();
    this.mounted = false;
  }

  isMounted(): boolean {
    return this.mounted;
  }
}