import { RotateCcw } from 'lucide-react'
import { cn } from '@/lib/utils'
import { inputCls, labelCls } from '@/lib/ui'
import { CAMPOS_FISCALES, type DatosFiscales } from '@/lib/cfdi'
import { avisosFiscales, FORMAS_PAGO, METODOS_PAGO, REGIMENES, USOS_CFDI, type Opcion } from '@/lib/sat'

// Lo que hoy saldría en el CFDI (de la vista previa): sirve de valor inicial de cada campo.
export type FiscalesActuales = { metodo_pago?: string | null; forma_pago?: string | null; uso_cfdi?: string | null; regimen_fiscal?: string | null; rfc?: string | null }

const CAMPOS: { k: typeof CAMPOS_FISCALES[number]; label: string; opciones: Opcion[] }[] = [
  { k: 'metodo_pago', label: 'Método de pago', opciones: METODOS_PAGO },
  { k: 'forma_pago', label: 'Forma de pago', opciones: FORMAS_PAGO },
  { k: 'uso_cfdi', label: 'Uso del CFDI', opciones: USOS_CFDI },
  { k: 'regimen_fiscal', label: 'Régimen fiscal del receptor', opciones: REGIMENES },
]

// Datos fiscales editables al timbrar. Solo se guardan los campos que el usuario cambió; un campo que
// vuelve a su valor original deja de mandarse.
export function DatosFiscalesForm({ actuales, value, onCambio, disabled, nota }: {
  actuales: FiscalesActuales; value?: DatosFiscales; onCambio: (v: DatosFiscales | undefined) => void; disabled?: boolean; nota?: string
}) {
  const v = value ?? {}
  const efectivo = (k: typeof CAMPOS_FISCALES[number]) => v[k] ?? actuales[k] ?? ''
  const cambiar = (k: typeof CAMPOS_FISCALES[number], nuevo: string) => {
    const sig: DatosFiscales = { ...v }
    if (!nuevo || nuevo === (actuales[k] ?? '')) delete sig[k]; else (sig as Record<string, string>)[k] = nuevo
    onCambio(Object.keys(sig).length ? sig : undefined)
  }
  const modificados = CAMPOS_FISCALES.filter(k => v[k] !== undefined)
  const avisos = avisosFiscales({ metodo_pago: efectivo('metodo_pago'), forma_pago: efectivo('forma_pago'), uso_cfdi: efectivo('uso_cfdi'), regimen_fiscal: efectivo('regimen_fiscal'), rfc: actuales.rfc ?? undefined })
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
        {CAMPOS.map(c => {
          const actual = actuales[c.k] ?? ''
          const val = efectivo(c.k)
          const conocido = c.opciones.some(o => o.v === val)
          return (
            <label key={c.k} className="block space-y-1">
              <span className="flex items-center gap-1.5 text-[11px] text-slate-600">{c.label}
                {v[c.k] !== undefined && <span className="rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-800">cambiado{actual ? ` (era ${actual})` : ''}</span>}
              </span>
              <select name={c.k} className={cn(inputCls, 'w-full h-9 bg-white text-xs')} disabled={disabled} value={val} onChange={e => cambiar(c.k, e.target.value)}>
                {!val && <option value="">—</option>}
                {val && !conocido && <option value={val}>{val}</option>}
                {c.opciones.map(o => <option key={o.v} value={o.v}>{o.label}{o.v === actual ? ' (actual)' : ''}</option>)}
              </select>
            </label>
          )
        })}
      </div>
      {avisos.length > 0 && <ul className="text-[11px] text-amber-800 list-disc pl-4">{avisos.map(a => <li key={a}>{a}</li>)}</ul>}
      <p className="text-[11px] text-slate-500">{nota ?? 'Los cambios solo aplican a este CFDI; no modifican la factura ni el cliente en Books.'}</p>
    </div>
  )
}
