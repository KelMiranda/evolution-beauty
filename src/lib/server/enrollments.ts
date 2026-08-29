import { query, withTransaction } from './db';
import { recordAuditEvent } from './audit';
import { isEnrollableCourseState } from './courses';
import { createNotification, notificationKinds } from './notifications';

export type Enrollment = {
  id: number;
  course_id: number;
  facilitator_id: number | null;
  participant_id: number | null;
  enrolled_by: number | null;
  full_name: string;
  email: string;
  phone: string;
  dui: string | null;
  fecha_inscripcion: string;
  estado: string;
  notas: string | null;
  created_at: string;
  updated_at: string;
};

export type EnrollmentWithCourseCapacity = Enrollment & {
  course_capacity: {
    cupo_maximo: number;
    inscritos: number;
    cupos_restantes: number;
  };
};

export type EnrollmentInput = {
  courseId: number;
  publicToken?: string;
  participantId?: number;
  enrolledBy?: number;
  // Legacy identity columns. Optional because the public path derives
  // them server-side from the participant when `participantId` is
  // provided (PR3 contract). The admin path still requires them.
  fullName?: string;
  email?: string;
  phone?: string;
  dui?: string;
  notas?: string;
};

export type EnrollmentFilters = {
  courseId?: number;
  participantId?: number;
  estado?: string;
};

