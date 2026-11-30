import React, { useState, useCallback, useEffect } from 'react';
import { View, Visit, User, Client, Campaign, SalesPlan, ClientPriority, LeadStatus } from './types';
import * as api from './services/api';
import * as sync from './services/sync';
import Dashboard from './components/Dashboard';
import BottomNav from './components/BottomNav';
import Planner from './components/Planner';
import VisitDetail from './components/VisitDetail';
import ClientList from './components/ClientList';
import ClientDetail from './components/ClientDetail';
import Login from './components/Login';
import Spinner from './components/Spinner';
import AdminImport from './components/AdminImport';
import AdminCommercial from './components/AdminCommercial';
import AdminUsers from './components/AdminUsers';
import AdminHome from './components/AdminHome';
import AdminVisitTracking from './components/AdminVisitTracking';
import SellerHome from './components/SellerHome';
import VisitWizard, { readVisitDraft } from './components/VisitWizard';
import { getAuthorizedView } from './viewAuthorization';
import { readOfflineSessionUser } from './utils/offlineSession';

interface WizardContext {
  visit?: Visit | null;
  clientId?: number | null;
  resume?: boolean;
  key: number;
}

const upsertById = <T extends { id: number }>(items: T[], item: T): T[] => (
  items.some((existing) => existing.id === item.id)
    ? items.map((existing) => (existing.id === item.id ? item : existing))
    : [...items, item]
);

const SESSION_USER_KEY = 'agrofield_session_user';
const SESSION_CAMPAIGN_KEY = 'agrofield_selected_campaign';


interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const OnlineStatusPill: React.FC<{ isOnline: boolean; pendingActions: number }> = ({ isOnline, pendingActions }) => {
    if (pendingActions > 0) {
        return <span className="pd-pill wait" role="status">⏳ {pendingActions} por enviar</span>;
    }
    return isOnline
        ? <span className="pd-pill" role="status">📶 Con internet</span>
        : <span className="pd-pill off" role="status">📵 Sin internet</span>;
};


