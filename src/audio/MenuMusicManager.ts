/**
 * Menu Music Manager
 * Handles background music on start screen and menus
 * - Attempts to play immediately on page load (respects autoplay policy)
 * - Loops continuously on all menu screens
 * - Fades out when simulation starts (loading page ends)
 * - Resumes when returning to menus
 * - Syncs with simulation pause state
 */

export class MenuMusicManager {
  private audio: HTMLAudioElement | null = null;
  private audioCtx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  public is_clicked = false;
  private in_menu = true;
  private targetVolume = 1.0;
  private currentVolume = 0;
  private fadeInterval: number | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      console.log('[MenuMusicManager] AudioContext created, state:', this.audioCtx.state);

      this.gainNode = this.audioCtx.createGain();
      this.gainNode.gain.value = 0;
      this.gainNode.connect(this.audioCtx.destination);

      this.audio = new Audio();
      this.audio.loop = true;
      this.audio.preload = 'auto';
      this.audio.crossOrigin = 'anonymous';

      try {
        this.sourceNode = this.audioCtx.createMediaElementSource(this.audio);
        this.sourceNode.connect(this.gainNode);
        console.log('[MenuMusicManager] Audio graph connected');
      } catch (e) {
        console.warn('[MenuMusicManager] Web Audio API failed, using fallback:', e);
        this.sourceNode = null;
        // Fallback: control volume directly on audio element
        this.audio.volume = 0;
      }

      this.resumeAudioContext();

      // Global listeners: ONLY resume audio context for autoplay policy
      // Do NOT set is_clicked or play music here - that's done by menu button clicks
      const resumeAudioContextOnInteraction = () => {
        console.log('[MenuMusicManager] User interaction detected, resuming audio context');
        void this.resumeAudioContext();
      };
      document.addEventListener('pointerdown', resumeAudioContextOnInteraction, { passive: true, once: true });
      document.addEventListener('keydown', resumeAudioContextOnInteraction, { once: true });
      document.addEventListener('touchstart', resumeAudioContextOnInteraction, { passive: true, once: true });

