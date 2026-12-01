import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AgriculturalProfile, Client, Task, Visit, VisitOutcome, VisitProductiveSurvey, VisitType } from '../types';
import * as api from '../services/api';
import { getQueueCount } from '../services/sync';
import { getBestEffortCurrentPosition } from '../utils/geolocation';
import { distanceMeters, hasClientLocation, VISIT_RADIUS_METERS } from '../utils/clientLocation';
import { addDaysLocal, formatDateLong, todayLocal } from '../utils/localDate';
import { compressImageFile } from '../utils/image';
import { LEAD_STATUS_LABEL, VISIT_OUTCOMES, VISIT_TYPES, visitOutcomeLabel, visitTypeLabel } from '../utils/labels';
import {
  cropNamesFromProfile,
  ensureAgriculturalProfileHasCrop,
  getAgriculturalProfile,
  validateAgriculturalProfile,
} from '../utils/clientAgriculture';
import AgriculturalProfileForm from './AgriculturalProfileForm';
import { clientMatches, sortClientsByName } from '../utils/clientSearch';

export const VISIT_DRAFT_KEY = 'agrofield_visit_draft';

const COMMON_CROPS = ['Soya', 'Maíz', 'Trigo', 'Girasol', 'Sorgo', 'Arroz', 'Chía', 'Caña', 'Frejol', 'Pasturas'];

type ArrivalState =
  | { kind: 'pending' }
  | { kind: 'locating' }
  | { kind: 'done'; coords: { lat: number; lon: number }; accuracy?: number; distance?: number; outOfRange: boolean; firstLocation: boolean; time: number }
  | { kind: 'skipped'; reason: string; time: number };

type ProductiveChoice = '' | 'unchanged' | 'update' | 'skip';

interface ProspectForm {
  name: string;
  farmName: string;
  phone: string;
  crops: string[];
}

interface WizardDraft {
  step: number;
  mode: 'existing' | 'prospect';
  clientId: number | null;
  prospect: ProspectForm;
  visitId: number | null;
  arrival: ArrivalState;
  visitType: VisitType | '';
  outcome: VisitOutcome | '';
  notes: string;
  productiveChoice: ProductiveChoice;
  profile: AgriculturalProfile | null;
  photos: string[];
  task: string;
  nextVisit: string; // '' = sin próxima visita
  startedAt: number;
}

interface VisitWizardProps {
  clients: Client[];
  isOnline: boolean;
  sellerCode?: string;
  campaignId?: string;
  initialVisit?: Visit | null;
  initialClientId?: number | null;
  resumeDraft?: boolean;
  onClientSaved: (client: Client) => void;
  onVisitSaved: (visit: Visit) => void;
  onExit: () => void;
  onOpenClient?: (client: Client) => void;
}

const emptyProspect: ProspectForm = { name: '', farmName: '', phone: '', crops: [] };

const nowTime = (time: number) => new Date(time).toTimeString().slice(0, 5);

export const readVisitDraft = (): WizardDraft | null => {
  try {
    const raw = localStorage.getItem(VISIT_DRAFT_KEY);
    return raw ? (JSON.parse(raw) as WizardDraft) : null;
  } catch {
    return null;
  }
};

export const clearVisitDraft = () => {
  try { localStorage.removeItem(VISIT_DRAFT_KEY); } catch { /* sin almacenamiento */ }
};

const STEP_TITLES = [
  '¿A quién visita?',
  'Llegada al predio',
  '¿Para qué fue la visita?',
  '¿Cómo le fue?',
  'Datos productivos',
  'Fotos',
  'Próximo paso',
  'Revise y guarde',
];

