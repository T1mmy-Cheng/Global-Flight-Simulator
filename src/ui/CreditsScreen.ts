/**
 * Credits and third-party attribution page.
 */

import './styles.css';

export interface CreditsScreenCallbacks {
  onBack: () => void;
}

export class CreditsScreen {
  private container: HTMLElement;
  private callbacks: CreditsScreenCallbacks;
  private mounted = false;

  constructor(callbacks: CreditsScreenCallbacks) {
    this.callbacks = callbacks;
    this.container = this.createContainer();
  }

  private createContainer(): HTMLElement {
    const div = document.createElement('div');
    div.className = 'menu-root menu-fade-in credits-screen';
    div.innerHTML = `
      <div class="menu-bg-layer">
        <div class="menu-bg-photo" aria-hidden="true"></div>
        <div class="menu-bg-overlay"></div>
        <div class="menu-grid"></div>
        <div class="menu-glow-orbs"></div>
      </div>

      <main class="credits-card" aria-labelledby="credits-title">
        <button id="btn-credits-back" class="credits-back" type="button" aria-label="Back to start">← Back</button>
        <p class="menu-subtitle">Acknowledgements</p>
        <h1 id="credits-title" class="menu-title">Credits</h1>
        <p class="menu-body credits-intro">
          Global Flight Simulator is made possible by open technologies, public geographic data,
          and the aircraft and audio assets included in this project.
        </p>

        <div class="credits-grid">
          <section class="credits-section">
            <h2>Development</h2>
            <p>Global Flight Simulator project contributors and development team.</p>
          </section>

          <section class="credits-section">
            <h2>Rendering &amp; geospatial</h2>
            <p><a href="https://cesium.com/" target="_blank" rel="noopener noreferrer">CesiumJS</a> — 3D globe, terrain, imagery, and geospatial rendering.</p>
            <p><a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a> — geographic map data.</p>
          </section>

          <section class="credits-section">
            <h2>Libraries &amp; tools</h2>
            <p><a href="https://typescriptlang.org/" target="_blank" rel="noopener noreferrer">TypeScript</a>, <a href="https://vite.dev/" target="_blank" rel="noopener noreferrer">Vite</a>, <a href="https://glmatrix.net/" target="_blank" rel="noopener noreferrer">gl-matrix</a>, and the other packages listed in this project's dependencies.</p>
          </section>

          <section class="credits-section">
            <h2>Simulation assets</h2>
            <p>Boeing 787-9 aircraft model, textures, and associated audio assets are used according to their included licenses or usage terms.</p>
          </section>

          <section class="credits-section">
            <h2>Data &amp; imagery</h2>
            <p>Airport, runway, and navigation data are derived from the source datasets stored with this project. Terrain and imagery providers retain their respective copyrights and terms.</p>
          </section>

          <section class="credits-section credits-disclaimer">
            <h2>Important notice</h2>
            <p>This project is an independent flight simulation for educational and entertainment purposes. It is not affiliated with or endorsed by Boeing or Cesium.</p>
          </section>
        </div>
      </main>
    `;

    div.querySelector('#btn-credits-back')?.addEventListener('click', () => {
      this.callbacks.onBack();
    });

    return div;
  }

  mount(parent: HTMLElement = document.body): void {
    if (this.mounted) return;
    parent.appendChild(this.container);
    this.mounted = true;
  }

  unmount(): void {
    if (!this.mounted) return;
    this.container.remove();
    this.mounted = false;
  }
}
