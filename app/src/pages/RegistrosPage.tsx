import { useState } from 'react'
import { FadeIn } from '@/components/animations'
import { useRegistros } from '@/hooks/useRegistros'
import {
  downloadParticipantsXlsx,
  promoteRegistroToFacilitator,
  REGISTRO_LIFECYCLE_STATE,
  updateRegistro,
  updateRegistroLifecycle,
} from '@/services/api'
import type { Registro } from '@/types'
import { ChevronLeft, ChevronRight, Download, Filter, MapPin, Phone, Search, Eye, Pencil, Star, ToggleLeft, ToggleRight } from 'lucide-react'

const PARTICIPANT_FUNCTION = {
  PARTICIPANT: 'Participante',
  FACILITATOR: 'Facilitador',
} as const

type ParticipantFunction = (typeof PARTICIPANT_FUNCTION)[keyof typeof PARTICIPANT_FUNCTION]

const EDITABLE_TEXT_FIELDS = ['nombre', 'dui', 'correo', 'prefijo', 'celular', 'departamento', 'municipio'] as const

function isParticipantFunction(value: string): value is ParticipantFunction {
  return Object.values(PARTICIPANT_FUNCTION).some(option => option === value)
}

export function RegistrosPage() {
  const [search, setSearch] = useState('')
  const [filters, setFilters] = useState({ departamento: '', funcion: '', estado: '' })
  const [page, setPage] = useState(1)
  const [selectedRegistro, setSelectedRegistro] = useState<string | null>(null)
  const [editingRegistro, setEditingRegistro] = useState<Registro | null>(null)
  const [editForm, setEditForm] = useState<Partial<Registro>>({})
  const [updatingLifecycleId, setUpdatingLifecycleId] = useState<string | null>(null)
  const [editError, setEditError] = useState<string | null>(null)

  const { registros, total, loading, refetch } = useRegistros({
   search: search || undefined,
   departamento: filters.departamento || undefined,
   funcion: filters.funcion || undefined,
   estado: filters.estado || undefined,
  page,
  limit: 10,
})
  const totalPages = Math.max(1, Math.ceil(total / 10))
  const selectedData = registros.find(r => r.id === selectedRegistro)

  const handleExport = () => downloadParticipantsXlsx({
    search: search || undefined,
    departamento: filters.departamento || undefined,
    funcion: filters.funcion || undefined,
    estado: filters.estado || undefined,
  })
  const startEdit = (r: Registro) => {
    setSelectedRegistro(null)
    setEditingRegistro(r)
    setEditForm({
      ...r,
      funcion: isParticipantFunction(r.funcion) ? r.funcion : PARTICIPANT_FUNCTION.PARTICIPANT,
    })
  }
  const saveEdit = async () => {
    if (!editingRegistro) return
    setEditError(null)
    try {
      await updateRegistro(editingRegistro.id, editForm)
      setEditingRegistro(null)
      await refetch?.()
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'No se pudo actualizar el registro.')
    }
  }
  const promote = async (r: Registro) => { await promoteRegistroToFacilitator(r.id); await refetch?.() }
  const changeLifecycle = async (r: Registro) => {
    setUpdatingLifecycleId(r.id)
    try {
      const nextState = r.estado === 'activo'
        ? REGISTRO_LIFECYCLE_STATE.INACTIVE
        : REGISTRO_LIFECYCLE_STATE.ACTIVE
      await updateRegistroLifecycle(r.id, nextState)
      await refetch?.()
    } finally {
      setUpdatingLifecycleId(null)
    }
  }

  return (
    <div className="space-y-6">
      <FadeIn>
        <div className="bg-charcoal-light rounded-xl border border-warm-tan/[0.08] overflow-hidden">
          <div className="p-4 lg:p-5 border-b border-warm-tan/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="font-display text-lg text-ivory">Registros</h3>
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-48">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-warm-gray/40" />
                <input value={search} onChange={e => { setSearch(e.target.value); setPage(1) }} placeholder="Buscar..." className="w-full pl-9 pr-3 py-2 bg-charcoal border border-warm-tan/15 rounded-lg text-sm text-ivory placeholder:text-warm-gray/40" />
              </div>
              <button onClick={handleExport} className="p-2 rounded-lg bg-gold/10 text-gold border border-gold/20" title="Exportar a Excel"><Download className="w-4 h-4" /></button>
            </div>
          </div>
          <div className="px-4 lg:px-5 py-3 bg-charcoal/40 border-b border-warm-tan/[0.08] flex flex-wrap gap-2">
            <select value={filters.departamento} onChange={e => { setFilters(p => ({ ...p, departamento: e.target.value })); setPage(1) }} className="px-3 py-2 bg-charcoal border border-warm-tan/15 rounded-lg text-sm text-ivory"><option value="">Todos los departamentos</option><option value="San Salvador">San Salvador</option><option value="La Libertad">La Libertad</option><option value="Santa Ana">Santa Ana</option><option value="San Miguel">San Miguel</option><option value="La Paz">La Paz</option></select>
              <select value={filters.funcion} onChange={e => { setFilters(p => ({ ...p, funcion: e.target.value })); setPage(1) }} className="px-3 py-2 bg-charcoal border border-warm-tan/15 rounded-lg text-sm text-ivory"><option value="">Todas las funciones</option><option value="Facilitador">Facilitador</option><option value="Participante">Participante</option><option value="Empleado">Empleado</option></select>
            <button onClick={() => setFilters({ departamento: '', funcion: '', estado: '' })} className="px-3 py-2 bg-charcoal border border-warm-tan/15 rounded-lg text-sm text-ivory"><Filter className="w-4 h-4 inline mr-2" />Limpiar</button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px]">
              <thead><tr className="border-b border-warm-tan/[0.08]"><th className="text-left px-4 py-3 text-[10px] uppercase text-warm-gray/50">Código</th><th className="text-left px-4 py-3 text-[10px] uppercase text-warm-gray/50">Nombre</th><th className="hidden lg:table-cell text-left px-4 py-3 text-[10px] uppercase text-warm-gray/50">Contacto</th><th className="text-left px-4 py-3 text-[10px] uppercase text-warm-gray/50">Depto.</th><th className="text-left px-4 py-3 text-[10px] uppercase text-warm-gray/50">Función</th><th className="text-center px-4 py-3 text-[10px] uppercase text-warm-gray/50">Estado</th><th className="text-center px-4 py-3 text-[10px] uppercase text-warm-gray/50">Acciones</th></tr></thead>
              <tbody>
                {loading ? <tr><td colSpan={7} className="px-4 py-12 text-center text-warm-gray/40">Cargando...</td></tr> : registros.length === 0 ? <tr><td colSpan={7} className="px-4 py-12 text-center text-warm-gray/40">No se encontraron registros</td></tr> : registros.map(r => <tr key={r.id} data-participant-id={r.id} className="border-b border-warm-tan/[0.03] hover:bg-charcoal/30">
                  <td className="px-4 py-3.5"><span className="font-mono text-[11px] text-gold/70">{r.codigo}</span></td>
                  <td className="px-4 py-3.5"><p className="text-sm text-ivory font-medium">{r.nombre}</p><p className="text-[11px] text-warm-gray/50">{r.dui}</p></td>
                  <td className="px-4 py-3.5 hidden lg:table-cell"><div className="flex items-center gap-1 text-[11px] text-warm-gray/50"><Phone className="w-3 h-3" />{r.celular}</div></td>
                  <td className="px-4 py-3.5"><span className="flex items-center gap-1 text-[11px] text-warm-gray/50"><MapPin className="w-3 h-3" />{r.departamento}</span></td>
                  <td className="px-4 py-3.5"><span className="text-[11px] text-ivory/60">{r.funcion}</span></td>
                   <td className="px-4 py-3.5 text-center"><span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-medium ${r.estado === 'activo' ? 'bg-success/10 text-success' : 'bg-warm-gray/10 text-warm-gray'}`}>{r.estado}</span></td>
                    <td className="px-4 py-3.5"><div className="flex items-center justify-center gap-2"><button onClick={() => { setSelectedRegistro(r.id) }} className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-warm-tan/15 text-[11px] text-ivory hover:bg-gold/10"><Eye className="w-3.5 h-3.5" />Ver</button><button onClick={() => startEdit(r)} className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-warm-tan/15 text-[11px] text-ivory hover:bg-gold/10"><Pencil className="w-3.5 h-3.5" />Editar</button><button onClick={() => changeLifecycle(r)} disabled={updatingLifecycleId === r.id} className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-warm-tan/15 text-[11px] text-ivory hover:bg-gold/10 disabled:cursor-wait disabled:opacity-50" aria-label={`${r.estado === 'activo' ? 'Desactivar' : 'Activar'} registro de ${r.nombre}`}>{r.estado === 'activo' ? <ToggleRight className="w-3.5 h-3.5 text-success" /> : <ToggleLeft className="w-3.5 h-3.5 text-warm-gray" />}{updatingLifecycleId === r.id ? 'Actualizando...' : r.estado === 'activo' ? 'Desactivar' : 'Activar'}</button>{r.canPromoteToFacilitator && <button onClick={() => promote(r)} className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-gold/10 border border-gold/20 text-[11px] text-gold"><Star className="w-3.5 h-3.5" />Promover</button>}</div></td>
                </tr>)}
              </tbody>
            </table>
          </div>
          <div className="px-4 lg:px-5 py-3 border-t border-warm-tan/[0.08] flex items-center justify-between gap-3">
              <p className="text-[11px] text-warm-gray/40">Mostrando {registros.length} de {total} registros</p>
            <div className="flex items-center gap-1"><button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1} className="p-1.5 rounded-lg border border-warm-tan/15 disabled:opacity-30"><ChevronLeft className="w-4 h-4" /></button>{Array.from({ length: Math.min(totalPages, 5) }, (_, i) => i + 1).map(p => <button key={p} onClick={() => setPage(p)} className={`w-8 h-8 rounded-lg text-xs ${page === p ? 'bg-gold text-charcoal' : 'text-warm-gray'}`}>{p}</button>)}<button onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages} className="p-1.5 rounded-lg border border-warm-tan/15 disabled:opacity-30"><ChevronRight className="w-4 h-4" /></button></div>
          </div>
        </div>
      </FadeIn>

      {editingRegistro && <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => setEditingRegistro(null)}><div className="bg-charcoal-light rounded-2xl max-w-2xl w-full p-6 border border-warm-tan/15" onClick={e => e.stopPropagation()}><h3 className="font-display text-xl text-ivory mb-4">Editar registro</h3><div className="grid grid-cols-1 md:grid-cols-2 gap-3">{EDITABLE_TEXT_FIELDS.map(field => <input key={field} value={editForm[field] ?? ''} onChange={e => setEditForm(prev => ({ ...prev, [field]: e.target.value }))} className="px-3 py-2 bg-charcoal border border-warm-tan/15 rounded-lg text-sm text-ivory" placeholder={field} />)}<select aria-label="Función" value={editForm.funcion ?? PARTICIPANT_FUNCTION.PARTICIPANT} onChange={e => setEditForm(prev => ({ ...prev, funcion: e.target.value }))} className="px-3 py-2 bg-charcoal border border-warm-tan/15 rounded-lg text-sm text-ivory"><option value={PARTICIPANT_FUNCTION.PARTICIPANT}>Participante</option><option value={PARTICIPANT_FUNCTION.FACILITATOR}>Facilitador</option></select></div>{editError && <p role="alert" className="mt-3 text-sm text-red-300">{editError}</p>}<div className="mt-4 flex justify-end gap-2"><button onClick={() => setEditingRegistro(null)} className="px-4 py-2 rounded-lg border border-warm-tan/15 text-ivory">Cancelar</button><button onClick={saveEdit} className="px-4 py-2 rounded-lg bg-gold text-charcoal font-medium">Guardar</button></div></div></div>}

      {selectedData && !editingRegistro && <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" onClick={() => setSelectedRegistro(null)}><div className="bg-charcoal-light rounded-2xl max-w-lg w-full p-6 border border-warm-tan/15" onClick={e => e.stopPropagation()}><h3 className="font-display text-xl text-ivory mb-4">{selectedData.nombre}</h3><div className="grid grid-cols-2 gap-3 text-sm text-ivory/80">{[{ l: 'Código', v: selectedData.codigo }, { l: 'DUI', v: selectedData.dui }, { l: 'Celular', v: `${selectedData.prefijo} ${selectedData.celular}` }, { l: 'Correo', v: selectedData.correo }, { l: 'Departamento', v: selectedData.departamento }, { l: 'Función', v: selectedData.funcion }].map((f, i) => <div key={i} className="bg-charcoal/50 rounded-lg p-3"><span className="text-[10px] text-warm-gray/50 uppercase">{f.l}</span><p className="mt-1">{f.v || '-'}</p></div>)}</div><div className="mt-4 flex justify-end"><button onClick={() => startEdit(selectedData)} className="px-4 py-2 rounded-lg bg-gold text-charcoal font-medium">Editar</button></div></div></div>}
    </div>
  )
}
