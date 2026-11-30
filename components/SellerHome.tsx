import React, { useState } from 'react';
import { Client, Visit } from '../types';
import * as api from '../services/api';
import { OFFLINE_LAST_SYNC_KEY } from '../utils/offlineReadiness';
import { formatDateLong, todayLocal } from '../utils/localDate';
import { clearVisitDraft, readVisitDraft } from './VisitWizard';

interface SellerHomeProps {
  userName?: string;
  visits: Visit[];
  clients: Client[];
  isOnline: boolean;
  pendingActions: number;
  sellerCode?: string;
  campaignName?: string;
  onStartVisit: (options?: { visit?: Visit; resume?: boolean }) => void;
  onOpenVisits: () => void;
  onOpenClients: () => void;
  onSyncComplete?: () => Promise<void> | void;
}

const readLastSync = (): number | null => {
  try {
    const value = Number(localStorage.getItem(OFFLINE_LAST_SYNC_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
};

const SellerHome: React.FC<SellerHomeProps> = ({
  userName,
  visits,
  clients,
  isOnline,
  pendingActions,
  sellerCode,
  campaignName,
  onStartVisit,
  onOpenVisits,
  onOpenClients,
  onSyncComplete,
}) => {
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [lastSync, setLastSync] = useState<number | null>(readLastSync);
  const [draft, setDraft] = useState(readVisitDraft);

  const today = todayLocal();
  const clientById = new Map(clients.map((client) => [client.id, client]));
  const pendingVisits = visits
    .filter((visit) => (visit.status === 'Planned' || visit.status === 'InProgress') && visit.date <= today && clientById.has(visit.clientId))
    .sort((a, b) => a.date.localeCompare(b.date) || a.timeSlot.localeCompare(b.timeSlot));
  const upcoming = visits.filter((visit) => visit.status === 'Planned' && visit.date > today).length;
  const doneToday = visits.filter((visit) => visit.status === 'Completed' && visit.date === today).length;
  const draftClient = draft?.clientId != null ? clientById.get(draft.clientId) : null;
  const draftName = draft?.mode === 'prospect' ? (draft.prospect.farmName || draft.prospect.name) : (draftClient?.farmName || draftClient?.name);

  const handleSync = async () => {
    setSyncing(true);
    setFeedback(null);
    try {
      await api.forceSyncAll(sellerCode);
      await onSyncComplete?.();
      const now = Date.now();
      localStorage.setItem(OFFLINE_LAST_SYNC_KEY, String(now));
      setLastSync(now);
      setFeedback({ ok: true, text: 'Datos actualizados. Ya puede trabajar sin internet.' });
    } catch (error) {
      setFeedback({ ok: false, text: api.getUserFacingSyncError(error) });
    } finally {
      setSyncing(false);
    }
  };

  const firstName = (userName || '').split(' ')[0];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="pd-h1">Hola{firstName ? `, ${firstName}` : ''}</h1>
        <p className="pd-help" style={{ marginBottom: 0 }}>
          {formatDateLong(today)}{campaignName ? ` · ${campaignName}` : ''}
        </p>
      </div>

      {draft && (
        <div className="pd-notice warn">
          <b>Tiene una visita sin terminar{draftName ? `: ${draftName}` : ''}.</b>
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="pd-btn small primary" onClick={() => onStartVisit({ resume: true })}>Continuar</button>
            <button
              className="pd-btn small danger"
              onClick={() => {
                if (window.confirm('¿Descartar el registro sin terminar? Se perderán esos datos.')) {
                  clearVisitDraft();
                  setDraft(null);
                }
              }}
            >Descartar</button>
          </div>
        </div>
      )}

      <button className="pd-btn primary huge" onClick={() => onStartVisit()}>
        <span className="ico">📝</span>
        <span>Registrar visita</span>
      </button>

      <div className="pd-tiles" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <button className="pd-tile" onClick={onOpenVisits}>
          <span className="ico">📅</span>
          <span>Mis visitas</span>
          <small>{upcoming} programada{upcoming === 1 ? '' : 's'} · {doneToday} hoy</small>
        </button>
        <button className="pd-tile" onClick={onOpenClients}>
          <span className="ico">👥</span>
          <span>Mis clientes</span>
          <small>{clients.length} en el teléfono</small>
        </button>
      </div>

      {pendingVisits.length > 0 && (
        <section>
          <h2 className="mb-2 text-lg font-bold">Para hoy</h2>
          <div className="pd-tiles list">
            {pendingVisits.map((visit) => {
              const client = clientById.get(visit.clientId)!;
              const overdue = visit.date < today;
              return (
                <button key={visit.id} className="pd-tile row" onClick={() => onStartVisit({ visit })}>
                  <span className="ico">{overdue ? '⏰' : '📍'}</span>
                  <span className="txt">
                    <b>{client.farmName || client.name}</b>
                    <small style={overdue ? { color: 'var(--pd-warn)' } : undefined}>
                      {overdue ? `Atrasada (${formatDateLong(visit.date)})` : visit.timeSlot}
                    </small>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className={`pd-notice ${pendingActions > 0 || !lastSync ? 'warn' : 'ok'}`}>
        <b className="block">
          {pendingActions > 0
            ? `${pendingActions} cambio${pendingActions === 1 ? '' : 's'} por enviar`
            : lastSync ? 'Todo enviado' : 'Actualice los datos antes de salir al campo'}
        </b>
        <small className="block">
          {lastSync
            ? `Última actualización: ${new Date(lastSync).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })}`
            : 'Con internet, toque "Actualizar datos" para tener sus clientes sin señal.'}
          {!isOnline && pendingActions > 0 ? ' · Se enviarán solos cuando vuelva la señal.' : ''}
        </small>
        <button className="pd-btn small mt-3" onClick={handleSync} disabled={syncing || !isOnline}>
          🔄 {syncing ? 'Actualizando…' : isOnline ? 'Actualizar datos' : 'Sin internet'}
        </button>
        {feedback && <p className="mt-2 text-sm font-semibold" role="status" style={{ color: feedback.ok ? 'var(--pd-gd)' : 'var(--pd-bad)' }}>{feedback.text}</p>}
      </section>
    </div>
  );
};

export default SellerHome;
