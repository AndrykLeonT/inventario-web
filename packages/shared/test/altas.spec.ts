// What the web and the API share about the alta of the inventory (HU-07, HU-08): the kinds that have one, the
// validators of the texts and the address of an IP that is or is not inside a segment.
import { describe, expect, it } from 'vitest';
import {
  leerNumero,
  validarCpu,
  validarEspacioDiscoGb,
  validarMemoriaGb,
  validarNumDiscos,
  validarValorCatalogo,
  validarNombreHost,
  validarUbicacion,
  esCidrIpv4,
  esEntidadAlta,
  esIpv4,
  ipEnSegmento,
  validarDireccionIp,
  validarNombreIp,
  validarNombreTipoAsignacion,
} from '../src/altas.js';

describe('the kinds that have an alta', () => {
  it.each([
    'red',
    'vlan',
    'ip',
    'host_fisico',
    'servidor_virtual',
    'proyecto',
    'aplicacion',
    'api',
    'base_datos',
  ])('%s has one', (entidad) => {
    expect(esEntidadAlta(entidad)).toBe(true);
  });
  it.each(['servicio', 'respaldo', 'IP', ''])('%s has none yet', (entidad) => {
    expect(esEntidadAlta(entidad)).toBe(false);
  });
});

describe('the address of an IP', () => {
  it('is required', () => {
    expect(validarDireccionIp('')).toBe('Escribe la dirección IP.');
  });

  it('is an IPv4 address', () => {
    expect(validarDireccionIp('192.0.2.1')).toBeNull();
    for (const mala of [
      '192.0.2',
      '192.0.2.256',
      '192.0.2.1/24',
      '192.0.02.1',
      ' 192.0.2.1',
      'host',
    ]) {
      expect(validarDireccionIp(mala), mala).toBe(
        'Escribe una dirección válida, por ejemplo 192.0.2.1.',
      );
    }
  });
});

describe('the name of an IP and the type of assignment', () => {
  it('the name is optional and has a top', () => {
    expect(validarNombreIp('')).toBeNull();
    expect(validarNombreIp('x'.repeat(150))).toBeNull();
    expect(validarNombreIp('x'.repeat(151))).toBe('El nombre no puede pasar de 150 caracteres.');
  });

  it('the type is required and has a top', () => {
    expect(validarNombreTipoAsignacion('')).toBe('Elige o escribe un tipo de asignación.');
    expect(validarNombreTipoAsignacion('Impresora')).toBeNull();
    expect(validarNombreTipoAsignacion('x'.repeat(151))).toBe(
      'El tipo de asignación no puede pasar de 150 caracteres.',
    );
  });
});

describe('ipEnSegmento', () => {
  it.each([
    ['10.7.1.0', '10.7.1.0/24', true],
    ['10.7.1.255', '10.7.1.0/24', true],
    ['10.7.2.0', '10.7.1.0/24', false],
    ['10.7.0.255', '10.7.1.0/24', false],
    ['10.7.200.9', '10.7.0.0/16', true],
    ['10.8.0.1', '10.7.0.0/16', false],
    ['192.168.1.130', '192.168.1.128/25', true],
    ['192.168.1.127', '192.168.1.128/25', false],
    ['10.7.1.9', '10.7.1.9/32', true],
    ['10.7.1.10', '10.7.1.9/32', false],
    ['255.255.255.255', '0.0.0.0/0', true],
    ['1.2.3.4', '0.0.0.0/0', true],
    ['255.255.255.255', '255.255.255.0/24', true],
    // an address that is not one, or a segment that is not one, is never inside
    ['10.7.1', '10.7.1.0/24', false],
    ['10.7.1.9', '10.7.1.0', false],
    ['10.7.1.9', '10.7.1.0/33', false],
    ['', '', false],
  ])('%s in %s → %s', (direccion, cidr, esperado) => {
    expect(ipEnSegmento(direccion, cidr)).toBe(esperado);
  });

  it('agrees with the formats of the database', () => {
    expect(esIpv4('10.7.1.9')).toBe(true);
    expect(esCidrIpv4('10.7.1.0/24')).toBe(true);
    expect(esCidrIpv4('10.7.1.0/33')).toBe(false);
  });
});

