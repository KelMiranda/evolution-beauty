import { useCallback, useEffect, useState } from 'react'
import type { DashboardStats } from '@/types'

let latestRefetch: (() => void) | null = null

export function refreshDashboard() {
  latestRefetch?.()
}

export function useDashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [loading, setLoading] = useState(true)

  const refetch = useCallback(() => {
    setLoading(true)
    fetch('/api/dashboard/summary', { credentials: 'include' })
      .then(async response => {
        if (!response.ok) {
          throw new Error(`Dashboard summary failed: ${response.status}`)
        }
        return response.json() as Promise<{
          summary: {
            totalParticipants: number
            recentWeekParticipants: number
            facilitatorParticipants: number
           activeCourses: number
            genderCounts?: { name: string; value: number }[]
            departmentCounts?: { name: string; value: number }[]
            monthlyRegistrations?: { mes: string; cantidad: number }[]
          }
        }>
      })
      .then(({ summary }) => {
        setStats({
          totalRegistros: summary.totalParticipants,
          registrosSemana: summary.recentWeekParticipants,
          facilitadores: summary.facilitatorParticipants,
          cursosActivos: summary.activeCourses,
          participantes: summary.totalParticipants,
          totalCursos: 0,
          inscripciones: 0,
          cuposDisponibles: 0,
           porGenero: summary.genderCounts ?? [],
           porDepartamento: summary.departmentCounts ?? [],
           porMes: summary.monthlyRegistrations ?? [],
          cursosPorCategoria: [],
          inscripcionesPorCurso: [],
        })
      })
      .catch(() => {
        setStats(null)
      })
      .finally(() => {
        setLoading(false)
      })
  }, [])

  useEffect(() => {
    latestRefetch = refetch
    refetch()

    return () => {
      if (latestRefetch === refetch) {
        latestRefetch = null
      }
    }
  }, [refetch])

  return { stats, loading, refetch }
}
