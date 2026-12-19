import { useEffect, useMemo, useRef, useState } from 'react'
import 'animate.css'
import { Toaster, toast } from 'sonner'
import { CheckCircle2, ExternalLink, FileCheck2, Info, Layers, Loader2, RefreshCw, Search, Stamp, X } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { BotonPdf, EncabezadoImpresion } from '@/components/Exportar'
import { BotonExcel, encabezadoLibro, hoy } from '@/components/ExportarExcel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusModal, type StatusModalType } from '@/components/StatusModal'
import { Archivos, AvisoProveedor, Encabezado, EstadoBadge, Mensajes, MonedaTc, NavCfdi, SelectorReceptor, urlEmitido } from '@/components/Comun'
import { BarraAcciones, BotonesVistaPrevia, PanelAgrupado, PanelDivision } from '@/components/Fase3'
import { DatosFiscalesForm, fiscalesDeRespuesta as fiscalesDe, ProveedorFiscal, type FiscalesActuales } from '@/components/DatosFiscales'
import { cn } from '@/lib/utils'
import { gradientBtnCls, inputCls, useTheme } from '@/lib/ui'
import { tieneCapacidad, avisoAmbiente, esProduccion,
  borradorPath, coincide, esProveedorAptus, esperarTrabajo, etiquetaParte, formatFecha, formatMoney, getArchivo, getPendientes, getProveedor, MAX_AGRUPAR_UI, COLS_PENDIENTES, prepararFactura, timbrarFactura,
  type Cfdi, type OpcionesMoneda, type Pendiente, type Pendientes, type Preparado, type Proveedor, timbraEnPantallas
} from '@/lib/cfdi'

type Modal = { isOpen: boolean; type: StatusModalType; title: string; message: string }
type ModoPanel = 'completa' | 'conceptos' | 'importe'
const th = 'py-1.5 pr-3 font-medium text-[11px] text-slate-500 text-left'
const num = 'tabular-nums text-right whitespace-nowrap'

// Un solo concepto de honorarios o detallado. Solo aparece si el servidor manda la sugerencia (la regla la
// decide el servidor; al cambiar la moneda se descarta la elección y vale la nueva sugerencia).
function ConceptoUnico({ unico, nombre, sugerido, onCambio, disabled }: { unico: boolean; nombre: string; sugerido: boolean; onCambio: (v: boolean) => void; disabled?: boolean }) {
  const seg = (on: boolean) => cn('px-3 h-8 text-xs font-semibold rounded-md border whitespace-nowrap disabled:opacity-50', on ? 'bg-white text-theme-text shadow-sm border-slate-200' : 'text-slate-500 border-transparent hover:bg-theme-light')
  return (
    <div data-concepto-unico={unico ? 'unico' : 'detallado'} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-1.5">
      <span className="block text-theme-text font-semibold text-xs">Conceptos del CFDI</span>
      <div role="radiogroup" aria-label="Conceptos del CFDI" className="inline-flex flex-wrap gap-1 bg-white p-1 rounded-lg border border-slate-200">
        <button type="button" role="radio" aria-checked={unico} disabled={disabled} className={seg(unico)} onClick={() => !unico && onCambio(true)}>Un solo concepto de {nombre.toLowerCase()}</button>
        <button type="button" role="radio" aria-checked={!unico} disabled={disabled} className={seg(!unico)} onClick={() => unico && onCambio(false)}>Detallado</button>
      </div>
      <p className="text-[11px] text-slate-500">{unico ? `Todos los conceptos (honorarios, gastos…) se timbran juntos como ${nombre}; el monto no cambia.` : 'Cada concepto (honorarios, gastos…) va por separado, como en la factura de Books.'}{sugerido ? ' Es lo sugerido para este CFDI.' : ''}</p>
    </div>
  )
}

// Por qué no se puede timbrar desde esta pantalla (texto para el usuario).
function motivoNoTimbra(p: Proveedor | null, error: string): string {
  if (!p) return error ? 'No se pudo consultar el proveedor de CFDI.' : 'Consultando el proveedor de CFDI…'
  if (!esProveedorAptus(p)) return 'Esta organización no timbra con Aptus.'
  if (!p.activo) return 'El proveedor de CFDI no está activo.'
  if (p.api?.configurada === false) return 'Falta configurar la API de facturación.'
  if (p.proveedor === 'hibrido' && !timbraEnPantallas(p)) return 'Con el proveedor híbrido el timbrado desde esta pantalla aún no está habilitado; la vista previa sí.'
  if (!tieneCapacidad(p, 'vista_previa')) return 'El servidor de esta instancia no arma vistas previas desde las pantallas.'
  if (!tieneCapacidad(p, 'timbrar')) return 'El servidor de esta instancia no timbra desde las pantallas.'
  return 'No se puede timbrar desde esta pantalla.'
}

