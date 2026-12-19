import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { ExternalLink, FileCheck2, FileCode2, Layers, Loader2, Minus, Plus, Split, Stamp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Archivos, EstadoBadge, Mensajes, MonedaTc, SelectorReceptor, urlEmitido } from '@/components/Comun'
import { DatosFiscalesForm, fiscalesDeRespuesta, type FiscalesActuales } from '@/components/DatosFiscales'
import { cn } from '@/lib/utils'
import { gradientBtnCls, inputCls, labelCls } from '@/lib/ui'
import { avisoAmbiente,
  abrirVistaPrevia, borradorAgrupado, borradorDivision, esperarTrabajo, etiquetaParte, formatMoney, idsDeTrabajo, MAX_PARTES_UI, nuevaSolicitud, partesPorConceptos, prepararAgrupado, prepararDivision, timbrarAgrupado,
  timbrarDivision, validarImportes,
  type Agrupado, type Cfdi, type CuerpoDivision, type FormatoBorrador, type Division, type OpcionesMoneda, type ParteSolicitud, type Pendiente, type Preparado, type ReceptorId,
} from '@/lib/cfdi'

const th = 'py-1.5 pr-3 font-medium text-[11px] text-slate-500 text-left'
const num = 'tabular-nums text-right whitespace-nowrap'
type Aviso = (titulo: string, mensaje: string, tipo?: 'error' | 'warning') => void

// Sigue varios trabajos a la vez y avisa el resultado.
async function seguir(org: string, ids: number[], onTick: (c: Cfdi[]) => void, avisar: Aviso): Promise<Cfdi[]> {
  const actuales: Cfdi[] = []
  const res = await Promise.all(ids.map((id, i) => esperarTrabajo(org, id, { onTick: c => { actuales[i] = c; onTick(actuales.filter(Boolean)) } })))
  const vigentes = res.filter(c => c.estado === 'vigente').length
  if (vigentes === res.length) toast.success(res.length === 1 ? `CFDI timbrado: ${res[0].uuid}` : `${res.length} CFDI timbrados`)
  else if (res.some(c => c.estado === 'timbrando')) avisar('Sigue timbrando', 'El servicio sigue trabajando. Revisa en unos minutos en "CFDI emitidos"; no lo vuelvas a timbrar.', 'warning')
  else avisar(vigentes ? 'Se timbraron algunos' : 'No se timbró', res.filter(c => c.estado === 'error').map(c => `${c.folio ?? c.id}: ${c.error || 'error'}`).join('\n') || 'El servicio no pudo timbrar.')
  return res
}

// Barra de acciones fija al pie de la pantalla: Vista previa y Timbrar siempre a la vista, por largo que sea el detalle.
// (La tarjeta de la pantalla usa overflow-clip, no overflow-hidden, para que "sticky" funcione contra la ventana.)
export function BarraAcciones({ children, nota, estado }: { children: ReactNode; nota?: ReactNode; estado?: ReactNode }) {
  return (
    <div data-barra-acciones className="sticky bottom-0 z-20 -mx-3 sm:-mx-4 -mb-3 sm:-mb-4 mt-3 px-3 sm:px-4 py-2.5 bg-white/95 backdrop-blur border-t border-slate-200 rounded-b-xl shadow-[0_-6px_16px_-8px_rgba(15,23,42,0.18)] print:hidden">
      <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1.5 [&>button]:flex-1 sm:[&>button]:flex-none [&>button]:px-3 [&>span]:w-full sm:[&>span]:w-auto [&>p]:w-full sm:[&>p]:w-auto">{children}</div>
      {nota && <p data-motivo-sin-timbrar className="mt-1 text-xs text-slate-500 text-right">{nota}</p>}
      {estado && <p role="status" className="mt-1 text-xs text-slate-600 text-right">{estado}</p>}
    </div>
  )
}

// "Vista previa PDF" y "XML": el borrador sellado sin timbrar, en otra pestaña. Nunca timbra.
export function BotonesVistaPrevia({ obtener, nombre, disabled, title }: {
  obtener: (formato: FormatoBorrador) => Promise<Blob>; nombre: (formato: FormatoBorrador) => string; disabled?: boolean; title?: string
}) {
  const [cargando, setCargando] = useState<FormatoBorrador | null>(null)
  const [error, setError] = useState('')
  const ver = async (f: FormatoBorrador) => {
    setCargando(f); setError('')
    try { await abrirVistaPrevia(() => obtener(f), nombre(f)) }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo generar la vista previa.') }
    finally { setCargando(null) }
  }
  const off = disabled || !!cargando
  return (
    <>
      {error && <p role="alert" data-error-vista-previa className="text-xs text-red-700 sm:mr-auto sm:max-w-md">{error}</p>}
      <Button variant="outline" className="h-10 gap-1.5 border-slate-200" disabled={off} onClick={() => void ver('pdf')} title={title ?? 'PDF de cómo quedaría, sin timbrar'}>
        {cargando === 'pdf' ? <Loader2 className="w-4 h-4 animate-spin" /> : <ExternalLink className="w-4 h-4" />}Vista previa PDF
      </Button>
      <Button variant="outline" className="h-10 gap-1.5 border-slate-200" disabled={off} onClick={() => void ver('xml')} title={title ?? 'XML de cómo quedaría, sin timbrar (sin sello del SAT)'}>
        {cargando === 'xml' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileCode2 className="w-4 h-4" />}Vista previa XML
      </Button>
    </>
  )
}

