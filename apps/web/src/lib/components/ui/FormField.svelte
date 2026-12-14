<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import Label from './Label.svelte';

  // Label, control, help and error of one field. The control receives the ids it needs, so that the screen
  // reader announces the label, the help and the error:
  //   <FormField id="ip" label="Dirección IP" error={errors.ip} required>
  //     {#snippet control(field)}<Input {...field} bind:value={ip} />{/snippet}
  //   </FormField>
  interface FieldProps {
    id: string;
    invalid: boolean;
    'aria-describedby': string | undefined;
  }

  interface Props {
    id: string;
    label: string;
    required?: boolean;
    hint?: string;
    error?: string;
    control: Snippet<[FieldProps]>;
  }

  let { id, label, required = false, hint, error, control }: Props = $props();

  const hintId = $derived(`${id}-hint`);
  const errorId = $derived(`${id}-error`);
  const describedBy = $derived([hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined);
</script>

<div>
  <Label for={id} {required}>{label}</Label>
  {@render control({ id, invalid: Boolean(error), 'aria-describedby': describedBy })}
  {#if hint && !error}
    <p id={hintId} class="mt-1.5 text-xs text-muted">{hint}</p>
  {/if}
  {#if error}
    <p id={errorId} class="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-danger">
      <Icon name="alerta" size={14} strokeWidth={2} />
      <span>{error}</span>
    </p>
  {/if}
</div>