function App() {
  const [theme, setTheme] = useTheme()
  const [org] = useState(() => new URLSearchParams(window.location.search).get('organization_id'))
  const [inicial] = useState(() => new URLSearchParams(window.location.search).get('invoice_id'))
  const [modal, setModal] = useState<Modal>({ isOpen: !org, type: 'error', title: 'Error de Inicialización', message: 'No se detectó la organización relacionada. Es necesario incluir el parámetro "organization_id" en la URL.' })

  const [prov, setProv] = useState<{ p: Proveedor | null; error: string }>({ p: null, error: '' })
  useEffect(() => { if (org) getProveedor(org).then(p => setProv({ p, error: '' })).catch(e => setProv({ p: null, error: e instanceof Error ? e.message : 'No se pudo consultar el proveedor de CFDI.' })) }, [org])
  // La vista previa (borrador sin timbrar) funciona con aptus e híbrido; timbrar, con aptus o con híbrido si su interruptor lo permite.
  const puedeVistaPrevia = esProveedorAptus(prov.p) && !!prov.p?.activo && prov.p?.api?.configurada !== false && tieneCapacidad(prov.p, 'vista_previa')
  const puedeTimbrar = puedeVistaPrevia && timbraEnPantallas(prov.p) && tieneCapacidad(prov.p, 'timbrar')
  const puedeDividir = tieneCapacidad(prov.p, 'dividir')
  const puedeAgrupar = tieneCapacidad(prov.p, 'agrupar')
  const motivoSinTimbrar = puedeTimbrar ? '' : motivoNoTimbra(prov.p, prov.error)

  // ── Lista ──
  const [todas, setTodas] = useState(false)
  const [lista, setLista] = useState<Pendientes | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [texto, setTexto] = useState('')
  const load = async () => {
    if (!org) return
    setLoading(true); setError('')
    try { setLista(await getPendientes(org, todas)) } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo cargar la lista.') } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [org, todas]) // eslint-disable-line react-hooks/exhaustive-deps
  const filas = useMemo(() => (lista?.facturas ?? []).filter(f => coincide(texto, f.invoice_number, f.cliente_nombre, f.motivo)), [lista, texto])
  // Facturas marcadas para agrupar en un solo CFDI (con 2 o más, el panel derecho es el del agrupado).
  const [marcadas, setMarcadas] = useState<string[]>([])
  const agrupadas = useMemo(() => marcadas.map(id => lista?.facturas.find(f => f.invoice_id === id)).filter((f): f is Pendiente => !!f), [marcadas, lista])
  const marcar = (id: string) => setMarcadas(m => m.includes(id) ? m.filter(x => x !== id) : m.length >= MAX_AGRUPAR_UI ? m : [...m, id])
  const agrupando = puedeAgrupar && agrupadas.length >= 2
  const avisar = (title: string, message: string, type: StatusModalType = 'error') => setModal({ isOpen: true, type, title, message })

  // ── Detalle (vista previa sin timbrar) ──
  const [sel, setSel] = useState<string | null>(inicial)
  const [prep, setPrep] = useState<{ data: Preparado | null; loading: boolean; error: string }>({ data: null, loading: false, error: '' })
  // Moneda y tipo de cambio elegidos para esta factura (se mandan igual a la vista previa, al borrador y al timbrar).
  const [opts, setOpts] = useState<OpcionesMoneda>({})
  const [fiscalesBase, setFiscalesBase] = useState<FiscalesActuales | null>(null)
  const [confirmarTc, setConfirmarTc] = useState(false)
  // Completa, o dividida en varios CFDI por conceptos o por importe.
  const [modoPanel, setModoPanel] = useState<ModoPanel>('completa')
  const cargarPrep = async (id: string, o: OpcionesMoneda = opts) => {
    if (!org) return
    setPrep(p => ({ data: p.data && p.data.invoice_id === id ? p.data : null, loading: true, error: '' }))
    try {
      const data = await prepararFactura(org, id, o)
      setPrep({ data, loading: false, error: '' })
      // Los datos fiscales originales salen de una vista previa sin cambios del usuario.
      if (!o.fiscales) setFiscalesBase(fiscalesDe(data))
    }
    // Si falla al recalcular (p. ej. un dato fiscal que el servidor rechaza), se queda el detalle anterior para poder corregirlo.
    catch (e) { setPrep(p => ({ data: p.data && p.data.invoice_id === id ? p.data : null, loading: false, error: e instanceof Error ? e.message : 'No se pudo preparar el CFDI.' })) }
  }
  useEffect(() => { if (sel) { setResultado(null); setOpts({}); setFiscalesBase(null); setConfirmarTc(false); setModoPanel('completa'); void cargarPrep(sel, {}) } }, [sel]) // eslint-disable-line react-hooks/exhaustive-deps
  // Una factura ya timbrada en parte solo se puede seguir timbrando por partes.
  const parcial = !!prep.data && (prep.data.timbrado ?? 0) > 0
  useEffect(() => { if (parcial && modoPanel === 'completa') setModoPanel('importe') }, [parcial]) // eslint-disable-line react-hooks/exhaustive-deps
  const cambiarMoneda = (o: OpcionesMoneda) => { setOpts(o); setConfirmarTc(false); if (sel) void cargarPrep(sel, o) }
  const detalleRef = useRef<HTMLDivElement>(null)
  const elegir = (f: Pendiente) => { setMarcadas([]); setSel(f.invoice_id); setTimeout(() => detalleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }


  // ── Timbrar ──
  const [timbrando, setTimbrando] = useState<{ activo: boolean; c: Cfdi | null }>({ activo: false, c: null })
  const [resultado, setResultado] = useState<Cfdi | null>(null)
  const busy = useRef(false)
  const timbrar = async () => {
    const d = prep.data
    if (!org || !sel || !d || !d.puede_timbrar || busy.current) return
    if (d.requiere_confirmar_tipo_cambio && !confirmarTc) return
    const monedaCfdi = d.moneda_cfdi ?? d.moneda
    const total = formatMoney(d.totales?.cfdi?.total, monedaCfdi)
    const tc = d.tipo_cambio_info?.valor && (monedaCfdi !== 'MXN' || d.conversion) ? `\nTipo de cambio ${d.tipo_cambio_info.valor} (${d.tipo_cambio_info.fuente})${d.conversion ? ', convertido a MXN' : ''}` : ''
    if (!window.confirm(`¿Timbrar el CFDI de ${d.invoice_number} por ${total}?\n\nReceptor: ${d.receptor?.nombre} (${d.receptor?.rfc})${d.receptor_fuente === 'solicitud' || (d.receptor_id && d.receptor_id !== 'principal') ? ' · razón social hija' : ''}\nMétodo ${d.metodo_pago} · forma ${d.forma_pago}${tc}\n\n${avisoAmbiente(esProduccion(prov.p))}`)) return
    busy.current = true; setTimbrando({ activo: true, c: null })
    try {
      const cu = opts.concepto_unico ?? d.opciones?.concepto_unico ?? undefined
      const t = await timbrarFactura(org, sel, { ...opts, concepto_unico: cu }, confirmarTc)
      const c = await esperarTrabajo(org, t.cfdi_id as number, { onTick: c => setTimbrando({ activo: true, c }) })
      setResultado(c)
      if (c.estado === 'vigente') toast.success(`CFDI timbrado: ${c.uuid}`)
      else if (c.estado === 'timbrando') setModal({ isOpen: true, type: 'warning', title: 'Sigue timbrando', message: 'El servicio sigue trabajando. Revisa en unos minutos en "CFDI emitidos"; no lo vuelvas a timbrar.' })
      else setModal({ isOpen: true, type: 'error', title: 'No se timbró', message: c.error || 'El servicio no pudo timbrar el CFDI.' })
      void load()
    } catch (e) {
      const incierto = (e as { uncertain?: boolean })?.uncertain
      setModal({ isOpen: true, type: 'error', title: incierto ? 'Resultado por verificar' : 'No se timbró', message: e instanceof Error ? e.message : 'Error.' })
    } finally { busy.current = false; setTimbrando({ activo: false, c: null }) }
  }

  const d = prep.data
  return (
    <ProveedorFiscal.Provider value={prov.p}>
    <div className="min-h-screen bg-slate-50/50 p-2 sm:p-4 lg:p-8 print:p-0 flex justify-center items-start font-sans w-full">
      <Toaster position="top-center" richColors />
      <Card className="w-full bg-gradient-to-b from-[#F3F9FD] to-white border border-slate-200 rounded-[20px] overflow-clip p-3 sm:p-5 lg:p-8 print:p-0 print:border-0 print:shadow-none print:rounded-none print:bg-none print:bg-white relative animate__animated animate__fadeIn animate__faster">
        <div className="absolute top-0 left-0 right-0 h-15 bg-gradient-to-b from-theme-light to-transparent pointer-events-none z-0 print:hidden"></div>
        <Encabezado icon={Stamp} titulo="CFDI por timbrar" subtitulo="Facturas de Books que deberían tener CFDI: revisa la vista previa y timbra" theme={theme} setTheme={setTheme}
          acciones={<Button variant="outline" onClick={() => void load()} disabled={loading} className="flex-1 lg:flex-none h-11 px-4 rounded-lg border-slate-200 text-slate-700 gap-2"><RefreshCw className={cn('w-4 h-4', loading && 'animate-spin')} />Actualizar</Button>} />
        <NavCfdi actual="pendientes" />
        <AvisoProveedor p={prov.p} error={prov.error} />

        <div className="relative z-10 grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] gap-4 items-start" inert={timbrando.activo}>
          {/* ── Lista ── */}
          <section className="border border-slate-200 rounded-xl bg-white p-3 sm:p-4 min-w-0">
            <EncabezadoImpresion titulo="CFDI por timbrar" lineas={[
              [todas ? 'Todas las facturas de Books' : 'Facturas de Prebills', lista?.momento === 'al_pagar' ? 'se timbra al cobrar (PUE)' : lista?.momento === 'al_facturar' ? 'se timbra al facturar (PPD)' : lista?.momento === 'al_enviar' ? 'se timbra al enviar la factura' : '',
                texto.trim() && `Búsqueda: "${texto.trim()}"`].filter(Boolean).join(' · '),
            ]} />
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 print:hidden">
              <div className="flex gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200" role="radiogroup" aria-label="Qué facturas">
                {[{ v: false, l: 'De Prebills' }, { v: true, l: 'Todas las de Books' }].map(o => (
                  <button key={o.l} type="button" role="radio" aria-checked={todas === o.v} onClick={() => setTodas(o.v)}
                    className={cn('px-3 h-8 text-xs font-semibold rounded-md border', todas === o.v ? 'bg-white text-theme-text shadow-sm border-slate-200' : 'text-slate-500 border-transparent hover:bg-theme-light')}>{o.l}</button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input className={cn(inputCls, 'pl-8 pr-8')} placeholder="Buscar factura o cliente" value={texto} onChange={e => setTexto(e.target.value)} aria-label="Buscar" />
                {texto && <button type="button" aria-label="Borrar búsqueda" className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400" onClick={() => setTexto('')}><X className="w-4 h-4" /></button>}
              </div>
              <div className="flex gap-2">
                <BotonExcel nombre={`CFDI por timbrar ${hoy()}`} disabled={!filas.length} className="h-9" hojas={() => [{ nombre: 'Por timbrar', encabezado: encabezadoLibro('Facturas por timbrar'), columnas: COLS_PENDIENTES, filas }]} />
                <BotonPdf titulo={`CFDI por timbrar ${new Date().toISOString().slice(0, 10)}`} disabled={!filas.length} className="h-9" />
              </div>
            </div>
            {error && <p role="alert" className="text-xs text-red-700 mb-2">{error}</p>}
            {loading && !lista ? <p className="text-xs text-slate-500">Cargando…</p> : !filas.length ? (
              <p className="text-sm text-emerald-700 flex items-center gap-1.5"><CheckCircle2 className="w-4 h-4" />{texto ? 'Ninguna factura coincide.' : todas ? 'No hay facturas pendientes de CFDI.' : 'Ninguna factura de Prebill está pendiente de CFDI. Revisa "Todas las de Books".'}</p>
            ) : (
              <>
                <p className="text-[11px] text-slate-500 mb-1">{filas.length} factura(s){lista?.momento === 'al_pagar' ? ' pagadas' : ''} sin CFDI{filas.some(f => f.estado === 'parcial') ? ` · ${filas.filter(f => f.estado === 'parcial').length} timbrada(s) en parte` : ''} · marca la casilla de 2 o más facturas del mismo cliente para timbrarlas en un solo CFDI</p>
                {marcadas.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 mb-2 text-xs rounded-lg border border-theme-light bg-theme-light/40 p-2 print:hidden">
                    <Layers className="w-3.5 h-3.5 text-theme-text" />{marcadas.length} marcada(s){marcadas.length < 2 ? ': marca otra para agrupar' : ''}
                    {marcadas.length >= 2 && <button type="button" className="font-semibold underline text-theme-text" onClick={() => detalleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Ir al CFDI agrupado</button>}
                    <button type="button" className="ml-auto underline text-slate-600" onClick={() => setMarcadas([])}>Quitar marcas</button>
                  </div>
                )}
                <div className="overflow-x-auto max-h-[640px] overflow-y-auto">
                  <table className="w-full min-w-[560px] text-xs">
                    <thead className="sticky top-0 bg-white"><tr className="border-b border-slate-200">{puedeAgrupar && <th className={cn(th, 'w-6 print:hidden')}><span className="sr-only">Agrupar</span></th>}<th className={th}>Factura</th><th className={th}>Cliente</th><th className={cn(th, 'text-right')}>Total</th><th className={th}>Por qué está aquí</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {filas.map(f => (
                        <tr key={f.invoice_id} onClick={() => elegir(f)} className={cn('cursor-pointer align-top hover:bg-theme-light/50', (agrupando ? marcadas.includes(f.invoice_id) : sel === f.invoice_id) && 'bg-theme-light')}>
                          {puedeAgrupar && <td className="py-2 pr-1 print:hidden" onClick={e => e.stopPropagation()}><input type="checkbox" aria-label={`Agrupar ${f.invoice_number}`} checked={marcadas.includes(f.invoice_id)} onChange={() => marcar(f.invoice_id)}
                            disabled={!marcadas.includes(f.invoice_id) && (marcadas.length >= MAX_AGRUPAR_UI || f.estado === 'timbrando')} /></td>}
                          <td className="py-2 pr-3 whitespace-nowrap"><button type="button" className="font-semibold text-slate-800 hover:underline" onClick={e => { e.stopPropagation(); elegir(f) }}>{f.invoice_number}</button>
                            <span className="block text-[10px] text-slate-500">{formatFecha(f.fecha)}{f.prebill_id ? ` · Prebill #${f.prebill_id}` : ''}</span></td>
                          <td className="py-2 pr-3">{f.cliente_nombre}</td>
                          <td className={cn(num, 'py-2 pr-3')}>{formatMoney(f.total, f.moneda)}{f.estado === 'parcial' && <span className="block text-[10px] text-amber-700">por timbrar {formatMoney(f.saldo_por_timbrar)}</span>}</td>
                          <td className="py-2 pr-3 text-slate-600">{f.estado === 'parcial' && <span className="mr-1 text-[10px] font-semibold rounded px-1.5 py-0.5 border border-amber-200 bg-amber-50 text-amber-800">Timbrada en parte</span>}{f.motivo}
                            {f.ultimo_cfdi?.estado && <span className="block text-[10px] text-slate-500">Último CFDI: {f.ultimo_cfdi.estado}</span>}
                            {!!f.cfdi?.length && <span className="block text-[10px] text-slate-500">{f.cfdi.map(c => `${etiquetaParte(c) || 'CFDI'} ${formatMoney(c.porcion)} (${c.estado})`).join(' · ')}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          {/* ── Vista previa ── */}
          <section ref={detalleRef} className="border border-slate-200 rounded-xl bg-white p-3 sm:p-4 min-w-0 print:hidden">
            {agrupando && org ? <PanelAgrupado org={org} produccion={esProduccion(prov.p)} facturas={agrupadas} puedeTimbrar={puedeTimbrar} motivoSinTimbrar={motivoSinTimbrar} onTimbrado={() => { setMarcadas([]); void load() }} onQuitar={id => setMarcadas(m => m.filter(x => x !== id))} avisar={avisar} />
              : !sel ? <p className="text-sm text-slate-500 flex items-center gap-1.5"><Info className="w-4 h-4" />Elige una factura para ver cómo quedaría su CFDI, o marca varias del mismo cliente para timbrarlas en un solo CFDI.</p>
              : prep.loading && !d ? <p role="status" className="text-sm text-slate-600 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin text-theme-text" />Armando el CFDI con los datos de Books…</p>
              : prep.error && !d ? <p role="alert" className="text-sm text-red-700">{prep.error}</p>
              : d && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">{d.invoice_number}</h2>
                      <p className="text-xs text-slate-500">{d.cliente_nombre} · Books: {d.status_books} · {formatFecha(d.fecha_books)}{d.prebill_id ? ` · Prebill #${d.prebill_id}` : ''}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-slate-500">{modoPanel === 'completa' ? 'Total del CFDI' : 'Total de la factura'}</p>
                      <p className="text-xl font-bold tabular-nums">{modoPanel === 'completa' ? formatMoney(d.totales?.cfdi?.total, d.moneda_cfdi ?? d.moneda) : formatMoney(d.total_factura ?? d.totales?.books?.total, d.moneda_factura ?? d.moneda)}</p>
                      {d.conversion && <p className="text-[10px] text-slate-500">Factura en Books: {formatMoney(d.totales?.books?.total, d.moneda_factura)}</p>}
                      {!!d.totales?.cfdi?.diferencia_vs_books && <p className="text-[10px] text-amber-700">Diferencia contra Books: {formatMoney(d.totales.cfdi.diferencia_vs_books, d.moneda)}</p>}
                      {parcial && <p className="text-[10px] text-amber-700">Timbrado {formatMoney(d.timbrado, d.moneda_factura ?? d.moneda)} de {formatMoney(d.total_factura, d.moneda_factura ?? d.moneda)}; por timbrar {formatMoney(d.saldo_por_timbrar)}</p>}
                    </div>
                  </div>

                  <div role="tablist" aria-label="Cómo timbrar" className="flex flex-wrap gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200 w-max max-w-full">
                    {([['completa', 'Un CFDI'], ['conceptos', 'Dividir por conceptos'], ['importe', 'Dividir por importe']] as [ModoPanel, string][]).filter(([m]) => m === 'completa' || puedeDividir).map(([m, l]) => (
                      <button key={m} type="button" role="tab" aria-selected={modoPanel === m} disabled={m === 'completa' && parcial}
                        className={cn('px-3 h-8 text-xs font-semibold rounded-md border whitespace-nowrap disabled:opacity-40', modoPanel === m ? 'bg-white text-theme-text shadow-sm border-slate-200' : 'text-slate-500 border-transparent hover:bg-theme-light')}
                        onClick={() => setModoPanel(m)}>{l}</button>
                    ))}
                  </div>
                  {org && <SelectorReceptor org={org} clienteId={d.cliente?.id} value={opts.receptor_id} onCambio={v => cambiarMoneda({ ...opts, receptor_id: v, fiscales: undefined })} disabled={prep.loading || timbrando.activo} />}
                  {modoPanel !== 'completa' && org && sel ? (
                    <PanelDivision key={sel + modoPanel} produccion={esProduccion(prov.p)} org={org} invoiceId={sel} d={d} tipo={modoPanel} opts={opts} setOpts={o => setOpts(o)} fiscalesBase={fiscalesBase ?? fiscalesDe(d)} puedeTimbrar={puedeTimbrar} motivoSinTimbrar={motivoSinTimbrar} onTimbrado={() => { void load(); void cargarPrep(sel, opts) }} avisar={avisar} />
                  ) : (<>

                  {resultado?.estado === 'vigente' && (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 space-y-2">
                      <p className="text-sm text-emerald-800 flex items-center gap-1.5"><FileCheck2 className="w-4 h-4" />Timbrado: <b>{resultado.serie}-{resultado.folio}</b> · UUID <span className="font-mono text-xs">{resultado.uuid}</span> <EstadoBadge e={resultado.estado} prueba={resultado.prueba} /></p>
                      {org && <Archivos org={org} c={resultado} />}
                      <a href={urlEmitido(resultado)} className="inline-flex items-center gap-1 text-xs text-theme-text underline"><ExternalLink className="w-3 h-3" />Ver en CFDI emitidos</a>
                    </div>
                  )}

                  <Mensajes bloqueantes={d.bloqueantes} avisos={d.avisos.filter(a => !(d.requiere_confirmar_tipo_cambio && /REVISA EL TIPO DE CAMBIO/i.test(a)))}
                    ayuda="Corrige los datos en Books (o en Configuración del despacho → Conceptos de factura, o la razón social) y pulsa Actualizar." />
                  {d.concepto_unico_sugerido?.clave && (
                    <ConceptoUnico unico={opts.concepto_unico !== undefined ? opts.concepto_unico !== '' : d.concepto_unico_origen === 'omision' || d.concepto_unico_origen === 'elegido'}
                      nombre={d.concepto_unico_sugerido.nombre || d.concepto_unico_sugerido.clave} sugerido={d.concepto_unico_origen === 'omision'}
                      onCambio={v => cambiarMoneda({ ...opts, concepto_unico: v ? d.concepto_unico_sugerido!.clave : '' })} disabled={prep.loading || timbrando.activo} />
                  )}
                  {d.datos_fiscales && org && <DatosFiscalesForm org={org} actuales={fiscalesBase ?? fiscalesDe(d)} vigentes={fiscalesDe(d)} value={opts.fiscales} onCambio={f => cambiarMoneda({ ...opts, fiscales: f })} disabled={prep.loading || timbrando.activo} />}
                  <MonedaTc monedaFactura={d.moneda_factura ?? d.moneda} info={d.tipo_cambio_info} opciones={{ ...opts, moneda: opts.moneda ?? d.opciones?.moneda, tc_fuente: opts.tc_fuente ?? d.opciones?.tc_fuente, tipo_cambio: opts.tipo_cambio }}
                    conMoneda onCambio={o => cambiarMoneda((o.moneda ?? 'factura') !== (opts.moneda ?? d.opciones?.moneda ?? 'factura') ? { ...o, concepto_unico: undefined } : o)} disabled={prep.loading || timbrando.activo} />
                  {d.requiere_confirmar_tipo_cambio && (
                    <label className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800">
                      <input type="checkbox" className="mt-0.5" checked={confirmarTc} onChange={e => setConfirmarTc(e.target.checked)} />
                      Confirmo el tipo de cambio {d.tipo_cambio_info?.valor} aunque se aleja {d.tipo_cambio_info?.desviacion_vs_fix_pct}% del FIX de Banxico.
                    </label>
                  )}
                  {prep.loading && <p role="status" className="text-xs text-slate-500 flex items-center gap-1.5"><Loader2 className="w-3.5 h-3.5 animate-spin" />Recalculando…</p>}
                  {prep.error && <p role="alert" className="text-xs text-red-700">No se pudo recalcular: {prep.error}</p>}
                  {!!d.cfdi_existentes?.length && <p className="text-xs text-slate-600">CFDI anteriores de esta factura: {d.cfdi_existentes.map(c => <a key={c.id} href={urlEmitido(c)} className="underline mr-2">{c.serie}-{c.folio}{etiquetaParte(c) ? ` · ${etiquetaParte(c)}` : ''} ({c.estado})</a>)}</p>}

                  {d.receptor && (
                    <div>
                      <h3 className="text-xs font-semibold text-slate-700 mb-1">Receptor</h3>
                      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 text-xs">
                        {([['RFC', d.receptor.rfc, 'rfc'], ['Razón social', d.receptor.nombre, 'nombre'], ['Régimen fiscal', d.receptor.regimen_fiscal, 'regimen_fiscal'], ['Código postal', d.receptor.cp, 'cp'], ['Uso del CFDI', d.receptor.uso_cfdi, 'uso_cfdi'], ['Tipo', d.receptor.tipo, '']] as const).map(([l, v, k]) => (
                          <div key={l} className="min-w-0"><dt className="text-[10px] text-slate-500">{l}</dt><dd className={cn('truncate', !v && 'text-red-600')} title={k && d.receptor?.origen?.[k] ? `De: ${d.receptor.origen[k]}` : undefined}>{v || 'falta'}</dd></div>
                        ))}
                      </dl>
                    </div>
                  )}

                  <div>
                    <h3 className="text-xs font-semibold text-slate-700 mb-1">Conceptos · método {d.metodo_pago} · forma {d.forma_pago} · {d.moneda_cfdi ?? d.moneda}</h3>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[560px] text-xs">
                        <thead><tr className="border-b border-slate-200"><th className={th}>Línea</th><th className={th}>Concepto</th><th className={th}>Clave SAT</th><th className={cn(th, 'text-right')}>Importe</th><th className={cn(th, 'text-right')}>IVA</th></tr></thead>
                        <tbody className="divide-y divide-slate-100">
                          {(d.conceptos ?? []).map(c => (
                            <tr key={c.linea} className={cn('align-top', !c.incluido && 'text-slate-400')}>
                              <td className="py-1.5 pr-3">{c.linea}</td>
                              <td className="py-1.5 pr-3">{(c as { descripcion_cfdi?: string }).descripcion_cfdi || c.nombre || c.concepto || '—'}{c.descripcion_books && <span className="block text-[10px] text-slate-500">{c.descripcion_books}</span>}{!c.incluido && <span className="block text-[10px]">No entra al CFDI</span>}</td>
                              <td className="py-1.5 pr-3 whitespace-nowrap">{c.clave_prod_serv ? `${c.clave_prod_serv} · ${c.clave_unidad} · obj ${c.objeto_imp}` : '—'}</td>
                              <td className={cn(num, 'py-1.5 pr-3')}>{formatMoney(c.importe)}</td>
                              <td className={cn(num, 'py-1.5')}>{c.tasa != null ? `${Math.round(c.tasa * 100)}%` : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {d.totales?.cfdi && (
                      <dl className="mt-2 ml-auto w-full sm:w-72 text-xs space-y-0.5">
                        {[['Subtotal', d.totales.cfdi.subtotal], ['Descuento', d.totales.cfdi.descuento], ['IVA', d.totales.cfdi.iva]].map(([l, v]) => <div key={l as string} className="flex justify-between"><dt className="text-slate-500">{l}</dt><dd className="tabular-nums">{formatMoney(v as number)}</dd></div>)}
                        <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold"><dt>Total</dt><dd className="tabular-nums">{formatMoney(d.totales.cfdi.total, d.moneda_cfdi ?? d.moneda)}</dd></div>
                        {!!d.totales.books?.excluido_del_cfdi && <p className="text-[10px] text-slate-500">Fuera del CFDI (reembolsos): {formatMoney(d.totales.books.excluido_del_cfdi, d.moneda)}</p>}
                      </dl>
                    )}
                  </div>

                  <BarraAcciones nota={!puedeTimbrar ? motivoSinTimbrar : null}
                    estado={timbrando.activo ? `Timbrando… puede tardar hasta 2 minutos; no cierres esta pantalla.${timbrando.c?.intentos ? ` (intento ${timbrando.c.intentos})` : ''}` : null}>
                    <span className="mr-auto text-xs text-slate-600">{d.invoice_number} · <b className="tabular-nums">{formatMoney(d.totales?.cfdi?.total, d.moneda_cfdi ?? d.moneda)}</b></span>
                    <BotonesVistaPrevia key={sel} disabled={!d.puede_timbrar || !puedeVistaPrevia || prep.loading || !!prep.error}
                      title={!d.puede_timbrar ? 'Primero resuelve lo que impide timbrar' : !puedeVistaPrevia ? motivoSinTimbrar : undefined}
                      obtener={f => getArchivo(org!, borradorPath(sel!, opts, f))} nombre={f => `Borrador-${d.invoice_number || sel}.${f}`} />
                    <Button className={cn('h-10 gap-1.5 border-0', gradientBtnCls)} disabled={!d.puede_timbrar || !puedeTimbrar || timbrando.activo || prep.loading || !!prep.error || resultado?.estado === 'vigente' || (!!d.requiere_confirmar_tipo_cambio && !confirmarTc)} onClick={() => void timbrar()}
                      title={!puedeTimbrar ? motivoSinTimbrar : !d.puede_timbrar ? 'Primero resuelve lo que impide timbrar' : undefined}>
                      {timbrando.activo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Stamp className="w-4 h-4" />}Timbrar CFDI
                    </Button>
                  </BarraAcciones>
                  </>)}
                </div>
              )}
          </section>
        </div>
        <p className="mt-4 text-[11px] text-slate-500 relative z-10">La vista previa no timbra ni consume nada. Timbrar crea el CFDI con la API de facturación; su XML y PDF se guardan como adjuntos de la factura en Books.</p>
      </Card>
      <StatusModal isOpen={modal.isOpen} onClose={!org ? undefined : () => setModal(m => ({ ...m, isOpen: false }))} type={modal.type} title={modal.title} message={modal.message} />
    </div>
    </ProveedorFiscal.Provider>
  )
}

export default App