const VisitWizard: React.FC<VisitWizardProps> = ({
  clients,
  isOnline,
  sellerCode,
  campaignId,
  initialVisit,
  initialClientId,
  resumeDraft = false,
  onClientSaved,
  onVisitSaved,
  onExit,
  onOpenClient,
}) => {
  const draft = useMemo(() => (resumeDraft ? readVisitDraft() : null), [resumeDraft]);
  const preselectedClientId = initialVisit?.clientId ?? initialClientId ?? null;

  const [step, setStep] = useState<number>(draft?.step ?? (preselectedClientId ? 1 : 0));
  const [mode, setMode] = useState<'existing' | 'prospect'>(draft?.mode ?? 'existing');
  const [clientId, setClientId] = useState<number | null>(draft?.clientId ?? preselectedClientId);
  const [prospect, setProspect] = useState<ProspectForm>(draft?.prospect ?? emptyProspect);
  const [visitId] = useState<number | null>(draft?.visitId ?? initialVisit?.id ?? null);
  const [arrival, setArrival] = useState<ArrivalState>(draft?.arrival ?? { kind: 'pending' });
  const [visitType, setVisitType] = useState<VisitType | ''>(draft?.visitType ?? '');
  const [outcome, setOutcome] = useState<VisitOutcome | ''>(draft?.outcome ?? '');
  const [notes, setNotes] = useState(draft?.notes ?? initialVisit?.notes ?? '');
  const [productiveChoice, setProductiveChoice] = useState<ProductiveChoice>(draft?.productiveChoice ?? '');
  const [profile, setProfile] = useState<AgriculturalProfile | null>(draft?.profile ?? null);
  const [photos, setPhotos] = useState<string[]>(draft?.photos ?? initialVisit?.photos ?? []);
  const [task, setTask] = useState(draft?.task ?? '');
  const [nextVisit, setNextVisit] = useState(draft?.nextVisit ?? '');
  const [startedAt] = useState(draft?.startedAt ?? Date.now());
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<{ offline: boolean; clientName: string; client: Client | null } | null>(null);
  const [addingPhoto, setAddingPhoto] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLDivElement>(null);

  const client = clientId != null ? clients.find((c) => c.id === clientId) || null : null;
  const sortedClients = useMemo(() => sortClientsByName(clients), [clients]);
  const isProspect = mode === 'prospect';
  const displayName = isProspect ? (prospect.farmName || prospect.name) : (client?.farmName || client?.name || '');
  const previousProfile = client ? getAgriculturalProfile(client.agriculturalProfile, client.crops) : null;
  const hasPreviousProductive = Boolean(previousProfile && previousProfile.crops.some((crop) => crop.cropType.trim()));

  // Guarda el avance para no perderlo si el teléfono cierra la app.
  useEffect(() => {
    if (saved) return;
    const data: WizardDraft = {
      step, mode, clientId, prospect, visitId, arrival, visitType, outcome, notes,
      productiveChoice, profile, photos, task, nextVisit, startedAt,
    };
    try {
      localStorage.setItem(VISIT_DRAFT_KEY, JSON.stringify(data));
    } catch {
      try { localStorage.setItem(VISIT_DRAFT_KEY, JSON.stringify({ ...data, photos: [] })); } catch { /* lleno */ }
    }
  }, [step, mode, clientId, prospect, visitId, arrival, visitType, outcome, notes, productiveChoice, profile, photos, task, nextVisit, startedAt, saved]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
    setError('');
  }, [step]);

  const captureArrival = async () => {
    setArrival({ kind: 'locating' });
    try {
      const position = await getBestEffortCurrentPosition({ timeoutMs: 25000, allowCached: false });
      const target = !isProspect && client && hasClientLocation(client) ? client.coords! : null;
      const distance = target ? distanceMeters(position.coords, target) : undefined;
      setArrival({
        kind: 'done',
        coords: position.coords,
        accuracy: position.accuracy,
        distance,
        outOfRange: distance !== undefined && distance > VISIT_RADIUS_METERS,
        firstLocation: !target,
        time: Date.now(),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo obtener la ubicación.';
      setArrival({ kind: 'skipped', reason: `GPS no disponible: ${message}`, time: Date.now() });
    }
  };

  // Intenta marcar la llegada apenas se abre el paso.
  useEffect(() => {
    if (step === 1 && arrival.kind === 'pending') captureArrival();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  const chooseProductive = (choice: ProductiveChoice) => {
    setProductiveChoice(choice);
    if (choice === 'update' && !profile) {
      setProfile(ensureAgriculturalProfileHasCrop(
        previousProfile || getAgriculturalProfile(undefined, isProspect ? prospect.crops : [])
      ));
    }
  };

  const handlePhotos = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    if (!files.length) return;
    setAddingPhoto(true);
    try {
      const compressed = await Promise.all(files.map(compressImageFile));
      setPhotos((current) => [...current, ...compressed]);
    } catch {
      setError('No se pudo agregar la foto.');
    } finally {
      setAddingPhoto(false);
    }
  };

  const validateStep = (index: number): string => {
    switch (index) {
      case 0:
        if (isProspect) {
          if (!prospect.name.trim()) return 'Escriba el nombre del productor.';
          return '';
        }
        return client ? '' : 'Toque un cliente de la lista.';
      case 1:
        if (arrival.kind === 'pending' || arrival.kind === 'locating') return 'Espere a que se marque la llegada o toque "Seguir sin GPS".';
        return '';
      case 2:
        return visitType ? '' : 'Elija el motivo de la visita.';
      case 3:
        if (!outcome) return 'Elija cómo le fue.';
        if (!notes.trim()) return 'Escriba brevemente qué se habló.';
        return '';
      case 4:
        if (!productiveChoice) return 'Elija una opción.';
        if (productiveChoice === 'update' && profile) {
          const errors = validateAgriculturalProfile(profile);
          if (errors.length) return errors.join(' ');
        }
        return '';
      default:
        return '';
    }
  };

  const goNext = () => {
    const problem = validateStep(step);
    if (problem) {
      setError(problem);
      return;
    }
    setStep((value) => Math.min(value + 1, STEP_TITLES.length - 1));
  };

  const goBack = () => {
    if (step === 0 || (step === 1 && preselectedClientId && !isProspect)) {
      handleExit();
      return;
    }
    setStep((value) => Math.max(value - 1, 0));
  };

  const handleExit = () => {
    const hasData = Boolean(visitType || notes.trim() || photos.length || (isProspect && prospect.name));
    if (hasData && !window.confirm('¿Salir del registro? Se guardará como borrador y podrá continuarlo desde Inicio.')) return;
    onExit();
  };

  const handleSave = async () => {
    for (let index = 0; index < 5; index += 1) {
      const problem = validateStep(index);
      if (problem) {
        setStep(index);
        setError(problem);
        return;
      }
    }
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const finishedAt = Date.now();
      const today = todayLocal();
      const arrivalCoords = arrival.kind === 'done' ? arrival.coords : null;

      // 1. Cliente (nuevo prospecto o actualización del existente).
      let savedClient: Client;
      const productiveProfile: AgriculturalProfile | null =
        productiveChoice === 'update' && profile ? profile
          : productiveChoice === 'unchanged' && previousProfile ? previousProfile
            : null;

      if (isProspect) {
        const newClient: Omit<Client, 'id'> = {
          name: prospect.name.trim(),
          farmName: prospect.farmName.trim() || prospect.name.trim(),
          address: 'Sin dirección registrada',
          coords: arrivalCoords,
          contactPerson: prospect.name.trim(),
          phone: prospect.phone.trim(),
          accountStatus: 'OK',
          leadStatus: outcome === 'Pedido' ? 'Active' : 'Prospect',
          priority: outcome === 'Pedido' || outcome === 'Cotizacion' ? 'High' : 'Medium',
          crops: productiveProfile ? cropNamesFromProfile(productiveProfile) : prospect.crops,
          agriculturalProfile: productiveProfile || undefined,
          lastVisit: today,
          erpCode: '',
          vendedorId: sellerCode,
        };
        savedClient = await api.createClient(newClient, isOnline);
      } else {
        const base = client!;
        const updated: Client = {
          ...base,
          lastVisit: today,
          coords: hasClientLocation(base) ? base.coords : (arrivalCoords || base.coords || null),
          leadStatus: outcome === 'Pedido' && base.leadStatus === 'Prospect' ? 'Active' : base.leadStatus,
          ...(productiveProfile ? { agriculturalProfile: productiveProfile, crops: cropNamesFromProfile(productiveProfile) } : {}),
        };
        savedClient = await api.updateClient(updated, isOnline);
      }
      onClientSaved(savedClient);

      // 2. Visita realizada.
      const survey: VisitProductiveSurvey | undefined = productiveProfile ? {
        ...productiveProfile,
        unchangedFromPrevious: productiveChoice === 'unchanged',
        recordedAt: new Date(finishedAt).toISOString(),
      } : undefined;

      const startTime = arrival.kind === 'done' || arrival.kind === 'skipped' ? arrival.time : startedAt;
      const endLabel = nowTime(finishedAt);
      const startLabel = nowTime(startTime);
      const visitData: Omit<Visit, 'id'> = {
        clientId: savedClient.id,
        date: today, // una visita programada que se realiza hoy queda con la fecha real
        timeSlot: `${startLabel} - ${endLabel > startLabel ? endLabel : startLabel}`,
        status: 'Completed',
        checkIn: arrival.kind === 'done' ? {
          time: arrival.time,
          coords: arrival.coords,
          accuracy: arrival.accuracy,
          distanceMeters: arrival.distance !== undefined ? Math.round(arrival.distance) : undefined,
          outOfRange: arrival.outOfRange,
        } : undefined,
        checkOut: { time: finishedAt },
        notes: notes.trim(),
        photos,
        tasks: initialVisit?.tasks || [],
        commitments: task.trim(),
        productiveSurvey: survey,
        visitType: visitType || undefined,
        outcome: outcome || undefined,
        campaignId: initialVisit?.campaignId || campaignId,
        vendedorId: initialVisit?.vendedorId || sellerCode,
      };

      let savedVisit: Visit;
      if (visitId != null && initialVisit) {
        savedVisit = await api.updateVisit({ ...initialVisit, ...visitData, id: visitId }, isOnline);
      } else {
        savedVisit = await api.createVisit(visitData, isOnline);
      }

      // 3. Tarea de seguimiento (en la tabla de tareas y dentro de la visita).
      if (task.trim()) {
        const followUp = await api.upsertTask({
          clientId: savedClient.id,
          visitId: savedVisit.id,
          description: task.trim(),
          dueDate: nextVisit || addDaysLocal(7),
          completed: false,
        } as Omit<Task, 'id'>, isOnline);
        savedVisit = await api.updateVisit({ ...savedVisit, tasks: [...(savedVisit.tasks || []), followUp] }, isOnline);
      }
      onVisitSaved(savedVisit);

      // 4. Historial del cliente.
      await api.createInteraction({
        clientId: savedClient.id,
        date: new Date(finishedAt).toISOString(),
        type: 'Meeting',
        summary: `${visitTypeLabel(visitType || undefined)} · ${visitOutcomeLabel(outcome || undefined)}`,
        details: notes.trim(),
      }, isOnline);

      // 5. Próxima visita programada.
      if (nextVisit) {
        const planned = await api.createVisit({
          clientId: savedClient.id,
          date: nextVisit,
          timeSlot: '09:00 - 11:00',
          status: 'Planned',
          notes: task.trim() ? `Seguimiento: ${task.trim()}` : '',
          photos: [],
          tasks: [],
          commitments: '',
          campaignId,
          vendedorId: sellerCode,
        }, isOnline);
        onVisitSaved(planned);
      }

      clearVisitDraft();
      // Con señal débil el envío puede fallar y quedar en cola: se informa lo real.
      const pending = await getQueueCount().catch(() => 1);
      setSaved({ offline: pending > 0, clientName: savedClient.farmName || savedClient.name, client: savedClient });
    } catch (err) {
      console.error('No se pudo guardar la visita:', err);
      setError('No se pudo guardar. Sus datos siguen en el borrador; vuelva a tocar Guardar.');
    } finally {
      setSaving(false);
    }
  };

  // ---------------------------------------------------------------- vistas

  if (saved) {
    return (
      <div className="pd-done">
        <div className="big">✅</div>
        <h1 className="pd-h1">Visita guardada</h1>
        <p className="pd-help">{saved.clientName}</p>
        <div className={`pd-notice ${saved.offline ? 'warn' : 'ok'} mx-auto max-w-md`}>
          {saved.offline
            ? 'La visita quedó guardada en el teléfono y se enviará sola cuando haya señal.'
            : 'La visita ya se envió a la oficina.'}
        </div>
        <div className="mx-auto mt-6 grid max-w-md gap-3">
          <button className="pd-btn primary wide" onClick={onExit}>🏠 Volver al inicio</button>
          {saved.client && onOpenClient && (
            <button className="pd-btn wide" onClick={() => onOpenClient(saved.client!)}>Ver ficha del cliente</button>
          )}
        </div>
      </div>
    );
  }

  const filteredClients = sortedClients
    .filter((item) => clientMatches(item, search))
    .slice(0, 40);

  const renderStep = () => {
    switch (step) {
      case 0:
        return (
          <>
            <div className="pd-chips">
              <button type="button" className={`pd-chip ${!isProspect ? 'sel' : ''}`} onClick={() => setMode('existing')}>👤 Mis clientes</button>
              <button type="button" className={`pd-chip ${isProspect ? 'sel' : ''}`} onClick={() => { setMode('prospect'); setClientId(null); }}>✨ Cliente nuevo / prospecto</button>
            </div>
            {!isProspect ? (
              <>
                <input
                  className="pd-input mb-3"
                  placeholder="🔎 Buscar por nombre, finca o código"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                {!search.trim() && clients.length > filteredClients.length && (
                  <p className="mb-2 text-sm" style={{ color: 'var(--pd-muted)' }}>
                    Hay {clients.length.toLocaleString('es-BO')} clientes. Escriba parte del nombre o el código para encontrarlo.
                  </p>
                )}
                {clients.length === 0 && (
                  <div className="pd-notice warn">Todavía no tiene clientes en el teléfono. Toque "Cliente nuevo / prospecto" o actualice los datos con internet.</div>
                )}
                <div className="pd-tiles list">
                  {filteredClients.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`pd-tile row ${clientId === item.id ? 'sel' : ''}`}
                      onClick={() => { setClientId(item.id); setArrival({ kind: 'pending' }); setStep(1); }}
                    >
                      <span className="ico">{item.leadStatus === 'Prospect' ? '🌱' : '🚜'}</span>
                      <span className="txt">
                        <b>{item.farmName || item.name}</b>
                        <small>{item.name}{item.leadStatus === 'Prospect' ? ' · Prospecto' : ''}</small>
                      </span>
                    </button>
                  ))}
                  {clients.length > 0 && filteredClients.length === 0 && (
                    <button type="button" className="pd-tile write" onClick={() => { setMode('prospect'); setProspect({ ...prospect, name: search }); }}>
                      <span className="ico">✏️</span>
                      <span>No está en la lista</span>
                      <small>Registrar "{search}" como cliente nuevo</small>
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="pd-card">
                <label className="pd-label" htmlFor="pr-name">Nombre del productor *</label>
                <input id="pr-name" className="pd-input" value={prospect.name} onChange={(e) => setProspect({ ...prospect, name: e.target.value })} placeholder="Ej: Juan Pérez" autoComplete="off" />
                <label className="pd-label" htmlFor="pr-farm">Finca o empresa</label>
                <input id="pr-farm" className="pd-input" value={prospect.farmName} onChange={(e) => setProspect({ ...prospect, farmName: e.target.value })} placeholder="Ej: Estancia San José" autoComplete="off" />
                <label className="pd-label" htmlFor="pr-phone">Teléfono</label>
                <input id="pr-phone" className="pd-input" type="tel" inputMode="tel" value={prospect.phone} onChange={(e) => setProspect({ ...prospect, phone: e.target.value })} placeholder="Ej: 70000000" />
                <span className="pd-label">¿Qué siembra?</span>
                <div className="pd-chips">
                  {COMMON_CROPS.map((crop) => {
                    const selected = prospect.crops.includes(crop);
                    return (
                      <button
                        key={crop}
                        type="button"
                        className={`pd-chip ${selected ? 'sel' : ''}`}
                        onClick={() => setProspect({
                          ...prospect,
                          crops: selected ? prospect.crops.filter((c) => c !== crop) : [...prospect.crops, crop],
                        })}
                      >{crop}</button>
                    );
                  })}
                </div>
                <p className="text-sm" style={{ color: 'var(--pd-muted)' }}>La ubicación del predio se guarda sola en el siguiente paso.</p>
              </div>
            )}
          </>
        );
      case 1:
        return (
          <div className="space-y-4">
            <div className="pd-card">
              <p className="text-lg font-bold">{displayName}</p>
              {client && <p style={{ color: 'var(--pd-muted)' }}>{LEAD_STATUS_LABEL[client.leadStatus]}</p>}
            </div>
            {arrival.kind === 'locating' && (
              <div className="pd-notice ok text-center text-lg">📡 Buscando su ubicación…<br /><small>Puede tardar unos segundos al aire libre.</small></div>
            )}
            {arrival.kind === 'done' && (
              <div className={`pd-notice ${arrival.outOfRange ? 'warn' : 'ok'} text-lg`}>
                {arrival.firstLocation
                  ? <>📍 Llegada marcada. <b>Esta ubicación quedará guardada como la del predio.</b></>
                  : arrival.outOfRange
                    ? <>⚠️ Está a <b>{(arrival.distance! / 1000).toFixed(1)} km</b> del punto registrado del cliente. Puede continuar; la oficina verá la diferencia.</>
                    : <>📍 Llegada marcada en el predio ({Math.round(arrival.distance || 0)} m).</>}
                {arrival.accuracy !== undefined && <small className="block mt-1">Precisión del GPS: {Math.round(arrival.accuracy)} m · {nowTime(arrival.time)}</small>}
              </div>
            )}
            {arrival.kind === 'skipped' && (
              <div className="pd-notice warn text-lg">📵 Sin ubicación. {arrival.reason}<small className="block mt-1">La visita se guardará igual, marcada sin GPS.</small></div>
            )}
            <div className="grid gap-3">
              {arrival.kind !== 'locating' && (
                <button type="button" className="pd-btn wide" onClick={captureArrival}>📍 {arrival.kind === 'pending' ? 'Marcar llegada' : 'Volver a intentar'}</button>
              )}
              {arrival.kind !== 'done' && arrival.kind !== 'skipped' && (
                <button type="button" className="pd-btn wide small" onClick={() => setArrival({ kind: 'skipped', reason: 'El asesor continuó sin GPS.', time: Date.now() })}>Seguir sin GPS</button>
              )}
            </div>
          </div>
        );
      case 2:
        return (
          <div className="pd-tiles">
            {VISIT_TYPES
              .filter((type) => type.value !== 'Primera' || isProspect || client?.leadStatus === 'Prospect')
              .map((type) => (
                <button key={type.value} type="button" className={`pd-tile ${visitType === type.value ? 'sel' : ''}`} onClick={() => setVisitType(type.value)}>
                  <span className="ico">{type.icon}</span>
                  <span>{type.label}</span>
                  <small>{type.hint}</small>
                </button>
              ))}
          </div>
        );
      case 3:
        return (
          <>
            <div className="pd-tiles">
              {VISIT_OUTCOMES.map((item) => (
                <button key={item.value} type="button" className={`pd-tile ${outcome === item.value ? 'sel' : ''}`} onClick={() => setOutcome(item.value)}>
                  <span className="ico">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
            <label className="pd-label" htmlFor="visit-notes">¿Qué se habló? *</label>
            <textarea
              id="visit-notes"
              className="pd-textarea"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Ej: Interesado en semilla de soya para la campaña de verano. Pide precio por 200 bolsas."
            />
            <p className="mt-1 text-sm" style={{ color: 'var(--pd-muted)' }}>Puede usar el micrófono del teclado para dictar.</p>
          </>
        );
      case 4:
        return (
          <>
            <div className="pd-tiles">
              {hasPreviousProductive && (
                <button type="button" className={`pd-tile ${productiveChoice === 'unchanged' ? 'sel' : ''}`} onClick={() => chooseProductive('unchanged')}>
                  <span className="ico">🟰</span><span>Sin cambios</span><small>Igual que la última visita</small>
                </button>
              )}
              <button type="button" className={`pd-tile ${productiveChoice === 'update' ? 'sel' : ''}`} onClick={() => chooseProductive('update')}>
                <span className="ico">🌾</span><span>{hasPreviousProductive ? 'Actualizar datos' : 'Cargar datos'}</span><small>Hectáreas, cultivos, competencia</small>
              </button>
              <button type="button" className={`pd-tile ${productiveChoice === 'skip' ? 'sel' : ''}`} onClick={() => chooseProductive('skip')}>
                <span className="ico">⏭️</span><span>Hoy no</span><small>Omitir en esta visita</small>
              </button>
            </div>
            {productiveChoice === 'unchanged' && previousProfile && (
              <div className="pd-card mt-4 text-base">
                <b>Último dato registrado:</b>{' '}
                {previousProfile.totalHectares ? `${previousProfile.totalHectares} ha · ` : ''}
                {previousProfile.crops.map((crop) => crop.cropType).filter(Boolean).join(', ') || 'sin cultivos'}
              </div>
            )}
            {productiveChoice === 'update' && profile && (
              <div className="pd-card mt-4">
                <AgriculturalProfileForm profile={profile} onChange={setProfile} />
              </div>
            )}
          </>
        );
      case 5:
        return (
          <>
            <input ref={photoInput} type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={handlePhotos} />
            <button type="button" className="pd-btn huge" onClick={() => photoInput.current?.click()} disabled={addingPhoto}>
              <span className="ico">📷</span>{addingPhoto ? 'Procesando…' : 'Tomar foto'}
            </button>
            <p className="pd-help mt-2 text-center">Opcional. Cultivo, producto, cartel o reunión.</p>
            {photos.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {photos.map((photo, index) => (
                  <div key={index} className="relative">
                    <img src={photo} alt={`Foto ${index + 1}`} className="h-28 w-full rounded-xl object-cover" />
                    <button
                      type="button"
                      aria-label={`Quitar foto ${index + 1}`}
                      onClick={() => setPhotos(photos.filter((_, i) => i !== index))}
                      className="absolute right-1 top-1 h-9 w-9 rounded-full bg-white/90 text-lg font-bold"
                      style={{ color: 'var(--pd-bad)' }}
                    >×</button>
                  </div>
                ))}
              </div>
            )}
          </>
        );
      case 6: {
        const options = [
          { label: 'En 1 semana', value: addDaysLocal(7) },
          { label: 'En 2 semanas', value: addDaysLocal(14) },
          { label: 'En 1 mes', value: addDaysLocal(30) },
          { label: 'Sin fecha', value: '' },
        ];
        return (
          <>
            <label className="pd-label" htmlFor="visit-task" style={{ marginTop: 0 }}>¿Qué quedó pendiente? (opcional)</label>
            <input
              id="visit-task"
              className="pd-input"
              value={task}
              onChange={(event) => setTask(event.target.value)}
              placeholder="Ej: Enviar cotización de fungicida"
            />
            <span className="pd-label">¿Cuándo vuelve a visitarlo?</span>
            <div className="pd-chips">
              {options.map((option) => (
                <button key={option.label} type="button" className={`pd-chip ${nextVisit === option.value ? 'sel' : ''}`} onClick={() => setNextVisit(option.value)}>{option.label}</button>
              ))}
            </div>
            <label className="pd-label" htmlFor="visit-next">Otra fecha</label>
            <input id="visit-next" type="date" className="pd-input" min={addDaysLocal(1)} value={nextVisit} onChange={(event) => setNextVisit(event.target.value)} />
            {nextVisit && <p className="mt-2 font-semibold" style={{ color: 'var(--pd-g)' }}>Próxima visita: {formatDateLong(nextVisit)}</p>}
          </>
        );
      }
      default: {
        const rows: [string, string, number][] = [
          ['Cliente', `${displayName}${isProspect ? ' (nuevo)' : ''}`, 0],
          ['Llegada', arrival.kind === 'done'
            ? (arrival.outOfRange ? `Fuera del predio (${(arrival.distance! / 1000).toFixed(1)} km)` : arrival.firstLocation ? 'Ubicación guardada' : 'En el predio')
            : 'Sin GPS', 1],
          ['Motivo', visitTypeLabel(visitType || undefined), 2],
          ['Resultado', visitOutcomeLabel(outcome || undefined), 3],
          ['Lo que se habló', notes.trim(), 3],
          ['Datos productivos', productiveChoice === 'unchanged' ? 'Sin cambios' : productiveChoice === 'update' ? 'Actualizados' : 'Omitidos', 4],
          ['Fotos', photos.length ? `${photos.length} foto${photos.length === 1 ? '' : 's'}` : 'Ninguna', 5],
          ['Pendiente', task.trim() || '—', 6],
          ['Próxima visita', nextVisit ? formatDateLong(nextVisit) : 'Sin fecha', 6],
        ];
        return (
          <div className="pd-card divide-y" style={{ padding: 0 }}>
            {rows.map(([label, value, target]) => (
              <button key={label} type="button" onClick={() => setStep(target)} className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left">
                <span className="min-w-0">
                  <small className="block font-semibold" style={{ color: 'var(--pd-muted)' }}>{label}</small>
                  <span className="block whitespace-pre-line break-words text-base">{value}</span>
                </span>
                <span className="shrink-0 text-sm font-bold" style={{ color: 'var(--pd-g)' }}>Cambiar</span>
              </button>
            ))}
          </div>
        );
      }
    }
  };

  const isLast = step === STEP_TITLES.length - 1;

  return (
    <div ref={mainRef} className="pb-28">
      <div className="pd-progress" aria-label={`Paso ${step + 1} de ${STEP_TITLES.length}`}>
        {STEP_TITLES.map((title, index) => <i key={title} className={index <= step ? 'on' : ''} />)}
      </div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <small className="font-semibold" style={{ color: 'var(--pd-muted)' }}>Paso {step + 1} de {STEP_TITLES.length}</small>
        <button type="button" onClick={handleExit} className="text-sm font-bold underline" style={{ color: 'var(--pd-muted)' }}>Salir</button>
      </div>
      <h1 className="pd-h1">{STEP_TITLES[step]}</h1>
      {step > 0 && displayName && <p className="pd-help">{displayName}</p>}

      {error && <div className="pd-notice bad mb-3" role="alert">{error}</div>}

      {renderStep()}

      <div className="pd-foot">
        <button type="button" className="pd-btn" onClick={goBack} disabled={saving}>← Atrás</button>
        {isLast ? (
          <button type="button" className="pd-btn primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Guardando…' : '💾 Guardar visita'}
          </button>
        ) : (
          <button
            type="button"
            className="pd-btn primary"
            onClick={goNext}
            disabled={step === 1 && arrival.kind === 'locating'}
          >Siguiente →</button>
        )}
      </div>
    </div>
  );
};

export default VisitWizard;
