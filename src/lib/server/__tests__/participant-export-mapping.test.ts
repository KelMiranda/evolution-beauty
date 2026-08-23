import { describe, expect, it } from 'vitest';
import { mapParticipantExportRows, type Participant } from '../participants';

describe('mapParticipantExportRows', () => {
  it('normalizes PostgreSQL Date values before XLSX rows are written', () => {
    const participant = {
      id: 1,
      participant_code: 'ACOES-20260822-000001',
      full_name: 'Test Participant',
      document_number: '00000000-0',
      birth_date: new Date('1990-01-02T00:00:00.000Z'),
      gender: 'Femenino',
      phone_country: 'El Salvador',
      phone_dial_code: '+503',
      phone_number: '70000000',
      email: null,
      address: null,
      municipality: null,
      department: null,
      district: null,
      organization: null,
      role_function: 'Estudiante',
      education_level: null,
      program: null,
      status: 'Activo',
      lifecycle_state: 'active',
      deleted_at: null,
      deleted_by: null,
      notes: null,
      consent: true,
      created_by: null,
      updated_by: null,
      created_at: new Date('2026-08-22T12:34:56.000Z'),
      updated_at: new Date('2026-08-22T12:34:56.000Z'),
      phone: '+503 70000000',
    } as unknown as Participant;

    const { rows } = mapParticipantExportRows([participant]);

    expect(rows[0]?.[4]).toBe('1990-01-02T00:00:00.000Z');
    expect(rows[0]?.[22]).toBe('2026-08-22T12:34:56.000Z');
    expect(rows[0]?.every((value: unknown) => !(value instanceof Date))).toBe(true);
  });
});
