import 'dotenv/config';
import bcrypt from 'bcryptjs';

import { ensureDatabase } from '../src/lib/server/bootstrap.ts';
import { query, withTransaction } from '../src/lib/server/db.ts';
import { assertDestructiveDatabaseTarget } from './destructive-database-guard.ts';

function assertMockEnvironment() {
  if (process.env.MOCK_DASHBOARD !== '1') {
    throw new Error('mock:dashboard must be invoked through the npm script');
  }

  assertDestructiveDatabaseTarget('ALLOW_DESTRUCTIVE_MOCK');
}

async function upsertUser(email: string, fullName: string, role: string, password: string) {
  const passwordHash = await bcrypt.hash(password, 10);

  await query(
    `INSERT INTO users (email, password_hash, full_name, role, active, created_at, updated_at)
     VALUES ($1, $2, $3, $4, TRUE, NOW(), NOW())
     ON CONFLICT (email) DO UPDATE SET
       password_hash = EXCLUDED.password_hash,
       full_name = EXCLUDED.full_name,
       role = EXCLUDED.role,
       active = EXCLUDED.active,
       updated_at = NOW()`,
    [email, passwordHash, fullName, role],
  );

  const result = await query<{ id: number }>('SELECT id FROM users WHERE email = $1 LIMIT 1', [email]);
  return result.rows[0]?.id ?? null;
}

function isoDate(year: number, month: number, day: number) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function seededDate(year: number, month: number, day: number) {
  return `${isoDate(year, month, day)}T10:00:00.000Z`;
}

function daysAgo(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString();
}

