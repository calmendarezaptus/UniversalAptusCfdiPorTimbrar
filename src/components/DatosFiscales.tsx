import { createContext, useContext, useEffect, useState, type ComponentProps } from 'react'
import { RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { inputCls, labelCls } from '@/lib/ui'
import { CAMPOS_FISCALES, getCatalogosFiscales, tieneCapacidad, type CatalogosFiscales, type Proveedor, type DatosFiscales, type DatosFiscalesResp, type TipoReceptor } from '@/lib/cfdi'
import { avisosFiscales, FORMAS_PAGO, METODOS_PAGO, REGIMENES, TIPOS_RECEPTOR, USOS_CFDI, type Opcion } from '@/lib/sat'

type Campo = typeof CAMPOS_FISCALES[number]
// Valores fiscales de una respuesta de preparar. tipo_receptor solo viene si el servidor permite cambiarlo.
export type FiscalesActuales = Partial<Record<Campo, string | null>>

export const fiscalesDeRespuesta = (r: { datos_fiscales?: DatosFiscalesResp | null; metodo_pago?: string; forma_pago?: string; receptor?: { uso_cfdi?: string; regimen_fiscal?: string; rfc?: string; cp?: string; tipo?: string } | null }): FiscalesActuales => {
  const d = r.datos_fiscales
  return {
    metodo_pago: d?.metodo_pago ?? r.metodo_pago, forma_pago: d?.forma_pago ?? r.forma_pago,
    uso_cfdi: d?.uso_cfdi ?? r.receptor?.uso_cfdi, regimen_fiscal: d?.regimen_fiscal ?? r.receptor?.regimen_fiscal,
    rfc: d?.rfc ?? r.receptor?.rfc, cp: d?.cp ?? r.receptor?.cp,
    ...(d && 'tipo_receptor' in d ? { tipo_receptor: d.tipo_receptor ?? r.receptor?.tipo, residencia_fiscal: d.residencia_fiscal ?? null, num_reg_id_trib: d.num_reg_id_trib ?? null } : {}),
  }
}

// Catálogos del servidor, una vez por organización (si fallan, se usan las listas completas).
const cache = new Map<string, Promise<CatalogosFiscales | null>>()
function useCatalogos(org: string, activo = true) {
  const [c, setC] = useState<CatalogosFiscales | null>(null)
  useEffect(() => {
    if (!activo) { setC(null); return }
    let vivo = true
    if (!cache.has(org)) cache.set(org, getCatalogosFiscales(org).catch(() => { cache.delete(org); return null }))
    void cache.get(org)!.then(x => { if (vivo) setC(x) })
    return () => { vivo = false }
  }, [org, activo])
  return c
}

const GENERICOS = ['XAXX010101000', 'XEXX010101000']
const persona = (rfc?: string | null) => (rfc?.length === 12 ? 'moral' : rfc?.length === 13 ? 'fisica' : null)
const TEXTO: Partial<Record<Campo, { label: string; re: RegExp; ayuda: string; mayus?: boolean; max: number }>> = {
  rfc: { label: 'RFC del receptor', re: /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/, ayuda: '12 o 13 caracteres', mayus: true, max: 13 },
  cp: { label: 'Código postal del receptor', re: /^\d{5}$/, ayuda: '5 dígitos', max: 5 },
  residencia_fiscal: { label: 'País de residencia fiscal', re: /^(?!MEX$)[A-Z]{3}$/, ayuda: 'clave de 3 letras, p. ej. USA', mayus: true, max: 3 },
  num_reg_id_trib: { label: 'Número de registro fiscal', re: /^.{1,40}$/, ayuda: 'hasta 40 caracteres', max: 40 },
}

// Campo de texto que se aplica al salir o con Enter (no rearma la vista previa en cada tecla).
function Texto({ k, valor, onAplicar, disabled }: { k: Campo; valor: string; onAplicar: (v: string) => void; disabled?: boolean }) {
  const t = TEXTO[k]!
  const [s, setS] = useState(valor)
  useEffect(() => { setS(valor) }, [valor])
  const limpio = s.trim()
  const error = limpio && !t.re.test(limpio) ? `Revisa: ${t.ayuda}.` : ''
  const aplicar = () => { if (!error && limpio !== valor) onAplicar(limpio) }
  return (
    <label className="block space-y-1">
      <span className="text-[11px] text-slate-600">{t.label}</span>
      <input name={k} className={cn(inputCls, 'w-full h-9 px-2 bg-white text-xs', error && 'border-red-300')} disabled={disabled} value={s} maxLength={t.max} placeholder={t.ayuda}
        onChange={e => setS(t.mayus ? e.target.value.toUpperCase() : e.target.value)} onBlur={aplicar} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); aplicar() } }} />
      {error && <span className="block text-[10px] text-red-700">{error}</span>}
    </label>
  )
}

