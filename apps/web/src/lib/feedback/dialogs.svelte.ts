// Dialogs that a screen opens with one line and waits for (HT-25):
//
//   const { confirmed, reason } = await dialogs.confirm({ title: '¿Cancelar la solicitud?', reason: 'optional' });
//   if (confirmed) ...
//   await dialogs.showBlocked({ title: 'No se puede eliminar este proyecto', items: error.items });
//
// The `DialogHost` mounted in the root layout draws the one that is current. If a second one is asked while
// one is open, it waits its turn.
import type { ErrorItem } from '@inventario/shared';

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** `danger` is the red button of the destructive actions (Eliminar). */
  tone?: 'primary' | 'danger';
  /** Whether the person is asked for a reason, and whether the action needs it. */
  reason?: 'none' | 'optional' | 'required';
  reasonLabel?: string;
}

export interface ConfirmResult {
  confirmed: boolean;
  /** Trimmed; undefined when no reason was asked for or it was left empty. */
  reason?: string;
}

export interface BlockedOptions {
  title: string;
  description?: string;
  items?: ErrorItem[];
  closeLabel?: string;
}

export type ActiveDialog =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (result: ConfirmResult) => void }
  | { kind: 'blocked'; options: BlockedOptions; resolve: () => void };

class DialogStore {
  #queue = $state<ActiveDialog[]>([]);

  /** The dialog that is on screen. */
  get current(): ActiveDialog | undefined {
    return this.#queue[0];
  }

  confirm(options: ConfirmOptions): Promise<ConfirmResult> {
    return new Promise((resolve) => {
      this.#queue.push({ kind: 'confirm', options, resolve });
    });
  }

  showBlocked(options: BlockedOptions): Promise<void> {
    return new Promise((resolve) => {
      this.#queue.push({ kind: 'blocked', options, resolve });
    });
  }

  /** Closes the current one. Called by the dialogs themselves. */
  settle(result?: ConfirmResult): void {
    const dialog = this.#queue.shift();
    if (!dialog) return;
    if (dialog.kind === 'confirm') dialog.resolve(result ?? { confirmed: false });
    else dialog.resolve();
  }
}

export const dialogs = new DialogStore();
