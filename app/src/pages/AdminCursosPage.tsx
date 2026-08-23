import { useState, useEffect, useMemo, useRef } from 'react'
import { getCursos, deleteCurso, createCurso, updateCurso, reverseGeocode, forwardGeocode, ValidationApiError, getFacilitators, getLegacyFacilitators, promoteFacilitatorParticipant } from '@/services/api'

const COURSE_FIELD_LABELS: Record<string, string> = {
  name: 'Nombre del curso', description: 'Descripción', category: 'Categoría', level: 'Nivel',
  facilitatorId: 'Facilitador', instructor: 'Instructor', instructorBio: 'Biografía del instructor',
  price: 'Precio', priceOriginal: 'Precio original', image: 'Imagen', fechaInicio: 'Fecha de inicio',
  fechaFin: 'Fecha de fin', horario: 'Horario', ubicacion: 'Ubicación', departamento: 'Departamento',
  municipio: 'Municipio', lat: 'Latitud', lng: 'Longitud', cupoMaximo: 'Cupo máximo', estado: 'Estado', tags: 'Etiquetas',
}
const COURSE_VALIDATED_FIELDS = ['nombre', 'descripcion', 'categoria', 'fechaInicio', 'fechaFin', 'lat', 'lng'] as const
function validCoordinates(lat: number, lng: number) { return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180 }
function validateCourseFields(form: typeof emptyCurso, latInput: string, lngInput: string): Record<string, string> {
  const errors: Record<string, string> = {}
  if (!form.nombre.trim()) errors.nombre = 'El nombre es obligatorio.'
  if (!form.descripcion.trim()) errors.descripcion = 'La descripción es obligatoria.'
  else if (form.descripcion.trim().length < 10) errors.descripcion = 'La descripción debe tener al menos 10 caracteres'
  if (!form.categoria.trim()) errors.categoria = 'Seleccioná una categoría.'
  if (!form.fechaInicio) errors.fechaInicio = 'La fecha de inicio es obligatoria.'
  if (!form.fechaFin) errors.fechaFin = 'La fecha de fin es obligatoria.'
  if (form.fechaInicio && form.fechaFin && form.fechaFin < form.fechaInicio) errors.fechaFin = 'La fecha fin no puede ser anterior a la fecha de inicio.'
  const hasLat = latInput.trim() !== '', hasLng = lngInput.trim() !== ''
  if (hasLat !== hasLng) { errors.lat = 'Ingresá latitud y longitud juntas.'; errors.lng = 'Ingresá latitud y longitud juntas.' }
  else if (hasLat && !validCoordinates(Number(latInput), Number(lngInput))) { errors.lat = 'La latitud debe estar entre -90 y 90.'; errors.lng = 'La longitud debe estar entre -180 y 180.' }
  return errors
}

export function formatCourseValidationIssues(issues: ValidationApiError['issues']): string {
  return issues.map(issue => {
    const field = issue.path.length > 0 ? String(issue.path[0]) : ''
    const label = COURSE_FIELD_LABELS[field] ?? (field ? field : 'Formulario')
    return `${label}: ${issue.message}`
  }).join(' ')
}
import { AnimatedSection } from '@/components/AnimatedSection'
import {
  Plus, Search, Pencil, Trash2, X, MapPin, Loader
} from 'lucide-react'
import type { Curso } from '@/types'
import { elSalvadorDepartments, municipalitiesByDepartment } from '@/lib/geo'
import { resolveFacilitatorName } from '@/lib/facilitators'
import { CourseLocationMap } from '@/components/CourseLocationMap'

const emptyCurso: Omit<Curso, 'id' | 'inscritos' | 'fechaRegistro'> = {
  nombre: '', descripcion: '', categoria: 'Colorimetría', nivel: 'Básico',
  precio: 0, imagen: '', fechaInicio: '', fechaFin: '', horario: '',
  ubicacion: '', departamento: '', municipio: '', lat: 0, lng: 0, cupoMaximo: 20, instructor: '',
  instructorBio: '', estado: 'abierto', tags: [], facilitadorId: '',
}

