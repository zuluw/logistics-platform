import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { apiClient } from '../../api/client.js';
import { Button, Card, Modal, ProfileModal } from '../../components/index.js';
import { InteractiveMap } from '../../components/Map/InteractiveMap.jsx';
import { DispatcherDashboard } from '../dispatcher/DispatcherDashboard.jsx';
import { CreateUserModal } from './CreateUserModal.jsx';
import {
  Users,
  ShieldCheck,
  Truck,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ShieldAlert,
  UserCog,
  UserPlus,
  ClipboardList,
  X,
  Route as RouteIcon,
  MapPin,
  Clock,
  ArrowRight,
  Navigation,
  Printer,
  RotateCcw,
  List,
  Map as MapIcon,
} from 'lucide-react';
import { printWaybill } from '../../utils/printWaybill.js';

const ROUTE_COLORS = [
  '#2563eb',
  '#7c3aed',
  '#059669',
  '#ea580c',
  '#dc2626',
  '#0891b2',
  '#4f46e5',
  '#d97706',
];

function formatDuration(min) {
  if (!min || min <= 0) return '0 min';
  if (min < 60) return `${min} min`;
  const hours = Math.floor(min / 60);
  const remaining = min % 60;
  return remaining > 0 ? `${hours}h ${remaining}m` : `${hours}h`;
}

function formatAuditDetails(details) {
  if (!details || typeof details !== 'object') return null;
  const entries = Object.entries(details).filter(
    ([, val]) => val !== null && val !== undefined && val !== ''
  );
  if (entries.length === 0) return null;
  return entries
    .map(([key, val]) => `${key}: ${typeof val === 'object' ? JSON.stringify(val) : String(val)}`)
    .join(' | ');
}

