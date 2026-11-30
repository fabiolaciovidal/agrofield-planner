
import React, { useState, useEffect, useCallback } from 'react';
import { AgriculturalProfile, Visit, Client, Task, VisitProductiveSurvey } from '../types';
import * as api from '../services/api';
import AIAssistant from './AIAssistant';
import OfflineMap from './OfflineMap';
import { getBestEffortCurrentPosition, requireLiveVisitPosition } from '../utils/geolocation';
import { buildRescheduledVisits } from '../utils/visitRescheduling';
import { cropNamesFromProfile, ensureAgriculturalProfileHasCrop, getAgriculturalProfile, validateAgriculturalProfile } from '../utils/clientAgriculture';
import AgriculturalProfileForm from './AgriculturalProfileForm';
import { formatVisitTimeSlot, getVisitTimeRange, isValidVisitTimeRange } from '../utils/visitTime';
import { hasClientLocation } from '../utils/clientLocation';
import { addDaysLocal, toLocalDateInput } from '../utils/localDate';
import { compressImageFile } from '../utils/image';
import { VISIT_STATUS_LABEL, visitOutcomeLabel, visitTypeLabel } from '../utils/labels';

interface VisitDetailProps {
  visit: Visit;
  onBack: () => void;
  onUpdateVisit: (visit: Visit) => void;
  onUpdateClient: (client: Client) => void;
  onCreateVisit: (visit: Visit) => void;
  isOnline: boolean;
}

const CheckIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" /></svg>
);

const LocationIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" /></svg>
);

const DEMO_LOCATION_ENABLED = import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEMO_DATA === 'true';

const getTomorrowDate = () => addDaysLocal(1);

