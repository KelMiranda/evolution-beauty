import bcrypt from 'bcryptjs';

import { query } from './db.ts';
import { canonicalRoles, countLegacyFacilitadoraRows } from './permissions.ts';

let bootstrapped = false;
let bootstrapPromise: Promise<void> | null = null;

function requiredBootstrapEmail() {
  const email = process.env.INITIAL_ADMIN_EMAIL?.trim();

  if (!email) {
    throw new Error('INITIAL_ADMIN_EMAIL is required when bootstrapping a new database');
  }

  return email;
}

function requiredBootstrapPassword() {
  const password = process.env.INITIAL_ADMIN_PASSWORD;

  if (!password) {
    throw new Error('INITIAL_ADMIN_PASSWORD is required when bootstrapping a new database');
  }

  return password;
}

async function createTables() {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id BIGSERIAL PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role TEXT NOT NULL,
      active BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TIMESTAMPTZ NOT NULL,
      revoked_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    -- IMPORTANT: the courses table MUST be created BEFORE participants
    -- and enrollments. The previous ordering (participants first) relied
    -- on the table already existing on evolved databases; on a truly
    -- fresh database the inline REFERENCES courses(id) would fail
    -- because PostgreSQL resolves inline FKs at CREATE TABLE time.
    -- Reordering here makes a fresh bootstrap succeed without manual
    -- intervention.
    CREATE TABLE IF NOT EXISTS courses (
      id BIGSERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      level TEXT NOT NULL,
      facilitator_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      instructor TEXT NOT NULL,
      instructor_bio TEXT,
      price NUMERIC(10,2) NOT NULL DEFAULT 0,
      price_original NUMERIC(10,2),
      image TEXT,
      fecha_inicio DATE NOT NULL,
      fecha_fin DATE NOT NULL,
      horario TEXT,
      ubicacion TEXT,
      departamento TEXT,
      municipio TEXT,
      lat DOUBLE PRECISION,
      lng DOUBLE PRECISION,
      cupo_maximo INTEGER NOT NULL DEFAULT 0,
      inscritos INTEGER NOT NULL DEFAULT 0,
      estado TEXT NOT NULL DEFAULT 'draft',
      tags JSONB,
      public_enrollment_token TEXT UNIQUE,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      updated_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS participants (
      id BIGSERIAL PRIMARY KEY,
      participant_code TEXT NOT NULL UNIQUE,
      course_id BIGINT REFERENCES courses(id) ON DELETE SET NULL,
      facilitator_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      full_name TEXT NOT NULL,
      document_number TEXT NOT NULL UNIQUE,
      birth_date DATE NOT NULL,
      gender TEXT NOT NULL,
      phone_country TEXT NOT NULL DEFAULT 'El Salvador',
      phone_dial_code TEXT NOT NULL DEFAULT '+503',
      phone_number TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT,
      address TEXT,
      municipality TEXT,
      department TEXT,
      district TEXT,
      organization TEXT,
      role_function TEXT NOT NULL DEFAULT 'Participante',
      education_level TEXT,
      program TEXT,
      status TEXT NOT NULL DEFAULT 'Activo',
      lifecycle_state TEXT NOT NULL DEFAULT 'active',
      deleted_at TIMESTAMPTZ,
      deleted_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      notes TEXT,
      consent BOOLEAN NOT NULL DEFAULT FALSE,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      updated_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS audit_events (
      id BIGSERIAL PRIMARY KEY,
      entity_type TEXT NOT NULL,
      entity_id BIGINT NOT NULL,
      action TEXT NOT NULL,
      actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      before_data JSONB,
      after_data JSONB,
      metadata JSONB,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS enrollments (
      id BIGSERIAL PRIMARY KEY,
      course_id BIGINT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      facilitator_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
      -- participant_id is NOT NULL with CASCADE so the participant is the
      -- durable record of "this participant is enrolled in this course".
      -- Legacy identity columns are still populated for admin views during
      -- the transition. See the enrollments-participant-fk spec.
      participant_id BIGINT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      enrolled_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      dui TEXT,
      fecha_inscripcion DATE NOT NULL DEFAULT CURRENT_DATE,
      estado TEXT NOT NULL DEFAULT 'confirmed',
      notas TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,
      audience_role TEXT,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      payload JSONB,
      read_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id BIGSERIAL PRIMARY KEY,
      user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS file_objects (
      id BIGSERIAL PRIMARY KEY,
      storage_key TEXT NOT NULL UNIQUE,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes BIGINT NOT NULL,
      kind TEXT NOT NULL,
      entity_type TEXT,
      entity_id BIGINT,
      created_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS course_certificates (
      id BIGSERIAL PRIMARY KEY,
      course_id BIGINT NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      participant_id BIGINT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
      enrollment_id BIGINT REFERENCES enrollments(id) ON DELETE SET NULL,
      certificate_number TEXT NOT NULL UNIQUE,
      pdf_file_id BIGINT REFERENCES file_objects(id) ON DELETE SET NULL,
      completed_by BIGINT REFERENCES users(id) ON DELETE SET NULL,
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
    ALTER TABLE users ADD CONSTRAINT users_role_check
      CHECK (role IN ('admin', 'empleado', 'facilitador', 'participante')) NOT VALID;

    ALTER TABLE participants DROP CONSTRAINT IF EXISTS participants_lifecycle_state_check;
    ALTER TABLE participants ADD CONSTRAINT participants_lifecycle_state_check CHECK (lifecycle_state IN ('active', 'inactive'));

    ALTER TABLE participants ADD COLUMN IF NOT EXISTS district TEXT;
    ALTER TABLE participants ADD COLUMN IF NOT EXISTS course_id BIGINT REFERENCES courses(id) ON DELETE SET NULL;
    ALTER TABLE participants ADD COLUMN IF NOT EXISTS facilitator_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE participants ADD COLUMN IF NOT EXISTS role_function TEXT NOT NULL DEFAULT 'Participante';
    ALTER TABLE participants ADD COLUMN IF NOT EXISTS education_level TEXT;
    ALTER TABLE participants ADD COLUMN IF NOT EXISTS lifecycle_state TEXT NOT NULL DEFAULT 'active';
    ALTER TABLE participants ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
    ALTER TABLE participants ADD COLUMN IF NOT EXISTS deleted_by BIGINT REFERENCES users(id) ON DELETE SET NULL;

    ALTER TABLE participants ADD COLUMN IF NOT EXISTS phone_country TEXT NOT NULL DEFAULT 'El Salvador';
    ALTER TABLE participants ADD COLUMN IF NOT EXISTS phone_dial_code TEXT NOT NULL DEFAULT '+503';
    ALTER TABLE participants ADD COLUMN IF NOT EXISTS phone_number TEXT NOT NULL DEFAULT '';

    ALTER TABLE courses DROP CONSTRAINT IF EXISTS courses_estado_check;
    ALTER TABLE courses ADD CONSTRAINT courses_estado_check CHECK (estado IN ('draft', 'published', 'enrolling', 'full', 'in_progress', 'completed', 'cancelled'));

    ALTER TABLE courses ADD COLUMN IF NOT EXISTS facilitator_id BIGINT REFERENCES users(id) ON DELETE SET NULL;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS public_enrollment_token TEXT UNIQUE;

    ALTER TABLE courses ADD COLUMN IF NOT EXISTS departamento TEXT;
    ALTER TABLE courses ADD COLUMN IF NOT EXISTS municipio TEXT;

    ALTER TABLE enrollments DROP CONSTRAINT IF EXISTS enrollments_estado_check;
    ALTER TABLE enrollments ADD CONSTRAINT enrollments_estado_check CHECK (estado IN ('pending', 'confirmed', 'duplicate_review', 'cancelled', 'withdrawn'));

    ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS facilitator_id BIGINT REFERENCES users(id) ON DELETE SET NULL;

    -- Idempotent migration to enrollments.participant_id:
    --   1. Ensure the column exists (it already does on evolved DBs).
    --   2. Backfill any NULL participant_id by resolving a participant
    --      from the legacy dui column.
    --   3. Fail loudly if any NULLs remain — better to surface the
    --      orphan than to silently drop the constraint.
    --   4. Promote the column to NOT NULL.
    --   5. Drop and re-add the FK constraint with CASCADE so the FK
    --      semantics are guaranteed even on a previously-evolved DB
    --      that had the old SET NULL behavior.
    --   6. Create the index used by admin joins.
    ALTER TABLE enrollments ADD COLUMN IF NOT EXISTS participant_id BIGINT;

    UPDATE enrollments e
       SET participant_id = p.id
      FROM participants p
     WHERE e.participant_id IS NULL
       AND e.dui IS NOT NULL
       AND p.document_number = e.dui
       AND p.deleted_at IS NULL;

    DO $acoes_fk_migration$
    BEGIN
      IF EXISTS (SELECT 1 FROM enrollments WHERE participant_id IS NULL) THEN
        RAISE EXCEPTION 'Cannot enforce enrollments.participant_id NOT NULL: % orphan rows; resolve them manually first',
          (SELECT COUNT(*)::text FROM enrollments WHERE participant_id IS NULL);
      END IF;
    END $acoes_fk_migration$;

    ALTER TABLE enrollments ALTER COLUMN participant_id SET NOT NULL;

    ALTER TABLE enrollments DROP CONSTRAINT IF EXISTS enrollments_participant_id_fkey;
    ALTER TABLE enrollments ADD CONSTRAINT enrollments_participant_id_fkey
      FOREIGN KEY (participant_id) REFERENCES participants(id) ON DELETE CASCADE;

    CREATE INDEX IF NOT EXISTS idx_enrollments_participant_id ON enrollments(participant_id);

    CREATE UNIQUE INDEX IF NOT EXISTS enrollments_active_course_participant_idx
      ON enrollments (course_id, participant_id)
      WHERE estado NOT IN ('cancelled', 'withdrawn') AND participant_id IS NOT NULL;

    CREATE INDEX IF NOT EXISTS notifications_user_read_idx ON notifications (user_id, read_at, created_at DESC);
    CREATE INDEX IF NOT EXISTS notifications_role_read_idx ON notifications (audience_role, read_at, created_at DESC);
    CREATE INDEX IF NOT EXISTS course_certificates_course_idx ON course_certificates (course_id, participant_id);
  `);

  await query(`UPDATE users SET role = CASE role WHEN 'operator' THEN 'empleado' WHEN 'viewer' THEN 'participante' ELSE role END`);

  const driftCount = await countLegacyFacilitadoraRows();
  if (driftCount > 0) {
    console.warn(
      `[role-drift] ${driftCount} users still carry role='facilitadora'. Surface via GET /api/admin/role-drift.`,
    );
  }

  await query(`UPDATE participants SET phone = COALESCE(phone, phone_dial_code || ' ' || phone_number) WHERE phone IS NULL OR phone = ''`);
}

async function seedAdmin() {
  const existing = await query<{ count: string }>('SELECT COUNT(*)::text AS count FROM users');

  if (Number(existing.rows[0]?.count ?? '0') > 0) {
    return;
  }

  const passwordHash = await bcrypt.hash(requiredBootstrapPassword(), 10);

  await query(
    `INSERT INTO users (email, password_hash, full_name, role, active)
     VALUES ($1, $2, $3, $4, TRUE)`,
    [requiredBootstrapEmail(), passwordHash, 'Admin ACOES', canonicalRoles[0]],
  );
}

export async function ensureDatabase() {
  if (bootstrapped) return;

  if (!bootstrapPromise) {
    bootstrapPromise = (async () => {
      await createTables();
      await seedAdmin();
      bootstrapped = true;
    })();
  }

  await bootstrapPromise;
}