      this.tryPlayImmediately();
    }
  }

  private async resumeAudioContext(): Promise<void> {
    if (this.audioCtx && (this.audioCtx.state === 'suspended' || this.audioCtx.state === 'interrupted')) {
      try {
        console.log('[MenuMusicManager] Resuming audio context from state:', this.audioCtx.state);
        await this.audioCtx.resume();
        console.log('[MenuMusicManager] AudioContext resumed, new state:', this.audioCtx.state);
      } catch (e) {
        console.warn('[MenuMusicManager] Failed to resume audio context:', e);
      }
    }
  }

  private tryPlayImmediately(): void {
    if (!this.audio) return;
    this.audio.play().catch(() => {});
  }

  private checkAndPlay(): void {
    if (this.is_clicked && this.in_menu && this.audio) {
      if (this.audio.paused) {
        this.fadeIn();
      }
    }
  }

  setInMenu(inMenu: boolean): void {
    this.in_menu = inMenu;
    this.checkAndPlay();
    if (!inMenu && this.audio && !this.audio.paused) {
      this.fadeOut();
    }
  }

  getIsClicked(): boolean {
    return this.is_clicked;
  }

  getInMenu(): boolean {
    return this.in_menu;
  }

  setSource(src: string): void {
    if (this.audio) {
      this.audio.src = src;
      this.audio.load();
    }
  }

  setVolume(volume: number): void {
    this.targetVolume = Math.max(0, Math.min(1, volume));
    if (this.gainNode && !this.fadeInterval) {
      this.gainNode.gain.value = this.targetVolume;
    }
    // Fallback: also set audio element volume directly
    if (this.audio && this.sourceNode === null) {
      this.audio.volume = this.targetVolume;
    }
  }

  private fadeIn(duration = 2000): void {
    if (!this.gainNode || this.fadeInterval) return;
    if (this.gainNode.gain.value >= this.targetVolume * 0.98) {
      console.log('[MenuMusicManager] fadeIn: already at target volume');
      return;
    }

    console.log('[MenuMusicManager] fadeIn: starting, targetVolume:', this.targetVolume, 'gainNode:', !!this.gainNode, 'sourceNode:', !!this.sourceNode);
    this.currentVolume = 0;
    this.gainNode.gain.value = 0;

    this.resumeAudioContext();

    const startFadeIn = () => {
      console.log('[MenuMusicManager] fadeIn: startFadeIn called, audio:', !!this.audio, 'paused:', this.audio?.paused, 'readyState:', this.audio?.readyState);
      this.audio?.play().catch((e) => console.warn('[MenuMusicManager] play failed:', e));

      const startTime = Date.now();
      this.fadeInterval = window.setInterval(() => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        this.currentVolume = this.targetVolume * eased;
        if (this.gainNode) {
          this.gainNode.gain.value = this.currentVolume;
        }
        // Fallback: also set audio element volume directly
        if (this.audio && this.sourceNode === null) {
          this.audio.volume = this.currentVolume;
        }
        console.log('[MenuMusicManager] fadeIn: progress:', progress, 'currentVolume:', this.currentVolume, 'gainNode.gain:', this.gainNode?.gain.value, 'audio.volume:', this.audio?.volume);

        if (progress >= 1) {
          this.clearFade();
        }
      }, 16);
    };

    if (this.audio && this.audio.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
      const onCanPlay = () => {
        console.log('[MenuMusicManager] Audio can play through, starting fadeIn');
        this.audio!.removeEventListener('canplaythrough', onCanPlay);
        startFadeIn();
      };
      this.audio.addEventListener('canplaythrough', onCanPlay, { once: true });
    } else {
      startFadeIn();
    }
  }

  fadeOut(duration = 1500): Promise<void> {
    return new Promise((resolve) => {
      if (!this.gainNode || this.fadeInterval) {
        resolve();
        return;
      }

      const startVolume = this.gainNode.gain.value;
      const startTime = Date.now();

      this.fadeInterval = window.setInterval(() => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / duration, 1);
        const eased = Math.pow(progress, 2);
        this.currentVolume = startVolume * (1 - eased);
        if (this.gainNode) {
          this.gainNode.gain.value = this.currentVolume;
        }
        // Fallback: also set audio element volume directly
        if (this.audio && this.sourceNode === null) {
          this.audio.volume = this.currentVolume;
        }

        if (progress >= 1) {
          this.clearFade();
          resolve();
        }
      }, 16);
    });
  }

  private clearFade(): void {
    if (this.fadeInterval) {
      clearInterval(this.fadeInterval);
      this.fadeInterval = null;
    }
  }

  async play(): Promise<void> {
    console.log('[MenuMusicManager] play() called, is_clicked:', this.is_clicked, 'in_menu:', this.in_menu, 'audio:', !!this.audio, 'gainNode:', !!this.gainNode, 'sourceNode:', !!this.sourceNode, 'audioCtx:', !!this.audioCtx, 'audioCtx.state:', this.audioCtx?.state, 'audio.paused:', this.audio?.paused, 'audio.readyState:', this.audio?.readyState);
    await this.resumeAudioContext();
    console.log('[MenuMusicManager] after resumeAudioContext, audioCtx.state:', this.audioCtx?.state);
    if (this.audio) {
      this.gainNode!.gain.value = 0;
      console.log('[MenuMusicManager] gainNode.gain.value set to 0, sourceNode:', !!this.sourceNode);
      if (this.sourceNode === null) {
        this.audio.volume = 0;
        console.log('[MenuMusicManager] Fallback: audio.volume set to 0');
      }
      // Fallback: also set audio element volume directly
      if (this.sourceNode === null) {
        this.audio.volume = 0;
      }

      const playAudio = () => {
        console.log('[MenuMusicManager] Playing audio, gain:', this.gainNode?.gain.value, 'audio.paused:', this.audio?.paused, 'audio.readyState:', this.audio?.readyState);
        const promise = this.audio!.play();
        if (promise) {
          promise.then(() => {
            console.log('[MenuMusicManager] Audio play() succeeded');
          }).catch((e) => {
            console.warn('[MenuMusicManager] Autoplay blocked:', e);
          });
        };
      };

      if (this.audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) {
        playAudio();
        this.fadeIn();
      } else {
        const onCanPlay = () => {
          console.log('[MenuMusicManager] Audio can play through');
          this.audio!.removeEventListener('canplaythrough', onCanPlay);
          if (this.audio!.paused) {
            this.audio!.play().catch((e) => {
              console.warn('[MenuMusicManager] Autoplay blocked on canplaythrough:', e);
            });
          }
          // Audio ready, fade in
          this.fadeIn();
        };
        this.audio.addEventListener('canplaythrough', onCanPlay, { once: true });
        playAudio();
      }
    // Don't call checkAndPlay() here - fadeIn is handled above
  }
  }

  pause(): Promise<void> {
    console.log('[MenuMusicManager] pause() called');
    if (this.gainNode && this.gainNode.gain.value > 0) {
      return this.fadeOut();
    }
    return Promise.resolve();
  }

  async resume(): Promise<void> {
    console.log('[MenuMusicManager] resume() called, in_menu:', this.in_menu, 'is_clicked:', this.is_clicked);
    this.in_menu = true;
    await this.resumeAudioContext();
    this.checkAndPlay();
  }

  stop(): Promise<void> {
    console.log('[MenuMusicManager] stop() called');
    this.in_menu = false;
    const finishStop = () => {
      if (this.gainNode) this.gainNode.gain.value = 0;
      if (this.audio && this.sourceNode === null) this.audio.volume = 0;
      if (this.audio) {
        this.audio.pause();
        this.audio.currentTime = 0;
      }
    };
    if (this.gainNode && this.gainNode.gain.value > 0) {
      return this.fadeOut().then(finishStop);
    }
    finishStop();
    return Promise.resolve();
  }

  async setSimulationPaused(paused: boolean): Promise<void> {
    if (paused) {
      if (this.gainNode && this.gainNode.gain.value > 0) {
        this.fadeOut(500);
      }
    } else {
      await this.resumeAudioContext();
      if (this.is_clicked && this.in_menu) {
        this.fadeIn(500);
      }
    }
  }

  getState(): { playing: boolean; volume: number; currentTime: number; duration: number } {
    return {
      playing: this.audio !== null && !this.audio.paused && (this.gainNode?.gain.value ?? 0) > 0,
      volume: this.currentVolume,
      currentTime: this.audio?.currentTime ?? 0,
      duration: this.audio?.duration ?? 0,
    };
  }

  destroy(): void {
    this.clearFade();
    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    if (this.gainNode) {
      this.gainNode.disconnect();
      this.gainNode = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close();
      this.audioCtx = null;
    }
    if (this.audio) {
      this.audio.pause();
      this.audio = null;
    }
  }
}

export const menuMusicManager = new MenuMusicManager();