const VisitDetail: React.FC<VisitDetailProps> = ({ visit: initialVisit, onBack, onUpdateVisit, onUpdateClient, onCreateVisit, isOnline }) => {
  const [visit, setVisit] = useState<Visit>(initialVisit);
  const [client, setClient] = useState<Client | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [newTaskDesc, setNewTaskDesc] = useState('');
  const [photos, setPhotos] = useState<string[]>(initialVisit.photos || []);
  const [showDemoFix, setShowDemoFix] = useState(false);
  const [notesDraft, setNotesDraft] = useState(initialVisit.notes || '');
  const [showReschedule, setShowReschedule] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState(getTomorrowDate);
  const [rescheduleStartTime, setRescheduleStartTime] = useState(() => getVisitTimeRange(initialVisit.timeSlot).startTime);
  const [rescheduleEndTime, setRescheduleEndTime] = useState(() => getVisitTimeRange(initialVisit.timeSlot).endTime);
  const [rescheduleReason, setRescheduleReason] = useState('Cliente no disponible');
  const [productiveProfile, setProductiveProfile] = useState<AgriculturalProfile>(() => ensureAgriculturalProfileHasCrop(
    getAgriculturalProfile(initialVisit.productiveSurvey)
  ));
  const [unchangedFromPrevious, setUnchangedFromPrevious] = useState(initialVisit.productiveSurvey?.unchangedFromPrevious || false);
  const [surveySaved, setSurveySaved] = useState(Boolean(initialVisit.productiveSurvey));
  
  useEffect(() => {
    setVisit(initialVisit);
    setPhotos(initialVisit.photos || []);
    setNotesDraft(initialVisit.notes || '');
    setShowReschedule(false);
    setRescheduleDate(getTomorrowDate());
    const timeRange = getVisitTimeRange(initialVisit.timeSlot);
    setRescheduleStartTime(timeRange.startTime);
    setRescheduleEndTime(timeRange.endTime);
    setRescheduleReason('Cliente no disponible');
    setUnchangedFromPrevious(initialVisit.productiveSurvey?.unchangedFromPrevious || false);
    setSurveySaved(Boolean(initialVisit.productiveSurvey));
    const fetchClient = async () => {
        const clients = await api.getClients(false); 
        const foundClient = clients.find(c => c.id === initialVisit.clientId);
        setClient(foundClient || null);
        const surveySource = initialVisit.productiveSurvey || foundClient?.agriculturalProfile;
        setProductiveProfile(ensureAgriculturalProfileHasCrop(
          getAgriculturalProfile(surveySource, foundClient?.crops)
        ));
    }
    fetchClient();
  }, [initialVisit]);

  const hasPreviousProductiveData = Boolean(
    client && (client.agriculturalProfile?.crops.length || client.crops.length)
  );

  const handleProductiveProfileChange = (profile: AgriculturalProfile) => {
    setProductiveProfile(profile);
    setUnchangedFromPrevious(false);
    setSurveySaved(false);
  };

  const handleUnchangedProductiveData = (checked: boolean) => {
    setUnchangedFromPrevious(checked);
    setSurveySaved(false);
    if (checked && client) {
      setProductiveProfile(ensureAgriculturalProfileHasCrop(
        getAgriculturalProfile(client.agriculturalProfile, client.crops)
      ));
    }
  };

  const handleSaveProductiveSurvey = async () => {
    if (!client) return false;
    const errors = validateAgriculturalProfile(productiveProfile);
    if (errors.length > 0) {
      setMessage(errors.join(' '));
      return false;
    }

    setLoading(true);
    try {
      const survey: VisitProductiveSurvey = {
        ...productiveProfile,
        unchangedFromPrevious,
        recordedAt: new Date().toISOString(),
      };
      const updatedVisit = await api.updateVisit({ ...visit, productiveSurvey: survey }, isOnline);
      setVisit(updatedVisit);
      onUpdateVisit(updatedVisit);

      const updatedClient = await api.updateClient({
        ...client,
        crops: cropNamesFromProfile(productiveProfile),
        agriculturalProfile: productiveProfile,
      }, isOnline);
      setClient(updatedClient);
      onUpdateClient(updatedClient);
      setSurveySaved(true);
      setMessage(isOnline
        ? 'Relevamiento productivo guardado y ficha del cliente actualizada.'
        : 'Relevamiento guardado en el dispositivo. Se sincronizará al recuperar conexión.');
      return true;
    } catch (error) {
      console.error('No se pudo guardar el relevamiento productivo:', error);
      setMessage('No se pudo guardar el relevamiento productivo. Vuelve a intentarlo.');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const haversineDistance = (coords1: {lat: number, lon: number}, coords2: {lat: number, lon: number}) => {
    const R = 6371e3; // metres
    const φ1 = coords1.lat * Math.PI/180;
    const φ2 = coords2.lat * Math.PI/180;
    const Δφ = (coords2.lat-coords1.lat) * Math.PI/180;
    const Δλ = (coords2.lon-coords1.lon) * Math.PI/180;
    const a = Math.sin(Δφ/2) * Math.sin(Δφ/2) + Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ/2) * Math.sin(Δλ/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  };
  
  const handleCheckIn = useCallback(() => {
    if (!client) return;
    setLoading(true);
    setMessage('Obteniendo tu ubicación...');
    setShowDemoFix(false);

    getBestEffortCurrentPosition({ timeoutMs: 30000, allowCached: false })
      .then(async (resolvedPosition) => {
        const position = requireLiveVisitPosition(resolvedPosition);
        const userCoords = position.coords;
        // Cliente sin ubicación (prospecto): la primera llegada define el predio.
        if (!hasClientLocation(client)) {
          const locatedClient = await api.updateClient({ ...client, coords: userCoords }, isOnline);
          setClient(locatedClient);
          onUpdateClient(locatedClient);
        }
        const distance = hasClientLocation(client) ? haversineDistance(userCoords, client.coords!) : 0;

        if (distance <= 200) { // 200m tolerance
          const updatedVisitData = {
            ...visit,
            status: 'InProgress' as const,
            checkIn: { time: Date.now(), coords: userCoords, accuracy: position.accuracy }
          };
          const updatedVisit = await api.updateVisit(updatedVisitData, isOnline);
          setVisit(updatedVisit);
          onUpdateVisit(updatedVisit);
          let successMsg = `¡Check-in exitoso! Distancia: ${Math.round(distance)} m. Precisión GPS: ${Math.round(position.accuracy)} m.`;
          if (!isOnline) successMsg += " (Guardado localmente, se sincronizará más tarde)";
          setMessage(successMsg);
        } else {
          setMessage(`Check-in fallido. Estás a ${Math.round(distance)}m del cliente. (Debes estar a menos de 200m)`);
          setShowDemoFix(DEMO_LOCATION_ENABLED);
        }
        setLoading(false);
      })
      .catch((error: Error) => {
        setMessage(`Error al obtener la ubicación: ${error.message}`);
        setLoading(false);
      });
  }, [client, visit, onUpdateVisit, isOnline]);

  const handleDemoFixLocation = () => {
      setLoading(true);
      getBestEffortCurrentPosition({ maxCachedAgeMs: 30 * 60 * 1000 })
        .then(async (position) => {
            if (client) {
                const updatedClient = { 
                    ...client, 
                    coords: position.coords
                };
                await api.updateClient(updatedClient, isOnline);
                setClient(updatedClient);
                setMessage("✅ Ubicación del cliente actualizada a tu posición actual (Modo Demo). Intenta hacer Check-In de nuevo.");
                setShowDemoFix(false);
            }
            setLoading(false);
        })
        .catch((error: Error) => {
             setMessage(`Error: ${error.message}`);
             setLoading(false);
        });
  };
  
  const handleCheckOut = async () => {
    setLoading(true);
    setMessage('Obteniendo ubicación GPS para finalizar la visita...');
    try {
      const resolvedPosition = await getBestEffortCurrentPosition({ timeoutMs: 30000, allowCached: false });
      const position = requireLiveVisitPosition(resolvedPosition);
      const updatedVisitData = {
        ...visit,
        status: 'Completed' as const,
        checkOut: {
          time: Date.now(),
          coords: position.coords,
          accuracy: position.accuracy
        }
      };
      const updatedVisit = await api.updateVisit(updatedVisitData, isOnline);
      setVisit(updatedVisit);
      onUpdateVisit(updatedVisit);
      let successMsg = `Visita finalizada. Precisión GPS de salida: ${Math.round(position.accuracy)} m.`;
      if (!isOnline) successMsg += " (Guardado localmente, se sincronizará más tarde)";
      setMessage(successMsg);
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'No se pudo obtener la ubicación actual.';
      setMessage(`No se pudo finalizar la visita: ${detail}`);
    } finally {
      setLoading(false);
    }
  };

  const handleAddTask = async () => {
      if (!newTaskDesc.trim() || loading) return;
      setLoading(true);
      try {
          // La tarea va a la tabla de tareas (visible en la ficha del cliente)
          // y también queda dentro de la visita.
          const newTask: Task = await api.upsertTask({
              clientId: visit.clientId,
              visitId: visit.id,
              description: newTaskDesc.trim(),
              dueDate: addDaysLocal(7),
              completed: false
          } as Omit<Task, 'id'>, isOnline);
          const updatedVisit = await api.updateVisit({ ...visit, tasks: [...(visit.tasks || []), newTask] }, isOnline);
          setVisit(updatedVisit);
          onUpdateVisit(updatedVisit);
          setNewTaskDesc('');
      } finally {
          setLoading(false);
      }
  };

  const handleReschedule = async () => {
    if (!rescheduleDate || !rescheduleStartTime || !rescheduleEndTime || !rescheduleReason.trim()) {
      setMessage('Completa la nueva fecha, horario y motivo de reprogramación.');
      return;
    }
    if (!isValidVisitTimeRange(rescheduleStartTime, rescheduleEndTime)) {
      setMessage('La hora de finalización debe ser posterior a la hora de inicio.');
      return;
    }
    if (rescheduleDate < toLocalDateInput(new Date())) {
      setMessage('La nueva fecha no puede estar en el pasado.');
      return;
    }

    const rescheduleTimeSlot = formatVisitTimeSlot(rescheduleStartTime, rescheduleEndTime);
    setLoading(true);
    try {
      const { cancelledVisit, newVisit } = buildRescheduledVisits(visit, {
        date: rescheduleDate,
        timeSlot: rescheduleTimeSlot,
        reason: rescheduleReason,
        currentNotes: notesDraft,
      });
      const createdVisit = await api.createVisit(newVisit, isOnline);
      onCreateVisit(createdVisit);

      // Crear primero evita perder la visita original si falla la creación
      // de la nueva programación. Si el segundo paso falla, ambas siguen
      // visibles y el caso puede corregirse sin perder el compromiso.
      const updatedVisit = await api.updateVisit(cancelledVisit, isOnline);
      onUpdateVisit(updatedVisit);
      setShowReschedule(false);
      setMessage(`Visita reprogramada para ${rescheduleDate}, ${rescheduleTimeSlot.trim()}.${isOnline ? '' : ' Cambios guardados localmente.'}`);
    } catch (error) {
      console.error('No se pudo reprogramar la visita:', error);
      setMessage('No se pudo reprogramar la visita. Vuelve a intentarlo.');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveNotes = async () => {
      if (loading) return;
      setLoading(true);
      try {
          const updatedVisitData = { ...visit, notes: notesDraft };
          const updatedVisit = await api.updateVisit(updatedVisitData, isOnline);
          setVisit(updatedVisit);
          onUpdateVisit(updatedVisit);
          setMessage(!isOnline ? 'Notas guardadas localmente. Se sincronizarán más tarde.' : 'Notas guardadas.');
      } finally {
          setLoading(false);
      }
  };

  const handlePhotoUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
      if (event.target.files) {
          const filePromises = Array.from(event.target.files).map(compressImageFile);
          const base64Photos = await Promise.all(filePromises);
          const newPhotos = [...photos, ...base64Photos];
          setPhotos(newPhotos);

          const updatedVisitData = { ...visit, photos: newPhotos };
          const updatedVisit = await api.updateVisit(updatedVisitData, isOnline);
          onUpdateVisit(updatedVisit);
          setMessage(`${base64Photos.length} foto(s) añadida(s).`);
      }
  };


  const getDuration = () => {
      if (!visit.checkIn || !visit.checkOut) return 'N/A';
      const durationMs = visit.checkOut.time - visit.checkIn.time;
      const minutes = Math.floor(durationMs / 60000);
      return `${minutes} minutos`;
  }

  if (!client) {
    return <div>Cargando datos del cliente...</div>;
  }

  return (
    <div className="space-y-6">
      <button onClick={onBack} className="text-green-600 hover:underline">&larr; Volver al Panel</button>
      <div className="bg-white p-6 rounded-lg shadow-lg">
        <h2 className="text-2xl font-bold text-gray-800">{client.farmName}</h2>
        <p className="text-gray-500">{client.name} - {visit.timeSlot}</p>
        
        {message && <div className={`p-3 my-4 rounded-md text-sm ${message.includes('exitoso') || message.includes('completada') || message.includes('actualizada') ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}`}>{message}</div>}

        {DEMO_LOCATION_ENABLED && showDemoFix && (
            <div className="p-4 mb-4 bg-blue-50 border border-blue-200 rounded-md">
                <p className="text-sm text-blue-800 mb-2 font-semibold">Modo Demo Activado:</p>
                <p className="text-xs text-blue-600 mb-3">Parece que estás probando la app lejos del cliente. ¿Quieres actualizar la ubicación de "{client.farmName}" a tu posición actual para probar el Check-In?</p>
                <button 
                    onClick={handleDemoFixLocation}
                    disabled={loading}
                    className="w-full py-2 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-md shadow-sm"
                >
                    {loading ? 'Actualizando...' : '📍 Mover Cliente a mi Ubicación'}
                </button>
            </div>
        )}

        <p className="mt-1 text-sm font-semibold text-gray-600">
          {VISIT_STATUS_LABEL[visit.status]}
          {visit.visitType ? ` · ${visitTypeLabel(visit.visitType)}` : ''}
          {visit.outcome ? ` · ${visitOutcomeLabel(visit.outcome)}` : ''}
          {visit.checkIn?.outOfRange ? ` · ⚠️ registrada a ${visit.checkIn.distanceMeters ?? '?'} m del punto del cliente` : ''}
          {visit.status === 'Completed' && !visit.checkIn ? ' · sin GPS' : ''}
        </p>

        {visit.checkIn?.coords && hasClientLocation(client) && (
            <div className="my-4 h-64 border rounded-xl overflow-hidden shadow-inner">
                <OfflineMap 
                    center={visit.checkIn.coords} 
                    markerTitle="Tu ubicación al Check-In"
                    markers={[
                        { lat: client.coords!.lat, lon: client.coords!.lon, title: `Lugar de Finca: ${client.farmName}`, color: 'red' }
                    ]}
                />
            </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-4">
            <button 
              onClick={handleCheckIn}
              disabled={loading || visit.status !== 'Planned'}
              className="w-full flex items-center justify-center p-3 font-bold text-white bg-green-600 rounded-md hover:bg-green-700 disabled:bg-gray-400 transition-colors"
            >
              <LocationIcon /> {loading ? 'Verificando...' : 'Check-In'}
            </button>
            <button 
              onClick={handleCheckOut}
              disabled={loading || visit.status !== 'InProgress' || !surveySaved}
              className="w-full flex items-center justify-center p-3 font-bold text-white bg-red-500 rounded-md hover:bg-red-600 disabled:bg-gray-400 transition-colors"
            >
              <CheckIcon /> Check-Out
            </button>
        </div>
        {visit.status === 'InProgress' && !surveySaved && (
          <p className="mb-4 text-center text-sm font-medium text-amber-700">
            Guarda el relevamiento productivo antes de hacer Check-Out.
          </p>
        )}
        {visit.status !== 'Completed' && visit.status !== 'Cancelled' && (
          <div className="mb-4">
            <button
              type="button"
              onClick={() => setShowReschedule((value) => !value)}
              disabled={loading}
              className="w-full rounded-md border border-amber-300 bg-amber-50 px-4 py-3 font-bold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
            >
              {showReschedule ? 'Cancelar reprogramación' : '+ Reprogramar visita'}
            </button>
            {showReschedule && (
              <div className="mt-3 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm text-amber-800">El intento actual quedará cancelado y se creará una nueva visita planificada.</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-sm text-gray-700">Nueva fecha
                    <input type="date" min={toLocalDateInput(new Date())} value={rescheduleDate} onChange={(event) => setRescheduleDate(event.target.value)} className="mt-1 block w-full rounded-md border-gray-300" />
                  </label>
                  <fieldset className="min-w-0">
                    <legend className="text-sm text-gray-700">Nuevo horario</legend>
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      <label className="min-w-0 text-xs text-gray-600">Desde
                        <input type="time" step="900" required value={rescheduleStartTime} onChange={(event) => setRescheduleStartTime(event.target.value)} className="mt-1 block w-full min-w-0 rounded-md border-gray-300" />
                      </label>
                      <label className="min-w-0 text-xs text-gray-600">Hasta
                        <input type="time" step="900" required value={rescheduleEndTime} onChange={(event) => setRescheduleEndTime(event.target.value)} className="mt-1 block w-full min-w-0 rounded-md border-gray-300" />
                      </label>
                    </div>
                  </fieldset>
                </div>
                <label className="block text-sm text-gray-700">Motivo
                  <select value={rescheduleReason} onChange={(event) => setRescheduleReason(event.target.value)} className="mt-1 block w-full rounded-md border-gray-300">
                    <option>Cliente no disponible</option>
                    <option>Cliente solicitó otra fecha</option>
                    <option>Clima o acceso al predio</option>
                    <option>Emergencia del vendedor</option>
                    <option>Otro motivo</option>
                  </select>
                </label>
                <button type="button" onClick={handleReschedule} disabled={loading} className="w-full rounded-md bg-amber-600 px-4 py-2 font-bold text-white disabled:bg-gray-400 sm:w-auto">
                  {loading ? 'Guardando...' : 'Confirmar reprogramación'}
                </button>
              </div>
            )}
          </div>
        )}
         {visit.status === 'Completed' && (
            <div className="text-center text-green-700 font-semibold">
                Visita Completada. Duración: {getDuration()}
            </div>
        )}
      </div>

      <div className="bg-white p-6 rounded-lg shadow-lg space-y-4">
        <h3 className="text-xl font-semibold">Registro de Visita</h3>
        <section className="rounded-xl border border-green-200 bg-green-50/40 p-4">
          <div className="mb-4">
            <h4 className="font-bold text-green-900">Relevamiento productivo</h4>
            <p className="text-sm text-green-800">
              Registra lo observado en esta visita. El sistema conservará el historial y actualizará el resumen del cliente.
            </p>
          </div>

          {(visit.status === 'Completed' || visit.status === 'Cancelled') && !visit.productiveSurvey ? (
            <p className="rounded-lg bg-white p-3 text-sm text-gray-500">Esta visita no tiene un relevamiento productivo registrado.</p>
          ) : (
            <>
              <label className={`mb-4 flex items-start gap-3 rounded-lg border p-3 ${hasPreviousProductiveData ? 'border-green-200 bg-white' : 'border-gray-200 bg-gray-100'}`}>
                <input
                  type="checkbox"
                  checked={unchangedFromPrevious}
                  disabled={!hasPreviousProductiveData || visit.status === 'Completed' || visit.status === 'Cancelled'}
                  onChange={(event) => handleUnchangedProductiveData(event.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-gray-300 text-green-600 focus:ring-green-500"
                />
                <span className="text-sm text-gray-700">
                  <strong className="block">Sin cambios desde la visita anterior</strong>
                  Reutiliza la última información productiva confirmada del cliente.
                </span>
              </label>
              {!hasPreviousProductiveData && visit.status !== 'Completed' && visit.status !== 'Cancelled' && (
                <p className="mb-4 text-xs text-amber-700">Es el primer relevamiento del cliente; completa los datos productivos.</p>
              )}

              <AgriculturalProfileForm
                profile={productiveProfile}
                onChange={handleProductiveProfileChange}
                disabled={unchangedFromPrevious || visit.status === 'Completed' || visit.status === 'Cancelled'}
              />

              {visit.status !== 'Completed' && visit.status !== 'Cancelled' && (
                <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <button
                    type="button"
                    onClick={handleSaveProductiveSurvey}
                    disabled={loading}
                    className="w-full rounded-lg bg-green-700 px-4 py-3 font-bold text-white disabled:bg-gray-400 sm:w-auto"
                  >
                    {loading ? 'Guardando...' : 'Guardar relevamiento productivo'}
                  </button>
                  {surveySaved && <span className="text-sm font-medium text-green-700">✓ Guardado en esta visita</span>}
                </div>
              )}
            </>
          )}
        </section>
        <div>
          <label className="block text-sm font-medium text-gray-700">Notas</label>
          <textarea
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 sm:text-sm"
            rows={4}
            placeholder="Ingresa observaciones, conversaciones, etc."
          />
          <div className="mt-2 flex justify-end">
            <button onClick={handleSaveNotes} className="px-4 py-2 bg-green-600 text-white rounded-md text-sm">
              Guardar Notas
            </button>
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700">Fotos / Evidencia</label>
          <input type="file" multiple accept="image/*" onChange={handlePhotoUpload} className="mt-1 block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-green-50 file:text-green-700 hover:file:bg-green-100"/>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {photos.map((photo, index) => (
                <img key={index} src={photo} alt={`Evidencia ${index + 1}`} className="rounded-md object-cover h-24 w-full" />
            ))}
          </div>
        </div>
         <div>
          <label className="block text-sm font-medium text-gray-700">Tareas de Seguimiento</label>
            <ul className="list-disc pl-5 mt-2 text-sm text-gray-600">
                {visit.tasks.map(task => <li key={task.id}>{task.description}</li>)}
            </ul>
           <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input type="text" value={newTaskDesc} onChange={(e) => setNewTaskDesc(e.target.value)} className="block w-full rounded-md border-gray-300 shadow-sm focus:border-green-500 focus:ring-green-500 sm:text-sm" placeholder="Descripción de nueva tarea"/>
              <button onClick={handleAddTask} className="w-full px-4 py-2 bg-green-600 text-white rounded-md text-sm sm:w-auto">Añadir Tarea</button>
           </div>
        </div>
      </div>
      
      {import.meta.env.VITE_ENABLE_AI_ASSISTANT === 'true' && (
        <AIAssistant isOnline={isOnline} />
      )}

    </div>
  );
};

export default VisitDetail;