// Datos fiscales editables al timbrar. `actuales`: los de la vista previa sin cambios (para "era" y
// Restablecer); `vigentes`: los de la última vista previa (con lo que el servidor deduce, p. ej. el régimen
// al poner un RFC). Solo se mandan los campos que el usuario cambió.
// Proveedor de la instancia (lo pone App): decide si el servidor acepta datos fiscales editables y si tiene catálogos.
export const ProveedorFiscal = createContext<Proveedor | null>(null)
export function DatosFiscalesForm(props: Omit<ComponentProps<typeof FormularioFiscal>, 'catalogos'>) {
  const prov = useContext(ProveedorFiscal)
  if (!tieneCapacidad(prov, 'datos_fiscales_editables')) return null
  return <FormularioFiscal {...props} catalogos={tieneCapacidad(prov, 'catalogos_fiscales')} />
}
function FormularioFiscal({ org, actuales, vigentes, value, onCambio, disabled, nota, catalogos }: {
  org: string; actuales: FiscalesActuales; vigentes?: FiscalesActuales | null; value?: DatosFiscales; onCambio: (v: DatosFiscales | undefined) => void; disabled?: boolean; nota?: string
  catalogos: boolean // sin catálogos del servidor se usan las listas completas locales
}) {
  const cat = useCatalogos(org, catalogos)
  const v = value ?? {}
  const efectivo = (k: Campo) => v[k] ?? vigentes?.[k] ?? actuales[k] ?? ''
  const emitir = (sig: DatosFiscales) => onCambio(Object.keys(sig).length ? sig : undefined)
  const cambiar = (k: Campo, nuevo: string) => {
    const sig: DatosFiscales = { ...v }
    if (!nuevo || (nuevo === (actuales[k] ?? '') && !v.tipo_receptor)) delete sig[k]; else (sig as Record<string, string>)[k] = nuevo
    emitir(sig)
  }
  const conTipo = actuales.tipo_receptor !== undefined
  const tipo = (efectivo('tipo_receptor') || null) as TipoReceptor | null
  // Al cambiar el tipo se quitan los datos que no le corresponden (y uso/régimen, que dependen del receptor).
  const cambiarTipo = (nuevo: string) => {
    const resto: DatosFiscales = { ...v }
    for (const k of ['rfc', 'cp', 'residencia_fiscal', 'num_reg_id_trib', 'uso_cfdi', 'regimen_fiscal', 'tipo_receptor'] as const) delete resto[k]
    emitir(nuevo === actuales.tipo_receptor ? resto : { ...resto, tipo_receptor: nuevo as TipoReceptor })
  }
  const rfcEf = efectivo('rfc')
  // Régimen y uso fijos (616/S01) con extranjero o público en general; sin tipo, con RFC genérico.
  const fijos = conTipo ? tipo !== 'nacional' : GENERICOS.includes(rfcEf)
  const tipoPersona = persona(rfcEf)
  // Lista completa del catálogo c_RegimenFiscal (el local más los que el servidor tenga de más). Los que no son del tipo
  // de persona del RFC se marcan, pero no se esconden: el usuario decide y el servidor lo valida en la vista previa.
  const deCatalogo = (clave: string) => cat?.regimenes?.find(x => x.clave === clave)
  const noAplica = (clave?: string) => { const r = clave ? deCatalogo(clave) : undefined; return !!r && !!tipoPersona && r.persona !== 'ambas' && r.persona !== tipoPersona ? r.persona : null }
  const regimenes = [...REGIMENES, ...(cat?.regimenes ?? []).filter(r => !REGIMENES.some(o => o.v === r.clave)).map(r => ({ v: r.clave, label: r.clave }))]
    .map(o => { const solo = noAplica(o.v); return solo ? { ...o, label: `${o.label} (personas ${solo === 'moral' ? 'morales' : 'físicas'})` } : o })
  const regimen = efectivo('regimen_fiscal')
  const usos = USOS_CFDI.filter(o => {
    const u = cat?.usos_cfdi?.find(x => x.clave === o.v)
    if (cat?.usos_cfdi && !u) return false
    return !u || !u.regimenes || !regimen || u.regimenes.includes(regimen)
  })
  const selects: { k: Campo; label: string; opciones: Opcion[]; fijo?: boolean }[] = [
    { k: 'metodo_pago', label: 'Método de pago', opciones: METODOS_PAGO },
    { k: 'forma_pago', label: 'Forma de pago', opciones: FORMAS_PAGO },
    { k: 'uso_cfdi', label: 'Uso del CFDI', opciones: usos, fijo: fijos },
    { k: 'regimen_fiscal', label: 'Régimen fiscal del receptor', opciones: regimenes, fijo: fijos },
  ]
  const textos: Campo[] = !conTipo ? [] : tipo === 'nacional' ? ['rfc', 'cp'] : tipo === 'extranjero' ? ['residencia_fiscal', 'num_reg_id_trib'] : []
  const modificados = CAMPOS_FISCALES.filter(k => v[k] !== undefined)
  const avisos = avisosFiscales({ metodo_pago: efectivo('metodo_pago'), forma_pago: efectivo('forma_pago'), uso_cfdi: efectivo('uso_cfdi'), regimen_fiscal: regimen, rfc: rfcEf })
  const marca = (k: Campo) => v[k] !== undefined && <span className="rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-800">cambiado{actuales[k] ? ` (era ${k === 'tipo_receptor' ? TIPOS_RECEPTOR.find(t => t.v === actuales[k])?.label ?? actuales[k] : actuales[k]})` : ''}</span>
  const select = (c: { k: Campo; label: string; opciones: Opcion[]; fijo?: boolean }, onChange: (x: string) => void) => {
    const actual = actuales[c.k] ?? ''
    const val = efectivo(c.k)
    return (
      <label key={c.k} className="block space-y-1">
        <span className="flex items-center gap-1.5 text-[11px] text-slate-600">{c.label}{marca(c.k)}</span>
        <select name={c.k} className={cn(inputCls, 'w-full h-9 bg-white text-xs')} disabled={disabled || c.fijo} value={val} onChange={e => onChange(e.target.value)}>
          {!val && <option value="">—</option>}
          {val && !c.opciones.some(o => o.v === val) && <option value={val}>{val}</option>}
          {c.opciones.map(o => <option key={o.v} value={o.v}>{o.label}{o.v === actual ? ' (actual)' : ''}</option>)}
        </select>
      </label>
    )
  }
  return (
    <div data-datos-fiscales={modificados.length ? 'modificados' : 'originales'} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className={cn(labelCls, 'block')}>Datos fiscales del CFDI</span>
        {modificados.length > 0 && (
          <button type="button" disabled={disabled} onClick={() => onCambio(undefined)} className="inline-flex items-center gap-1 text-[11px] text-theme-text hover:underline disabled:opacity-50">
            <RotateCcw className="w-3 h-3" />Restablecer
          </button>
        )}
      </div>
      {conTipo && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {select({ k: 'tipo_receptor', label: 'Tipo de receptor', opciones: TIPOS_RECEPTOR }, cambiarTipo)}
          {/* Los textos no se bloquean mientras se rearma la vista previa: así no se pierde lo que se escribe en el siguiente campo. */}
          {textos.map(k => <Texto key={k} k={k} valor={efectivo(k)} onAplicar={x => cambiar(k, x)} />)}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {selects.map(c => select(c, x => cambiar(c.k, x)))}
      </div>
      {fijos && <p className="text-[11px] text-slate-500">{tipo === 'extranjero' ? 'Extranjero: RFC XEXX010101000' : tipo === 'publico_general' ? 'Público en general: RFC XAXX010101000' : `RFC genérico (${rfcEf})`}; el régimen 616 y el uso S01 no se cambian.</p>}
      {avisos.length > 0 && <ul className="text-[11px] text-amber-800 list-disc pl-4">{avisos.map(a => <li key={a}>{a}</li>)}</ul>}
      <p className="text-[11px] text-slate-500">{nota ?? 'Los cambios solo aplican a este CFDI; no modifican la factura ni el cliente en Books.'}</p>
    </div>
  )
}