export function AdminCursosPage() {
  const [cursos, setCursos] = useState<Curso[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [showModal, setShowModal] = useState(false)
  const [editing, setEditing] = useState<Curso | null>(null)
  const [form, setForm] = useState(emptyCurso)
  const [tagInput, setTagInput] = useState('')
  const [selectedDept, setSelectedDept] = useState('')
  const [selectedMun, setSelectedMun] = useState('')
  const [loadingGeo, setLoadingGeo] = useState(false)
  const [latInput, setLatInput] = useState('')
  const [lngInput, setLngInput] = useState('')
  const [facilitators, setFacilitators] = useState<Array<{ id: string; name: string }>>([])
  const [legacyFacilitators, setLegacyFacilitators] = useState<Array<{ id: number; full_name: string; email: string | null }>>([])
  const [submitError, setSubmitError] = useState('')
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const formRef = useRef<HTMLFormElement>(null)

  const fieldErrors = useMemo(() => validateCourseFields(form, latInput, lngInput), [form, latInput, lngInput])
  const mapCoordinates = useMemo(() => {
    const lat = Number(latInput)
    const lng = Number(lngInput)
    return validCoordinates(lat, lng) ? { lat, lng } : null
  }, [latInput, lngInput])

  useEffect(() => { load() }, [search])
  useEffect(() => {
    Promise.all([getFacilitators(), getLegacyFacilitators()]).then(([current, legacy]) => {
      setFacilitators(current)
      setLegacyFacilitators(legacy)
    }).catch(() => { setFacilitators([]); setLegacyFacilitators([]) })
  }, [])

  const enableLegacyFacilitator = async (participantId: number) => {
    try {
      await promoteFacilitatorParticipant(participantId)
      const [current, legacy] = await Promise.all([getFacilitators(), getLegacyFacilitators()])
      setFacilitators(current)
      setLegacyFacilitators(legacy)
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'No se pudo habilitar el facilitador.')
    }
  }

  const load = async () => {
    setLoading(true)
    const data = await getCursos({ search: search || undefined })
    setCursos(data)
    setLoading(false)
  }

  const openCreate = () => {
    setEditing(null)
    setForm(emptyCurso)
    setTagInput('')
    setSelectedDept('')
    setSelectedMun('')
    setLatInput('')
    setLngInput('')
    setSubmitError('')
    setTouched({})
    setShowModal(true)
  }

  const openEdit = (curso: Curso) => {
    setEditing(curso)
    setForm({
      nombre: curso.nombre, descripcion: curso.descripcion, categoria: curso.categoria,
      nivel: curso.nivel, precio: curso.precio, precioOriginal: curso.precioOriginal,
      imagen: curso.imagen, fechaInicio: curso.fechaInicio, fechaFin: curso.fechaFin,
      horario: curso.horario, ubicacion: curso.ubicacion, departamento: curso.departamento,
      municipio: curso.municipio, lat: curso.lat, lng: curso.lng,
      cupoMaximo: curso.cupoMaximo, instructor: curso.instructor, instructorBio: curso.instructorBio,
      facilitadorId: curso.facilitadorId ?? '',
      estado: curso.estado, tags: [...curso.tags],
    })
    setTagInput('')
    setSelectedDept(curso.departamento)
    setSelectedMun(curso.municipio)
    setLatInput(curso.lat ? String(curso.lat) : '')
    setLngInput(curso.lng ? String(curso.lng) : '')
    setSubmitError('')
    setTouched({})
    setShowModal(true)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmitError('')
    const submittedFormElement = formRef.current ?? (e.currentTarget as HTMLFormElement)
    const submittedValue = (name: string, fallback: string) => {
      const element = submittedFormElement.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null
      return element ? element.value : fallback
    }
    const submittedForm = {
      ...form,
      nombre: submittedValue('nombre', form.nombre),
      descripcion: submittedValue('descripcion', form.descripcion),
      fechaInicio: submittedValue('fechaInicio', form.fechaInicio),
      fechaFin: submittedValue('fechaFin', form.fechaFin),
      horario: submittedValue('horario', form.horario),
      ubicacion: submittedValue('ubicacion', form.ubicacion),
      departamento: submittedValue('departamento', selectedDept || form.departamento),
      municipio: submittedValue('municipio', selectedMun || form.municipio),
      instructor: submittedValue('instructor', form.instructor),
      cupoMaximo: Number(submittedValue('cupoMaximo', String(form.cupoMaximo)).trim() || String(form.cupoMaximo)),
    }
    const facilitatorId = submittedValue('facilitadorId', form.facilitadorId ?? '')
    const selectedFacilitator = facilitators.find(f => f.id === facilitatorId)
    const instructor = selectedFacilitator?.name ?? submittedForm.instructor.trim()
    setTouched(Object.fromEntries(COURSE_VALIDATED_FIELDS.map(field => [field, true])))
    const submittedErrors = validateCourseFields(submittedForm, latInput, lngInput)
    if (Object.keys(submittedErrors).length > 0) {
      setSubmitError(Object.values(submittedErrors)[0])
      return
    }
    const validationError = validateCourseForm(submittedForm, instructor)
    if (validationError) {
      setSubmitError(validationError)
      return
    }

    const payload = { ...submittedForm, facilitadorId: facilitatorId || '', instructor, lat: latInput.trim() ? Number(latInput) : 0, lng: lngInput.trim() ? Number(lngInput) : 0 }
    try {
      if (editing) {
        await updateCurso(editing.id, payload)
      } else {
        await createCurso(payload)
      }
      setShowModal(false)
      load()
    } catch (error: unknown) {
      if (error instanceof ValidationApiError) {
        setSubmitError(formatCourseValidationIssues(error.issues))
      } else {
        setSubmitError(error instanceof Error ? error.message : 'No se pudo guardar el curso. Intentá nuevamente.')
      }
    }
  }

  const detectLocation = async () => {
    setSubmitError('')
    const hasLat = latInput.trim() !== ''
    const hasLng = lngInput.trim() !== ''
    const lat = parseFloat(latInput)
    const lng = parseFloat(lngInput)
    if (hasLat !== hasLng || (hasLat && (isNaN(lat) || isNaN(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180))) {
      setSubmitError('Ingresá coordenadas válidas (lat: -90 a 90, lng: -180 a 180) o dejá ambas vacías para buscar por dirección.')
      return
    }
    setLoadingGeo(true)
    try {
      let result
      if (hasLat) {
        result = await reverseGeocode(lat, lng)
      } else if (navigator.geolocation) {
        try {
          const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 10000 }))
          const currentLat = position.coords.latitude
          const currentLng = position.coords.longitude
          setLatInput(String(currentLat)); setLngInput(String(currentLng))
          result = await reverseGeocode(currentLat, currentLng)
        } catch {
          const address = form.ubicacion.trim()
          if (!address) { setSubmitError('No se pudo acceder a tu ubicación. Permití el acceso o ingresá una dirección para buscarla.'); return }
          result = await forwardGeocode(address)
        }
      } else {
        const address = form.ubicacion.trim()
        if (!address) { setSubmitError('La geolocalización no está disponible. Ingresá una dirección para buscarla.'); return }
        result = await forwardGeocode(address)
      }
      if (!result) { setSubmitError('No se encontró una ubicación para esos datos.'); return }
       const resolvedLat = result.lat ?? lat
       const resolvedLng = result.lng ?? lng
       const resolvedAddress = result.ubicacion?.trim() || form.ubicacion.trim()
      setLatInput(String(resolvedLat)); setLngInput(String(resolvedLng))
      setTouched(previous => ({ ...previous, lat: true, lng: true }))
    // Check if the department is in our list
     const deptMatch = elSalvadorDepartments.find(d => d.toLowerCase() === result.departamento?.toLowerCase())
    if (deptMatch) {
      setSelectedDept(deptMatch)
      const munList = municipalitiesByDepartment[deptMatch] ?? []
       const munMatch = munList.find(m => m.toLowerCase() === result.municipio?.toLowerCase())
      if (munMatch) {
        setSelectedMun(munMatch)
          setForm(p => ({ ...p, departamento: deptMatch, municipio: munMatch, ubicacion: resolvedAddress, lat: resolvedLat, lng: resolvedLng }))
      } else {
        setSelectedMun('')
          setForm(p => ({ ...p, departamento: deptMatch, municipio: p.municipio, ubicacion: resolvedAddress, lat: resolvedLat, lng: resolvedLng }))
      }
    } else {
      // Department not recognized — still fill what we can
        setForm(p => ({ ...p, ubicacion: resolvedAddress, lat: resolvedLat, lng: resolvedLng }))
        if (result.departamento) setSubmitError(`Departamento "${result.departamento}" no encontrado en la lista. Seleccioná manualmente.`)
      }
    } catch (error) {
      setSubmitError(error instanceof Error ? `No se pudo consultar la ubicación: ${error.message}` : 'No se pudo consultar la ubicación.')
    } finally { setLoadingGeo(false) }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('¿Eliminar este curso?')) return
    await deleteCurso(id)
    load()
  }

  const addTag = () => {
    if (tagInput.trim() && !form.tags.includes(tagInput.trim())) {
      setForm(p => ({ ...p, tags: [...p.tags, tagInput.trim()] }))
      setTagInput('')
    }
  }

  const removeTag = (tag: string) => {
    setForm(p => ({ ...p, tags: p.tags.filter(t => t !== tag) }))
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl text-ivory">Cursos</h2>
          <p className="text-sm text-warm-gray mt-1">Gestiona los cursos y capacitaciones ACOES</p>
        </div>
        <button onClick={openCreate} className="flex items-center gap-2 px-5 py-2.5 bg-gold text-charcoal text-sm font-semibold rounded-xl hover:bg-gold-light transition-colors">
          <Plus className="w-4 h-4" /> Nuevo curso
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-warm-gray" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Buscar cursos..."
          className="w-full pl-11 pr-4 py-3 bg-charcoal-light border border-warm-tan/20 rounded-xl text-sm text-ivory placeholder:text-warm-gray focus:outline-none focus:border-gold/50"
        />
      </div>

      {/* Table */}
      <AnimatedSection className="bg-charcoal-light rounded-xl border border-warm-tan/10 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-warm-tan/10">
                <th className="text-left px-4 py-3 text-[10px] font-mono tracking-wider uppercase text-warm-gray">Curso</th>
                <th className="text-left px-4 py-3 text-[10px] font-mono tracking-wider uppercase text-warm-gray hidden md:table-cell">Categoría</th>
                <th className="text-left px-4 py-3 text-[10px] font-mono tracking-wider uppercase text-warm-gray hidden lg:table-cell">Facilitador</th>
                <th className="text-left px-4 py-3 text-[10px] font-mono tracking-wider uppercase text-warm-gray">Cupos</th>
                <th className="text-left px-4 py-3 text-[10px] font-mono tracking-wider uppercase text-warm-gray hidden sm:table-cell">Precio</th>
                <th className="text-left px-4 py-3 text-[10px] font-mono tracking-wider uppercase text-warm-gray">Estado</th>
                <th className="text-left px-4 py-3 text-[10px] font-mono tracking-wider uppercase text-warm-gray">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i} className="border-b border-warm-tan/5"><td colSpan={7} className="px-4 py-4"><div className="h-3 bg-warm-tan/10 rounded animate-pulse" /></td></tr>
                ))
              ) : cursos.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-12 text-center text-warm-gray">No hay cursos</td></tr>
              ) : (
                cursos.map(c => (
                  <tr key={c.id} className="border-b border-warm-tan/5 hover:bg-charcoal/30 transition-colors">
                    <td className="px-4 py-3">
                      <p className="text-sm text-ivory font-medium">{c.nombre}</p>
                      <p className="text-[11px] text-warm-gray">{c.instructor}</p>
                    </td>
                    <td className="px-4 py-3 hidden md:table-cell">
                      <span className="text-xs text-gold">{c.categoria}</span>
                    </td>
                    <td className="px-4 py-3 hidden lg:table-cell">
                      <span className="text-xs text-ivory">{resolveFacilitatorName(c.facilitadorId, facilitators) || '—'}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs ${c.cupoMaximo - c.inscritos <= 3 ? 'text-error' : 'text-ivory'}`}>
                        {c.inscritos}/{c.cupoMaximo}
                      </span>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell">
                      <span className="text-sm text-ivory">{c.precio === 0 ? 'Gratis' : `$${c.precio}`}</span>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge estado={c.estado} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button onClick={() => openEdit(c)} className="p-1.5 rounded-lg hover:bg-gold/10 text-warm-gray hover:text-gold transition-colors">
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button onClick={() => handleDelete(c.id)} className="p-1.5 rounded-lg hover:bg-error/10 text-warm-gray hover:text-error transition-colors">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </AnimatedSection>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-start justify-center p-4 sm:items-center bg-black/60 backdrop-blur-sm" onClick={() => setShowModal(false)}>
          <div data-lenis-prevent className="bg-charcoal-light rounded-2xl max-w-2xl w-full max-h-[calc(100dvh-2rem)] overflow-y-auto overscroll-contain border border-warm-tan/20 shadow-glow" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-6 py-4 border-b border-warm-tan/10 flex-shrink-0">
              <h3 className="font-display text-2xl text-ivory">{editing ? 'Editar curso' : 'Nuevo curso'}</h3>
              <button onClick={() => setShowModal(false)} className="p-1.5 rounded-lg hover:bg-charcoal text-warm-gray hover:text-ivory"><X className="w-5 h-5" /></button>
            </div>

            <form ref={formRef} id="curso-form" onSubmit={handleSubmit} className="px-6 py-4 space-y-4">
              {submitError && <div role="alert" className="rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-sm text-error">{submitError}</div>}
              <div className="space-y-4">
                <div className="grid md:grid-cols-2 gap-4">
                   <Field name="nombre" label="Nombre" value={form.nombre} onChange={v => setForm(p => ({ ...p, nombre: v }))} required error={touched.nombre ? fieldErrors.nombre : ''} onBlur={() => setTouched(p => ({ ...p, nombre: true }))} />
                   <Field name="categoria" label="Categoría" value={form.categoria} onChange={v => setForm(p => ({ ...p, categoria: v }))} select required options={['', 'Colorimetría', 'Corte', 'Manicure', 'Maquillaje', 'Tratamientos', 'Barbería', 'Estilismo', 'Spa']} error={touched.categoria ? fieldErrors.categoria : ''} onBlur={() => setTouched(p => ({ ...p, categoria: true }))} />
                </div>
                      <Field name="facilitadorId" label="Facilitador" value={form.facilitadorId || ''} onChange={v => setForm(p => ({ ...p, facilitadorId: v, instructor: resolveFacilitatorName(v, facilitators) || p.instructor }))} select options={['', ...facilitators.map(f => `${f.id}|${f.name}`)]} />
                      {legacyFacilitators.length > 0 && <div className="text-xs text-warm-gray/70">
                        Facilitadores existentes requieren habilitación para vincularse a cursos:
                        {legacyFacilitators.map(f => <button type="button" key={f.id} className="ml-2 text-gold underline" onClick={() => enableLegacyFacilitator(f.id)}>
                          Habilitar {f.full_name}
                        </button>)}
                      </div>}
                 <Field name="descripcion" label="Descripción" value={form.descripcion} onChange={v => setForm(p => ({ ...p, descripcion: v }))} textarea required error={touched.descripcion ? fieldErrors.descripcion : ''} onBlur={() => setTouched(p => ({ ...p, descripcion: true }))} />
                <div className="grid md:grid-cols-2 gap-4">
                  <Field label="Nivel" value={form.nivel} onChange={v => setForm(p => ({ ...p, nivel: v }))} select required options={['', 'Básico', 'Intermedio', 'Avanzado']} />
                  <Field label="Estado" value={form.estado} onChange={v => setForm(p => ({ ...p, estado: v as Curso['estado'] }))} select required options={['', 'abierto', 'lleno', 'en_curso', 'finalizado', 'proximamente']} />
                </div>
                <div className="grid md:grid-cols-3 gap-4">
                  <Field label="Precio ($)" type="number" value={String(form.precio)} onChange={v => setForm(p => ({ ...p, precio: Number(v) }))} />
                   <Field name="cupoMaximo" label="Cupo máximo" type="number" value={String(form.cupoMaximo)} onChange={v => setForm(p => ({ ...p, cupoMaximo: Number(v) }))} required min={1} max={100} />
                   <Field name="horario" label="Horario" value={form.horario} onChange={v => setForm(p => ({ ...p, horario: v }))} required />
                </div>
                <div className="grid md:grid-cols-2 gap-4">
                   <Field name="fechaInicio" label="Fecha inicio" type="date" value={form.fechaInicio} onChange={v => setForm(p => ({ ...p, fechaInicio: v }))} required error={touched.fechaInicio ? fieldErrors.fechaInicio : ''} onBlur={() => setTouched(p => ({ ...p, fechaInicio: true }))} />
                   <Field name="fechaFin" label="Fecha fin" type="date" value={form.fechaFin} onChange={v => setForm(p => ({ ...p, fechaFin: v }))} required error={touched.fechaFin ? fieldErrors.fechaFin : ''} onBlur={() => setTouched(p => ({ ...p, fechaFin: true }))} />
                </div>
                <Field label="URL imagen" value={form.imagen} onChange={v => setForm(p => ({ ...p, imagen: v }))} placeholder="https://..." />

                {/* Ubicación dinámica */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-gold flex-shrink-0" />
                    <span className="text-xs text-warm-gray uppercase tracking-wider">Ubicación</span>
                  </div>

                  {/* Coordenadas + botón detectar */}
                  <div className="grid md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-[10px] text-warm-gray/70">Latitud</label>
                      <input
                        type="number"
                        step="any"
                        value={latInput}
                         onChange={e => { setLatInput(e.target.value); setTouched(p => ({ ...p, lat: true })) }}
                         onBlur={() => setTouched(p => ({ ...p, lat: true }))}
                         aria-invalid={Boolean(touched.lat && fieldErrors.lat)} aria-describedby="lat-error"
                        placeholder="ej: 13.6929"
                         className={`mt-1 w-full px-3 py-2 bg-charcoal rounded-lg text-sm text-ivory placeholder:text-warm-gray/40 focus:outline-none focus:border-gold/50 ${touched.lat && fieldErrors.lat ? 'border-error' : touched.lat ? 'border-success' : 'border-warm-tan/20'}`}
                      />
                      {touched.lat && fieldErrors.lat && <p id="lat-error" className="mt-1 text-xs text-error">{fieldErrors.lat}</p>}
                    </div>
                    <div>
                      <label className="text-[10px] text-warm-gray/70">Longitud</label>
                      <input
                        type="number"
                        step="any"
                        value={lngInput}
                         onChange={e => { setLngInput(e.target.value); setTouched(p => ({ ...p, lng: true })) }}
                         onBlur={() => setTouched(p => ({ ...p, lng: true }))}
                         aria-invalid={Boolean(touched.lng && fieldErrors.lng)} aria-describedby="lng-error"
                        placeholder="ej: -89.2182"
                         className={`mt-1 w-full px-3 py-2 bg-charcoal rounded-lg text-sm text-ivory placeholder:text-warm-gray/40 focus:outline-none focus:border-gold/50 ${touched.lng && fieldErrors.lng ? 'border-error' : touched.lng ? 'border-success' : 'border-warm-tan/20'}`}
                      />
                      {touched.lng && fieldErrors.lng && <p id="lng-error" className="mt-1 text-xs text-error">{fieldErrors.lng}</p>}
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={detectLocation}
                        disabled={loadingGeo}
                        className="w-full py-2 px-3 bg-gold/10 text-gold border border-gold/20 rounded-lg text-sm hover:bg-gold/20 disabled:opacity-50 flex items-center justify-center gap-2 transition-colors"
                      >
                        {loadingGeo ? <Loader className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
                        {loadingGeo ? 'Detectando...' : 'Detectar'}
                      </button>
                    </div>
                  </div>

                  {/* Ubicación fillable */}
                  <Field
                    name="ubicacion"
                    label="Dirección / Descripción"
                    value={form.ubicacion}
                    onChange={v => setForm(p => ({ ...p, ubicacion: v }))}
                    placeholder="ej: Centro de Capacitación ACOES, San Salvador" required
                   />

                    <CourseLocationMap coordinates={mapCoordinates} onChange={(lat, lng) => { setLatInput(String(lat)); setLngInput(String(lng)); setTouched(p => ({ ...p, lat: true, lng: true })) }} />

                  {/* Departamento / Municipio */}
                  <div className="grid md:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[10px] text-warm-gray uppercase tracking-wider">Departamento</label>
                       <select
                         name="departamento"
                        value={selectedDept}
                        onChange={e => { setSelectedDept(e.target.value); setSelectedMun(''); setForm(p => ({ ...p, departamento: e.target.value, municipio: '' })); }}
                        className="mt-1 w-full px-3 py-2 bg-charcoal border border-warm-tan/20 rounded-lg text-sm text-ivory focus:outline-none focus:border-gold/50 appearance-none"
                      >
                        <option value="">Selecciona un departamento</option>
                        {elSalvadorDepartments.map(d => <option key={d} value={d}>{d}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-[10px] text-warm-gray uppercase tracking-wider">Municipio</label>
                       <select
                         name="municipio"
                        value={selectedMun}
                        onChange={e => { setSelectedMun(e.target.value); setForm(p => ({ ...p, municipio: e.target.value })); }}
                        className="mt-1 w-full px-3 py-2 bg-charcoal border border-warm-tan/20 rounded-lg text-sm text-ivory focus:outline-none focus:border-gold/50 appearance-none"
                      >
                        <option value="">Selecciona un municipio</option>
                        {(municipalitiesByDepartment[selectedDept] || []).map(m => <option key={m} value={m}>{m}</option>)}
                      </select>
                    </div>
                  </div>
                </div>
                <div className="grid md:grid-cols-2 gap-4">
                   <Field name="instructor" label="Instructor" value={form.instructor} onChange={v => setForm(p => ({ ...p, instructor: v }))} required />
                  <Field label="Bio instructor" value={form.instructorBio} onChange={v => setForm(p => ({ ...p, instructorBio: v }))} />
                </div>

                {/* Tags */}
                <div>
                  <label className="text-[10px] text-warm-gray uppercase tracking-wider">Tags</label>
                  <div className="flex gap-2 mt-1.5">
                    <input
                      value={tagInput}
                      onChange={e => setTagInput(e.target.value)}
                      onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), addTag())}
                      placeholder="Agregar tag..."
                      className="flex-1 px-4 py-2 bg-charcoal border border-warm-tan/20 rounded-lg text-sm text-ivory placeholder:text-warm-gray focus:outline-none focus:border-gold/50"
                    />
                    <button type="button" onClick={addTag} className="px-4 py-2 bg-gold/10 text-gold rounded-lg hover:bg-gold/20 text-sm">Agregar</button>
                  </div>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {form.tags.map(tag => (
                      <span key={tag} className="flex items-center gap-1 px-2 py-1 bg-charcoal-lighter text-ivory text-xs rounded-md border border-warm-tan/20">
                        {tag}
                        <button type="button" onClick={() => removeTag(tag)} className="text-warm-gray hover:text-error"><X className="w-3 h-3" /></button>
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </form>

            <div className="flex gap-3 px-6 py-4 border-t border-warm-tan/10 flex-shrink-0">
              <button type="button" onClick={() => setShowModal(false)} className="flex-1 py-3 border border-warm-tan/20 text-warm-gray text-sm rounded-xl hover:border-warm-tan/40">Cancelar</button>
              <button type="submit" form="curso-form" className="flex-1 py-3 bg-gold text-charcoal text-sm font-semibold rounded-xl hover:bg-gold-light">{editing ? 'Guardar cambios' : 'Crear curso'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function validateCourseForm(form: typeof emptyCurso, instructor: string): string {
  if (!form.descripcion.trim()) return 'La descripción es obligatoria.'
  if (!instructor.trim()) return 'Seleccioná un facilitador existente o ingresá un instructor.'
  if (!form.fechaInicio || !form.fechaFin) return 'Las fechas de inicio y fin son obligatorias.'
  if (form.fechaFin < form.fechaInicio) return 'La fecha fin no puede ser anterior a la fecha de inicio.'
  if (!form.horario.trim()) return 'El horario es obligatorio.'
  if (!form.ubicacion.trim()) return 'La ubicación es obligatoria.'
  if (!form.categoria.trim() || !form.nivel.trim() || !form.estado.trim()) return 'Completá categoría, nivel y estado.'
  if (!Number.isInteger(form.cupoMaximo) || form.cupoMaximo < 1 || form.cupoMaximo > 100) return 'El cupo máximo debe ser un número entero entre 1 y 100.'
  return ''
}

function StatusBadge({ estado }: { estado: Curso['estado'] }) {
  const styles: Record<string, string> = {
    abierto: 'bg-success/10 text-success',
    lleno: 'bg-error/10 text-error',
    en_curso: 'bg-gold/10 text-gold',
    finalizado: 'bg-warm-tan/10 text-warm-gray',
    proximamente: 'bg-ivory/10 text-ivory',
  }
  return <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium ${styles[estado] || ''}`}>{estado.replace('_', ' ')}</span>
}

function Field({ name, label, value, onChange, type = 'text', textarea, select, options, placeholder, required, min, max, error, onBlur }: {
  name?: string; label: string; value: string; onChange: (v: string) => void; type?: string; textarea?: boolean; select?: boolean; options?: string[]; placeholder?: string; required?: boolean; min?: number; max?: number; error?: string; onBlur?: () => void
}) {
  const describedBy = error ? `${name ?? label.toLowerCase().replaceAll(' ', '-')}-error` : undefined
  const classes = `mt-1.5 w-full px-4 py-2.5 bg-charcoal rounded-lg text-sm text-ivory placeholder:text-warm-gray focus:outline-none focus:border-gold/50 ${error ? 'border border-error' : 'border border-warm-tan/20'}`
  return (
    <div>
      <label htmlFor={name} className="text-[10px] text-warm-gray uppercase tracking-wider">{label}{required && ' *'}</label>
      {textarea ? (
        <textarea id={name} name={name} required={required} value={value} onChange={e => onChange(e.target.value)} onBlur={onBlur} aria-invalid={Boolean(error)} aria-describedby={describedBy} rows={3} className={`${classes} resize-none`} />
      ) : select ? (
        <select id={name} name={name} required={required} value={value} onChange={e => onChange(e.target.value)} onBlur={onBlur} aria-invalid={Boolean(error)} aria-describedby={describedBy} className={`${classes} appearance-none`}>
          {options?.map(o => {
            const [rawValue, rawLabel] = o.includes('|') ? o.split('|', 2) : [o, o]
            return <option key={rawValue || rawLabel} value={rawValue}>{rawLabel || rawValue || '—'}</option>
          })}
        </select>
      ) : (
        <input id={name} name={name} required={required} min={min} max={max} type={type} value={value} onChange={e => onChange(e.target.value)} onBlur={onBlur} aria-invalid={Boolean(error)} aria-describedby={describedBy} placeholder={placeholder} className={classes} />
      )}
      {error && <p id={describedBy} className="mt-1 text-xs text-error">{error}</p>}
    </div>
  )
}
