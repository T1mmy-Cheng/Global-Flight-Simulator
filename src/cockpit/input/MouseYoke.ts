/**
 * MouseYoke - Click-and-drag virtual flight yoke on viewport
 *
 * Horizontal drag -> aileron (-1 left, +1 right)
 * Vertical drag   -> elevator (+1 pull down / nose up, -1 push up / nose down)
 */

export interface MouseYokeValues {
  aileron: number;
  elevator: number;
  active: boolean;
}

export class MouseYoke {
  private element: HTMLElement;
  private enabled = true;
  private dragging = false;
  private startX = 0;
  private startY = 0;
  private aileron = 0;
  private elevator = 0;
  private readonly sensitivityPx: number;

  constructor(element: HTMLElement, sensitivityPx: number = 140) {
    this.element = element;
    this.sensitivityPx = sensitivityPx;
    this.bindEvents();
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.dragging = false;
      this.aileron = 0;
      this.elevator = 0;
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  getValues(): MouseYokeValues {
    return {
      aileron: this.aileron,
      elevator: this.elevator,
      active: this.dragging && this.enabled,
    };
  }

  private bindEvents(): void {
    this.element.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerUp);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.enabled || e.button !== 0) return;
    this.dragging = true;
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.aileron = 0;
    this.elevator = 0;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging || !this.enabled) return;
    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    this.aileron = Math.max(-1, Math.min(1, dx / this.sensitivityPx));
    // Pulling mouse down (+dy) pulls back on yoke (+elevator / nose up)
    this.elevator = Math.max(-1, Math.min(1, dy / this.sensitivityPx));
  };

  private onPointerUp = (): void => {
    if (!this.dragging) return;
    this.dragging = false;
    this.aileron = 0;
    this.elevator = 0;
  };

  destroy(): void {
    this.element.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerUp);
  }
}
