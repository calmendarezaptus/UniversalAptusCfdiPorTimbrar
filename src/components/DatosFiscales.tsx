import { useEffect, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { inputCls, labelCls } from '@/lib/ui'
import { CAMPOS_FISCALES, getCatalogosFiscales, type CatalogosFiscales, type DatosFiscales, type DatosFiscalesResp } from '@/lib/cfdi'
import { avisosFiscales, FORMAS_PAGO, METODOS_PAGO, REGIMENES, TIPOS_RECEPTOR, USOS_CFDI, type Opcion } from '@/lib/sat'

// Lo que saldría en el CFDI sin cambios del usuario: valor inicial de cada campo.
// tipo_receptor solo viene si el servidor permite cambiarlo; si no, el selector no aparece.
export type FiscalesActuales = { metodo_pago?: string | null; forma_pago?: string | null; uso_cfdi?: string | null; regimen_fiscal?: string | null; tipo_receptor?: string | null; rfc?: string | null }
type Campo = typeof CAMPOS_FISCALES[number]

// Datos fiscales de una respuesta de preparar (o los de siempre, si el servidor no los manda).
export const fiscalesDeRespuesta = (r: { datos_fiscales?: DatosFiscalesResp | null; metodo_pago?: string; forma_pago?: string; receptor?: { uso_cfdi?: string; regimen_fiscal?: string; rfc?: string; tipo?: string } | null }): FiscalesActuales => ({
  metodo_pago: r.datos_fiscales?.metodo_pago ?? r.metodo_pago, forma_pago: r.datos_fiscales?.forma_pago ?? r.forma_pago,
  uso_cfdi: r.datos_fiscales?.uso_cfdi ?? r.receptor?.uso_cfdi, regimen_fiscal: r.datos_fiscales?.regimen_fiscal ?? r.receptor?.regimen_fiscal, rfc: r.receptor?.rfc,
  ...(r.datos_fiscales && 'tipo_receptor' in r.datos_fiscales ? { tipo_receptor: r.datos_fiscales.tipo_receptor ?? r.receptor?.tipo } : {}),
})

// Catálogos del servidor, una vez por organización (si fallan, se usan las listas completas).
const cache = new Map<string, Promise<CatalogosFiscales | null>>()
function useCatalogos(org: string) {
  const [c, setC] = useState<CatalogosFiscales | null>(null)
  useEffect(() => {
    let vivo = true
    if (!cache.has(org)) cache.set(org, getCatalogosFiscales(org).catch(() => { cache.delete(org); return null }))
    void cache.get(org)!.then(x => { if (vivo) setC(x) })
    return () => { vivo = false }
  }, [org])
  return c
}

const GENERICOS = ['XAXX010101000', 'XEXX010101000']
const persona = (rfc?: string | null) => (rfc?.length === 12 ? 'moral' : rfc?.length === 13 ? 'fisica' : null)

// Datos fiscales editables al timbrar. Solo se mandan los campos que el usuario cambió; uno que vuelve a su
// valor original deja de mandarse.
export function DatosFiscalesForm({ org, actuales, value, onCambio, disabled, nota }: {
  org: string; actuales: FiscalesActuales; value?: DatosFiscales; onCambio: (v: DatosFiscales | undefined) => void; disabled?: boolean; nota?: string
}) {
  const cat = useCatalogos(org)
  const v = value ?? {}
  const efectivo = (k: Campo) => v[k] ?? actuales[k] ?? ''
  const cambiar = (k: Campo, nuevo: string) => {
    const sig: DatosFiscales = { ...v }
    if (!nuevo || nuevo === (actuales[k] ?? '')) delete sig[k]; else (sig as Record<string, string>)[k] = nuevo
    onCambio(Object.keys(sig).length ? sig : undefined)
  }
  const generico = GENERICOS.includes(actuales.rfc ?? '')
  // Filtros con las reglas del servidor: régimen del tipo de persona del RFC; uso válido para el régimen.
  const tipoPersona = persona(actuales.rfc)
  const regimenes = REGIMENES.filter(o => {
    const r = cat?.regimenes?.find(x => x.clave === o.v)
    if (cat?.regimenes && !r) return false
    return !r || !tipoPersona || r.persona === 'ambas' || r.persona === tipoPersona
  })
  const regimen = efectivo('regimen_fiscal')
  const usos = USOS_CFDI.filter(o => {
    const u = cat?.usos_cfdi?.find(x => x.clave === o.v)
    if (cat?.usos_cfdi && !u) return false
    return !u || !u.regimenes || !regimen || u.regimenes.includes(regimen)
  })
  const campos: { k: Campo; label: string; opciones: Opcion[]; fijo?: boolean }[] = [
    ...(actuales.tipo_receptor !== undefined ? [{ k: 'tipo_receptor' as Campo, label: 'Tipo de receptor', opciones: TIPOS_RECEPTOR }] : []),
    { k: 'metodo_pago', label: 'Método de pago', opciones: METODOS_PAGO },
    { k: 'forma_pago', label: 'Forma de pago', opciones: FORMAS_PAGO },
    { k: 'uso_cfdi', label: 'Uso del CFDI', opciones: usos, fijo: generico },
    { k: 'regimen_fiscal', label: 'Régimen fiscal del receptor', opciones: regimenes, fijo: generico },
  ]
  const modificados = CAMPOS_FISCALES.filter(k => v[k] !== undefined)
  const avisos = avisosFiscales({ metodo_pago: efectivo('metodo_pago'), forma_pago: efectivo('forma_pago'), uso_cfdi: efectivo('uso_cfdi'), regimen_fiscal: regimen, rfc: actuales.rfc ?? undefined })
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
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {campos.map(c => {
          const actual = actuales[c.k] ?? ''
          const val = efectivo(c.k)
          const conocido = c.opciones.some(o => o.v === val)
          return (
            <label key={c.k} className="block space-y-1">
              <span className="flex items-center gap-1.5 text-[11px] text-slate-600">{c.label}
                {v[c.k] !== undefined && <span className="rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-800">cambiado{actual ? ` (era ${actual})` : ''}</span>}
              </span>
              <select name={c.k} className={cn(inputCls, 'w-full h-9 bg-white text-xs')} disabled={disabled || c.fijo} value={val} onChange={e => cambiar(c.k, e.target.value)}>
                {!val && <option value="">—</option>}
                {val && !conocido && <option value={val}>{val}</option>}
                {c.opciones.map(o => <option key={o.v} value={o.v}>{o.label}{o.v === actual ? ' (actual)' : ''}</option>)}
              </select>
            </label>
          )
        })}
      </div>
      {generico && <p className="text-[11px] text-slate-500">RFC genérico ({actuales.rfc}): el régimen 616 y el uso S01 no se cambian.</p>}
      {avisos.length > 0 && <ul className="text-[11px] text-amber-800 list-disc pl-4">{avisos.map(a => <li key={a}>{a}</li>)}</ul>}
      <p className="text-[11px] text-slate-500">{nota ?? 'Los cambios solo aplican a este CFDI; no modifican la factura ni el cliente en Books.'}</p>
    </div>
  )
}
