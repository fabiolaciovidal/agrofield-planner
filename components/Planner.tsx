import React, { useState } from 'react';
import { Visit, Client } from '../types';

import Modal from './Modal';
import * as api from '../services/api';
import { DEFAULT_VISIT_TIME_RANGE, formatVisitTimeSlot, isValidVisitTimeRange } from '../utils/visitTime';
import { addDaysLocal, formatDateLong, todayLocal } from '../utils/localDate';
import { VISIT_STATUS_LABEL, visitOutcomeLabel, visitTypeLabel } from '../utils/labels';

interface AddVisitModalProps {
  isOpen: boolean;
  onClose: () => void;
  clients: Client[];
  onCreateVisit: (visit: Visit) => void;
  isOnline: boolean;
  campaignId?: string;
  vendedorId?: string;
}

const AddVisitModal: React.FC<AddVisitModalProps> = ({ isOpen, onClose, clients, onCreateVisit, isOnline, campaignId, vendedorId }) => {
  const [clientId, setClientId] = useState<number | ''>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [showResults, setShowResults] = useState(false);
  const [date, setDate] = useState(todayLocal);
  const [saving, setSaving] = useState(false);
  const [startTime, setStartTime] = useState(DEFAULT_VISIT_TIME_RANGE.startTime);
  const [endTime, setEndTime] = useState(DEFAULT_VISIT_TIME_RANGE.endTime);

  const filteredClients = clients.filter(c => 
    c.farmName.toLowerCase().includes(searchTerm.toLowerCase()) || 
    c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.erpCode?.toLowerCase().includes(searchTerm.toLowerCase())
  ).slice(0, 10); // Limit to 10 for performance

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) {
        alert("Por favor selecciona un cliente de la lista.");
        return;
    }
    if (!isValidVisitTimeRange(startTime, endTime)) {
        alert('La hora de finalización debe ser posterior a la hora de inicio.');
        return;
    }

    const newVisit: Omit<Visit, 'id'> = {
      clientId: Number(clientId),
      date,
      timeSlot: formatVisitTimeSlot(startTime, endTime),
      status: 'Planned',
      notes: '',
      photos: [],
      tasks: [],
      commitments: '',
      campaignId: campaignId || undefined,
      vendedorId: vendedorId || undefined,
    };

    if (saving) return;
    setSaving(true);
    try {
      const createdVisit = await api.createVisit(newVisit, isOnline);
      onCreateVisit(createdVisit);
      onClose();
    } finally {
      setSaving(false);
    }
    // Reset state
    setClientId('');
    setSearchTerm('');
    setStartTime(DEFAULT_VISIT_TIME_RANGE.startTime);
    setEndTime(DEFAULT_VISIT_TIME_RANGE.endTime);
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Programar visita">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="relative">
          <label className="block text-sm font-medium text-gray-700">Cliente</label>
          <div className="relative mt-1">
            <input
              type="text"
              placeholder="Escribe nombre, finca o código ERP..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setShowResults(true);
                if (!e.target.value) setClientId('');
              }}
              onFocus={() => setShowResults(true)}
              required
              className="block w-full rounded-lg border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 sm:text-sm pl-10 h-11"
            />
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <svg className="h-5 w-5 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
          </div>

          {showResults && searchTerm.length > 0 && (
            <div className="absolute z-50 mt-1 w-full bg-white shadow-xl rounded-xl border border-gray-100 max-h-60 overflow-y-auto animate-fadeIn">
              {filteredClients.length > 0 ? (
                filteredClients.map(client => (
                  <div 
                    key={client.id} 
                    className="p-3 hover:bg-green-50 cursor-pointer border-b border-gray-50 last:border-0 flex justify-between items-center"
                    onClick={() => {
                        setClientId(client.id);
                        setSearchTerm(client.farmName);
                        setShowResults(false);
                    }}
                  >
                    <div>
                        <p className="text-sm font-bold text-gray-800">{client.farmName}</p>
                        <p className="text-xs text-gray-500">{client.name}{client.address ? ` • ${client.address.substring(0, 30)}` : ''}</p>
                    </div>
                    {client.erpCode && <span className="bg-gray-100 text-gray-600 text-[10px] px-2 py-1 rounded font-mono">{client.erpCode}</span>}
                  </div>
                ))
              ) : (
                <div className="p-4 text-center text-sm text-gray-400">No se encontraron clientes</div>
              )}
            </div>
          )}
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">Fecha</label>
          <input
            type="date"
            min={todayLocal()}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 sm:text-sm"
          />
        </div>
        <div>
          <span className="block text-sm font-medium text-gray-700">Horario</span>
          <div className="mt-1 grid grid-cols-2 gap-3">
            <label className="min-w-0 text-sm text-gray-600">Desde
              <input
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                step="900"
                required
                className="mt-1 block w-full min-w-0 rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 sm:text-sm"
              />
            </label>
            <label className="min-w-0 text-sm text-gray-600">Hasta
              <input
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                step="900"
                required
                className="mt-1 block w-full min-w-0 rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 sm:text-sm"
              />
            </label>
          </div>
        </div>
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="w-full px-4 py-2 text-sm font-medium text-gray-700 bg-gray-200 rounded-md hover:bg-gray-300 sm:w-auto">Cancelar</button>
          <button type="submit" disabled={saving} className="w-full px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-md hover:bg-green-700 disabled:bg-gray-400 sm:w-auto">{saving ? 'Guardando…' : 'Guardar visita'}</button>
        </div>
      </form>
    </Modal>
  );
};

