<script lang="ts">
  import {
    NOMBRE_COMPLETO_MAX,
    ROLES,
    ROL_DESCRIPCION,
    ROL_ETIQUETA,
    USUARIO_MAX,
    USUARIO_MIN,
    esRol,
    validarContrasena,
    validarNombreCompleto,
    validarNombreUsuario,
    type Rol,
  } from '@inventario/shared';
  import type { Snippet } from 'svelte';
  import { ApiError } from '#lib/api/client.ts';
  import type { UsuarioFila } from '#lib/usuarios.ts';
  import Alert from '../ui/Alert.svelte';
  import Button from '../ui/Button.svelte';
  import FormField from '../ui/FormField.svelte';
  import Input from '../ui/Input.svelte';
  import PasswordInput from '../ui/PasswordInput.svelte';
  import RequisitosContrasena from '../ui/RequisitosContrasena.svelte';
  import Select from '../ui/Select.svelte';

  // The form of a user (design Usr-Form, HU-03, D-72, D-106): new, or edited. It only collects and shows; calling
  // the API is the business of the screen. When editing, the name of user is not changed here (D-82), and the role
  // of the person's own account is not either. Taking the role of administrator from another one asks for that
  // administrator's password (D-106).
  export interface DatosUsuario {
    nombreCompleto: string;
    usuario: string;
    rol: Rol;
    contrasena: string;
    contrasenaAdministrador: string;
  }

  interface Props {
    modo: 'nuevo' | 'editar';
    /** The user that is edited. */
    usuario?: UsuarioFila;
    /** It is the person's own account: the role stays as it is. */
    esPropio?: boolean;
    /** Saves. It throws `ApiError`; its `fields` say which field is wrong. */
    onSubmit: (datos: DatosUsuario) => Promise<void>;
    onCancel: () => void;
    /** What goes between the fields and the buttons (the "Cuenta" block of the edition). */
    children?: Snippet;
  }

  let { modo, usuario, esPropio = false, onSubmit, onCancel, children }: Props = $props();

  // The fields start from the user that is edited and are the person's from then on: the screen draws the form
  // once the user is loaded, so the initial value is the one wanted.
  /* svelte-ignore state_referenced_locally */
  let nombreCompleto = $state(usuario?.nombreCompleto ?? '');
  /* svelte-ignore state_referenced_locally */
  let nombreUsuario = $state(usuario?.usuario ?? '');
  /* svelte-ignore state_referenced_locally */
  let rol = $state<string>(usuario?.rol ?? '');
  let contrasena = $state('');
  let contrasenaAdministrador = $state('');
  let enviando = $state(false);
  let errores = $state<Partial<Record<keyof DatosUsuario | 'general', string>>>({});

  const esNuevo = $derived(modo === 'nuevo');
  const quitaAdministrador = $derived(
    modo === 'editar' && usuario?.rol === 'administrador' && !esPropio && rol !== '' && rol !== usuario.rol,
  );
  const sinCambios = $derived(
    modo === 'editar' && nombreCompleto.trim() === usuario?.nombreCompleto && rol === usuario?.rol,
  );
  const ayudaRol = $derived(esRol(rol) ? ROL_DESCRIPCION[rol] : 'Elige lo que podrá hacer la persona.');

  function validar(): typeof errores {
    const found: typeof errores = {};
    const nombre = validarNombreCompleto(nombreCompleto);
    if (nombre) found.nombreCompleto = nombre;
    if (esNuevo) {
      const login = validarNombreUsuario(nombreUsuario.trim());
      if (login) found.usuario = login;
      const clave = contrasena === '' ? 'Define la contraseña inicial.' : validarContrasena(contrasena);
      if (clave) found.contrasena = clave;
    }
    if (!esRol(rol)) found.rol = 'Elige un rol.';
    if (quitaAdministrador && contrasenaAdministrador === '') {
      found.contrasenaAdministrador = 'Escribe la contraseña de ese administrador.';
    }
    return found;
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (enviando) return;
    errores = validar();
    if (Object.keys(errores).length > 0) return;
    enviando = true;
    try {
      await onSubmit({
        nombreCompleto: nombreCompleto.trim(),
        usuario: nombreUsuario.trim(),
        rol: rol as Rol,
        contrasena,
        contrasenaAdministrador,
      });
    } catch (failure) {
      if (failure instanceof ApiError && failure.fields) {
        errores = { ...failure.fields };
      } else {
        errores = {
          general: failure instanceof ApiError ? failure.message : 'Ocurrió un error inesperado.',
        };
      }
      // A password that the API refused is not kept in the field.
      if (errores.contrasenaAdministrador) contrasenaAdministrador = '';
    } finally {
      enviando = false;
    }
  }