export async function listEnrollments(filters: EnrollmentFilters = {}) {
  const conditions: string[] = [];
  const values: unknown[] = [];

  const courseId = filters.courseId;
  const participantId = filters.participantId;
  const estado = filters.estado?.trim();

  if (courseId !== undefined) {
    values.push(courseId);
    conditions.push(`course_id = $${values.length}`);
  }

  if (participantId !== undefined) {
    values.push(participantId);
    conditions.push(`participant_id = $${values.length}`);
  }

  if (estado) {
    values.push(estado);
    conditions.push(`estado = $${values.length}`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const result = await query<Enrollment>(
    `SELECT * FROM enrollments
     ${whereClause}
     ORDER BY created_at DESC, id DESC`,
    values,
  );

  return result.rows;
}

export async function getEnrollmentById(id: number) {
  const result = await query<Enrollment>('SELECT * FROM enrollments WHERE id = $1 LIMIT 1', [id]);
  return result.rows[0] ?? null;
}

export async function createEnrollment(input: EnrollmentInput) {
  return withTransaction(async (tx) => {
    const courseCheck = await tx.query<{ cupo_maximo: number; inscritos: number; estado: string; facilitator_id: number | null }>(
      `SELECT cupo_maximo, inscritos, estado, facilitator_id
       FROM courses
       WHERE id = $1
         AND ($2::text IS NULL OR public_enrollment_token = $2)
       LIMIT 1`,
      [input.courseId, input.publicToken ?? null],
    );

    if (courseCheck.rows.length === 0) {
      throw new Error(input.publicToken ? 'El enlace público no es válido' : 'El curso no está disponible para inscripción');
    }

    if (!isEnrollableCourseState(courseCheck.rows[0].estado)) {
      throw new Error('El curso no está disponible para inscripción');
    }

    // If a participantId is provided, look up the participant inside the
    // same transaction and use their current identity to populate the
    // legacy identity columns. This is the public-path flow: the legacy
    // columns stay accurate for admin views even if the participant's
    // contact info changes later.
    //
    // For the admin path (no participantId), the caller's input is used
    // directly to preserve existing behavior.
    let resolvedParticipantId: number | null = input.participantId ?? null;
    let legacyFullName = input.fullName;
    let legacyEmail = input.email;
    let legacyPhone = input.phone;
    let legacyDui: string | null = input.dui ?? null;

    if (resolvedParticipantId !== null) {
      const participantResult = await tx.query<{
        id: string;
        full_name: string;
        email: string | null;
        phone: string;
        document_number: string;
      }>(
        `SELECT id, full_name, email, phone, document_number
         FROM participants
         WHERE id = $1 AND deleted_at IS NULL
         LIMIT 1`,
        [resolvedParticipantId],
      );

      const participant = participantResult.rows[0];
      if (!participant) {
        throw new Error('Participante no encontrado');
      }

      legacyFullName = participant.full_name;
      legacyEmail = participant.email ?? '';
      legacyPhone = participant.phone;
      legacyDui = participant.document_number;
    }

    const existing = await tx.query<{ id: number }>(
      `SELECT id FROM enrollments
       WHERE course_id = $1 AND participant_id IS NOT NULL AND participant_id = $2 AND estado NOT IN ('cancelled', 'withdrawn')
       LIMIT 1`,
      [input.courseId, resolvedParticipantId],
    );

    if (existing.rows.length > 0) {
      throw new Error('Ya estás inscrito en este curso');
    }

    const course = courseCheck.rows[0];
    const facilitatorId = course.facilitator_id ?? null;

    // Reserve the seat atomically. Concurrent requests can both observe the
    // same previous capacity, so the capacity predicate must be part of the
    // UPDATE rather than a separate check followed by an increment.
    const capacityUpdate = await tx.query<{
      cupo_maximo: number;
      inscritos: number;
      cupos_restantes: number;
    }>(
      `UPDATE courses
       SET inscritos = inscritos + 1, updated_at = NOW()
       WHERE id = $1 AND inscritos < cupo_maximo
       RETURNING cupo_maximo, inscritos, cupo_maximo - inscritos AS cupos_restantes`,
      [input.courseId],
    );

    if (capacityUpdate.rows.length === 0) {
      throw new Error('El curso ha alcanzado su cupo máximo');
    }

    const result = await tx.query<Enrollment>(
      `INSERT INTO enrollments (
        course_id, facilitator_id, participant_id, enrolled_by, full_name, email, phone, dui, estado, notas
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'confirmed',$9)
      RETURNING *`,
      [
        input.courseId,
        facilitatorId,
        resolvedParticipantId,
        input.enrolledBy ?? null,
        legacyFullName,
        legacyEmail,
        legacyPhone,
        legacyDui,
        input.notas ?? null,
      ],
    );

    const enrollment = result.rows[0];

    await recordAuditEvent(tx, {
      entityType: 'enrollment',
      entityId: enrollment.id,
      action: 'create',
      actorUserId: input.enrolledBy ?? null,
      afterData: enrollment,
      metadata: { courseId: input.courseId },
    });

    await createNotification({
      userId: input.enrolledBy,
      audienceRole: 'admin',
      kind: notificationKinds.participantEnrolled,
      title: 'Participante inscrito',
      body: `${legacyFullName} fue inscrito en el curso ${input.courseId}.`,
      payload: { courseId: input.courseId, enrollmentId: enrollment.id },
    });

    return {
      ...enrollment,
      course_capacity: capacityUpdate.rows[0],
    };
  });
}

export async function updateEnrollmentState(id: number, estado: string, updatedBy: number | null) {
  return withTransaction(async (tx) => {
    const current = await tx.query<Enrollment>('SELECT * FROM enrollments WHERE id = $1 LIMIT 1', [id]);
    const before = current.rows[0];
    if (!before) return null;

    const previousEstado = before.estado;

    const result = await tx.query<Enrollment>(
      `UPDATE enrollments SET
        estado = $2,
        updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, estado],
    );

    const updated = result.rows[0];

    if (previousEstado === 'confirmed' && estado !== 'confirmed') {
      await tx.query(
        `UPDATE courses SET inscritos = GREATEST(0, inscritos - 1), updated_at = NOW() WHERE id = $1`,
        [before.course_id],
      );
    } else if (previousEstado !== 'confirmed' && estado === 'confirmed') {
      await tx.query(
        `UPDATE courses SET inscritos = inscritos + 1, updated_at = NOW() WHERE id = $1`,
        [before.course_id],
      );
    }

    await recordAuditEvent(tx, {
      entityType: 'enrollment',
      entityId: id,
      action: 'state_change',
      actorUserId: updatedBy,
      beforeData: before,
      afterData: updated,
      metadata: { previousEstado, newEstado: estado },
    });

    return updated;
  });
}

export async function cancelEnrollment(id: number, cancelledBy: number | null) {
  return updateEnrollmentState(id, 'cancelled', cancelledBy);
}

export async function withdrawEnrollment(id: number, withdrawnBy: number | null) {
  return updateEnrollmentState(id, 'withdrawn', withdrawnBy);
}

export async function getEnrollmentCountByCourse(courseId: number) {
  const result = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM enrollments WHERE course_id = $1 AND estado NOT IN ('cancelled', 'withdrawn')`,
    [courseId],
  );
  return Number(result.rows[0]?.count ?? 0);
}