const App: React.FC = () => {
  const [currentView, setCurrentView] = useState<View>(View.DASHBOARD);
  const [selectedVisit, setSelectedVisit] = useState<Visit | null>(null);
  const [visitReturnView, setVisitReturnView] = useState<View>(View.DASHBOARD);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [user, setUser] = useState<User | null>(() => readOfflineSessionUser(localStorage, SESSION_USER_KEY));
  const [isAuthenticated, setIsAuthenticated] = useState(() => Boolean(readOfflineSessionUser(localStorage, SESSION_USER_KEY)));
  const [visits, setVisits] = useState<Visit[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [pendingActionsCount, setPendingActionsCount] = useState(0);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [allSalesPlans, setAllSalesPlans] = useState<SalesPlan[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>(() => localStorage.getItem(SESSION_CAMPAIGN_KEY) || '');
  const [salesPlan, setSalesPlan] = useState<{ target: number, current: number } | undefined>(undefined);
  const [authError, setAuthError] = useState('');
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [clientLeadStatusFilter, setClientLeadStatusFilter] = useState<LeadStatus | null>(null);
  const [clientPriorityFilter, setClientPriorityFilter] = useState<ClientPriority | null>(null);
  const [wizard, setWizard] = useState<WizardContext>({ key: 0 });
  const [wizardReturnView, setWizardReturnView] = useState<View>(View.DASHBOARD);
  const [showMenu, setShowMenu] = useState(false);
  const dataScopeUserId = user?.role === 'Gerente' || user?.role === 'Admin'
    ? undefined
    : (user?.sellerCode || user?.id);
  const isAdminUser = user?.role === 'Gerente' || user?.role === 'Admin';

  useEffect(() => {
    let cancelled = false;

    const restoreAuthentication = async () => {
      const savedUser = readOfflineSessionUser(localStorage, SESSION_USER_KEY);
      const savedCampaignId = localStorage.getItem(SESSION_CAMPAIGN_KEY);

      const restoreSavedUser = () => {
        if (!savedUser || cancelled) return;
        setUser(savedUser);
        setIsAuthenticated(true);
        if (savedCampaignId) setSelectedCampaignId(savedCampaignId);
      };

      try {
        // Desbloquear primero con la activación local. La validación remota se
        // realiza después y no deja al vendedor esperando cuando la señal es mala.
        restoreSavedUser();
        // Sin internet, o sin backend configurado (modo de prueba local), no hay
        // contra qué validar: se trabaja con la sesión guardada.
        if (!navigator.onLine || !api.isBackendConfigured()) {
          return;
        }

        const authenticatedUser = await api.restoreSession();
        if (cancelled) return;

        if (!authenticatedUser) {
          localStorage.removeItem(SESSION_USER_KEY);
          localStorage.removeItem(SESSION_CAMPAIGN_KEY);
          setUser(null);
          setIsAuthenticated(false);
          setSelectedCampaignId('');
          return;
        }

        setUser(authenticatedUser);
        setIsAuthenticated(true);
        localStorage.setItem(SESSION_USER_KEY, JSON.stringify(authenticatedUser));
        if (savedCampaignId) setSelectedCampaignId(savedCampaignId);
      } catch (error) {
        if (api.isAuthenticationSessionError(error)) {
          localStorage.removeItem(SESSION_USER_KEY);
          localStorage.removeItem(SESSION_CAMPAIGN_KEY);
          await api.logout();
          if (!cancelled) {
            setUser(null);
            setIsAuthenticated(false);
            setSelectedCampaignId('');
          }
          return;
        }
        console.warn('No se pudo validar la sesión remota; se usará la sesión offline guardada.', error);
        try {
          restoreSavedUser();
        } catch {
          localStorage.removeItem(SESSION_USER_KEY);
          localStorage.removeItem(SESSION_CAMPAIGN_KEY);
        }
      }
    };

    restoreAuthentication();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    sync.getQueueCount().then(setPendingActionsCount);

    const interval = setInterval(() => {
        sync.getQueueCount().then(setPendingActionsCount);
    }, 5000);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(interval);
    };
  }, []);

  const fetchData = useCallback(async () => {
      setIsLoading(true);
      try {
        const [fetchedVisits, fetchedClients, fetchedPlans, fetchedAllPlans] = await Promise.all([
          api.getVisits(isOnline, dataScopeUserId, selectedCampaignId),
          api.getClients(isOnline, dataScopeUserId),
          dataScopeUserId && selectedCampaignId ? api.getSalesPlans(isOnline, dataScopeUserId, selectedCampaignId) : Promise.resolve([]),
          user?.role === 'Gerente' || user?.role === 'Admin'
            ? api.getSalesPlans(isOnline, undefined, selectedCampaignId)
            : Promise.resolve([])
        ]);
        setVisits(fetchedVisits);
        setClients(fetchedClients);
        setAllSalesPlans(fetchedAllPlans);

        if (fetchedPlans && fetchedPlans.length > 0) {
            setSalesPlan({ target: fetchedPlans[0].targetValue, current: fetchedPlans[0].currentProgress });
        } else {
            setSalesPlan(undefined);
        }
      } catch (error) {
        console.error("Failed to fetch data:", error);
      } finally {
        setIsLoading(false);
      }
    }, [isOnline, dataScopeUserId, selectedCampaignId, user?.role]);

  useEffect(() => {
    if (isAuthenticated) {
      fetchData();
    }
  }, [isAuthenticated, fetchData]);

  useEffect(() => {
    if (!isAuthenticated) return;

    api.getCampaigns(isOnline).then((fetchedCampaigns) => {
      setCampaigns(fetchedCampaigns);

      const savedCampaignId = localStorage.getItem(SESSION_CAMPAIGN_KEY);
      const savedCampaign = savedCampaignId
        ? fetchedCampaigns.find((campaign) => campaign.id === savedCampaignId)
        : undefined;
      const activeCampaign = savedCampaign || fetchedCampaigns.find(c => c.active) || fetchedCampaigns[0];

      if (activeCampaign) {
        setSelectedCampaignId(activeCampaign.id);
        localStorage.setItem(SESSION_CAMPAIGN_KEY, activeCampaign.id);
      }
    }).catch((error) => {
      console.error("Failed to fetch campaigns:", error);
    });
  }, [isAuthenticated, isOnline]);

  useEffect(() => {
      if(isOnline){
          sync.processSyncQueue(dataScopeUserId)
            .then(() => sync.getQueueCount())
            .then((count) => {
              setPendingActionsCount(count);
              return fetchData();
            });
      }
  }, [isOnline, dataScopeUserId, fetchData]);

  const handleLogin = async (username: string, password: string) => {
    setIsLoading(true);
    setAuthError('');

    // --- OFFLINE LOGIN: si no hay internet, intentar usar sesión guardada ---
    if (!navigator.onLine) {
      const savedUserRaw = localStorage.getItem(SESSION_USER_KEY);
      if (savedUserRaw) {
        try {
          const savedUser = JSON.parse(savedUserRaw) as User;
          // Verificar que el usuario ingresado coincide con la sesión guardada
          if (savedUser.username === username) {
            setCurrentView(View.DASHBOARD);
            setSelectedVisit(null);
            setSelectedClient(null);
            setUser(savedUser);
            setIsAuthenticated(true);
            setIsLoading(false);
            return;
          } else {
            setAuthError('Sin conexión: solo puedes ingresar como el último usuario activo (' + savedUser.username + ').');
            setIsLoading(false);
            return;
          }
        } catch {
          // Si la sesión guardada está corrupta, continuar con el flujo normal
        }
      }
      setAuthError('Sin conexión a internet. Inicia sesión al menos una vez con conexión para poder usarla offline.');
      setIsLoading(false);
      return;
    }

    // --- LOGIN NORMAL (con internet) ---
    try {
      const loggedInUser = await api.login(username, password);
      setCurrentView(View.DASHBOARD);
      setSelectedVisit(null);
      setSelectedClient(null);
      setUser(loggedInUser);
      localStorage.setItem(SESSION_USER_KEY, JSON.stringify(loggedInUser));

      const fetchedCampaigns = await api.getCampaigns(isOnline);
      setCampaigns(fetchedCampaigns);

      const activeCampaign = fetchedCampaigns.find(c => c.active) || fetchedCampaigns[0];
      if (activeCampaign) {
        setSelectedCampaignId(activeCampaign.id);
        localStorage.setItem(SESSION_CAMPAIGN_KEY, activeCampaign.id);
      }

      setIsAuthenticated(true);
    } catch (error) {
      console.error("Login failed:", error);
      setAuthError(error instanceof Error ? error.message : 'No se pudo iniciar sesión.');
    } finally {
        setIsLoading(false);
    }
  };


  const handleLogout = async () => {
      const confirmed = window.confirm(
        'Al cerrar sesión se desactivará el acceso sin conexión en este teléfono. Para volver a activarlo necesitarás internet. ¿Deseas continuar?'
      );
      if (!confirmed) return;

      await api.logout();
      localStorage.removeItem(SESSION_USER_KEY);
      localStorage.removeItem(SESSION_CAMPAIGN_KEY);
      setUser(null);
      setIsAuthenticated(false);
      setCurrentView(View.DASHBOARD);
      setSelectedVisit(null);
      setSelectedClient(null);
      setVisits([]);
      setClients([]);
      setCampaigns([]);
      setAllSalesPlans([]);
      setSalesPlan(undefined);
  }

  const handleInstallApp = async () => {
      if (!installPrompt) return;
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
          setInstallPrompt(null);
      }
  };

  const navigateToFilteredClients = (filter: { leadStatus?: LeadStatus; priority?: ClientPriority }) => {
      setClientLeadStatusFilter(filter.leadStatus || null);
      setClientPriorityFilter(filter.priority || null);
      setCurrentView(View.CLIENTS);
  };

  const clearClientFilters = () => {
      setClientLeadStatusFilter(null);
      setClientPriorityFilter(null);
  };

  const startVisitWizard = useCallback((options: { visit?: Visit; clientId?: number; resume?: boolean } = {}) => {
    // Al retomar un borrador de una visita programada, se recupera esa visita
    // para completarla en lugar de crear otra.
    const draftVisitId = options.resume ? readVisitDraft()?.visitId : null;
    const visit = options.visit || (draftVisitId != null ? visits.find((item) => item.id === draftVisitId) : undefined) || null;
    setWizard((current) => ({ visit, clientId: options.clientId ?? null, resume: options.resume, key: current.key + 1 }));
    setWizardReturnView(currentView === View.VISIT_WIZARD ? View.DASHBOARD : currentView);
    setCurrentView(View.VISIT_WIZARD);
  }, [currentView, visits]);

  const navigateToVisit = useCallback((visit: Visit) => {
    // El asesor registra sus visitas programadas con el asistente paso a paso.
    if (!isAdminUser && (visit.status === 'Planned' || visit.status === 'InProgress')) {
      startVisitWizard({ visit });
      return;
    }
    setSelectedVisit(visit);
    setVisitReturnView(currentView);
    setCurrentView(View.VISIT_DETAIL);
  }, [currentView, isAdminUser, startVisitWizard]);

  const navigateToClient = useCallback((client: Client) => {
    setSelectedClient(client);
    setCurrentView(View.CLIENT_DETAIL);
  }, []);

  const handleWizardClientSaved = (client: Client) => {
    setClients((prev) => upsertById(prev, client));
    setSelectedClient((current) => (current?.id === client.id ? client : current));
  };

  const handleWizardVisitSaved = (visit: Visit) => {
    setVisits((prev) => upsertById(prev, visit));
  };

  const handleUpdateVisit = (updatedVisit: Visit) => {
    setVisits(prev => prev.map(v => v.id === updatedVisit.id ? updatedVisit : v));
    setSelectedVisit(updatedVisit);
  };

  const handleUpdateClient = (updatedClient: Client) => {
      setClients(prev => prev.map(c => c.id === updatedClient.id ? updatedClient : c));
      setSelectedClient(updatedClient);
  };

  const handleDeleteClient = (clientId: number) => {
      setClients(prev => prev.filter(c => c.id !== clientId));
      setVisits(prev => prev.filter(v => v.clientId !== clientId));
      setSelectedClient(null);
  }

  const handleCreateVisit = (newVisit: Visit) => {
      setVisits(prev => [...prev, newVisit]);
  };

  const handleCreateClient = (newClient: Client) => {
      setClients(prev => [...prev, newClient]);
  };

  const renderView = () => {
    if (isLoading && !clients.length) return <div className="flex justify-center items-center h-64"><Spinner /></div>;

    const authorizedView = getAuthorizedView(currentView, isAdminUser);
    const campaignName = campaigns.find((campaign) => campaign.id === selectedCampaignId)?.name;
    switch (authorizedView) {
      case View.VISIT_WIZARD:
        return (
          <VisitWizard
            key={wizard.key}
            clients={clients}
            isOnline={isOnline}
            sellerCode={user?.sellerCode || user?.id}
            campaignId={selectedCampaignId || undefined}
            initialVisit={wizard.visit}
            initialClientId={wizard.clientId}
            resumeDraft={wizard.resume}
            onClientSaved={handleWizardClientSaved}
            onVisitSaved={handleWizardVisitSaved}
            onExit={() => {
              setCurrentView(wizardReturnView);
              sync.getQueueCount().then(setPendingActionsCount);
            }}
            onOpenClient={(client) => {
              setSelectedClient(client);
              setCurrentView(View.CLIENT_DETAIL);
            }}
          />
        );
      case View.DASHBOARD:
        if (!isAdminUser) {
          return (
            <SellerHome
              userName={user?.name}
              visits={visits}
              clients={clients}
              isOnline={isOnline}
              pendingActions={pendingActionsCount}
              sellerCode={dataScopeUserId}
              campaignName={campaignName}
              onStartVisit={(options) => startVisitWizard(options)}
              onOpenVisits={() => setCurrentView(View.PLANNER)}
              onOpenClients={() => setCurrentView(View.CLIENTS)}
              onSyncComplete={fetchData}
            />
          );
        }
        return (
            <Dashboard
                visits={visits}
                clients={clients}
                onSelectVisit={navigateToVisit}
                onNavigateToImport={() => setCurrentView(View.ADMIN_IMPORT)}
                onFilterClients={navigateToFilteredClients}
                salesPlan={salesPlan}
                sellerCode={dataScopeUserId}
                onSyncComplete={fetchData}
                isAdmin={isAdminUser}
                isOnline={isOnline}
                pendingActions={pendingActionsCount}
                hasSavedSession={Boolean(localStorage.getItem(SESSION_USER_KEY))}
                campaignId={selectedCampaignId || undefined}
                campaignName={campaigns.find((campaign) => campaign.id === selectedCampaignId)?.name}
            />
        );
      case View.ADMIN_HOME:
        return <AdminHome setView={setCurrentView} />;
      case View.PLANNER:
        return <Planner visits={visits} clients={clients} onSelectVisit={navigateToVisit} onCreateVisit={handleCreateVisit} isOnline={isOnline} campaignId={selectedCampaignId || undefined} vendedorId={user?.sellerCode || user?.id}/>;
      case View.ADMIN_COMMERCIAL:
        return (
          <AdminCommercial
            campaigns={campaigns}
            clients={clients}
            salesPlans={allSalesPlans}
            selectedCampaignId={selectedCampaignId}
            onSelectCampaign={setSelectedCampaignId}
          />
        );
      case View.ADMIN_VISIT_TRACKING:
        return (
          <AdminVisitTracking
            visits={visits}
            clients={clients}
            campaigns={campaigns}
            selectedCampaignId={selectedCampaignId}
            onSelectCampaign={(campaignId) => {
              setSelectedCampaignId(campaignId);
              localStorage.setItem(SESSION_CAMPAIGN_KEY, campaignId);
            }}
            onSelectVisit={navigateToVisit}
          />
        );
      case View.ADMIN_USERS:
        return <AdminUsers />;
      case View.CLIENTS:
        return (
          <ClientList
            clients={clients}
            onCreateClient={handleCreateClient}
            isOnline={isOnline}
            onSelectClient={navigateToClient}
            initialLeadStatusFilter={clientLeadStatusFilter}
            initialPriorityFilter={clientPriorityFilter}
            onClearInitialFilters={clearClientFilters}
            assignedSellerCode={isAdminUser ? undefined : (user?.sellerCode || user?.id)}
            lockSellerCode={!isAdminUser}
          />
        );
      case View.CLIENT_DETAIL:
          return selectedClient ? (
              <ClientDetail
                client={selectedClient}
                onBack={() => setCurrentView(View.CLIENTS)}
                isOnline={isOnline}
                onUpdateClient={handleUpdateClient}
                onDeleteClient={handleDeleteClient}
                visits={visits}
                onStartVisit={isAdminUser ? undefined : (client) => startVisitWizard({ clientId: client.id })}
                onSelectVisit={navigateToVisit}
              />
          ) : (
            <ClientList
              clients={clients}
              onCreateClient={handleCreateClient}
              isOnline={isOnline}
              onSelectClient={navigateToClient}
              initialLeadStatusFilter={clientLeadStatusFilter}
              initialPriorityFilter={clientPriorityFilter}
              onClearInitialFilters={clearClientFilters}
              assignedSellerCode={isAdminUser ? undefined : (user?.sellerCode || user?.id)}
              lockSellerCode={!isAdminUser}
            />
          );
      case View.VISIT_DETAIL:
        return selectedVisit ? (
            <VisitDetail
                visit={selectedVisit}
                onBack={() => setCurrentView(visitReturnView)}
                onUpdateVisit={handleUpdateVisit}
                onUpdateClient={handleUpdateClient}
                onCreateVisit={handleCreateVisit}
                isOnline={isOnline}
            />
        ) : (
            <Dashboard
                visits={visits}
                clients={clients}
                onSelectVisit={navigateToVisit}
                onNavigateToImport={() => setCurrentView(View.ADMIN_IMPORT)}
                onFilterClients={navigateToFilteredClients}
                salesPlan={salesPlan}
                sellerCode={dataScopeUserId}
                onSyncComplete={fetchData}
                isAdmin={isAdminUser}
                isOnline={isOnline}
                pendingActions={pendingActionsCount}
                hasSavedSession={Boolean(localStorage.getItem(SESSION_USER_KEY))}
                campaignId={selectedCampaignId || undefined}
                campaignName={campaigns.find((campaign) => campaign.id === selectedCampaignId)?.name}
            />
        );
      case View.ADMIN_IMPORT:
          return <AdminImport onBack={() => setCurrentView(View.DASHBOARD)} isOnline={isOnline} />;
      default:
        return (
            <Dashboard
                visits={visits}
                clients={clients}
                onSelectVisit={navigateToVisit}
                onNavigateToImport={() => setCurrentView(View.ADMIN_IMPORT)}
                onFilterClients={navigateToFilteredClients}
                salesPlan={salesPlan}
                sellerCode={dataScopeUserId}
                onSyncComplete={fetchData}
                isAdmin={isAdminUser}
                isOnline={isOnline}
                pendingActions={pendingActionsCount}
                hasSavedSession={Boolean(localStorage.getItem(SESSION_USER_KEY))}
                campaignId={selectedCampaignId || undefined}
                campaignName={campaigns.find((campaign) => campaign.id === selectedCampaignId)?.name}
            />
        );
    }
  };

  if (!isAuthenticated) {
      return <Login onLogin={handleLogin} error={authError} isOnline={isOnline} />
  }

  return (
    <div className="min-h-screen overflow-x-hidden font-sans flex flex-col" style={{ background: '#f1f5f2' }}>
      <header className="sticky top-0 z-20 border-b bg-white" style={{ borderColor: 'var(--pd-line)' }}>
        <div className="max-w-4xl mx-auto px-3 sm:px-4 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            className="flex min-w-0 items-center gap-2"
            onClick={() => currentView !== View.VISIT_WIZARD && setCurrentView(View.DASHBOARD)}
            aria-label="Ir al inicio"
          >
            <img src="/agrocentro.png" alt="Agrocentro" className="h-10 w-auto sm:h-12" />
            <span className="hidden text-left text-xs font-bold leading-tight sm:block" style={{ color: 'var(--pd-g)' }}>AgroField<br /><span className="font-medium" style={{ color: 'var(--pd-muted)' }}>Visitas comerciales</span></span>
          </button>
          <div className="flex shrink-0 items-center gap-2">
            <OnlineStatusPill isOnline={isOnline} pendingActions={pendingActionsCount} />
            {currentView !== View.VISIT_WIZARD && (
              <button
                type="button"
                onClick={() => setShowMenu((open) => !open)}
                aria-expanded={showMenu}
                aria-label="Menú"
                className="h-11 w-11 rounded-full text-2xl leading-none"
                style={{ background: 'var(--pd-gl)', color: 'var(--pd-gd)' }}
              >☰</button>
            )}
          </div>
        </div>
        {showMenu && currentView !== View.VISIT_WIZARD && (
          <div className="max-w-4xl mx-auto px-3 pb-3 sm:px-4">
            <div className="pd-card space-y-3">
              <p className="text-sm"><b>{user?.name}</b><br /><span style={{ color: 'var(--pd-muted)' }}>{user?.username} · versión {__APP_BUILD__}</span></p>
              <label className="block text-sm font-semibold">Campaña
                <select
                    value={selectedCampaignId}
                    onChange={(e) => {
                        setSelectedCampaignId(e.target.value);
                        localStorage.setItem(SESSION_CAMPAIGN_KEY, e.target.value);
                    }}
                    className="pd-select mt-1"
                >
                    {campaigns.length === 0 && <option value="">Sin campañas</option>}
                    {campaigns.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                </select>
              </label>
              <div className="flex flex-wrap gap-2">
                {installPrompt && (
                  <button onClick={handleInstallApp} className="pd-btn small">📲 Instalar en el teléfono</button>
                )}
                <button onClick={() => { setShowMenu(false); handleLogout(); }} className="pd-btn small danger">Cerrar sesión</button>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className={`data-entry-surface flex-grow ${currentView === View.VISIT_WIZARD ? 'pb-8' : 'pb-24'}`} onClick={() => showMenu && setShowMenu(false)}>
        <div className="max-w-4xl mx-auto p-4 animate-fadeIn">
          {renderView()}
        </div>
      </main>

      {currentView !== View.VISIT_WIZARD && (
        <BottomNav
          currentView={currentView}
          setView={setCurrentView}
          isCommercialAdmin={isAdminUser}
        />
      )}
    </div>
  );
};

export default App;