interface PlannerProps {
  visits: Visit[];
  clients: Client[];
  onSelectVisit: (visit: Visit) => void;
  onCreateVisit: (visit: Visit) => void;
  isOnline: boolean;
  campaignId?: string;
  vendedorId?: string;
}

type Filter = 'pending' | 'done';

const Planner: React.FC<PlannerProps> = ({ visits, clients, onSelectVisit, onCreateVisit, isOnline, campaignId, vendedorId }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>('pending');
  const today = todayLocal();
  const clientById = new Map(clients.map((client) => [client.id, client]));
  const known = visits.filter((visit) => clientById.has(visit.clientId));

  const open = known
    .filter((visit) => visit.status === 'Planned' || visit.status === 'InProgress')
    .sort((a, b) => a.date.localeCompare(b.date) || a.timeSlot.localeCompare(b.timeSlot));
  const groups: { title: string; items: Visit[]; tone?: string }[] = filter === 'pending'
    ? [
        { title: 'Atrasadas', items: open.filter((v) => v.date < today), tone: 'var(--pd-warn)' },
        { title: 'Hoy', items: open.filter((v) => v.date === today) },
        { title: 'Próximos 7 días', items: open.filter((v) => v.date > today && v.date <= addDaysLocal(7)) },
        { title: 'Más adelante', items: open.filter((v) => v.date > addDaysLocal(7)) },
      ]
    : [
        {
          title: 'Realizadas y canceladas (últimos 30 días)',
          items: known
            .filter((v) => (v.status === 'Completed' || v.status === 'Cancelled') && v.date >= addDaysLocal(-30))
            .sort((a, b) => b.date.localeCompare(a.date) || b.timeSlot.localeCompare(a.timeSlot)),
        },
      ];

  const total = groups.reduce((sum, group) => sum + group.items.length, 0);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="pd-h1">Mis visitas</h1>
        <p className="pd-help">Toque una visita programada para registrarla.</p>
      </div>

      <button onClick={() => setIsModalOpen(true)} className="pd-btn wide">📅 Programar una visita</button>

      <div className="pd-chips">
        <button className={`pd-chip ${filter === 'pending' ? 'sel' : ''}`} onClick={() => setFilter('pending')}>Por hacer ({open.length})</button>
        <button className={`pd-chip ${filter === 'done' ? 'sel' : ''}`} onClick={() => setFilter('done')}>Realizadas</button>
      </div>

      <AddVisitModal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} clients={clients} onCreateVisit={onCreateVisit} isOnline={isOnline} campaignId={campaignId} vendedorId={vendedorId} />

      {total === 0 && (
        <div className="pd-card text-center" style={{ color: 'var(--pd-muted)' }}>
          {filter === 'pending' ? 'No tiene visitas programadas.' : 'Todavía no hay visitas realizadas en los últimos 30 días.'}
        </div>
      )}

      {groups.filter((group) => group.items.length > 0).map((group) => (
        <section key={group.title}>
          <h2 className="mb-2 text-lg font-bold" style={group.tone ? { color: group.tone } : undefined}>{group.title}</h2>
          <div className="pd-tiles list">
            {group.items.map((visit) => {
              const client = clientById.get(visit.clientId)!;
              const detail = visit.status === 'Completed'
                ? [visitTypeLabel(visit.visitType), visitOutcomeLabel(visit.outcome)].filter(Boolean).join(' · ') || VISIT_STATUS_LABEL[visit.status]
                : VISIT_STATUS_LABEL[visit.status];
              return (
                <button key={visit.id} className="pd-tile row" onClick={() => onSelectVisit(visit)}>
                  <span className="ico">{visit.status === 'Completed' ? '✅' : visit.status === 'Cancelled' ? '🚫' : visit.date < today ? '⏰' : '📍'}</span>
                  <span className="txt">
                    <b>{client.farmName || client.name}</b>
                    <small>{formatDateLong(visit.date)} · {visit.timeSlot}</small>
                    <small>{detail}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
};

export default Planner;