</script>

<form
  onsubmit={submit}
  novalidate
  class="box-border flex w-full flex-col gap-6 rounded-lg border border-line bg-white p-8"
>
  {#if errores.general}<Alert tone="danger">{errores.general}</Alert>{/if}

  <div class="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] items-start gap-x-6 gap-y-5">
    <FormField id="nombre" label="Nombre completo" required error={errores.nombreCompleto}>
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={nombreCompleto}
          placeholder="Nombre y apellidos"
          maxlength={NOMBRE_COMPLETO_MAX}
          autocomplete="off"
        />
      {/snippet}
    </FormField>

    <FormField
      id="usuario"
      label="Usuario"
      required
      error={errores.usuario}
      hint={esNuevo
        ? `Con este nombre inicia sesión (de ${USUARIO_MIN} a ${USUARIO_MAX} caracteres: letras sin acentos, números, punto, guion y guion bajo). La persona puede cambiarlo después desde Mi cuenta.`
        : 'Cada persona lo cambia desde Mi cuenta.'}
    >
      {#snippet control(field)}
        <Input
          {...field}
          bind:value={nombreUsuario}
          placeholder="Ej. jperez"
          disabled={!esNuevo}
          maxlength={USUARIO_MAX}
          autocomplete="off"
          autocapitalize="none"
          spellcheck={false}
        />
      {/snippet}
    </FormField>

    <FormField
      id="rol"
      label="Rol"
      required
      error={errores.rol}
      hint={esPropio ? 'No puedes cambiar tu propio rol.' : ayudaRol}
    >
      {#snippet control(field)}
        <Select {...field} bind:value={rol} disabled={esPropio}>
          {#if rol === ''}<option value="" disabled>Elige un rol</option>{/if}
          {#each ROLES as opcion (opcion)}
            <option value={opcion}>{ROL_ETIQUETA[opcion]}</option>
          {/each}
        </Select>
      {/snippet}
    </FormField>

    {#if esNuevo}
      <FormField
        id="contrasena"
        label="Contraseña inicial"
        required
        error={errores.contrasena}
        hint="La persona la cambia al entrar, desde Mi cuenta."
      >
        {#snippet control(field)}
          <PasswordInput
            {...field}
            size="md"
            bind:value={contrasena}
            placeholder="Define una contraseña"
            autocomplete="new-password"
          />
        {/snippet}
      </FormField>
    {/if}

    {#if quitaAdministrador}
      <FormField
        id="contrasena-administrador"
        label="Contraseña de {usuario?.nombreCompleto}"
        required
        error={errores.contrasenaAdministrador}
        hint="Para quitarle el rol de administrador hace falta su contraseña."
      >
        {#snippet control(field)}
          <PasswordInput
            {...field}
            size="md"
            bind:value={contrasenaAdministrador}
            placeholder="Contraseña del administrador"
            autocomplete="off"
          />
        {/snippet}
      </FormField>
    {/if}
  </div>

  {#if esNuevo}<RequisitosContrasena {contrasena} />{/if}

  {@render children?.()}

  <div class="flex justify-end gap-2 pt-1">
    <Button variant="secondary" onclick={onCancel}>Cancelar</Button>
    <Button type="submit" disabled={sinCambios} espera={enviando && 'Guardando…'}>
      {esNuevo ? 'Crear usuario' : 'Guardar cambios'}
    </Button>
  </div>
</form>
