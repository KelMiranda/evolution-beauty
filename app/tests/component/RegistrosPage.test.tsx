import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RegistrosPage } from '@/pages/RegistrosPage'

const mocks = vi.hoisted(() => ({
  refetch: vi.fn(),
  useRegistros: vi.fn(),
  updateRegistro: vi.fn(),
  updateRegistroLifecycle: vi.fn(),
  registro: {
  id: '7',
  nombre: 'Ana López',
  dui: '01234567-8',
  fechaNacimiento: '1990-01-01',
  genero: 'Femenino',
  pais: 'El Salvador',
  prefijo: '+503',
  celular: '70000000',
  correo: 'ana@example.com',
  direccion: '',
  distrito: '',
  departamento: 'San Salvador',
  municipio: 'San Salvador Centro',
  entidad: '',
  funcion: 'Facilitador',
  nivelEducativo: '',
  capacitacion: '',
  autorizaDatos: true,
  observaciones: '',
  fechaRegistro: '2026-08-16',
  codigo: 'ACOES-0007',
  estado: 'activo',
  },
}))

vi.mock('@/components/animations', () => ({ FadeIn: ({ children }: { children: React.ReactNode }) => children }))
vi.mock('@/hooks/useRegistros', () => ({
  useRegistros: mocks.useRegistros,
}))
vi.mock('@/services/api', () => ({
  downloadParticipantsXlsx: vi.fn(),
  promoteRegistroToFacilitator: vi.fn(),
  REGISTRO_LIFECYCLE_STATE: { ACTIVE: 'active', INACTIVE: 'inactive' },
  updateRegistro: mocks.updateRegistro,
  updateRegistroLifecycle: mocks.updateRegistroLifecycle,
}))

describe('RegistrosPage', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.useRegistros.mockReturnValue({ registros: [mocks.registro], total: 1, loading: false, refetch: mocks.refetch })
  })

  it('passes the function filter to the registros request', () => {
    render(<RegistrosPage />)

    fireEvent.change(screen.getByDisplayValue('Todas las funciones'), { target: { value: 'Participante' } })

    expect(mocks.useRegistros).toHaveBeenLastCalledWith(expect.objectContaining({ funcion: 'Participante' }))
  })

  it('persists a lifecycle change and refetches the list', async () => {
    render(<RegistrosPage />)

    fireEvent.click(screen.getByRole('button', { name: 'Desactivar registro de Ana López' }))

    await waitFor(() => expect(mocks.updateRegistroLifecycle).toHaveBeenCalledWith('7', 'inactive'))
    expect(mocks.refetch).toHaveBeenCalledOnce()
  })

  it('keeps Spanish display labels separate from API lifecycle values', async () => {
    const api = await import('@/services/api')

    expect(api.REGISTRO_LIFECYCLE_STATE).toEqual({ ACTIVE: 'active', INACTIVE: 'inactive' })
    expect(mocks.registro.estado).toBe('activo')
  })

  it('uses only canonical participant functions and preserves a valid current value', () => {
    render(<RegistrosPage />)

    fireEvent.click(screen.getByRole('button', { name: /editar/i }))
    const functionSelect = screen.getByRole('combobox', { name: 'Función' })
    const options = within(functionSelect).getAllByRole('option')

    expect(options.map(option => option.textContent)).toEqual(['Participante', 'Facilitador'])
    expect(functionSelect).toHaveValue('Facilitador')
  })

  it('keeps the facilitator select but surfaces an ineligible promotion rejection', async () => {
    const originalFunction = mocks.registro.funcion
    mocks.registro.funcion = 'Participante'
    mocks.updateRegistro.mockRejectedValueOnce(new Error('El participante necesita un certificado antes de ser facilitador'))

    render(<RegistrosPage />)
    fireEvent.click(screen.getByRole('button', { name: /editar/i }))
    fireEvent.change(screen.getByRole('combobox', { name: 'Función' }), { target: { value: 'Facilitador' } })
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('El participante necesita un certificado antes de ser facilitador')
    expect(mocks.refetch).not.toHaveBeenCalled()
    mocks.registro.funcion = originalFunction
  })
})
