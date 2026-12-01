import React, { useEffect, useMemo, useState } from 'react';
import { Client, ClientPriority, LeadStatus } from '../types';
import Modal from './Modal';
import * as api from '../services/api';
import { getBestEffortCurrentPosition } from '../utils/geolocation';
import { ACCOUNT_STATUS_LABEL, LEAD_STATUS_LABEL } from '../utils/labels';
import { addDaysLocal } from '../utils/localDate';
import { clientMatches, sortClientsByName } from '../utils/clientSearch';

const statusColorMap = {
  OK: 'bg-green-100 text-green-800',
  Overdue: 'bg-yellow-100 text-yellow-800',
  'At Risk': 'bg-red-100 text-red-800',
};

const WarningIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 text-yellow-500 ml-2" viewBox="0 0 20 20" fill="currentColor">
        <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.21 3.03-1.742 3.03H4.42c-1.532 0-2.492-1.696-1.742-3.03l5.58-9.92zM10 13a1 1 0 110-2 1 1 0 010 2zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
    </svg>
)

const LocationPinIcon = () => (
    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mr-2" viewBox="0 0 20 20" fill="currentColor">
        <path fillRule="evenodd" d="M5.05 4.05a7 7 0 119.9 9.9L10 18.9l-4.95-4.95a7 7 0 010-9.9zM10 11a2 2 0 100-4 2 2 0 000 4z" clipRule="evenodd" />
    </svg>
);


interface AddClientModalProps {
    isOpen: boolean;
    onClose: () => void;
    onCreateClient: (client: Client) => void;
    isOnline: boolean;
    assignedSellerCode?: string;
    lockSellerCode?: boolean;
}

