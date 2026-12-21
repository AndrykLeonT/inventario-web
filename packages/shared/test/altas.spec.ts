// What the web and the API share about the alta of the inventory (HU-07, HU-08): the kinds that have one, the
// validators of the texts and the address of an IP that is or is not inside a segment.
import { describe, expect, it } from 'vitest';
import {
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
  it.each(['red', 'vlan', 'ip', 'host_fisico'])('%s has one', (entidad) => {
    expect(esEntidadAlta(entidad)).toBe(true);
  });
  it.each(['servidor_virtual', 'proyecto', 'IP', ''])('%s has none yet', (entidad) => {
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