export function ResultadoCfdis({ org, cfdis }: { org: string; cfdis: Cfdi[] }) {
  if (!cfdis.length) return null
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 space-y-3">
      {cfdis.map(c => (
        <div key={c.id} className="space-y-1.5">
          <p className="text-sm text-emerald-800 flex flex-wrap items-center gap-1.5"><FileCheck2 className="w-4 h-4" />
            {etiquetaParte(c) && <span className="text-xs font-semibold">{etiquetaParte(c)}:</span>}
            <b>{[c.serie, c.folio].filter(Boolean).join('-') || `#${c.id}`}</b>{c.uuid && <span className="font-mono text-xs">{c.uuid}</span>}
            <span className="tabular-nums text-xs">{formatMoney(c.total, c.moneda)}</span><EstadoBadge e={c.estado} prueba={c.prueba} /></p>
          {c.estado === 'error' && c.error && <p className="text-xs text-red-700">{c.error}</p>}
          {c.estado === 'vigente' && <Archivos org={org} c={c} />}
          <a href={urlEmitido(c)} className="inline-flex items-center gap-1 text-xs text-theme-text underline"><ExternalLink className="w-3 h-3" />Ver en CFDI emitidos</a>
        </div>
      ))}
    </div>
  )
}

function ConfirmarTc({ visible, valor, desviacion, checked, onChange }: { visible?: boolean; valor?: number | null; desviacion?: number | null; checked: boolean; onChange: (v: boolean) => void }) {
  if (!visible) return null
  return (
    <label className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-800">
      <input type="checkbox" className="mt-0.5" checked={checked} onChange={e => onChange(e.target.checked)} />
      Confirmo el tipo de cambio {valor} aunque se aleja {desviacion}% del FIX de Banxico.
    </label>
  )
}

const repartirIgual = (saldo: number, n: number) => {
  const base = Math.floor((saldo / n) * 100) / 100
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? Math.round((saldo - base * (n - 1)) * 100) / 100 : base).toFixed(2))
}

