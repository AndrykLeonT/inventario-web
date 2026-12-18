import { describe, expect, it } from 'vitest';
import {
  ENTIDADES_SUGERENCIA,
  ENTIDAD_NOMBRE,
  avisosParecido,
  entidadDisponiblePara,
  esEntidadSugerencia,
  normalizarTexto,
} from '../src/sugerencias.js';

describe('entidadDisponiblePara', () => {
  it('the department asks for everything', () => {
    for (const rol of ['trabajador', 'administrador'] as const) {
      for (const entidad of ENTIDADES_SUGERENCIA) {
        expect(entidadDisponiblePara(rol, entidad), `${rol} ${entidad}`).toBe(true);
      }
    }
  });

  it('the programador asks only for what its solicitud form uses', () => {
    const permitidas = ENTIDADES_SUGERENCIA.filter((e) => entidadDisponiblePara('programador', e));
    expect(permitidas).toEqual(['proyecto', 'dependencia', 'area', 'lenguaje_framework', 'motor']);
  });

  it('knows which values are entities', () => {
    expect(esEntidadSugerencia('proyecto')).toBe(true);
    for (const value of [
      'usuario',
      'sesion',
      'Proyecto',
      '',
      'proyecto; DROP TABLE',
      null,
      3,
      ['proyecto'],
    ]) {
      expect(esEntidadSugerencia(value), String(value)).toBe(false);
    }
  });
});

describe('normalizarTexto', () => {
  it('ignores case, accents, spaces, hyphens and underscores, like normalizar_texto()', () => {
    expect(normalizarTexto('Sistema de Nómina_2')).toBe('sistemadenomina2');
    expect(normalizarTexto('  SRV-01  ')).toBe('srv01');
    expect(normalizarTexto('Ñandú')).toBe('nandu');
    expect(normalizarTexto('')).toBe('');
  });
});

describe('avisosParecido', () => {
  const becas = { id: 1, valor: 'Sistema de becas' };

  it('names every entity', () => {
    expect(Object.keys(ENTIDAD_NOMBRE).sort()).toEqual([...ENTIDADES_SUGERENCIA].sort());
  });

  it('says nothing when nothing was found', () => {
    expect(avisosParecido('proyecto', { exacto: null, similares: [] })).toEqual([]);
  });

  it('writes the similar one with the gender of the entity', () => {
    expect(avisosParecido('proyecto', { exacto: null, similares: [becas] })).toEqual([
      { texto: 'Ya existe un proyecto parecido: «Sistema de becas».', existente: becas },
    ]);
    expect(avisosParecido('area', { exacto: null, similares: [becas] })[0]?.texto).toBe(
      'Ya existe un área parecida: «Sistema de becas».',
    );
  });

  it('puts the one that is the same first', () => {
    const otro = { id: 2, valor: 'Becas 2026' };
    const lines = avisosParecido('dependencia', { exacto: becas, similares: [otro] });
    expect(lines.map((l) => l.texto)).toEqual([
      'Ya existe una dependencia con ese nombre: «Sistema de becas».',
      'Ya existe una dependencia parecida: «Becas 2026».',
    ]);
    expect(lines[1]?.existente).toBe(otro);
  });
});