async function mockDashboard() {
  assertMockEnvironment();
  await ensureDatabase();

  console.log('🧪 Seeding dashboard mock data...');

  const currentYear = new Date().getUTCFullYear();
  const lastYear = currentYear - 1;

  await withTransaction(async (tx) => {
    await tx.query('TRUNCATE TABLE enrollments, participants, courses RESTART IDENTITY CASCADE');

    const adminEmail = process.env.INITIAL_ADMIN_EMAIL;
    const seedPassword = process.env.INITIAL_ADMIN_PASSWORD;
    if (!adminEmail || !seedPassword) throw new Error('INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD are required');
    const adminId = await upsertUser(adminEmail, 'Admin ACOES', 'admin', seedPassword);
    const facilitatorA = await upsertUser('mock.facilitator.ana@example.com', 'Ana Rivas', 'facilitador', seedPassword);
    const facilitatorB = await upsertUser('mock.facilitator.bruno@example.com', 'Bruno Martínez', 'facilitador', seedPassword);
    const facilitatorC = await upsertUser('mock.facilitator.carla@example.com', 'Carla Flores', 'facilitador', seedPassword);
    const facilitatorD = await upsertUser('mock.facilitator.diego@example.com', 'Diego López', 'facilitador', seedPassword);
    const facilitatorE = await upsertUser('mock.facilitator.elena@example.com', 'Elena Quintanilla', 'facilitador', seedPassword);

    const courseRows = await tx.query<{ id: number }>(
      `INSERT INTO courses (
        name, description, category, level, facilitator_id, instructor, instructor_bio,
        price, price_original, image, fecha_inicio, fecha_fin, horario,
        ubicacion, lat, lng, cupo_maximo, inscritos, estado, tags,
        created_at, updated_at
      ) VALUES
        ('Colorimetría Profesional', 'Hands-on color correction, formulation, and salon-ready consultation practice.', 'Colorimetría', 'Intermedio', $1, 'Ana Rivas', 'Senior color specialist with live-model workshop experience.', 125, 165, NULL, '${isoDate(lastYear, 10, 8)}', '${isoDate(currentYear, 2, 8)}', 'Mon-Fri', 'Centro de Capacitación ACOES', 13.6929, -89.2182, 20, 14, 'completed', '["color","salon","correction"]'::jsonb, NOW(), NOW()),
        ('Uñas Profesional', 'A practical nail course with sanitation, structure, and artistic finishes.', 'Uñas', 'Básico', $2, 'Bruno Martínez', 'Studio educator focused on technique and speed.', 95, 140, NULL, '${isoDate(currentYear, 1, 16)}', '${isoDate(currentYear, 3, 16)}', 'Sat', 'Sucursal Santa Tecla', 13.7001, -89.2, 15, 11, 'published', '["nails","acrylic","gel"]'::jsonb, NOW(), NOW()),
        ('Dermocosmética Aplicada', 'Skin analysis, routines, and client-facing treatment protocols.', 'Dermocosmética', 'Intermedio', $3, 'Carla Flores', 'Licensed esthetician and protocol trainer.', 110, 160, NULL, '${isoDate(currentYear, 3, 5)}', '${isoDate(currentYear, 5, 5)}', 'Tue-Thu', 'Campus Oriente', 13.689, -89.19, 18, 9, 'enrolling', '["skin","facials","analysis"]'::jsonb, NOW(), NOW()),
        ('Estilismo y Peinado Comercial', 'Cutting, finishing, and fast salon styling for real clients.', 'Estilismo', 'Avanzado', $4, 'Diego López', 'Salon lead with commercial styling background.', 140, 190, NULL, '${isoDate(currentYear, 6, 12)}', '${isoDate(currentYear, 8, 12)}', 'Wed', 'Centro de Formación Centro', 13.71, -89.21, 16, 7, 'published', '["hair","styling","blowout"]'::jsonb, NOW(), NOW()),
        ('Emprendimiento de Belleza', 'Pricing, bookings, client retention, and small business operations for salons.', 'Emprendimiento', 'Básico', $5, 'Elena Quintanilla', 'Business mentor for beauty entrepreneurs.', 80, 120, NULL, '${isoDate(currentYear, 2, 20)}', '${isoDate(currentYear, 4, 20)}', 'Fri', 'Auditorio Principal', 13.705, -89.205, 25, 19, 'enrolling', '["business","sales","marketing"]'::jsonb, NOW(), NOW())
      RETURNING id`,
      [facilitatorA, facilitatorB, facilitatorC, facilitatorD, facilitatorE],
    );

    const [courseA, courseB, courseC, courseD, courseE] = courseRows.rows.map((row) => row.id);

    const participants = [
      ['ACOES-MOCK-0001', courseA, facilitatorA, 'Ana Castillo', '00000001-1', seededDate(lastYear, 10, 10), 'Femenino', 'San Salvador', 'San Salvador Centro', 'Participante', 'active', seededDate(lastYear, 10, 10)],
      ['ACOES-MOCK-0002', courseB, facilitatorB, 'Brenda Hernández', '00000002-2', seededDate(lastYear, 11, 6), 'Femenino', 'La Libertad', 'Santa Tecla', 'Participante', 'active', seededDate(lastYear, 11, 6)],
      ['ACOES-MOCK-0003', null, facilitatorA, 'Carla Mejía', '00000003-3', seededDate(lastYear, 11, 28), 'Femenino', 'Santa Ana', 'Santa Ana Centro', 'Facilitador', 'active', seededDate(lastYear, 11, 28)],
      ['ACOES-MOCK-0004', courseA, facilitatorA, 'Daniel Gómez', '00000004-4', seededDate(currentYear, 1, 9), 'Masculino', 'Cuscatlán', 'Cojutepeque', 'Participante', 'inactive', seededDate(currentYear, 1, 9)],
      ['ACOES-MOCK-0005', courseB, facilitatorB, 'Elena Ríos', '00000005-5', seededDate(currentYear, 1, 17), 'Femenino', 'San Miguel', 'San Miguel Centro', 'Participante', 'active', seededDate(currentYear, 1, 17)],
      ['ACOES-MOCK-0006', courseE, facilitatorE, 'Fernando Castro', '00000006-6', seededDate(currentYear, 1, 24), 'Masculino', 'La Paz', 'Zacatecoluca', 'Participante', 'active', seededDate(currentYear, 1, 24)],
      ['ACOES-MOCK-0007', null, facilitatorB, 'Gabriela Torres', '00000007-7', seededDate(currentYear, 2, 6), 'Femenino', 'Sonsonate', 'Sonsonate Centro', 'Facilitador', 'active', seededDate(currentYear, 2, 6)],
      ['ACOES-MOCK-0008', courseB, facilitatorB, 'Hugo Molina', '00000008-8', seededDate(currentYear, 2, 13), 'Masculino', 'Ahuachapán', 'Ahuachapán Centro', 'Participante', 'inactive', seededDate(currentYear, 2, 13)],
      ['ACOES-MOCK-0009', courseA, facilitatorA, 'Ingrid Peña', '00000009-9', seededDate(currentYear, 2, 21), 'Femenino', 'San Salvador', 'Soyapango', 'Participante', 'active', seededDate(currentYear, 2, 21)],
      ['ACOES-MOCK-0010', courseB, facilitatorB, 'Jorge Alfaro', '00000010-0', seededDate(currentYear, 3, 4), 'Masculino', 'La Libertad', 'Antiguo Cuscatlán', 'Participante', 'active', seededDate(currentYear, 3, 4)],
      ['ACOES-MOCK-0011', courseE, facilitatorE, 'Karina León', '00000011-1', seededDate(currentYear, 3, 14), 'Femenino', 'Santa Ana', 'Santa Ana Centro', 'Participante', 'active', seededDate(currentYear, 3, 14)],
      ['ACOES-MOCK-0012', courseA, facilitatorA, 'Luis Benítez', '00000012-2', seededDate(currentYear, 3, 19), 'Masculino', 'San Miguel', 'San Miguel Centro', 'Participante', 'active', seededDate(currentYear, 3, 19)],
      ['ACOES-MOCK-0013', courseC, facilitatorC, 'Mariana Paz', '00000013-3', seededDate(currentYear, 4, 5), 'Femenino', 'La Paz', 'Zacatecoluca', 'Participante', 'inactive', seededDate(currentYear, 4, 5)],
      ['ACOES-MOCK-0014', null, facilitatorA, 'Nicolle Aguilar', '00000014-4', seededDate(currentYear, 4, 11), 'Femenino', 'San Vicente', 'San Vicente', 'Facilitador', 'active', seededDate(currentYear, 4, 11)],
      ['ACOES-MOCK-0015', courseA, facilitatorA, 'Óscar Navarro', '00000015-5', seededDate(currentYear, 4, 18), 'Masculino', 'Cuscatlán', 'Cojutepeque', 'Participante', 'active', seededDate(currentYear, 4, 18)],
      ['ACOES-MOCK-0016', courseC, facilitatorC, 'Paola Serrano', '00000016-6', seededDate(currentYear, 5, 8), 'Femenino', 'Sonsonate', 'Sonsonate Centro', 'Participante', 'active', seededDate(currentYear, 5, 8)],
      ['ACOES-MOCK-0017', courseD, facilitatorD, 'Raúl Rivera', '00000017-7', seededDate(currentYear, 5, 19), 'Masculino', 'La Libertad', 'Santa Tecla', 'Participante', 'active', seededDate(currentYear, 5, 19)],
      ['ACOES-MOCK-0018', courseB, facilitatorB, 'Sofía Herrera', '00000018-8', seededDate(currentYear, 6, 2), 'Femenino', 'San Salvador', 'San Salvador Centro', 'Participante', 'active', seededDate(currentYear, 6, 2)],
      ['ACOES-MOCK-0019', null, facilitatorB, 'Tomás Vega', '00000019-9', seededDate(currentYear, 6, 16), 'Masculino', 'Ahuachapán', 'Ahuachapán Centro', 'Facilitador', 'active', seededDate(currentYear, 6, 16)],
      ['ACOES-MOCK-0020', courseD, facilitatorD, 'Valeria Cruz', '00000020-0', seededDate(currentYear, 7, 3), 'Femenino', 'Santa Ana', 'Santa Ana Centro', 'Participante', 'inactive', seededDate(currentYear, 7, 3)],
      ['ACOES-MOCK-0021', courseC, facilitatorC, 'Walter Flores', '00000021-1', seededDate(currentYear, 7, 11), 'Masculino', 'La Paz', 'Zacatecoluca', 'Participante', 'active', seededDate(currentYear, 7, 11)],
      ['ACOES-MOCK-0022', courseA, facilitatorA, 'Ximena Pineda', '00000022-2', seededDate(currentYear, 7, 23), 'Femenino', 'San Miguel', 'San Miguel Centro', 'Participante', 'active', seededDate(currentYear, 7, 23)],
      ['ACOES-MOCK-0023', courseD, facilitatorD, 'Yahir Martínez', '00000023-3', seededDate(currentYear, 8, 4), 'Masculino', 'La Libertad', 'Santa Tecla', 'Participante', 'active', seededDate(currentYear, 8, 4)],
      ['ACOES-MOCK-0024', null, facilitatorA, 'Zoe Rivas', '00000024-4', seededDate(currentYear, 8, 8), 'Femenino', 'San Salvador', 'San Salvador Centro', 'Facilitador', 'active', seededDate(currentYear, 8, 8)],
      ['ACOES-MOCK-0025', courseA, facilitatorA, 'Alicia Solís', '00000025-5', seededDate(currentYear, 8, 14), 'Femenino', 'Cuscatlán', 'Cojutepeque', 'Participante', 'active', seededDate(currentYear, 8, 14)],
      ['ACOES-MOCK-0026', courseB, facilitatorB, 'Benjamín Ortiz', '00000026-6', seededDate(currentYear, 8, 20), 'Masculino', 'Sonsonate', 'Sonsonate Centro', 'Participante', 'inactive', seededDate(currentYear, 8, 20)],
      ['ACOES-MOCK-0027', courseE, facilitatorE, 'Carmen López', '00000027-7', seededDate(currentYear, 8, 22), 'Femenino', 'Usulután', 'Usulután Centro', 'Participante', 'active', seededDate(currentYear, 8, 22)],
      ['ACOES-MOCK-0028', courseB, facilitatorB, 'Daniela Peña', '00000028-8', seededDate(currentYear, 8, 25), 'Femenino', 'San Vicente', 'Apastepeque', 'Participante', 'active', seededDate(currentYear, 8, 25)],
      ['ACOES-MOCK-0029', courseC, facilitatorC, 'Elisa Méndez', '00000029-9', daysAgo(6), 'Femenino', 'Cuscatlán', 'Cojutepeque', 'Participante', 'active', daysAgo(6)],
      ['ACOES-MOCK-0030', courseD, facilitatorD, 'Fabián Delgado', '00000030-0', daysAgo(5), 'Masculino', 'Santa Ana', 'Metapán', 'Participante', 'active', daysAgo(5)],
      ['ACOES-MOCK-0031', courseA, facilitatorA, 'Gloria Arévalo', '00000031-1', daysAgo(4), 'Femenino', 'San Salvador', 'Soyapango', 'Participante', 'active', daysAgo(4)],
      ['ACOES-MOCK-0032', courseE, facilitatorE, 'Héctor Sandoval', '00000032-2', daysAgo(3), 'Masculino', 'La Paz', 'Zacatecoluca', 'Participante', 'active', daysAgo(3)],
      ['ACOES-MOCK-0033', courseB, facilitatorB, 'Irene Castro', '00000033-3', daysAgo(2), 'Femenino', 'La Libertad', 'Santa Tecla', 'Participante', 'active', daysAgo(2)],
      ['ACOES-MOCK-0034', courseD, facilitatorD, 'Jazmín Sol', '00000034-4', daysAgo(1), 'Femenino', 'San Miguel', 'San Miguel Centro', 'Participante', 'active', daysAgo(1)],
    ] as const;

    for (const [code, courseId, facilitatorId, fullName, documentNumber, birthDate, gender, department, municipality, roleFunction, lifecycleState, registrationDate] of participants) {
      await tx.query(
        `INSERT INTO participants (
          participant_code, course_id, facilitator_id, full_name, document_number, birth_date, gender,
          phone_country, phone_dial_code, phone_number, phone, email, municipality, department,
          organization, role_function, status, lifecycle_state, consent, created_by, updated_by, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,'El Salvador','+503','7000 0000','+503 7000 0000',NULL,$8,$9,'ACOES',$10,'Activo',$11,TRUE,$12,$12,$13,$13)`,
        [code, courseId, facilitatorId, fullName, documentNumber, birthDate, gender, municipality, department, roleFunction, lifecycleState, adminId, registrationDate],
      );
    }

    await tx.query(
      `INSERT INTO enrollments (course_id, facilitator_id, participant_id, enrolled_by, full_name, email, phone, dui, fecha_inscripcion, estado, notas, created_at, updated_at)
       SELECT c.id, p.facilitator_id, p.id, $1, p.full_name, COALESCE(p.email, 'mock@example.com'), p.phone, p.document_number, p.created_at::date, 'confirmed', 'Mock enrollment', p.created_at, p.created_at
         FROM participants p
         JOIN courses c ON c.id = p.course_id
        WHERE p.role_function = 'Participante'`,
      [adminId],
    );
  });

  console.log('✅ Mock dashboard data seeded.');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  mockDashboard().catch((error) => {
    console.error('❌ Mock dashboard seed failed:', error);
    process.exitCode = 1;
  });
}