describe('the name and the location of a host', () => {
  it('the name or domain is required and has the top of the column', () => {
    expect(validarNombreHost('')).toBe('Escribe el nombre o el dominio.');
    expect(validarNombreHost('host-01.ejemplo.test')).toBeNull();
    expect(validarNombreHost('x'.repeat(255))).toBeNull();
    expect(validarNombreHost('x'.repeat(256))).toBe('El nombre no puede pasar de 255 caracteres.');
  });

  it('the location is optional and has a top', () => {
    expect(validarUbicacion('')).toBeNull();
    expect(validarUbicacion('x'.repeat(150))).toBeNull();
    expect(validarUbicacion('x'.repeat(151))).toBe(
      'La ubicación no puede pasar de 150 caracteres.',
    );
  });
});

describe('the numbers of a virtual server', () => {
  it('the CPU is a whole number above 0', () => {
    expect(validarCpu(1)).toBeNull();
    expect(validarCpu(64)).toBeNull();
    expect(validarCpu(0)).toBe('La CPU debe ser mayor que 0.');
    expect(validarCpu(-1)).toBe('La CPU debe ser mayor que 0.');
    expect(validarCpu(1.5)).toBe('La CPU debe ser un número entero.');
    expect(validarCpu(Number.NaN)).toBe('La CPU debe ser un número entero.');
    expect(validarCpu(2_147_483_647)).toBeNull();
    expect(validarCpu(2_147_483_648)).toBe('La CPU es demasiado grande.');
  });

  it('the memory is above 0, with up to two decimals, and fits numeric(8,2)', () => {
    for (const bien of [1, 16, 16.5, 16.25, 0.01, 999_999.99]) {
      expect(validarMemoriaGb(bien), String(bien)).toBeNull();
    }
    expect(validarMemoriaGb(0)).toBe('La memoria debe ser mayor que 0.');
    expect(validarMemoriaGb(-3)).toBe('La memoria debe ser mayor que 0.');
    expect(validarMemoriaGb(16.555)).toBe('La memoria admite hasta dos decimales.');
    expect(validarMemoriaGb(1_000_000)).toBe('La memoria es demasiado grande.');
    expect(validarMemoriaGb(Number.NaN)).toBe(
      'La memoria debe ser un número, por ejemplo 16 o 16.5.',
    );
  });

  it('the number of disks is a whole number, 0 or more', () => {
    expect(validarNumDiscos(0)).toBeNull();
    expect(validarNumDiscos(12)).toBeNull();
    expect(validarNumDiscos(-1)).toBe('El número de discos no puede ser negativo.');
    expect(validarNumDiscos(2.5)).toBe('El número de discos debe ser un número entero.');
    expect(validarNumDiscos(2_147_483_648)).toBe('El número de discos es demasiado grande.');
  });

  it('the space is above 0, with up to two decimals, and fits numeric(10,2)', () => {
    for (const bien of [1, 500, 500.5, 0.01, 99_999_999.99]) {
      expect(validarEspacioDiscoGb(bien), String(bien)).toBeNull();
    }
    expect(validarEspacioDiscoGb(0)).toBe('El espacio debe ser mayor que 0.');
    expect(validarEspacioDiscoGb(0.001)).toBe('El espacio admite hasta dos decimales.');
    expect(validarEspacioDiscoGb(100_000_000)).toBe('El espacio es demasiado grande.');
  });

  it('a catalog value that is typed is not empty and has a top', () => {
    expect(validarValorCatalogo('', 'el sistema operativo')).toBe(
      'Escribe el sistema operativo o déjalo en blanco.',
    );
    expect(validarValorCatalogo('Ubuntu', 'el sistema operativo')).toBeNull();
    expect(validarValorCatalogo('x'.repeat(151), 'el sistema operativo')).toBe(
      'El valor no puede pasar de 150 caracteres.',
    );
  });

  it.each([
    ['16', 16],
    ['16.5', 16.5],
    ['0', 0],
    ['007', 7],
  ])('leerNumero(%s) is %s', (texto, esperado) => {
    expect(leerNumero(texto)).toBe(esperado);
  });

  it.each(['', '16,5', '-4', '1e3', '16.', '.5', ' 16', '0x10', 'diez'])(
    'leerNumero(«%s») is not a number',
    (texto) => {
      expect(Number.isNaN(leerNumero(texto))).toBe(true);
    },
  );
});
