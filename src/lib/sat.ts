// Catálogos del SAT (CFDI 4.0) para editar los datos fiscales al timbrar.
export type Opcion = { v: string; label: string }

export const METODOS_PAGO: Opcion[] = [
  { v: 'PUE', label: 'PUE · Pago en una sola exhibición' },
  { v: 'PPD', label: 'PPD · Pago en parcialidades o diferido' },
]

export const FORMAS_PAGO: Opcion[] = [
  ['01', 'Efectivo'], ['02', 'Cheque nominativo'], ['03', 'Transferencia electrónica de fondos'], ['04', 'Tarjeta de crédito'],
  ['05', 'Monedero electrónico'], ['06', 'Dinero electrónico'], ['08', 'Vales de despensa'], ['12', 'Dación en pago'],
  ['13', 'Pago por subrogación'], ['14', 'Pago por consignación'], ['15', 'Condonación'], ['17', 'Compensación'], ['23', 'Novación'],
  ['24', 'Confusión'], ['25', 'Remisión de deuda'], ['26', 'Prescripción o caducidad'], ['27', 'A satisfacción del acreedor'],
  ['28', 'Tarjeta de débito'], ['29', 'Tarjeta de servicios'], ['30', 'Aplicación de anticipos'], ['31', 'Intermediario pagos'], ['99', 'Por definir'],
].map(([v, l]) => ({ v, label: `${v} · ${l}` }))

export const USOS_CFDI: Opcion[] = [
  ['G01', 'Adquisición de mercancías'], ['G02', 'Devoluciones, descuentos o bonificaciones'], ['G03', 'Gastos en general'],
  ['I01', 'Construcciones'], ['I02', 'Mobiliario y equipo de oficina por inversiones'], ['I03', 'Equipo de transporte'],
  ['I04', 'Equipo de cómputo y accesorios'], ['I05', 'Dados, troqueles, moldes, matrices y herramental'], ['I06', 'Comunicaciones telefónicas'],
  ['I07', 'Comunicaciones satelitales'], ['I08', 'Otra maquinaria y equipo'], ['D01', 'Honorarios médicos, dentales y gastos hospitalarios'],
  ['D02', 'Gastos médicos por incapacidad o discapacidad'], ['D03', 'Gastos funerales'], ['D04', 'Donativos'],
  ['D05', 'Intereses reales por créditos hipotecarios (casa habitación)'], ['D06', 'Aportaciones voluntarias al SAR'],
  ['D07', 'Primas por seguros de gastos médicos'], ['D08', 'Gastos de transportación escolar obligatoria'],
  ['D09', 'Depósitos en cuentas para el ahorro, primas de planes de pensiones'], ['D10', 'Pagos por servicios educativos (colegiaturas)'],
  ['S01', 'Sin efectos fiscales'], ['CP01', 'Pagos'], ['CN01', 'Nómina'],
].map(([v, l]) => ({ v, label: `${v} · ${l}` }))

export const REGIMENES: Opcion[] = [
  ['601', 'General de Ley Personas Morales'], ['603', 'Personas Morales con Fines no Lucrativos'],
  ['605', 'Sueldos y Salarios e Ingresos Asimilados a Salarios'], ['606', 'Arrendamiento'],
  ['607', 'Enajenación o Adquisición de Bienes'], ['608', 'Demás ingresos'],
  ['610', 'Residentes en el Extranjero sin Establecimiento Permanente en México'], ['611', 'Ingresos por Dividendos (socios y accionistas)'],
  ['612', 'Personas Físicas con Actividades Empresariales y Profesionales'], ['614', 'Ingresos por intereses'],
  ['615', 'Ingresos por obtención de premios'], ['616', 'Sin obligaciones fiscales'],
  ['620', 'Sociedades Cooperativas de Producción que optan por diferir sus ingresos'], ['621', 'Incorporación Fiscal'],
  ['622', 'Actividades Agrícolas, Ganaderas, Silvícolas y Pesqueras'], ['623', 'Opcional para Grupos de Sociedades'], ['624', 'Coordinados'],
  ['625', 'Actividades Empresariales con ingresos a través de Plataformas Tecnológicas'], ['626', 'Régimen Simplificado de Confianza'],
].map(([v, l]) => ({ v, label: `${v} · ${l}` }))

export const TIPOS_RECEPTOR: Opcion[] = [
  { v: 'nacional', label: 'Nacional' }, { v: 'extranjero', label: 'Extranjero' }, { v: 'publico_general', label: 'Público en general' },
]

// Reglas del SAT que conviene avisar antes de armar (el servidor valida de todos modos).
export function avisosFiscales(f: { metodo_pago?: string; forma_pago?: string; uso_cfdi?: string; regimen_fiscal?: string; rfc?: string }): string[] {
  const a: string[] = []
  if (f.metodo_pago === 'PPD' && f.forma_pago && f.forma_pago !== '99') a.push('Con PPD la forma de pago debe ser 99 (Por definir).')
  if (f.metodo_pago === 'PUE' && f.forma_pago === '99') a.push('Con PUE la forma de pago no puede ser 99 (Por definir).')
  const generico = f.rfc === 'XAXX010101000' || f.rfc === 'XEXX010101000'
  if (generico && f.regimen_fiscal && f.regimen_fiscal !== '616') a.push('Con RFC genérico el régimen debe ser 616 (Sin obligaciones fiscales).')
  if (generico && f.uso_cfdi && f.uso_cfdi !== 'S01') a.push('Con RFC genérico el uso del CFDI debe ser S01 (Sin efectos fiscales).')
  return a
}