export function AdminDashboard() {
  const { user: currentUser, logout } = useAuth();
  const { socket, isConnected } = useSocket();

  const [viewMode, setViewMode] = useState('admin');
  const [activeTab, setActiveTab] = useState('users');
  const [mobileRouteView, setMobileRouteView] = useState('list');

  const [users, setUsers] = useState([]);
  const [meta, setMeta] = useState({ total: 0, page: 1, limit: 10, totalPages: 1 });
  const [stats, setStats] = useState({ totalUsers: 0, dispatchersCount: 0, driversCount: 0 });
  const [isCreateUserModalOpen, setIsCreateUserModalOpen] = useState(false);

  const [routes, setRoutes] = useState([]);
  const [isRoutesLoading, setIsRoutesLoading] = useState(false);
  const [focusedRoute, setFocusedRoute] = useState(null);
  const [resetRouteCandidate, setResetRouteCandidate] = useState(null);
  const [isResettingRoute, setIsResettingRoute] = useState(false);
  const [resetRouteError, setResetRouteError] = useState(null);

  const [auditLogs, setAuditLogs] = useState([]);
  const [auditMeta, setAuditMeta] = useState({ total: 0, page: 1, limit: 15, totalPages: 1 });
  const [auditPage, setAuditPage] = useState(1);
  const [auditEntityFilter, setAuditEntityFilter] = useState('');
  const [auditSearchQuery, setAuditSearchQuery] = useState('');
  const [debouncedAuditSearch, setDebouncedAuditSearch] = useState('');
  const [isAuditLoading, setIsAuditLoading] = useState(false);

  const [page, setPage] = useState(1);
  const [roleFilter, setRoleFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [isStatsLoading, setIsStatsLoading] = useState(false);
  const [updatingUserId, setUpdatingUserId] = useState(null);

  const [deleteCandidate, setDeleteCandidate] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState(null);

  const [feedback, setFeedback] = useState(null);
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedAuditSearch(auditSearchQuery);
      setAuditPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [auditSearchQuery]);

  const fetchStats = useCallback(async () => {
    setIsStatsLoading(true);
    try {
      const [allRes, dispRes, driverRes] = await Promise.all([
        apiClient.get('/users?limit=1'),
        apiClient.get('/users?role=DISPATCHER&limit=1'),
        apiClient.get('/users?role=DRIVER&limit=1'),
      ]);
      setStats({
        totalUsers: allRes?.meta?.total ?? 0,
        dispatchersCount: dispRes?.meta?.total ?? 0,
        driversCount: driverRes?.meta?.total ?? 0,
      });
    } catch {
      setStats((prev) => prev);
    } finally {
      setIsStatsLoading(false);
    }
  }, []);

  const fetchUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', '10');
      if (roleFilter) params.set('role', roleFilter);
      if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());

      const res = await apiClient.get(`/users?${params.toString()}`);
      setUsers(res?.data || []);
      if (res?.meta) {
        setMeta(res.meta);
      }
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to fetch users' });
    } finally {
      setIsLoading(false);
    }
  }, [page, roleFilter, debouncedSearch]);

  const fetchRoutes = useCallback(async () => {
    setIsRoutesLoading(true);
    try {
      const data = await apiClient.get('/routes');
      setRoutes(data || []);
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to fetch routes' });
    } finally {
      setIsRoutesLoading(false);
    }
  }, []);

  const fetchAuditLogs = useCallback(async () => {
    setIsAuditLoading(true);
    try {
      const params = new URLSearchParams();
      params.set('page', String(auditPage));
      params.set('limit', '15');
      if (auditEntityFilter) params.set('entityType', auditEntityFilter);
      if (debouncedAuditSearch.trim()) params.set('search', debouncedAuditSearch.trim());

      const res = await apiClient.get(`/audit?${params.toString()}`);
      setAuditLogs(res?.data || []);
      if (res?.meta) {
        setAuditMeta(res.meta);
      }
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Failed to fetch audit logs' });
    } finally {
      setIsAuditLoading(false);
    }
  }, [auditPage, auditEntityFilter, debouncedAuditSearch]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  useEffect(() => {
    if (activeTab === 'users') {
      fetchUsers();
    }
  }, [fetchUsers, activeTab]);

  useEffect(() => {
    if (activeTab === 'routes') {
      fetchRoutes();
    }
  }, [fetchRoutes, activeTab]);

  useEffect(() => {
    if (activeTab === 'audit') {
      fetchAuditLogs();
    }
  }, [fetchAuditLogs, activeTab]);

  useEffect(() => {
    if (!socket) return;

    const handleRouteCreated = () => {
      fetchRoutes();
      fetchStats();
    };

    const handleRouteUpdated = (updatedRoute) => {
      setRoutes((prevRoutes) =>
        prevRoutes.map((r) => (r.id === updatedRoute.id ? updatedRoute : r))
      );
      setFocusedRoute((prev) =>
        prev?.id === updatedRoute.id ? updatedRoute : prev
      );
    };

    const handleRouteCancelled = ({ routeId }) => {
      setRoutes((prevRoutes) => prevRoutes.filter((r) => r.id !== routeId));
      setFocusedRoute((prev) => (prev?.id === routeId ? null : prev));
      fetchRoutes();
    };

    const handleStatusChanged = ({ routeId, pointId, status, isCompleted, routeStatus }) => {
      setRoutes((prevRoutes) =>
        prevRoutes.map((r) => {
          if (r.id !== routeId) return r;
          const updatedPoints = (r.routePoints || []).map((pt) =>
            pt.id === pointId
              ? { ...pt, order: { ...pt.order, status } }
              : pt
          );
          return {
            ...r,
            status: isCompleted ? routeStatus || 'COMPLETED' : r.status,
            routePoints: updatedPoints,
          };
        })
      );
    };

    socket.on('route:created', handleRouteCreated);
    socket.on('route:updated', handleRouteUpdated);
    socket.on('route:cancelled', handleRouteCancelled);
    socket.on('order:status_changed', handleStatusChanged);

    return () => {
      socket.off('route:created', handleRouteCreated);
      socket.off('route:updated', handleRouteUpdated);
      socket.off('route:cancelled', handleRouteCancelled);
      socket.off('order:status_changed', handleStatusChanged);
    };
  }, [socket, fetchRoutes, fetchStats]);

  const handleUserCreated = async (createdUser) => {
    setFeedback({
      type: 'success',
      message: `Account for ${createdUser.fullName} (${createdUser.role}) created successfully`,
    });
    await Promise.all([fetchUsers(), fetchStats()]);
  };

  const handleRoleChange = async (targetUser, newRole) => {
    if (targetUser.id === currentUser?.id) {
      setFeedback({ type: 'error', message: 'Cannot change your own role' });
      return;
    }

    setUpdatingUserId(targetUser.id);
    try {
      await apiClient.patch(`/users/${targetUser.id}/role`, { role: newRole });
      setFeedback({
        type: 'success',
        message: `Role for ${targetUser.fullName} updated to ${newRole}`,
      });
      fetchUsers();
      fetchStats();
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Failed to update user role',
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteCandidate) return;

    setIsDeleting(true);
    setDeleteError(null);
    try {
      await apiClient.delete(`/users/${deleteCandidate.id}`);
      setFeedback({
        type: 'success',
        message: `User ${deleteCandidate.fullName} deleted successfully`,
      });
      setDeleteCandidate(null);
      fetchUsers();
      fetchStats();
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete user');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleConfirmResetRoute = async () => {
    if (!resetRouteCandidate) return;

    setIsResettingRoute(true);
    setResetRouteError(null);
    try {
      await apiClient.delete(`/routes/${resetRouteCandidate.id}`);
      if (focusedRoute?.id === resetRouteCandidate.id) {
        setFocusedRoute(null);
      }
      setFeedback({
        type: 'success',
        message: 'Route cancelled and reset successfully. Vehicle is now available.',
      });
      setResetRouteCandidate(null);
      await fetchRoutes();
    } catch (err) {
      setResetRouteError(err.message || 'Failed to reset route');
    } finally {
      setIsResettingRoute(false);
    }
  };

  const roleBadgeStyles = useMemo(
    () => ({
      ADMIN: 'bg-zinc-900 text-zinc-100 border-zinc-700',
      DISPATCHER: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      DRIVER: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    }),
    []
  );

  const entityBadgeStyles = useMemo(
    () => ({
      USER: 'bg-indigo-50 text-indigo-700 border-indigo-200',
      ORDER: 'bg-blue-50 text-blue-700 border-blue-200',
      VEHICLE: 'bg-amber-50 text-amber-700 border-amber-200',
      ROUTE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    }),
    []
  );

  const routeStatusBadgeStyles = useMemo(
    () => ({
      ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      COMPLETED: 'bg-zinc-100 text-zinc-700 border-zinc-200',
      DRAFT: 'bg-amber-50 text-amber-700 border-amber-200',
    }),
    []
  );

  const routesWithColors = useMemo(() => {
    return routes.map((route, idx) => ({
      ...route,
      color: ROUTE_COLORS[idx % ROUTE_COLORS.length],
    }));
  }, [routes]);

  const allRouteOrders = useMemo(() => {
    const list = [];
    const seen = new Set();
    routes.forEach((r) => {
      (r.routePoints || []).forEach((pt) => {
        if (pt.order && !seen.has(pt.order.id)) {
          seen.add(pt.order.id);
          list.push(pt.order);
        }
      });
    });
    return list;
  }, [routes]);

  if (viewMode === 'dispatcher') {
    return <DispatcherDashboard onBackToAdmin={() => setViewMode('admin')} />;
  }

  return (
    <div className="h-screen h-dvh w-screen bg-zinc-50 flex flex-col font-sans text-zinc-900 overflow-hidden">
      <header className="h-14 sm:h-16 bg-white border-b border-zinc-200 px-3 sm:px-6 flex items-center justify-between gap-2 shrink-0 z-30 shadow-2xs">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-zinc-900 text-white flex items-center justify-center shadow-xs shrink-0">
            <ShieldAlert className="h-4 w-4 sm:h-5 sm:w-5 text-zinc-100" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-zinc-900 leading-tight truncate">
                Admin Control Center
              </h1>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-900 text-zinc-100 uppercase tracking-wider shrink-0">
                Admin
              </span>
            </div>
            <p className="hidden sm:block text-xs text-zinc-500 truncate">Fleet operations and access governance</p>
          </div>
        </div>

        <div className="hidden md:flex items-center bg-zinc-100 p-1 rounded-xl border border-zinc-200 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'users'
                ? 'bg-white text-zinc-900 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>User Management</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('routes')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'routes'
                ? 'bg-white text-zinc-900 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <RouteIcon className="h-3.5 w-3.5" />
            <span>Global Route Monitor</span>
            {routes.length > 0 && (
              <span className="px-1.5 py-0.2 bg-zinc-200 text-zinc-800 rounded-full text-[10px] font-bold">
                {routes.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
              activeTab === 'audit'
                ? 'bg-white text-zinc-900 shadow-2xs'
                : 'text-zinc-600 hover:text-zinc-900'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            <span>Audit Log</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('dispatcher')}
            className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-800 transition-colors cursor-pointer shadow-2xs shrink-0"
            title="Switch to Dispatcher Console"
          >
            <span className="hidden sm:inline">Dispatcher Console</span>
            <span className="sm:hidden">Console</span>
            <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
          </button>

          <div
            className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-1 rounded-full text-xs font-medium border ${
              isConnected
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-rose-50 text-rose-700 border-rose-200'
            }`}
            title={isConnected ? 'Online' : 'Offline'}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isConnected ? 'bg-emerald-500' : 'bg-rose-500'
              }`}
            />
            <span className="hidden sm:inline">{isConnected ? 'Online' : 'Offline'}</span>
          </div>

          <button
            type="button"
            onClick={() => setIsProfileModalOpen(true)}
            className="flex items-center gap-2 px-1.5 sm:pl-2 sm:pr-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-medium text-zinc-700 transition-colors cursor-pointer shadow-2xs shrink-0"
            title="My Profile"
            aria-label="My Profile"
          >
            <div className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-zinc-900 text-white flex items-center justify-center font-bold text-[10px]">
              {currentUser?.fullName
                ? currentUser.fullName
                    .split(' ')
                    .filter(Boolean)
                    .map((n) => n[0])
                    .join('')
                    .toUpperCase()
                    .slice(0, 2)
                : 'A'}
            </div>
            <span className="hidden sm:inline font-semibold text-zinc-800">
              {currentUser?.fullName}
            </span>
          </button>

          <Button
            variant="ghost"
            size="sm"
            onClick={logout}
            title="Sign Out"
            aria-label="Sign Out"
            className="px-2 shrink-0"
          >
            <LogOut className="h-4 w-4 text-zinc-600" />
          </Button>
        </div>
      </header>

      <div className="md:hidden bg-zinc-100 border-b border-zinc-200 p-2 flex gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold text-center transition-all cursor-pointer ${
            activeTab === 'users'
              ? 'bg-white text-zinc-900 shadow-2xs'
              : 'text-zinc-600'
          }`}
        >
          Users
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('routes')}
          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold text-center transition-all cursor-pointer ${
            activeTab === 'routes'
              ? 'bg-white text-zinc-900 shadow-2xs'
              : 'text-zinc-600'
          }`}
        >
          Routes ({routes.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold text-center transition-all cursor-pointer ${
            activeTab === 'audit'
              ? 'bg-white text-zinc-900 shadow-2xs'
              : 'text-zinc-600'
          }`}
        >
          Audit Log
        </button>
      </div>

      {activeTab === 'users' ? (
        <main className="flex-1 min-h-0 overflow-y-auto max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {feedback && (
            <div
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm transition-all ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                )}
                <span className="font-medium">{feedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="p-1 rounded-md hover:bg-black/5 transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <Card className="p-5 border-zinc-200/80 bg-white shadow-2xs">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                    Total Users
                  </p>
                  <h3 className="text-2xl font-bold text-zinc-900 mt-1">
                    {isStatsLoading ? '...' : stats.totalUsers}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">Platform registered members</p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-zinc-100 text-zinc-800 flex items-center justify-center">
                  <Users className="h-6 w-6" />
                </div>
              </div>
            </Card>

            <Card className="p-5 border-zinc-200/80 bg-white shadow-2xs">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                    Active Dispatchers
                  </p>
                  <h3 className="text-2xl font-bold text-zinc-900 mt-1">
                    {isStatsLoading ? '...' : stats.dispatchersCount}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">Route planners and operators</p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
                  <ShieldCheck className="h-6 w-6" />
                </div>
              </div>
            </Card>

            <Card className="p-5 border-zinc-200/80 bg-white shadow-2xs">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                    Active Drivers
                  </p>
                  <h3 className="text-2xl font-bold text-zinc-900 mt-1">
                    {isStatsLoading ? '...' : stats.driversCount}
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">Assigned field logistics fleet</p>
                </div>
                <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <Truck className="h-6 w-6" />
                </div>
              </div>
            </Card>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-white shadow-2xs overflow-hidden">
            <div className="p-5 border-b border-zinc-200 flex flex-col sm:flex-row gap-4 items-stretch sm:items-center justify-between bg-white">
              <div className="flex flex-1 items-center gap-3 max-w-md">
                <div className="relative w-full">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by name or email..."
                    className="w-full pl-9 pr-8 py-2 rounded-lg border border-zinc-300 text-sm placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <select
                  value={roleFilter}
                  onChange={(e) => {
                    setRoleFilter(e.target.value);
                    setPage(1);
                  }}
                  className="py-2 px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-700 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 cursor-pointer"
                >
                  <option value="">All Roles</option>
                  <option value="DISPATCHER">Dispatcher</option>
                  <option value="DRIVER">Driver</option>
                  <option value="ADMIN">Admin</option>
                </select>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    fetchUsers();
                    fetchStats();
                  }}
                  isLoading={isLoading}
                  title="Refresh Table"
                  className="border-zinc-300"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>

                <Button
                  size="sm"
                  onClick={() => setIsCreateUserModalOpen(true)}
                  className="flex items-center gap-1.5 bg-zinc-900 hover:bg-zinc-800 text-white text-xs py-2 px-3 shadow-2xs"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Add User</span>
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                    <th className="py-3 px-5">Employee</th>
                    <th className="py-3 px-5">Contact</th>
                    <th className="py-3 px-5">Current Role</th>
                    <th className="py-3 px-5">Registered</th>
                    <th className="py-3 px-5">Assign Role</th>
                    <th className="py-3 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-sm">
                  {isLoading && users.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-zinc-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <RefreshCw className="h-5 w-5 animate-spin text-zinc-400" />
                          <span className="text-xs font-medium">Loading employee records...</span>
                        </div>
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-zinc-500">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <UserCog className="h-8 w-8 text-zinc-300" />
                          <span className="text-sm font-semibold text-zinc-700">No users found</span>
                          <p className="text-xs text-zinc-400">Try adjusting your filter or search query</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    users.map((employee) => {
                      const isSelf = employee.id === currentUser?.id;
                      const isUpdating = updatingUserId === employee.id;

                      return (
                        <tr
                          key={employee.id}
                          className="hover:bg-zinc-50/70 transition-colors group"
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-zinc-900 text-white flex items-center justify-center font-bold text-xs shrink-0">
                                {employee.fullName
                                  ? employee.fullName
                                      .split(' ')
                                      .filter(Boolean)
                                      .map((n) => n[0])
                                      .join('')
                                      .toUpperCase()
                                      .slice(0, 2)
                                  : 'U'}
                              </div>
                              <div>
                                <div className="font-semibold text-zinc-900 flex items-center gap-1.5">
                                  <span>{employee.fullName}</span>
                                  {isSelf && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-zinc-100 text-zinc-600 border border-zinc-200">
                                      You
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs text-zinc-500">{employee.email}</p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3.5 px-5 text-zinc-600 text-xs">
                            {employee.phone || <span className="text-zinc-400">N/A</span>}
                          </td>

                          <td className="py-3.5 px-5">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${
                                roleBadgeStyles[employee.role] ||
                                'bg-zinc-100 text-zinc-700 border-zinc-200'
                              }`}
                            >
                              {employee.role}
                            </span>
                          </td>

                          <td className="py-3.5 px-5 text-zinc-500 text-xs whitespace-nowrap">
                            {new Date(employee.createdAt).toLocaleDateString('en-US', {
                              year: 'numeric',
                              month: 'short',
                              day: 'numeric',
                            })}
                          </td>

                          <td className="py-3.5 px-5">
                            <select
                              value={employee.role}
                              disabled={isSelf || isUpdating}
                              onChange={(e) => handleRoleChange(employee, e.target.value)}
                              title={isSelf ? 'Cannot change your own role' : 'Change employee role'}
                              className="py-1 px-2.5 rounded-md border border-zinc-300 bg-white text-xs font-medium text-zinc-700 disabled:opacity-50 disabled:bg-zinc-100 disabled:cursor-not-allowed focus:outline-none focus:ring-1 focus:ring-zinc-900 focus:border-zinc-900 cursor-pointer shadow-2xs"
                            >
                              <option value="DISPATCHER">Dispatcher</option>
                              <option value="DRIVER">Driver</option>
                              <option value="ADMIN">Admin</option>
                            </select>
                          </td>

                          <td className="py-3.5 px-5 text-right">
                            <button
                              type="button"
                              disabled={isSelf}
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteCandidate(employee);
                              }}
                              title={isSelf ? 'Cannot delete your own account' : 'Delete user'}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 disabled:opacity-30 disabled:hover:text-zinc-400 disabled:hover:bg-transparent disabled:cursor-not-allowed transition-colors cursor-pointer"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-4 border-t border-zinc-200 bg-zinc-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
              <div>
                Showing <span className="font-semibold text-zinc-800">{users.length}</span> of{' '}
                <span className="font-semibold text-zinc-800">{meta.total}</span> employees
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1 || isLoading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="gap-1 px-3 py-1 text-xs border-zinc-300"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Previous</span>
                </Button>

                <span className="px-2 font-medium text-zinc-700">
                  Page {meta.page} of {meta.totalPages}
                </span>

                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= meta.totalPages || isLoading}
                  onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
                  className="gap-1 px-3 py-1 text-xs border-zinc-300"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </main>
      ) : activeTab === 'audit' ? (
        <main className="flex-1 min-h-0 overflow-y-auto max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {feedback && (
            <div
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-sm transition-all ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                )}
                <span className="font-medium">{feedback.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="p-1 rounded-md hover:bg-black/5 transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <div className="rounded-xl border border-zinc-200 bg-white shadow-2xs overflow-hidden">
            <div className="p-5 border-b border-zinc-200 flex flex-col sm:flex-row gap-4 items-stretch sm:items-center justify-between bg-white">
              <div className="flex flex-1 items-center gap-3 max-w-md">
                <div className="relative w-full">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
                  <input
                    type="text"
                    value={auditSearchQuery}
                    onChange={(e) => setAuditSearchQuery(e.target.value)}
                    placeholder="Search by actor, action or entity ID..."
                    className="w-full pl-9 pr-8 py-2 rounded-lg border border-zinc-300 text-sm placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 transition-colors"
                  />
                  {auditSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setAuditSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-600 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <select
                  value={auditEntityFilter}
                  onChange={(e) => {
                    setAuditEntityFilter(e.target.value);
                    setAuditPage(1);
                  }}
                  className="py-2 px-3 rounded-lg border border-zinc-300 bg-white text-xs font-medium text-zinc-700 focus:outline-none focus:ring-2 focus:ring-zinc-900/10 focus:border-zinc-900 cursor-pointer"
                >
                  <option value="">All Entities</option>
                  <option value="USER">Users</option>
                  <option value="ORDER">Orders</option>
                  <option value="VEHICLE">Vehicles</option>
                  <option value="ROUTE">Routes</option>
                </select>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={fetchAuditLogs}
                  isLoading={isAuditLoading}
                  title="Refresh Audit Log"
                  className="border-zinc-300"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 bg-zinc-50/80 text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                    <th className="py-3 px-5">Timestamp</th>
                    <th className="py-3 px-5">Actor</th>
                    <th className="py-3 px-5">Action</th>
                    <th className="py-3 px-5">Entity</th>
                    <th className="py-3 px-5">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 text-sm">
                  {isAuditLoading && auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-zinc-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <RefreshCw className="h-5 w-5 animate-spin text-zinc-400" />
                          <span className="text-xs font-medium">Loading audit events...</span>
                        </div>
                      </td>
                    </tr>
                  ) : auditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-zinc-500">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <ClipboardList className="h-8 w-8 text-zinc-300" />
                          <span className="text-sm font-semibold text-zinc-700">No audit events recorded</span>
                          <p className="text-xs text-zinc-400">System actions will appear here automatically</p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    auditLogs.map((log) => {
                      const actorName = log.user?.fullName || log.actorName || log.actorEmail || 'System';
                      const actorEmail = log.user?.email || log.actorEmail;
                      const actorRole = log.user?.role || log.actorRole;
                      const detailsText = formatAuditDetails(log.details);

                      return (
                        <tr key={log.id} className="hover:bg-zinc-50/70 transition-colors">
                          <td className="py-3.5 px-5 text-xs text-zinc-500 whitespace-nowrap font-mono">
                            {new Date(log.createdAt).toLocaleString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </td>

                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-2">
                              <div>
                                <div className="text-xs font-semibold text-zinc-900">{actorName}</div>
                                {actorEmail && actorEmail !== actorName && (
                                  <div className="text-[11px] text-zinc-500">{actorEmail}</div>
                                )}
                              </div>
                              {actorRole && (
                                <span
                                  className={`inline-flex items-center px-1.5 py-0.2 rounded-full text-[10px] font-semibold border ${
                                    roleBadgeStyles[actorRole] ||
                                    'bg-zinc-100 text-zinc-700 border-zinc-200'
                                  }`}
                                >
                                  {actorRole}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-5">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-zinc-100 text-zinc-800 border border-zinc-200">
                              {log.action}
                            </span>
                          </td>

                          <td className="py-3.5 px-5">
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                  entityBadgeStyles[log.entityType] ||
                                  'bg-zinc-100 text-zinc-700 border-zinc-200'
                                }`}
                              >
                                {log.entityType}
                              </span>
                              {log.entityId && (
                                <span className="text-[11px] font-mono text-zinc-500" title={log.entityId}>
                                  {log.entityId.slice(0, 8)}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="py-3.5 px-5 text-xs text-zinc-600 max-w-md">
                            {detailsText ? (
                              <span className="break-words">{detailsText}</span>
                            ) : (
                              <span className="text-zinc-400">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="p-4 border-t border-zinc-200 bg-zinc-50/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-zinc-500">
              <div>
                Showing <span className="font-semibold text-zinc-800">{auditLogs.length}</span> of{' '}
                <span className="font-semibold text-zinc-800">{auditMeta.total}</span> audit events
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={auditPage <= 1 || isAuditLoading}
                  onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                  className="gap-1 px-3 py-1 text-xs border-zinc-300"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  <span>Previous</span>
                </Button>

                <span className="px-2 font-medium text-zinc-700">
                  Page {auditMeta.page} of {auditMeta.totalPages}
                </span>

                <Button
                  variant="outline"
                  size="sm"
                  disabled={auditPage >= auditMeta.totalPages || isAuditLoading}
                  onClick={() => setAuditPage((p) => Math.min(auditMeta.totalPages, p + 1))}
                  className="gap-1 px-3 py-1 text-xs border-zinc-300"
                >
                  <span>Next</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </main>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="lg:hidden bg-white border-b border-zinc-200 p-2 flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileRouteView('list')}
              className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold text-center transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mobileRouteView === 'list'
                  ? 'bg-zinc-900 text-white shadow-2xs'
                  : 'text-zinc-600 bg-zinc-100'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>Routes List ({routes.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileRouteView('map')}
              className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold text-center transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mobileRouteView === 'map'
                  ? 'bg-zinc-900 text-white shadow-2xs'
                  : 'text-zinc-600 bg-zinc-100'
              }`}
            >
              <MapIcon className="h-3.5 w-3.5" />
              <span>Routes Map</span>
            </button>
          </div>

          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            <aside
              className={`w-full lg:w-80 xl:w-96 flex-1 lg:flex-none min-h-0 flex flex-col border-r border-zinc-200 bg-white overflow-y-auto p-4 shrink-0 shadow-2xs space-y-4 ${
                mobileRouteView === 'map' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
                <div>
                  <h2 className="text-base font-bold text-zinc-900 leading-tight">
                    Active Routes Overview
                  </h2>
                  <p className="text-xs text-zinc-500">Live fleet tracking and telemetry</p>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={fetchRoutes}
                  isLoading={isRoutesLoading}
                  title="Refresh routes list"
                  className="border-zinc-300 h-8 px-2.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              </div>

              {feedback && (
                <div
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                    feedback.type === 'success'
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  <span className="font-medium">{feedback.message}</span>
                  <button
                    type="button"
                    onClick={() => setFeedback(null)}
                    className="p-0.5 rounded hover:bg-black/5 cursor-pointer shrink-0"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}

              {focusedRoute && (
                <div className="flex items-center justify-between px-3 py-2 rounded-lg bg-zinc-100 text-xs text-zinc-700">
                  <span className="font-semibold">Focused on route</span>
                  <button
                    type="button"
                    onClick={() => setFocusedRoute(null)}
                    className="text-indigo-600 hover:text-indigo-800 font-bold cursor-pointer"
                  >
                    Show All Routes
                  </button>
                </div>
              )}

              <div className="space-y-3">
                {isRoutesLoading && routes.length === 0 ? (
                  <div className="py-16 text-center text-zinc-400 flex flex-col items-center gap-2">
                    <RefreshCw className="h-6 w-6 animate-spin text-zinc-400" />
                    <span className="text-xs font-medium">Loading logistics routes...</span>
                  </div>
                ) : routes.length === 0 ? (
                  <div className="py-16 text-center text-zinc-500 flex flex-col items-center gap-2">
                    <RouteIcon className="h-10 w-10 text-zinc-300" />
                    <span className="text-sm font-semibold text-zinc-800">No routes registered</span>
                    <p className="text-xs text-zinc-400 max-w-xs leading-relaxed">
                      Switch to Dispatcher Console to build and dispatch delivery routes.
                    </p>
                  </div>
                ) : (
                  routesWithColors.map((route) => {
                    const isFocused = focusedRoute?.id === route.id;
                    const totalPoints = (route.routePoints || []).length;
                    const deliveredPoints = (route.routePoints || []).filter(
                      (p) => p.order?.status === 'DELIVERED'
                    ).length;
                    const hasCancelledStops = (route.routePoints || []).some(
                      (p) => p.order?.status === 'CANCELLED'
                    );
                    const canResetRoute =
                      route.status === 'ACTIVE' || route.status === 'DRAFT' || hasCancelledStops;
                    const progress = totalPoints > 0 ? Math.round((deliveredPoints / totalPoints) * 100) : 0;

                    return (
                      <div
                        key={route.id}
                        className={`rounded-xl border p-4 transition-all shadow-2xs space-y-3 bg-white ${
                          isFocused
                            ? 'border-zinc-900 ring-2 ring-zinc-900/10 bg-zinc-50/50'
                            : 'border-zinc-200 hover:border-zinc-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-3 h-3 rounded-full shrink-0 shadow-xs"
                              style={{ backgroundColor: route.color }}
                              title="Route Color"
                            />
                            <h3 className="text-sm font-bold text-zinc-900 truncate">
                              {route.vehicle ? `${route.vehicle.brand} (${route.vehicle.licensePlate})` : 'Assigned Fleet'}
                            </h3>
                          </div>

                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border shrink-0 ${
                              routeStatusBadgeStyles[route.status] ||
                              'bg-zinc-100 text-zinc-700 border-zinc-200'
                            }`}
                          >
                            {route.status}
                          </span>
                        </div>

                        <div className="space-y-1.5 text-xs text-zinc-600">
                          <div className="flex items-center gap-1.5">
                            <Truck className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                            <span className="text-zinc-500">Driver:</span>
                            <span className="font-semibold text-zinc-800">
                              {route.driver?.fullName || 'Unassigned'}
                            </span>
                          </div>

                          <div className="flex items-center justify-between text-zinc-500 pt-1">
                            <div className="flex items-center gap-1">
                              <Navigation className="h-3 w-3 text-zinc-400" />
                              <span>{route.totalDistanceKm.toFixed(1)} km</span>
                            </div>

                            <div className="flex items-center gap-1">
                              <Clock className="h-3 w-3 text-zinc-400" />
                              <span>ETA {formatDuration(route.totalDurationMin)}</span>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1.5 pt-1">
                          <div className="flex items-center justify-between text-[11px] font-medium text-zinc-500">
                            <span>Delivery Progress</span>
                            <span className="font-semibold text-zinc-800">
                              {deliveredPoints} / {totalPoints} ({progress}%)
                            </span>
                          </div>
                          <div className="w-full bg-zinc-100 rounded-full h-1.5 overflow-hidden">
                            <div
                              className="bg-emerald-600 h-1.5 rounded-full transition-all duration-300"
                              style={{ width: `${progress}%` }}
                            />
                          </div>
                        </div>

                        <div className="pt-2 flex items-center justify-between gap-2 border-t border-zinc-100">
                          <span className="text-[10px] text-zinc-400 shrink-0">
                            {new Date(route.routeDate).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </span>

                          <div className="flex items-center gap-1.5 flex-wrap justify-end">
                            <button
                              type="button"
                              onClick={() => printWaybill(route)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-700 transition-colors cursor-pointer shadow-2xs"
                              title="Print Waybill (PDF)"
                            >
                              <Printer className="h-3 w-3 text-zinc-500" />
                              <span>Waybill</span>
                            </button>

                            {canResetRoute && (
                              <button
                                type="button"
                                onClick={() => {
                                  setResetRouteError(null);
                                  setResetRouteCandidate(route);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold border border-rose-200 bg-white hover:bg-rose-50 text-rose-700 transition-colors cursor-pointer shadow-2xs"
                                title="Cancel and Reset Route"
                              >
                                <RotateCcw className="h-3 w-3" />
                                <span>Reset</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setFocusedRoute(route);
                                setMobileRouteView('map');
                              }}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                                isFocused
                                  ? 'bg-zinc-900 text-white'
                                  : 'border border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-700'
                              }`}
                            >
                              <MapPin className="h-3 w-3" />
                              <span>{isFocused ? 'Focused' : 'Focus'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </aside>

            <main
              className={`flex-1 min-h-0 h-full relative overflow-hidden bg-zinc-100 ${
                mobileRouteView === 'list' ? 'hidden lg:flex' : 'flex'
              }`}
            >
              <InteractiveMap
                orders={allRouteOrders}
                routes={routesWithColors}
                focusRoute={focusedRoute}
                className="w-full h-full"
              />

              <div className="hidden sm:block absolute bottom-5 right-5 z-20 bg-white/95 backdrop-blur-xs p-3.5 rounded-xl border border-zinc-200 shadow-md text-xs space-y-2 pointer-events-auto">
                <div className="font-bold text-zinc-900 flex items-center justify-between gap-4">
                  <span>Map Legend</span>
                  <span className="text-[10px] font-normal text-zinc-500">Live telemetry</span>
                </div>
                <div className="space-y-1.5 text-zinc-600 text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full bg-zinc-900 border border-white shrink-0" />
                    <span>Central Depot / Warehouse</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full bg-blue-600 border border-white shrink-0" />
                    <span>Delivery Order Stop</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-3 h-3 rounded-full bg-emerald-500 border border-white shrink-0" />
                    <span>Delivered Point</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-4 h-1 bg-blue-600 rounded-sm shrink-0" />
                    <span>Active Routes Geometry</span>
                  </div>
                </div>
              </div>
            </main>
          </div>
        </div>
      )}

      <CreateUserModal
        isOpen={isCreateUserModalOpen}
        onClose={() => setIsCreateUserModalOpen(false)}
        onSuccess={handleUserCreated}
      />

      <Modal
        isOpen={Boolean(deleteCandidate)}
        onClose={() => {
          if (!isDeleting) {
            setDeleteCandidate(null);
            setDeleteError(null);
          }
        }}
        title="Delete User Account"
        maxWidth="max-w-md"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={isDeleting}
              onClick={() => {
                setDeleteCandidate(null);
                setDeleteError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              isLoading={isDeleting}
              onClick={handleConfirmDelete}
            >
              Delete User
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <p className="text-sm text-zinc-600 leading-relaxed">
            Are you sure you want to permanently delete the account for{' '}
            <strong className="text-zinc-900 font-semibold">{deleteCandidate?.fullName}</strong> (
            {deleteCandidate?.email})?
          </p>
          <p className="text-xs text-rose-600 font-medium">
            This action cannot be undone. Active drivers with assigned vehicles or ongoing delivery routes cannot be deleted.
          </p>

          {deleteError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{deleteError}</span>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(resetRouteCandidate)}
        onClose={() => {
          if (!isResettingRoute) {
            setResetRouteCandidate(null);
            setResetRouteError(null);
          }
        }}
        title="Cancel and Reset Route"
        maxWidth="max-w-md"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={isResettingRoute}
              onClick={() => {
                setResetRouteCandidate(null);
                setResetRouteError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              isLoading={isResettingRoute}
              onClick={handleConfirmResetRoute}
            >
              Confirm Reset
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-zinc-600 leading-relaxed">
            Are you sure you want to cancel and reset the route for{' '}
            <strong className="text-zinc-900 font-semibold">
              {resetRouteCandidate?.vehicle
                ? `${resetRouteCandidate.vehicle.brand} (${resetRouteCandidate.vehicle.licensePlate})`
                : 'this vehicle'}
            </strong>
            ?
          </p>
          <p className="text-xs text-zinc-500">
            The assigned vehicle will return to AVAILABLE status, and all undelivered or cancelled orders will return to PENDING.
          </p>

          {resetRouteError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{resetRouteError}</span>
            </div>
          )}
        </div>
      </Modal>

      <ProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
      />
    </div>
  );
}

export default AdminDashboard;
