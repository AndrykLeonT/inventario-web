import { prefiereMenosMovimiento } from '#lib/animaciones.ts';

// Brief notices that disappear by themselves ("Cambios guardados", HT-25). The screens call
// `toast.success('Cambios guardados')`; the `Toaster` mounted in the root layout draws them.
export type ToastTone = 'success' | 'error';

export interface Toast {
  id: number;
  tone: ToastTone;
  message: string;
  /** Second line, such as the code of an unexpected error ("Código: ..."). */
  detail?: string;
  /** It is fading out (HT-30). */
  saliendo?: boolean;
}

export interface ToastOptions {
  detail?: string;
  /** How long it stays. 0 keeps it until the person closes it. */
  durationMs?: number;
}

/** The green notice lasts 4 s; the red one 8 s, because it has more to read. */
export const DEFAULT_DURATION: Record<ToastTone, number> = { success: 4000, error: 8000 };

class ToastStore {
  items = $state<Toast[]>([]);
  #nextId = 1;
  #timers = new Map<number, ReturnType<typeof setTimeout>>();

  show(tone: ToastTone, message: string, options: ToastOptions = {}): number {
    const id = this.#nextId++;
    this.items.push({ id, tone, message, detail: options.detail });
    const duration = options.durationMs ?? DEFAULT_DURATION[tone];
    if (duration > 0)
      this.#timers.set(
        id,
        setTimeout(() => this.dismiss(id), duration),
      );
    return id;
  }

  success(message: string, options?: ToastOptions): number {
    return this.show('success', message, options);
  }

  error(message: string, options?: ToastOptions): number {
    return this.show('error', message, options);
  }

  dismiss(id: number): void {
    clearTimeout(this.#timers.get(id));
    this.#timers.delete(id);
    const item = this.items.find((toast) => toast.id === id);
    if (!item || prefiereMenosMovimiento()) return this.#quitar(id);
    item.saliendo = true;
    this.#timers.set(
      id,
      setTimeout(() => this.#quitar(id), 200),
    );
  }

  #quitar(id: number): void {
    this.#timers.delete(id);
    this.items = this.items.filter((toast) => toast.id !== id);
  }

  clear(): void {
    for (const id of [...this.#timers.keys()]) clearTimeout(this.#timers.get(id));
    this.#timers.clear();
    this.items = [];
  }
}

export const toast = new ToastStore();
