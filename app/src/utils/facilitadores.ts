import type { Registro } from '@/types'

export type FacilitadorCourse = {
  id: string | number
  facilitatorId?: string | number | null
  facilitator_id?: string | number | null
}

/**
 * Pure helper used by the dashboard's Facilitadores panel to split the
 * `registros` array into a "linked to a course" bucket and a
 * "pending assignment" bucket.
 *
 * Canonical role per PR2 is `'Facilitador'` (singular, masculine-default);
 * we keep the lowercase fallback so historical admin rows that pre-date
 * PR2 still appear in the right bucket.
 *
 * A facilitator is linked when their facilitator/user id is assigned to any
 * loaded course. `courseId` remains a fallback for participant enrollment
 * rows, which may still be the only course relationship available.
 *
 * Returned shape is a plain object so consumers can render two sub-tables
 * without recomputing the filter.
 */
export function splitFacilitadores(registros: Registro[], courses: FacilitadorCourse[] = []): {
  linked: Registro[]
  unlinked: Registro[]
} {
  const all = registros.filter(
    r => r.funcion === 'Facilitador' || r.funcion === 'facilitador',
  )
  const linkedFacilitatorIds = new Set(
    courses
      .flatMap(course => [course.facilitatorId, course.facilitator_id])
      .filter((id): id is string | number => id !== undefined && id !== null)
      .map(String),
  )
  const isLinked = (registro: Registro) => Boolean(registro.courseId) || (
    Boolean(registro.facilitatorId) && linkedFacilitatorIds.has(String(registro.facilitatorId))
  )

  return { linked: all.filter(isLinked), unlinked: all.filter(r => !isLinked(r)) }
}