// ── Dividir una factura en varios CFDI ──
// Por conceptos: cada línea va entera en una parte (p. ej. honorarios en una y gastos en otra).
// Por importe: el usuario decide cuánto lleva cada parte (con IVA); lo que no se timbre queda como saldo.
export function PanelDivision({ org, invoiceId, d, tipo, opts, setOpts, fiscalesBase, puedeTimbrar, motivoSinTimbrar = '', produccion = false, onTimbrado, avisar }: {
  org: string; invoiceId: string; d: Preparado; tipo: 'conceptos' | 'importe'; opts: OpcionesMoneda; setOpts: (o: OpcionesMoneda) => void; fiscalesBase: FiscalesActuales
  puedeTimbrar: boolean; motivoSinTimbrar?: string; produccion?: boolean; onTimbrado: () => void; avisar: Aviso
}) {
  const lineas = useMemo(() => (d.lineas ?? []).filter(l => l.timbrable && l.saldo > 0), [d.lineas])
  const fuera = useMemo(() => (d.lineas ?? []).filter(l => !l.timbrable || l.saldo <= 0), [d.lineas])
  const saldo = d.saldo_por_timbrar ?? d.totales?.books?.total ?? 0
  const monedaFactura = d.moneda_factura ?? d.moneda
  const [n, setN] = useState(2)
  const [porConcepto, setPorConcepto] = useState(false)
  // Por conceptos: a qué parte va cada línea (de inicio, una parte por concepto distinto).
  const inicial = useMemo(() => {
    const orden: string[] = []
    const a: Record<string, number> = {}
    for (const l of lineas) { const k = l.concepto ?? 'otro'; if (!orden.includes(k)) orden.push(k); a[l.linea_id] = Math.min(orden.indexOf(k) + 1, 2) }
    return a
  }, [lineas])
  const [asig, setAsig] = useState<Record<string, number>>(inicial)
  const [importes, setImportes] = useState<string[]>(() => repartirIgual(saldo, 2))
  const [receptores, setReceptores] = useState<(ReceptorId | undefined)[]>([])
  useEffect(() => { setAsig(inicial) }, [inicial])
  useEffect(() => { setImportes(repartirIgual(saldo, n)) }, [saldo]) // eslint-disable-line react-hooks/exhaustive-deps

  const [previa, setPrevia] = useState<{ data: Division | null; loading: boolean; error: string }>({ data: null, loading: false, error: '' })
  const [confirmarTc, setConfirmarTc] = useState(false)
  const [timbrando, setTimbrando] = useState(false)
  const [resultado, setResultado] = useState<Cfdi[]>([])
  const solicitud = useRef(nuevaSolicitud())
  const invalidar = () => { setPrevia({ data: null, loading: false, error: '' }); setConfirmarTc(false); solicitud.current = nuevaSolicitud() }
  useEffect(invalidar, [tipo, opts.moneda, opts.tc_fuente, opts.tipo_cambio, opts.receptor_id, JSON.stringify(opts.fiscales ?? {})]) // eslint-disable-line react-hooks/exhaustive-deps

  const cambiarN = (k: number) => {
    const m = Math.max(2, Math.min(MAX_PARTES_UI, k))
    setN(m); setImportes(repartirIgual(saldo, m)); setAsig(a => Object.fromEntries(Object.entries(a).map(([l, p]) => [l, Math.min(p, m)]))); invalidar()
  }
  const imp = validarImportes(importes, saldo)
  const conc = partesPorConceptos(asig, n)
  const errorEdicion = tipo === 'importe' ? imp.error : porConcepto ? (lineas.length ? null : 'La factura no tiene conceptos por timbrar.') : conc.error
  const [parteVer, setParteVer] = useState(1) // qué parte se ve en la vista previa PDF/XML
  const cuerpo = (): CuerpoDivision => {
    if (tipo === 'conceptos' && porConcepto) return { agrupar: 'concepto' }
    const rec = (i: number) => (receptores[i] !== undefined ? { receptor_id: receptores[i] as ReceptorId } : {})
    const partes: ParteSolicitud[] = tipo === 'importe'
      ? importes.map((v, i) => ({ importe: Number(v), ...rec(i) }))
      : conc.partes.map((l, i) => ({ lineas: l, ...rec(i) }))
    return { partes }
  }
  const armar = async () => {
    if (errorEdicion) return
    setPrevia({ data: null, loading: true, error: '' }); setConfirmarTc(false)
    try { setPrevia({ data: await prepararDivision(org, invoiceId, cuerpo(), opts), loading: false, error: '' }) }
    catch (e) { setPrevia({ data: null, loading: false, error: e instanceof Error ? e.message : 'No se pudo armar la vista previa.' }) }
  }
  const p = previa.data
  const timbrar = async () => {
    if (!p || !p.puede_timbrar || timbrando || (p.requiere_confirmar_tipo_cambio && !confirmarTc)) return
    const lista = p.partes.map(x => `  ${x.folio}: ${formatMoney(x.totales?.cfdi?.total, x.moneda_cfdi ?? p.moneda_cfdi)} a ${x.receptor?.nombre ?? '—'} (${x.receptor?.rfc ?? 'sin RFC'})`).join('\n')
    const queda = p.saldo_despues > 0 ? `\n\nQueda por timbrar: ${formatMoney(p.saldo_despues, p.moneda_factura)}` : ''
    if (!window.confirm(`¿Timbrar ${p.partes.length} CFDI de ${p.invoice_number}?\n\n${lista}${queda}\n\n${avisoAmbiente(produccion, true)}`)) return
    setTimbrando(true)
    try {
      const t = await timbrarDivision(org, invoiceId, cuerpo(), opts, confirmarTc, solicitud.current)
      setResultado(await seguir(org, idsDeTrabajo(t), setResultado, avisar))
      solicitud.current = nuevaSolicitud()
      setPrevia({ data: null, loading: false, error: '' })
      onTimbrado()
    } catch (e) {
      const incierto = (e as { uncertain?: boolean })?.uncertain
      avisar(incierto ? 'Resultado por verificar' : 'No se timbró', e instanceof Error ? e.message : 'Error.')
    } finally { setTimbrando(false) }
  }

  const seg = (on: boolean) => cn('px-3 h-8 text-xs font-semibold rounded-md border whitespace-nowrap', on ? 'bg-white text-theme-text shadow-sm border-slate-200' : 'text-slate-500 border-transparent hover:bg-theme-light')
  return (
    <div className="space-y-3" inert={timbrando}>
      <p className="text-xs text-slate-600">
        {tipo === 'conceptos' ? 'Cada concepto va entero en un CFDI; todos quedan ligados a esta factura.' : 'Tú decides el importe (con IVA) de cada CFDI. Lo que no timbres queda como saldo de la factura.'}
        {' '}Por timbrar: <b className="tabular-nums">{formatMoney(saldo, monedaFactura)}</b>{!!d.timbrado && <> (ya timbrado {formatMoney(d.timbrado, monedaFactura)})</>}.
      </p>
      {d.datos_fiscales && <DatosFiscalesForm org={org} actuales={fiscalesBase} vigentes={p?.datos_fiscales ? fiscalesDeRespuesta({ datos_fiscales: p.datos_fiscales }) : null} value={opts.fiscales} onCambio={fi => setOpts({ ...opts, fiscales: fi })} disabled={previa.loading || timbrando}
        nota="Aplican a todos los CFDI de esta división; no modifican la factura ni el cliente en Books." />}
      <MonedaTc monedaFactura={monedaFactura} info={p?.tipo_cambio_info ?? d.tipo_cambio_info} opciones={opts} conMoneda onCambio={setOpts} disabled={previa.loading || timbrando} />

      <div className="flex flex-wrap items-end gap-3">
        {tipo === 'conceptos' && (
          <div role="radiogroup" aria-label="Cómo separar" className="flex gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200">
            <button type="button" role="radio" aria-checked={porConcepto} className={seg(porConcepto)} onClick={() => { setPorConcepto(true); invalidar() }}>Un CFDI por concepto</button>
            <button type="button" role="radio" aria-checked={!porConcepto} className={seg(!porConcepto)} onClick={() => { setPorConcepto(false); invalidar() }}>Elegir líneas</button>
          </div>
        )}
        {!(tipo === 'conceptos' && porConcepto) && (
          <div className="flex items-center gap-1"><span className={cn(labelCls, 'mr-1')}>Partes</span>
            <Button type="button" variant="outline" size="sm" className="h-8 w-8 p-0 border-slate-200" aria-label="Una parte menos" disabled={n <= 2} onClick={() => cambiarN(n - 1)}><Minus className="w-3.5 h-3.5" /></Button>
            <span className="w-6 text-center text-sm font-semibold tabular-nums">{n}</span>
            <Button type="button" variant="outline" size="sm" className="h-8 w-8 p-0 border-slate-200" aria-label="Una parte más" disabled={n >= MAX_PARTES_UI} onClick={() => cambiarN(n + 1)}><Plus className="w-3.5 h-3.5" /></Button>
          </div>
        )}
      </div>

      {tipo === 'conceptos' && !porConcepto && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-xs">
            <thead><tr className="border-b border-slate-200"><th className={th}>Línea</th><th className={th}>Concepto</th><th className={cn(th, 'text-right')}>Por timbrar</th><th className={th}>Va en</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {lineas.map(l => (
                <tr key={l.linea_id}>
                  <td className="py-1.5 pr-3">{l.linea}</td>
                  <td className="py-1.5 pr-3">{l.nombre}<span className="block text-[10px] text-slate-500">{l.concepto ?? '—'}{l.timbrado ? ` · timbrado ${formatMoney(l.timbrado)}` : ''}</span></td>
                  <td className={cn(num, 'py-1.5 pr-3')}>{formatMoney(l.saldo)}</td>
                  <td className="py-1.5"><select aria-label={`Parte de la línea ${l.linea}`} className={cn(inputCls, 'h-8 w-28 bg-white text-xs')} value={asig[l.linea_id] ?? 1}
                    onChange={e => { setAsig(a => ({ ...a, [l.linea_id]: Number(e.target.value) })); invalidar() }}>
                    {Array.from({ length: n }, (_, i) => <option key={i} value={i + 1}>Parte {i + 1}</option>)}
                  </select></td>
                </tr>
              ))}
              {fuera.map(l => <tr key={l.linea_id} className="text-slate-400"><td className="py-1.5 pr-3">{l.linea}</td><td className="py-1.5 pr-3" colSpan={3}>{l.nombre} · {l.motivo || (l.saldo <= 0 ? 'ya timbrada' : 'no va en el CFDI')}</td></tr>)}
            </tbody>
          </table>
          {lineas.some(l => l.timbrado > 0) && <p className="text-[11px] text-amber-800 mt-1">Hay líneas timbradas en parte: por conceptos no se pueden volver a partir; usa "Por importe".</p>}
        </div>
      )}

      {!(tipo === 'conceptos' && porConcepto) && (
        <div className="grid gap-2 sm:grid-cols-2">
          {Array.from({ length: n }, (_, i) => (
            <div key={i} className="rounded-lg border border-slate-200 p-2 space-y-1.5">
              <p className="text-xs font-semibold text-slate-700">Parte {i + 1}</p>
              {tipo === 'importe' && (
                <label className="block space-y-1"><span className={cn(labelCls, 'block')}>Importe con IVA ({monedaFactura})</span>
                  <Input inputMode="decimal" className={cn(inputCls, 'h-8 text-right')} value={importes[i] ?? ''} aria-label={`Importe de la parte ${i + 1}`}
                    onChange={e => { const v = e.target.value; setImportes(a => a.map((x, k) => (k === i ? v : x))); invalidar() }} /></label>
              )}
              <SelectorReceptor org={org} clienteId={d.cliente?.id} compacto etiqueta="Receptor (vacío = el de arriba)" value={receptores[i] ?? opts.receptor_id}
                onCambio={v => { setReceptores(a => { const b = [...a]; b[i] = v; return b }); invalidar() }} />
            </div>
          ))}
        </div>
      )}
      {tipo === 'importe' && !imp.error && <p className="text-xs text-slate-600">Suman <b className="tabular-nums">{formatMoney(imp.total, monedaFactura)}</b>; quedará por timbrar <b className="tabular-nums">{formatMoney(imp.queda, monedaFactura)}</b>.</p>}
      {errorEdicion && <p role="alert" className="text-xs text-red-700">{errorEdicion}</p>}

      {previa.error && <p role="alert" className="text-sm text-red-700">{previa.error}</p>}

      {p && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          <Mensajes bloqueantes={p.bloqueantes} avisos={p.avisos} ayuda="Corrige los datos en Books, la razón social o las partes, y vuelve a armar la vista previa." />
          <ConfirmarTc visible={p.requiere_confirmar_tipo_cambio} valor={p.tipo_cambio_info?.valor} desviacion={p.tipo_cambio_info?.desviacion_vs_fix_pct} checked={confirmarTc} onChange={setConfirmarTc} />
          <div className="grid gap-2 lg:grid-cols-2">
            {p.partes.map(x => (
              <div key={x.parte} className={cn('rounded-lg border p-2 space-y-1 text-xs', x.puede_timbrar ? 'border-slate-200' : 'border-red-200 bg-red-50/40')}>
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-slate-800">Parte {x.parte} de {x.partes} · folio <span className="font-mono">{x.folio}</span></p>
                  <p className="font-bold tabular-nums">{formatMoney(x.totales?.cfdi?.total, x.moneda_cfdi ?? p.moneda_cfdi)}</p>
                </div>
                <p className="text-slate-600">{x.receptor?.nombre ?? '—'} · {x.receptor?.rfc || <span className="text-red-600">sin RFC</span>}{x.receptor_fuente === 'solicitud' && x.receptor_id !== 'principal' ? ' · razón social hija' : ''}</p>
                <ul className="text-[11px] text-slate-600">{(x.lineas ?? []).map(l => <li key={l.linea_id} className="flex justify-between gap-2"><span>{l.concepto ?? 'línea'}{l.completa === false ? ' (parte de la línea)' : ''}{l.excluido ? ' · fuera del CFDI' : ''}</span><span className="tabular-nums">{formatMoney(l.importe)}</span></li>)}</ul>
                {!!x.referencias?.length && <p className="text-[10px] text-slate-500">PDF: {x.referencias.join(' · ')}</p>}
                <Mensajes bloqueantes={x.bloqueantes.filter(b => !p.bloqueantes.some(g => g === b || g.endsWith(': ' + b)))} avisos={x.avisos.filter(v => !p.avisos.some(g => g === v || g.endsWith(': ' + v)))} titulo="Esta parte no se puede timbrar:" />
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-600 text-right">Total de las partes <b className="tabular-nums">{formatMoney(p.total_partes, p.moneda_factura)}</b> · queda por timbrar <b className="tabular-nums">{formatMoney(p.saldo_despues, p.moneda_factura)}</b></p>
        </div>
      )}
      <ResultadoCfdis org={org} cfdis={resultado} />
      <BarraAcciones nota={!puedeTimbrar ? motivoSinTimbrar : !p && !previa.loading ? 'Arma la vista previa para poder timbrar.' : null}
        estado={timbrando ? 'Timbrando… puede tardar hasta 2 minutos; no cierres esta pantalla.' : null}>
        {p && <span className="mr-auto text-xs text-slate-600">{p.partes.length} CFDI · <b className="tabular-nums">{formatMoney(p.total_partes, p.moneda_factura)}</b></span>}
        <Button variant="outline" className="h-10 gap-1.5 border-slate-200" disabled={!!errorEdicion || previa.loading || timbrando} onClick={() => void armar()} title={errorEdicion || undefined}>
          {previa.loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Split className="w-4 h-4" />}{p ? 'Actualizar vista previa' : 'Armar vista previa'}
        </Button>
        {p && p.partes.length > 1 && (
          <select aria-label="Parte para la vista previa" className={cn(inputCls, 'h-10 px-2 border text-xs w-auto')} value={Math.min(parteVer, p.partes.length)} onChange={e => setParteVer(Number(e.target.value))}>
            {p.partes.map(x => <option key={x.parte} value={x.parte}>Parte {x.parte} de {x.partes}</option>)}
          </select>
        )}
        <BotonesVistaPrevia disabled={!p?.puede_timbrar || previa.loading || timbrando} title={!p ? 'Primero arma la vista previa' : !p.puede_timbrar ? 'Primero resuelve lo que impide timbrar' : undefined}
          obtener={f => borradorDivision(org, invoiceId, cuerpo(), opts, Math.min(parteVer, p?.partes.length ?? 1), f)}
          nombre={f => `Borrador-${d.invoice_number ?? invoiceId}-parte${Math.min(parteVer, p?.partes.length ?? 1)}.${f}`} />
        <Button className={cn('h-10 gap-1.5 border-0', gradientBtnCls)} disabled={!p?.puede_timbrar || !puedeTimbrar || timbrando || previa.loading || (!!p?.requiere_confirmar_tipo_cambio && !confirmarTc)} onClick={() => void timbrar()}
          title={!puedeTimbrar ? motivoSinTimbrar : !p ? 'Primero arma la vista previa' : !p.puede_timbrar ? 'Primero resuelve lo que impide timbrar' : undefined}>
          {timbrando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Stamp className="w-4 h-4" />}{p ? `Timbrar ${p.partes.length} CFDI` : 'Timbrar CFDI'}
        </Button>
      </BarraAcciones>
    </div>
  )
}

// ── Agrupar varias facturas del mismo cliente en un CFDI ──
export function PanelAgrupado({ org, facturas, puedeTimbrar, motivoSinTimbrar = '', produccion = false, onTimbrado, onQuitar, avisar }: {
  org: string; facturas: Pendiente[]; puedeTimbrar: boolean; motivoSinTimbrar?: string; produccion?: boolean; onTimbrado: () => void; onQuitar: (id: string) => void; avisar: Aviso
}) {
  const ids = facturas.map(f => f.invoice_id)
  const clientes = new Set(facturas.map(f => f.cliente_id))
  const monedas = new Set(facturas.map(f => f.moneda))
  const [consolidar, setConsolidar] = useState(false)
  const [opts, setOpts] = useState<OpcionesMoneda>({})
  // Datos fiscales originales: de la primera vista previa armada sin cambios del usuario.
  const [fiscalesBase, setFiscalesBase] = useState<FiscalesActuales | null>(null)
  const [previa, setPrevia] = useState<{ data: Agrupado | null; loading: boolean; error: string }>({ data: null, loading: false, error: '' })
  const [confirmarTc, setConfirmarTc] = useState(false)
  const [timbrando, setTimbrando] = useState(false)
  const [resultado, setResultado] = useState<Cfdi[]>([])
  const solicitud = useRef(nuevaSolicitud())
  const clave = ids.join(',')
  useEffect(() => { setPrevia({ data: null, loading: false, error: '' }); setConfirmarTc(false); solicitud.current = nuevaSolicitud() }, [clave, consolidar, opts.moneda, opts.tc_fuente, opts.tipo_cambio, opts.receptor_id, JSON.stringify(opts.fiscales ?? {})])
  useEffect(() => { setResultado([]); setFiscalesBase(null); setOpts(o => ({ ...o, fiscales: undefined })) }, [clave, opts.receptor_id])

  const armar = async () => {
    setPrevia({ data: null, loading: true, error: '' })
    try {
      const data = await prepararAgrupado(org, ids, consolidar, opts)
      setPrevia({ data, loading: false, error: '' })
      // Solo si el servidor permite cambiarlos (manda datos_fiscales); los originales, de una vista previa sin cambios.
      if (!opts.fiscales) setFiscalesBase(data.datos_fiscales ? fiscalesDeRespuesta(data) : null)
    }
    catch (e) { setPrevia({ data: null, loading: false, error: e instanceof Error ? e.message : 'No se pudo armar la vista previa.' }) }
  }
  const p = previa.data
  const timbrar = async () => {
    if (!p || !p.puede_timbrar || timbrando || (p.requiere_confirmar_tipo_cambio && !confirmarTc)) return
    if (!window.confirm(`¿Timbrar un CFDI (folio ${p.folio}) por ${formatMoney(p.totales.cfdi.total, p.moneda_cfdi)} con ${p.facturas.length} facturas?\n\n${p.facturas.map(f => f.invoice_number).join(', ')}\nReceptor: ${p.receptor?.nombre} (${p.receptor?.rfc})\n\n${avisoAmbiente(produccion)}`)) return
    setTimbrando(true)
    try {
      const t = await timbrarAgrupado(org, ids, consolidar, opts, confirmarTc, solicitud.current)
      setResultado(await seguir(org, idsDeTrabajo(t), setResultado, avisar))
      solicitud.current = nuevaSolicitud()
      setPrevia({ data: null, loading: false, error: '' })
      onTimbrado()
    } catch (e) {
      const incierto = (e as { uncertain?: boolean })?.uncertain
      avisar(incierto ? 'Resultado por verificar' : 'No se timbró', e instanceof Error ? e.message : 'Error.')
    } finally { setTimbrando(false) }
  }
  const seg = (on: boolean) => cn('px-3 h-8 text-xs font-semibold rounded-md border whitespace-nowrap', on ? 'bg-white text-theme-text shadow-sm border-slate-200' : 'text-slate-500 border-transparent hover:bg-theme-light')
  return (
    <div className="space-y-3" inert={timbrando}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2"><Layers className="w-5 h-5 text-theme-text" />Un CFDI con {facturas.length} facturas</h2>
          <p className="text-xs text-slate-500">{facturas[0]?.cliente_nombre}{clientes.size > 1 ? ` y ${clientes.size - 1} cliente(s) más` : ''} · cada factura entra con todo su saldo por timbrar</p>
        </div>
      </div>
      {clientes.size > 1 && <p role="alert" className="text-xs rounded-lg border border-red-200 bg-red-50 p-2 text-red-700">Solo se agrupan facturas del mismo cliente padre. Quita las de otros clientes.</p>}
      {monedas.size > 1 && <p className="text-xs rounded-lg border border-amber-200 bg-amber-50 p-2 text-amber-900">Las facturas están en {[...monedas].join(' y ')}: para agruparlas, timbra el CFDI en MXN (cada factura con su tipo de cambio).</p>}
      <table className="w-full text-xs">
        <thead><tr className="border-b border-slate-200"><th className={th}>Factura</th><th className={cn(th, 'text-right')}>Por timbrar</th><th className="w-8" /></tr></thead>
        <tbody className="divide-y divide-slate-100">
          {facturas.map(f => (
            <tr key={f.invoice_id}><td className="py-1.5 pr-3 font-semibold">{f.invoice_number}<span className="ml-2 font-normal text-slate-500">{f.cliente_nombre}</span></td>
              <td className={cn(num, 'py-1.5 pr-3')}>{formatMoney(f.saldo_por_timbrar ?? f.total, f.moneda)}</td>
              <td><button type="button" className="text-[11px] text-slate-500 underline" onClick={() => onQuitar(f.invoice_id)}>Quitar</button></td></tr>
          ))}
        </tbody>
      </table>

      <SelectorReceptor org={org} clienteId={facturas[0]?.cliente_id} value={opts.receptor_id} onCambio={v => setOpts(o => ({ ...o, receptor_id: v }))} disabled={timbrando} />
      {fiscalesBase && <DatosFiscalesForm org={org} actuales={fiscalesBase} vigentes={p?.datos_fiscales ? fiscalesDeRespuesta(p) : null} value={opts.fiscales} onCambio={fi => setOpts(o => ({ ...o, fiscales: fi }))} disabled={previa.loading || timbrando}
        nota="Cambia lo que necesites y vuelve a armar la vista previa; no modifica las facturas ni el cliente en Books." />}
      <MonedaTc monedaFactura={facturas[0]?.moneda} info={p?.tipo_cambio_info} opciones={opts} conMoneda onCambio={o => setOpts(o)} disabled={previa.loading || timbrando} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1"><span className={cn(labelCls, 'block')}>Conceptos del CFDI</span>
          <div role="radiogroup" aria-label="Conceptos del CFDI" className="flex flex-wrap gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200">
            <button type="button" role="radio" aria-checked={!consolidar} className={seg(!consolidar)} onClick={() => setConsolidar(false)}>Detallado (una línea por concepto de cada factura)</button>
            <button type="button" role="radio" aria-checked={consolidar} className={seg(consolidar)} onClick={() => setConsolidar(true)}>Consolidado (un concepto por tipo)</button>
          </div>
        </div>
      </div>
      {previa.error && <p role="alert" className="text-sm text-red-700">{previa.error}</p>}

      {p && (
        <div className="space-y-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <p className="text-xs text-slate-600">Folio <b className="font-mono">{p.folio}</b> · {p.receptor?.nombre} · {p.receptor?.rfc || <span className="text-red-600">sin RFC</span>} · método {p.metodo_pago} · forma {p.forma_pago}</p>
            <p className="text-xl font-bold tabular-nums">{formatMoney(p.totales.cfdi.total, p.moneda_cfdi)}</p>
          </div>
          <Mensajes bloqueantes={p.bloqueantes} avisos={p.avisos} ayuda="Corrige los datos en Books o quita las facturas que no se puedan agrupar." />
          <ConfirmarTc visible={p.requiere_confirmar_tipo_cambio} valor={p.tipo_cambio_info?.valor} desviacion={p.tipo_cambio_info?.desviacion_vs_fix_pct} checked={confirmarTc} onChange={setConfirmarTc} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-xs">
              <thead><tr className="border-b border-slate-200"><th className={th}>Concepto</th><th className={cn(th, 'text-right')}>Importe</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {p.conceptos.map((c, i) => <tr key={i}><td className="py-1.5 pr-3">{c.descripcion}{c.descripcionPDF && <span className="block text-[10px] text-slate-500">{c.descripcionPDF}</span>}</td><td className={cn(num, 'py-1.5')}>{formatMoney(c.importe)}</td></tr>)}
              </tbody>
            </table>
          </div>
          <dl className="ml-auto w-full sm:w-72 text-xs space-y-0.5">
            {[['Subtotal', p.totales.cfdi.subtotal], ['IVA', p.totales.cfdi.iva]].map(([l, v]) => <div key={l as string} className="flex justify-between"><dt className="text-slate-500">{l}</dt><dd className="tabular-nums">{formatMoney(v as number)}</dd></div>)}
            <div className="flex justify-between border-t border-slate-200 pt-1 font-semibold"><dt>Total</dt><dd className="tabular-nums">{formatMoney(p.totales.cfdi.total, p.moneda_cfdi)}</dd></div>
            {!!p.totales.diferencia_consolidado && <p className="text-[10px] text-amber-700">Diferencia por consolidar: {formatMoney(p.totales.diferencia_consolidado)}</p>}
          </dl>
          {p.facturas.some(f => f.bloqueantes.length) && <p className="text-[11px] text-slate-500">Las facturas con problemas están marcadas en los mensajes de arriba.</p>}
          {!!p.referencias?.length && <p className="text-[10px] text-slate-500">PDF: {p.referencias.join(' · ')}</p>}
        </div>
      )}
      <BarraAcciones nota={!puedeTimbrar ? motivoSinTimbrar : clientes.size > 1 ? 'Solo se agrupan facturas del mismo cliente.' : !p && !previa.loading ? 'Arma la vista previa para poder timbrar.' : null}
        estado={timbrando ? 'Timbrando… puede tardar hasta 2 minutos; no cierres esta pantalla.' : null}>
        <span className="mr-auto text-xs text-slate-600">{facturas.length} facturas{p ? <> · <b className="tabular-nums">{formatMoney(p.totales.cfdi.total, p.moneda_cfdi)}</b></> : null}</span>
        <Button variant="outline" className="h-10 gap-1.5 border-slate-200" disabled={previa.loading || timbrando || clientes.size > 1} onClick={() => void armar()}>
          {previa.loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}{p ? 'Actualizar vista previa' : 'Armar vista previa'}
        </Button>
        <BotonesVistaPrevia disabled={!p?.puede_timbrar || previa.loading || timbrando || clientes.size > 1} title={!p ? 'Primero arma la vista previa' : !p.puede_timbrar ? 'Primero resuelve lo que impide timbrar' : undefined}
          obtener={f => borradorAgrupado(org, ids, consolidar, opts, f)} nombre={f => `Borrador-agrupado-${p?.folio ?? facturas.length + '-facturas'}.${f}`} />
        <Button className={cn('h-10 gap-1.5 border-0', gradientBtnCls)} disabled={!p?.puede_timbrar || !puedeTimbrar || timbrando || previa.loading || (!!p?.requiere_confirmar_tipo_cambio && !confirmarTc)} onClick={() => void timbrar()}
          title={!puedeTimbrar ? motivoSinTimbrar : !p ? 'Primero arma la vista previa' : !p.puede_timbrar ? 'Primero resuelve lo que impide timbrar' : undefined}>
          {timbrando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Stamp className="w-4 h-4" />}Timbrar CFDI agrupado
        </Button>
      </BarraAcciones>
      <ResultadoCfdis org={org} cfdis={resultado} />
    </div>
  )
}
