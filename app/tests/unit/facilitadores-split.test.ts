import { describe, expect, it } from 'vitest';
import { splitFacilitadores } from '@/utils/facilitadores';
import type { Registro } from '@/types';

/**
 * Coverage for the dashboard Facilitadores panel split.
 *
 * `splitFacilitadores` is the pure helper that drives the two sub-tables.
 */
function makeRegistro(overrides: Partial<Registro>): Registro {
  return {
    id: '1',
    courseId: undefined,
    facilitatorId: undefined,
    nombre: 'Test',
    dui: '00000000-0',
    fechaNacimiento: '1990-01-01',
    genero: 'female',
    pais: 'SV',
    prefijo: '+503',
    celular: '00000000',
    correo: 'test@example.com',
    direccion: '',
    distrito: '',
    departamento: 'San Salvador',
    municipio: '',
    entidad: '',
    funcion: 'Participante',
    nivelEducativo: '',
    capacitacion: '',
    autorizaDatos: true,
    observaciones: '',
    fechaRegistro: '2024-01-01',
    codigo: 'P000001',
    estado: 'activo',
    ...overrides,
  };
}

describe('splitFacilitadores', () => {
  it('returns empty buckets when there are no facilitator rows', () => {
    const result = splitFacilitadores([
      makeRegistro({ id: '1', funcion: 'Participante' }),
      makeRegistro({ id: '2', funcion: 'Empleado' }),
    ]);
    expect(result.linked).toEqual([]);
    expect(result.unlinked).toEqual([]);
  });

  it('splits canonical Facilitador rows by courseId truthiness', () => {
    const result = splitFacilitadores([
      makeRegistro({ id: '1', funcion: 'Facilitador', courseId: '29' }),
      makeRegistro({ id: '2', funcion: 'Facilitador' }),
    ]);
    expect(result.linked.map(r => r.id)).toEqual(['1']);
    expect(result.unlinked.map(r => r.id)).toEqual(['2']);
  });

  it('links by course facilitator/user id, not the participant row id', () => {
    const result = splitFacilitadores([
      makeRegistro({ id: 'participant-42', funcion: 'Facilitador', facilitatorId: 'user-7' }),
      makeRegistro({ id: 'participant-99', funcion: 'Facilitador', facilitatorId: 'user-8' }),
    ], [{ id: 'course-1', facilitatorId: 'user-7' }]);

    expect(result.linked.map(r => r.id)).toEqual(['participant-42']);
    expect(result.unlinked.map(r => r.id)).toEqual(['participant-99']);
  });

  it('links against the backend course facilitator_id while participant id differs', () => {
    const result = splitFacilitadores([
      makeRegistro({ id: 'participant-17', funcion: 'Facilitador', facilitatorId: '42' }),
    ], [{ id: 9, facilitator_id: 42 }]);

    expect(result.linked.map(r => r.id)).toEqual(['participant-17']);
    expect(result.unlinked).toEqual([]);
  });

  it('also matches lowercase "facilitador" (legacy admin rows)', () => {
    const result = splitFacilitadores([
      makeRegistro({ id: '3', funcion: 'facilitador', courseId: '30' }),
    ]);
    expect(result.linked.map(r => r.id)).toEqual(['3']);
    expect(result.unlinked).toEqual([]);
  });

  it('does NOT include legacy "Facilitadora" rows (PR2 canonical form)', () => {
    const result = splitFacilitadores([
      makeRegistro({ id: '4', funcion: 'Facilitadora', courseId: '31' }),
    ]);
    expect(result.linked).toEqual([]);
    expect(result.unlinked).toEqual([]);
  });

  it('mixes canonical and lowercase rows into the right buckets', () => {
    const result = splitFacilitadores([
      makeRegistro({ id: 'a', funcion: 'Facilitador', courseId: '1' }),
      makeRegistro({ id: 'b', funcion: 'facilitador', courseId: '2' }),
      makeRegistro({ id: 'c', funcion: 'Facilitador' }),
      makeRegistro({ id: 'd', funcion: 'facilitador' }),
      makeRegistro({ id: 'e', funcion: 'Participante', courseId: '3' }),
    ]);
    expect(result.linked.map(r => r.id).sort()).toEqual(['a', 'b']);
    expect(result.unlinked.map(r => r.id).sort()).toEqual(['c', 'd']);
  });
});
