import { Client, ClientPriority, LeadStatus, Visit, VisitOutcome, VisitType } from '../types';

// Los valores internos siguen en inglés porque así están guardados en Supabase;
// la interfaz siempre muestra estas etiquetas.

export const LEAD_STATUS_LABEL: Record<LeadStatus, string> = {
  Prospect: 'Prospecto',
  Active: 'Cliente activo',
  Inactive: 'Inactivo',
  Lost: 'Perdido',
};

export const PRIORITY_LABEL: Record<ClientPriority, string> = {
  High: 'Alta',
  Medium: 'Media',
  Low: 'Baja',
};

export const ACCOUNT_STATUS_LABEL: Record<Client['accountStatus'], string> = {
  OK: 'Al día',
  Overdue: 'Con deuda vencida',
  'At Risk': 'En riesgo',
};

export const VISIT_STATUS_LABEL: Record<Visit['status'], string> = {
  Planned: 'Programada',
  InProgress: 'En curso',
  Completed: 'Realizada',
  Cancelled: 'Cancelada',
};

export const VISIT_TYPES: { value: VisitType; label: string; icon: string; hint: string }[] = [
  { value: 'Seguimiento', label: 'Seguimiento', icon: '🔁', hint: 'Ver cómo va el cliente' },
  { value: 'Venta', label: 'Venta / cotización', icon: '💼', hint: 'Ofrecer productos' },
  { value: 'Presentacion', label: 'Presentar producto', icon: '📦', hint: 'Mostrar novedades' },
  { value: 'Tecnica', label: 'Asistencia técnica', icon: '🌱', hint: 'Recorrer el cultivo' },
  { value: 'Cobranza', label: 'Cobranza', icon: '💵', hint: 'Cuentas pendientes' },
  { value: 'Primera', label: 'Primera visita', icon: '🤝', hint: 'Conocer al prospecto' },
];

export const VISIT_OUTCOMES: { value: VisitOutcome; label: string; icon: string }[] = [
  { value: 'Pedido', label: 'Cerró pedido', icon: '✅' },
  { value: 'Cotizacion', label: 'Pidió cotización', icon: '📝' },
  { value: 'Interesado', label: 'Interesado', icon: '👍' },
  { value: 'Pendiente', label: 'Sin definir', icon: '⏳' },
  { value: 'SinInteres', label: 'Sin interés', icon: '✋' },
];

export const visitTypeLabel = (value?: VisitType) => VISIT_TYPES.find((t) => t.value === value)?.label || '';
export const visitOutcomeLabel = (value?: VisitOutcome) => VISIT_OUTCOMES.find((o) => o.value === value)?.label || '';
