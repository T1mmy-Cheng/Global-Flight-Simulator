/**
 * Event Bus
 * 
 * Decoupled event communication between modules.
 */

type EventHandler = (payload: unknown) => void;

export class EventBus {
  private handlers = new Map<string, Set<EventHandler>>();
  private onceHandlers = new Map<string, Set<EventHandler>>();
  
  on(event: string, handler: EventHandler): () => void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler);
    return () => this.off(event, handler);
  }
  
  once(event: string, handler: EventHandler): () => void {
    if (!this.onceHandlers.has(event)) {
      this.onceHandlers.set(event, new Set());
    }
    this.onceHandlers.get(event)!.add(handler);
    return () => this.off(event, handler);
  }
  
  off(event: string, handler: EventHandler): void {
    this.handlers.get(event)?.delete(handler);
    this.onceHandlers.get(event)?.delete(handler);
  }
  
  emit(event: string, payload: unknown): void {
    this.handlers.get(event)?.forEach(handler => {
      try {
        handler(payload);
      } catch (e) {
        console.error(`Error in event handler for ${event}:`, e);
        this.emit('error', { message: `Handler error for ${event}`, error: e as Error });
      }
    });
    
    const once = this.onceHandlers.get(event);
    if (once) {
      once.forEach(handler => {
        try {
          handler(payload);
        } catch (e) {
          console.error(`Error in once handler for ${event}:`, e);
        }
      });
      once.clear();
    }
  }
  
  clear(event?: string): void {
    if (event) {
      this.handlers.get(event)?.clear();
      this.onceHandlers.get(event)?.clear();
    } else {
      this.handlers.clear();
      this.onceHandlers.clear();
    }
  }
  
  getHandlerCount(event: string): number {
    return (this.handlers.get(event)?.size ?? 0) + (this.onceHandlers.get(event)?.size ?? 0);
  }
}

export const eventBus = new EventBus();

export function emit(event: string, payload: unknown): void {
  eventBus.emit(event, payload);
}

export function on(event: string, handler: EventHandler): () => void {
  return eventBus.on(event, handler);
}

export function once(event: string, handler: EventHandler): () => void {
  return eventBus.once(event, handler);
}

export function off(event: string, handler: EventHandler): void {
  eventBus.off(event, handler);
}