const AddClientModal: React.FC<AddClientModalProps> = ({
    isOpen,
    onClose,
    onCreateClient,
    isOnline,
    assignedSellerCode,
    lockSellerCode = false,
}) => {
    const [name, setName] = useState('');
    const [farmName, setFarmName] = useState('');
    const [address, setAddress] = useState('');
    const [phone, setPhone] = useState('');
    const [sellerCode, setSellerCode] = useState(assignedSellerCode || '');
    const [crops, setCrops] = useState('');
    const [priority, setPriority] = useState<Client['priority']>('Medium');
    const [lat, setLat] = useState<number | string>('');
    const [lon, setLon] = useState<number | string>('');
    const [erpCode, setErpCode] = useState('');
    const [locationMessage, setLocationMessage] = useState('');
    const [isGettingLocation, setIsGettingLocation] = useState(false);
    const [saving, setSaving] = useState(false);
    const [formError, setFormError] = useState('');
    const isDirty = Boolean(
        name.trim() ||
        farmName.trim() ||
        address.trim() ||
        phone.trim() ||
        sellerCode.trim() ||
        crops.trim() ||
        erpCode.trim() ||
        lat !== '' ||
        lon !== '' ||
        priority !== 'Medium'
    );

    useEffect(() => {
        if (!isOpen || !isDirty) return;

        const handleBeforeUnload = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = '';
        };

        window.addEventListener('beforeunload', handleBeforeUnload);
        return () => window.removeEventListener('beforeunload', handleBeforeUnload);
    }, [isOpen, isDirty]);

    useEffect(() => {
        if (isOpen && assignedSellerCode) {
            setSellerCode(assignedSellerCode);
        }
    }, [assignedSellerCode, isOpen]);

    const resetForm = () => {
        setName('');
        setFarmName('');
        setAddress('');
        setPhone('');
        setSellerCode(assignedSellerCode || '');
        setCrops('');
        setPriority('Medium');
        setLat('');
        setLon('');
        setErpCode('');
        setLocationMessage('');
        setIsGettingLocation(false);
    };

    const handleClose = (force = false) => {
        if (!force && isDirty && !window.confirm('Hay datos cargados sin guardar. ¿Quieres salir sin guardar?')) {
            return;
        }
        resetForm();
        onClose();
    };
    
    const handleGetCurrentLocation = () => {
        setIsGettingLocation(true);
        setLocationMessage('Obteniendo ubicación...');
        getBestEffortCurrentPosition({ maxCachedAgeMs: 30 * 60 * 1000 })
            .then((position) => {
                setLat(position.coords.lat.toFixed(6));
                setLon(position.coords.lon.toFixed(6));
                setIsGettingLocation(false);
                setLocationMessage(
                    position.source === 'cached'
                        ? 'Ubicación recuperada desde la última posición guardada.'
                        : 'Ubicación obtenida con éxito.'
                );
                setTimeout(() => setLocationMessage(''), 3000);
            })
            .catch((error: Error) => {
                console.error("Error getting location", error);
                setIsGettingLocation(false);
                setLocationMessage(`Error: ${error.message}. Habilite los permisos.`);
            });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (saving) return;
        const hasLat = String(lat).trim() !== '';
        const hasLon = String(lon).trim() !== '';
        if (hasLat !== hasLon) {
            setFormError('Complete latitud y longitud, o deje ambas vacías.');
            return;
        }
        const newClient: Omit<Client, 'id'> = {
            name: name.trim(),
            farmName: farmName.trim() || name.trim(),
            address: address.trim() || 'Sin dirección registrada',
            // La ubicación es opcional: un prospecto se puede cargar desde la oficina
            // y la primera visita guardará la ubicación del predio.
            coords: hasLat && hasLon ? { lat: Number(lat), lon: Number(lon) } : null,
            contactPerson: name,
            phone,
            accountStatus: 'OK',
            leadStatus: 'Prospect',
            priority,
            crops: crops.split(',').map((crop) => crop.trim()).filter(Boolean),
            erpCode: erpCode || '',
            vendedorId: sellerCode.trim() || assignedSellerCode || undefined,
        };
        setSaving(true);
        setFormError('');
        try {
            const createdClient = await api.createClient(newClient, isOnline);
            onCreateClient(createdClient);
            handleClose(true);
        } catch (error) {
            console.error('No se pudo guardar el cliente:', error);
            setFormError('No se pudo guardar el cliente. Vuelva a intentarlo.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal isOpen={isOpen} onClose={() => handleClose()} title="Nuevo cliente o prospecto">
            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label className="block text-sm font-medium text-gray-700">Nombre del Cliente</label>
                    <input type="text" value={name} onChange={(e) => setName(e.target.value)} required className="mt-1 block w-full rounded-md border-gray-300 shadow-sm"/>
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-700">Código ERP (Opcional)</label>
                    <input type="text" value={erpCode} onChange={(e) => setErpCode(e.target.value)} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm" placeholder="Ej: A-100"/>
                </div>
                 <div>
                    <label className="block text-sm font-medium text-gray-700">Nombre de la finca o empresa (opcional)</label>
                    <input type="text" value={farmName} onChange={(e) => setFarmName(e.target.value)} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm"/>
                </div>
                 <div>
                    <label className="block text-sm font-medium text-gray-700">Dirección / Referencia (Opcional)</label>
                    <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm" placeholder="Ej: camino a Warnes, lote 12"/>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Teléfono</label>
                        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm" placeholder="Ej: 70000000"/>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Vendedor</label>
                        <input
                            type="text"
                            value={sellerCode}
                            onChange={(e) => setSellerCode(e.target.value)}
                            readOnly={lockSellerCode}
                            required={lockSellerCode}
                            className={`mt-1 block w-full rounded-md border-gray-300 shadow-sm ${lockSellerCode ? 'bg-gray-100 text-gray-600' : ''}`}
                            placeholder="Ej: V001"
                        />
                    </div>
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Cultivos</label>
                        <input type="text" value={crops} onChange={(e) => setCrops(e.target.value)} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm" placeholder="Soya, Maíz"/>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Prioridad</label>
                        <select value={priority} onChange={(e) => setPriority(e.target.value as Client['priority'])} className="mt-1 block w-full rounded-md border-gray-300 shadow-sm">
                            <option value="High">Alta</option>
                            <option value="Medium">Media</option>
                            <option value="Low">Baja</option>
                        </select>
                    </div>
                </div>

                <div>
                    <label className="block text-sm font-medium text-gray-700">Ubicación del predio (opcional)</label>
                    <p className="text-xs text-gray-500">Si no está en el predio, déjela vacía: se guardará en la primera visita.</p>
                    <button type="button" onClick={handleGetCurrentLocation} disabled={isGettingLocation} className="mt-1 w-full flex items-center justify-center px-4 py-2 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50 disabled:bg-gray-200 disabled:cursor-not-allowed">
                        <LocationPinIcon />
                        {isGettingLocation ? 'Obteniendo...' : 'Obtener Ubicación Actual'}
                    </button>
                    {locationMessage && <p className={`text-xs mt-1 ${locationMessage.startsWith('Error') ? 'text-red-500' : 'text-gray-500'}`}>{locationMessage}</p>}
                </div>

                <div className="grid grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Latitud</label>
                        <input type="number" step="any" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="-34.123456" className="mt-1 block w-full rounded-md border-gray-300 shadow-sm"/>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-700">Longitud</label>
                        <input type="number" step="any" value={lon} onChange={(e) => setLon(e.target.value)} placeholder="-56.123456" className="mt-1 block w-full rounded-md border-gray-300 shadow-sm"/>
                    </div>
                </div>

                {formError && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700" role="alert">{formError}</p>}
                <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
                    <button type="button" onClick={() => handleClose()} className="w-full px-4 py-2 text-sm font-medium text-gray-700 bg-gray-200 rounded-md hover:bg-gray-300 sm:w-auto">Cancelar</button>
                    <button type="submit" disabled={saving} className="w-full px-4 py-2 text-sm font-medium text-white bg-green-600 rounded-md hover:bg-green-700 disabled:bg-gray-400 sm:w-auto">{saving ? 'Guardando…' : 'Guardar cliente'}</button>
                </div>
            </form>
        </Modal>
    );
}

interface ClientListProps {
    clients: Client[];
    onCreateClient: (client: Client) => void;
    isOnline: boolean;
    onSelectClient: (client: Client) => void;
    initialLeadStatusFilter?: LeadStatus | null;
    initialPriorityFilter?: ClientPriority | null;
    onClearInitialFilters?: () => void;
    assignedSellerCode?: string;
    lockSellerCode?: boolean;
}

const leadStatusLabels: Record<LeadStatus, string> = {
  Prospect: 'Prospectos',
  Active: 'Activos',
  Inactive: 'Inactivos',
  Lost: 'Perdidos',
};

const priorityLabels: Record<ClientPriority, string> = {
  High: 'Alta prioridad',
  Medium: 'Prioridad media',
  Low: 'Baja prioridad',
};

const ClientList: React.FC<ClientListProps> = ({
  clients,
  onCreateClient,
  isOnline,
  onSelectClient,
  initialLeadStatusFilter = null,
  initialPriorityFilter = null,
  onClearInitialFilters,
  assignedSellerCode,
  lockSellerCode = false,
}) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [leadStatusFilter, setLeadStatusFilter] = useState<LeadStatus | 'All'>(initialLeadStatusFilter || 'All');
  const [priorityFilter, setPriorityFilter] = useState<ClientPriority | 'All'>(initialPriorityFilter || 'All');

  useEffect(() => {
    setLeadStatusFilter(initialLeadStatusFilter || 'All');
  }, [initialLeadStatusFilter]);

  useEffect(() => {
    setPriorityFilter(initialPriorityFilter || 'All');
  }, [initialPriorityFilter]);

  const needsVisit = (lastVisitDate?: string): boolean => {
      if (!lastVisitDate) return true;
      return lastVisitDate.slice(0, 10) < addDaysLocal(-30);
  }

  const clearFilters = () => {
    setLeadStatusFilter('All');
    setPriorityFilter('All');
    onClearInitialFilters?.();
  };

  const hasActiveFilters = leadStatusFilter !== 'All' || priorityFilter !== 'All';

  // Con el maestro completo (miles de clientes) no se dibujan todos a la vez.
  const MAX_VISIBLE_CLIENTS = 100;
  const sortedClients = useMemo(() => sortClientsByName(clients), [clients]);
  const filteredClients = sortedClients.filter(client => {
    const matchesText = clientMatches(client, searchTerm);
    const matchesLeadStatus = leadStatusFilter === 'All' || client.leadStatus === leadStatusFilter;
    const matchesPriority = priorityFilter === 'All' || client.priority === priorityFilter;
    return matchesText && matchesLeadStatus && matchesPriority;
  });
    
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
            <h1 className="pd-h1">Mis clientes</h1>
            <p className="pd-help" style={{ marginBottom: 0 }}>{clients.length} clientes y prospectos.</p>
        </div>
        <div className="flex w-full sm:w-auto">
            <button onClick={() => setIsModalOpen(true)} className="pd-btn wide sm:w-auto">
                ✨ Nuevo cliente o prospecto
            </button>
        </div>
      </div>

      <div className="relative">
        <span className="absolute inset-y-0 left-0 pl-3 flex items-center text-gray-400">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" />
            </svg>
        </span>
        <input 
            type="text" 
            placeholder="Buscar finca o cliente..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-lg leading-5 bg-white placeholder-gray-500 focus:outline-none focus:ring-1 focus:ring-green-500 focus:border-green-500 sm:text-sm"
        />
      </div>

      <div className="rounded-xl border border-gray-100 bg-white p-3 shadow-sm">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-gray-400">Estado</label>
            <select
              value={leadStatusFilter}
              onChange={(e) => {
                setLeadStatusFilter(e.target.value as LeadStatus | 'All');
                onClearInitialFilters?.();
              }}
              className="w-full rounded-lg border-gray-200 text-sm focus:border-green-500 focus:ring-green-500"
            >
              <option value="All">Todos los estados</option>
              <option value="Prospect">Prospectos</option>
              <option value="Active">Activos</option>
              <option value="Inactive">Inactivos</option>
              <option value="Lost">Perdidos</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-gray-400">Prioridad</label>
            <select
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value as ClientPriority | 'All');
                onClearInitialFilters?.();
              }}
              className="w-full rounded-lg border-gray-200 text-sm focus:border-green-500 focus:ring-green-500"
            >
              <option value="All">Todas las prioridades</option>
              <option value="High">Alta</option>
              <option value="Medium">Media</option>
              <option value="Low">Baja</option>
            </select>
          </div>
        </div>
        {hasActiveFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full bg-green-50 px-3 py-1 font-bold text-green-700">
              {leadStatusFilter !== 'All' ? leadStatusLabels[leadStatusFilter] : 'Todos los estados'}
            </span>
            <span className="rounded-full bg-blue-50 px-3 py-1 font-bold text-blue-700">
              {priorityFilter !== 'All' ? priorityLabels[priorityFilter] : 'Todas las prioridades'}
            </span>
            <button onClick={clearFilters} className="font-bold text-gray-500 underline">
              Limpiar filtros
            </button>
          </div>
        )}
      </div>
      
      <AddClientModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onCreateClient={onCreateClient}
        isOnline={isOnline}
        assignedSellerCode={assignedSellerCode}
        lockSellerCode={lockSellerCode}
      />

      <div className="space-y-4">
        {filteredClients.length > MAX_VISIBLE_CLIENTS && (
          <p className="text-sm text-gray-500">
            Mostrando {MAX_VISIBLE_CLIENTS} de {filteredClients.length.toLocaleString('es-BO')}. Use el buscador o los filtros para encontrar un cliente.
          </p>
        )}
        {filteredClients.length > 0 ? (
          filteredClients.slice(0, MAX_VISIBLE_CLIENTS).map(client => (
            <div 
                key={client.id} 
                onClick={() => onSelectClient(client)}
                className="bg-white p-4 rounded-lg shadow hover:shadow-md transition-shadow cursor-pointer border-l-4 border-transparent hover:border-green-500"
            >
                <div className="flex justify-between items-start">
                <div className="flex items-center">
                    <div>
                    <p className="font-bold text-lg text-gray-800">{client.farmName}</p>
                    <p className="text-sm text-gray-600">{client.name}</p>
                    <p className="text-xs text-gray-400">{client.address || 'Sin dirección registrada'}</p>
                    </div>
                    {needsVisit(client.lastVisit) && <div title="Necesita visita (más de 30 días)"><WarningIcon/></div>}
                </div>
                <div className="flex flex-col items-end">
                    <span className={`px-2 py-1 text-xs font-semibold rounded-full ${statusColorMap[client.accountStatus] || statusColorMap.OK}`}>
                        {ACCOUNT_STATUS_LABEL[client.accountStatus] || client.accountStatus}
                    </span>
                    <span className="text-[11px] text-gray-500 mt-2 font-bold">{LEAD_STATUS_LABEL[client.leadStatus] || client.leadStatus}</span>
                </div>
                </div>
            </div>
          ))
        ) : (
          <div className="text-center py-10 bg-gray-50 rounded-lg border-2 border-dashed border-gray-200">
            <p className="text-gray-400">{searchTerm ? `No se encontraron clientes que coincidan con "${searchTerm}"` : 'No hay clientes con estos filtros.'}</p>
          </div>
        )}
      </div>
    </div>
  );
};


export default ClientList;
