// Dialogs that a screen opens with one line and waits for (HT-25):
//
//   const { confirmed, reason } = await dialogs.confirm({ title: '¿Cancelar la solicitud?', reason: 'optional' });
//   if (confirmed) ...
//   await dialogs.showBlocked({ title: 'No se puede eliminar este proyecto', items: error.items });
//
// The `DialogHost` mounted in the root layout draws the one that is current. If a second one is asked while
// one is open, it waits its turn.
import type { EntidadSugerencia, ErrorItem, Sugerencia } from '@inventario/shared';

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

export interface PasswordOptions {
  title: string;
  description?: string;
  label: string;
  placeholder?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  /** Shows the requirements of a new password (the temporary one of Usuarios). */
  requirements?: boolean;
  /** The field of the error of the API that is this one (`contrasena`, `contrasenaAdministrador`). */
  field: string;
  /**
   * Does the action with the password. If it throws an `ApiError`, its message goes under the field and the dialog
   * stays open, so the person can correct it; if it finishes, the dialog closes.
   */
  submit: (password: string) => Promise<void>;
}

export interface TextOptions {
  title: string;
  description?: string;
  label: string;
  placeholder?: string;
  /** What the field starts with (renaming a value). */
  initialValue?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** The field of the error of the API that is this one (`nombre`). */
  field: string;
  /** The message of a text that is not valid, or null. Without it only an empty text is refused. */
  validate?: (text: string) => string | null;
  /** The field suggests the values that already exist (HU-06): the box under it and the warning of a similar one. */
  sugerencias?: { entidad: EntidadSugerencia; dependenciaId?: number };
  /**
   * A first field to choose the dependencia the text belongs to (an area, HU-48). It is an existing dependencia of the
   * list: what is typed has to be chosen from the suggestions. Its id is what `sugerencias` uses to search the areas
   * of that dependencia, and the second argument of `submit`.
   */
  dependencia?: {
    label: string;
    /** The field of the error of the API that is this one (`dependenciaId`). */
    field: string;
    /** The dependencia that is already chosen when the dialog opens (the list is filtered by it). */
    initial?: Sugerencia;
  };
  /**
   * Does the action with the text (trimmed) and, if the dialog asks for it, the id of the dependencia chosen. If it
   * throws an `ApiError`, its message goes under the field and the dialog stays open, so the person can correct it;
   * if it finishes, the dialog closes.
   */
  submit: (text: string, dependenciaId?: number) => Promise<void>;
}

export type ActiveDialog =
  | { kind: 'confirm'; options: ConfirmOptions; resolve: (result: ConfirmResult) => void }
  | { kind: 'blocked'; options: BlockedOptions; resolve: () => void }
  | { kind: 'password'; options: PasswordOptions; resolve: (done: boolean) => void }
  | { kind: 'text'; options: TextOptions; resolve: (done: boolean) => void };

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

  /** Asks for a password and does the action with it; resolves `true` if the action was done, `false` if cancelled. */
  askPassword(options: PasswordOptions): Promise<boolean> {
    return new Promise((resolve) => {
      this.#queue.push({ kind: 'password', options, resolve });
    });
  }

  /** Asks for a text and does the action with it; resolves `true` if the action was done, `false` if cancelled. */
  askText(options: TextOptions): Promise<boolean> {
    return new Promise((resolve) => {
      this.#queue.push({ kind: 'text', options, resolve });
    });
  }

  /** Closes the current one. Called by the dialogs themselves. */
  settle(result?: ConfirmResult | boolean): void {
    const dialog = this.#queue.shift();
    if (!dialog) return;
    if (dialog.kind === 'confirm') {
      dialog.resolve(typeof result === 'object' ? result : { confirmed: false });
    } else if (dialog.kind === 'password' || dialog.kind === 'text')
      dialog.resolve(result === true);
    else dialog.resolve();
  }
}

export const dialogs = new DialogStore();
