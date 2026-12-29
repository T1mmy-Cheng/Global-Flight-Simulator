/**
 * Cesium access-token setup shown before airport selection.
 */

import './styles.css';

export interface CesiumTokenScreenCallbacks {
  onSubmit: (token: string) => void;
  onBack: () => void;
}

export class CesiumTokenScreen {
  private container: HTMLElement;
  private callbacks: CesiumTokenScreenCallbacks;
  private mounted = false;

  constructor(callbacks: CesiumTokenScreenCallbacks) {
    this.callbacks = callbacks;
    this.container = this.createContainer();
  }

  private createContainer(): HTMLElement {
    const div = document.createElement('div');
    div.className = 'menu-root menu-fade-in cesium-token-screen';
    div.innerHTML = `
      <div class="menu-bg-layer">
        <div class="menu-bg-photo" aria-hidden="true"></div>
        <div class="menu-bg-overlay"></div>
        <div class="menu-grid"></div>
        <div class="menu-glow-orbs"></div>
      </div>

      <main class="cesium-token-card" aria-labelledby="cesium-token-title">
        <button id="btn-token-back" class="cesium-token-back" type="button" aria-label="Back to start">← Back</button>
        <p class="menu-subtitle">One-time setup</p>
        <h1 id="cesium-token-title" class="menu-title">Connect Cesium Ion</h1>
        <p class="menu-body cesium-token-intro">
          A Cesium Ion access token is required to load worldwide terrain and imagery.
        </p>

        <div class="cesium-token-local-note" role="note">
          <strong>Private by default</strong>
          <span>Your token is stored only in this browser's local storage. It is not sent to or stored by this project.</span>
        </div>

        <form id="cesium-token-form" novalidate>
          <label class="cesium-token-label" for="cesium-token-input">Cesium Ion access token</label>
          <input
            id="cesium-token-input"
            class="cesium-token-input"
            type="password"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            placeholder="Paste your token here"
            aria-describedby="cesium-token-error"
          />
          <p id="cesium-token-error" class="cesium-token-error" role="alert"></p>
          <button id="btn-token-save" class="menu-btn menu-btn--primary cesium-token-submit" type="submit">
            Save token and continue
          </button>
        </form>

        <section class="cesium-token-tutorial" aria-labelledby="cesium-token-tutorial-title">
          <h2 id="cesium-token-tutorial-title">Get a token in about a minute</h2>
          <ol>
            <li>Open <a href="https://cesium.com/ion/signin" target="_blank" rel="noopener noreferrer">cesium.com/ion</a> and sign in or create a free account.</li>
            <li>Open <strong>Access Tokens</strong> from the Cesium Ion dashboard.</li>
            <li>Select <strong>Create token</strong>, give it a name, and keep the default permissions.</li>
            <li>Copy the token, paste it above, and select <strong>Save token and continue</strong>.</li>
          </ol>
          <a class="cesium-token-help-link" href="https://cesium.com/learn/ion/cesium-ion-access-tokens/" target="_blank" rel="noopener noreferrer">
            Read the official access-token guide
          </a>
        </section>
      </main>
    `;

    const form = div.querySelector('#cesium-token-form') as HTMLFormElement;
    const input = div.querySelector('#cesium-token-input') as HTMLInputElement;
    const error = div.querySelector('#cesium-token-error') as HTMLElement;
    const back = div.querySelector('#btn-token-back') as HTMLButtonElement;

    back.addEventListener('click', () => this.callbacks.onBack());
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const token = input.value.trim();
      if (!token || token === 'YOUR_CESIUM_ION_TOKEN_HERE' || /^<.*>$/.test(token)) {
        error.textContent = 'Enter a valid Cesium Ion access token.';
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      error.textContent = '';
      input.removeAttribute('aria-invalid');
      this.callbacks.onSubmit(token);
    });

    input.addEventListener('input', () => {
      error.textContent = '';
      input.removeAttribute('aria-invalid');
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
