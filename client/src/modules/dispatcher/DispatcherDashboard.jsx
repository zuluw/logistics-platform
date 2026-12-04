import { useState, useMemo } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSocket } from '../../context/SocketContext.jsx';
import { useLogistics } from '../../context/LogisticsContext.jsx';
import { Button, Modal, ProfileModal } from '../../components/index.js';
import { InteractiveMap } from '../../components/Map/InteractiveMap.jsx';
import { OrdersListPanel } from './OrdersListPanel.jsx';
import { VehiclesListPanel } from './VehiclesListPanel.jsx';
import { RouteControlPanel } from './RouteControlPanel.jsx';
import { CreateOrderModal } from './CreateOrderModal.jsx';
import { EditRouteModal } from './EditRouteModal.jsx';
import {
  Truck,
  LogOut,
  RefreshCw,
  Package,
  Route as RouteIcon,
  AlertCircle,
  List,
  Map as MapIcon,
  Mail,
  ExternalLink,
  X,
} from 'lucide-react';

function getTodayDateInput() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function DispatcherDashboard({ onBackToAdmin } = {}) {
  const { user, logout } = useAuth();
  const { isConnected } = useSocket();
  const {
    orders,
    vehicles,
    routes,
    lastDeliveryNotification,
    dismissDeliveryNotification,
    isLoading,
    refreshAll,
    createOrder,
    updateOrder,
    deleteOrder,
    calculateRoute,
    autoAllocateRoute,
    autoDistributeFleet,
    createRoute,
    updateRoute,
    cancelRoute,
  } = useLogistics();

  const [activeTab, setActiveTab] = useState('orders');
  const [mobileView, setMobileView] = useState('panel');
  const [selectedOrderIds, setSelectedOrderIds] = useState([]);
  const [selectedVehicleId, setSelectedVehicleId] = useState(null);
  const [routeDate, setRouteDate] = useState(getTodayDateInput);
  const [departureTime, setDepartureTime] = useState('09:00');
  const [previewRoute, setPreviewRoute] = useState(null);
  const [fleetPreview, setFleetPreview] = useState(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const [isAutoAllocating, setIsAutoAllocating] = useState(false);
  const [isAutoDistributing, setIsAutoDistributing] = useState(false);
  const [isCreatingRoute, setIsCreatingRoute] = useState(false);
  const [cancellingRouteId, setCancellingRouteId] = useState(null);
  const [routeError, setRouteError] = useState(null);
  const [lastCreatedRoute, setLastCreatedRoute] = useState(null);

  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState(null);
  const [editingRoute, setEditingRoute] = useState(null);
  const [deletingOrder, setDeletingOrder] = useState(null);
  const [isDeletingOrder, setIsDeletingOrder] = useState(false);
  const [deleteOrderError, setDeleteOrderError] = useState(null);

  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [mapClickedCoords, setMapClickedCoords] = useState(null);

  const selectedVehicle = useMemo(() => {
    return vehicles.find((v) => v.id === selectedVehicleId) || null;
  }, [vehicles, selectedVehicleId]);

  const selectedOrders = useMemo(() => {
    return orders.filter((o) => selectedOrderIds.includes(o.id));
  }, [orders, selectedOrderIds]);

  const handleToggleOrder = (orderId) => {
    setSelectedOrderIds((prev) => {
      const nextIds = prev.includes(orderId)
        ? prev.filter((id) => id !== orderId)
        : [...prev, orderId];

      if (prev.length === 0 && nextIds.length === 1) {
        const added = orders.find((o) => o.id === orderId);
        if (added?.deliveryDate) {
          setRouteDate(String(added.deliveryDate).slice(0, 10));
        }
      }

      return nextIds;
    });
    setPreviewRoute(null);
    setFleetPreview(null);
    setRouteError(null);
  };

  const handleSelectAllOrders = (orderIds) => {
    setSelectedOrderIds(orderIds);
    const firstWithDate = orders.find((o) => orderIds.includes(o.id) && o.deliveryDate);
    if (firstWithDate?.deliveryDate) {
      setRouteDate(String(firstWithDate.deliveryDate).slice(0, 10));
    }
    setPreviewRoute(null);
    setFleetPreview(null);
    setRouteError(null);
  };

  const handleClearOrderSelection = () => {
    setSelectedOrderIds([]);
    setPreviewRoute(null);
    setFleetPreview(null);
    setRouteError(null);
  };

  const handleSelectVehicle = (vehicleId) => {
    setSelectedVehicleId(vehicleId);
    setPreviewRoute(null);
    setFleetPreview(null);
    setRouteError(null);
  };

  const handleRouteDateChange = (newDate) => {
    setRouteDate(newDate);
    setPreviewRoute(null);
    setFleetPreview(null);
    setRouteError(null);
  };

  const handleDepartureTimeChange = (newTime) => {
    setDepartureTime(newTime);
    setPreviewRoute(null);
    setFleetPreview(null);
    setRouteError(null);
  };

  const handleCalculateRoute = async () => {
    if (!selectedVehicleId || selectedOrderIds.length === 0) return;

    setIsCalculating(true);
    setRouteError(null);
    setFleetPreview(null);

    try {
      const result = await calculateRoute({
        vehicleId: selectedVehicleId,
        orderIds: selectedOrderIds,
        routeDate,
        departureTime,
      });
      setPreviewRoute(result);
    } catch (err) {
      setRouteError(err.message || 'Failed to calculate optimized route');
    } finally {
      setIsCalculating(false);
    }
  };

  const handleReorderPreviewStop = async (fromIndex, toIndex) => {
    if (!previewRoute?.orderedOrders?.length || !selectedVehicleId) return;
    if (fromIndex === toIndex) return;
    if (toIndex < 0 || toIndex >= previewRoute.orderedOrders.length) return;

    const reordered = [...previewRoute.orderedOrders];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    const reorderedIds = reordered.map((o) => o.id);

    setIsCalculating(true);
    setRouteError(null);

    try {
      const result = await calculateRoute({
        vehicleId: selectedVehicleId,
        orderIds: reorderedIds,
        routeDate,
        departureTime,
        preserveOrder: true,
      });
      setSelectedOrderIds(reorderedIds);
      setPreviewRoute({
        ...result,
        skippedOrders: previewRoute.skippedOrders,
      });
    } catch (err) {
      setRouteError(err.message || 'Failed to recalculate route with manual order');
    } finally {
      setIsCalculating(false);
    }
  };

  const handleAutoAllocate = async () => {
    if (!selectedVehicleId) return;

    setIsAutoAllocating(true);
    setRouteError(null);
    setFleetPreview(null);

    try {
      const result = await autoAllocateRoute({
        vehicleId: selectedVehicleId,
        routeDate,
        departureTime,
      });
      setSelectedOrderIds(result.selectedOrderIds || []);
      setPreviewRoute(result);
    } catch (err) {
      setRouteError(err.message || 'Failed to auto-allocate orders for vehicle');
    } finally {
      setIsAutoAllocating(false);
    }
  };

  const handleAutoDistribute = async () => {
    setIsAutoDistributing(true);
    setRouteError(null);
    setPreviewRoute(null);

    try {
      const result = await autoDistributeFleet({
        routeDate,
        departureTime,
      });
      setFleetPreview(result);
      const assignedIds = (result.plans || []).flatMap((p) =>
        (p.orderedOrders || []).map((o) => o.id)
      );
      setSelectedOrderIds(assignedIds);
    } catch (err) {
      setRouteError(err.message || 'Failed to auto-distribute orders across fleet');
    } finally {
      setIsAutoDistributing(false);
    }
  };

  const handleMoveFleetOrder = async ({ fromVehicleId, orderId, toVehicleId, toIndex = null }) => {
    if (!fleetPreview?.plans) return;

    const plans = fleetPreview.plans;
    const unassigned = fleetPreview.unassignedOrders || [];

    const movedOrder =
      fromVehicleId === null
        ? unassigned.find((o) => o.id === orderId)
        : plans.find((p) => p.vehicle?.id === fromVehicleId)?.orderedOrders?.find((o) => o.id === orderId);

    if (!movedOrder) return;

    const effectiveRouteDate = fleetPreview.routeDate || routeDate;
    const effectiveDeparture = fleetPreview.departureTime || departureTime;

    if (fromVehicleId === toVehicleId) {
      if (fromVehicleId === null) return;
      const targetPlan = plans.find((p) => p.vehicle?.id === toVehicleId);
      if (!targetPlan) return;

      const fromIdx = targetPlan.orderedOrders.findIndex((o) => o.id === orderId);
      if (fromIdx === -1 || toIndex === null || fromIdx === toIndex) return;

      const reordered = [...targetPlan.orderedOrders];
      const [item] = reordered.splice(fromIdx, 1);
      reordered.splice(toIndex, 0, item);

      setIsCalculating(true);
      setRouteError(null);

      try {
        const calc = await calculateRoute({
          vehicleId: toVehicleId,
          orderIds: reordered.map((o) => o.id),
          routeDate: effectiveRouteDate,
          departureTime: effectiveDeparture,
          preserveOrder: true,
        });

        const nextPlans = plans.map((p) =>
          p.vehicle?.id === toVehicleId
            ? {
                ...p,
                distanceKm: calc.distanceKm,
                durationMin: calc.durationMin,
                geometry: calc.geometry,
                steps: calc.steps || [],
                orderedOrders: calc.orderedOrders,
                preserveOrder: true,
              }
            : p
        );

        setFleetPreview({
          ...fleetPreview,
          plans: nextPlans,
        });
      } catch (err) {
        setRouteError(err.message || 'Failed to reorder stop in fleet plan');
      } finally {
        setIsCalculating(false);
      }
      return;
    }

    if (toVehicleId === null) {
      if (fromVehicleId === null) return;
      const sourcePlan = plans.find((p) => p.vehicle?.id === fromVehicleId);
      if (!sourcePlan) return;

      const remainingSource = sourcePlan.orderedOrders.filter((o) => o.id !== orderId);

      setIsCalculating(true);
      setRouteError(null);

      try {
        let updatedSourcePlan;
        if (remainingSource.length > 0) {
          const calc = await calculateRoute({
            vehicleId: fromVehicleId,
            orderIds: remainingSource.map((o) => o.id),
            routeDate: effectiveRouteDate,
            departureTime: effectiveDeparture,
            preserveOrder: true,
          });
          updatedSourcePlan = {
            ...sourcePlan,
            distanceKm: calc.distanceKm,
            durationMin: calc.durationMin,
            geometry: calc.geometry,
            steps: calc.steps || [],
            orderedOrders: calc.orderedOrders,
            preserveOrder: true,
          };
        } else {
          updatedSourcePlan = {
            ...sourcePlan,
            distanceKm: 0,
            durationMin: 0,
            geometry: null,
            steps: [],
            orderedOrders: [],
            preserveOrder: true,
          };
        }

        const nextPlans = plans.map((p) =>
          p.vehicle?.id === fromVehicleId ? updatedSourcePlan : p
        );
        const nextUnassigned = [...unassigned, movedOrder];

        setFleetPreview({
          ...fleetPreview,
          plans: nextPlans,
          unassignedOrders: nextUnassigned,
        });
        setSelectedOrderIds(
          nextPlans.flatMap((p) => (p.orderedOrders || []).map((o) => o.id))
        );
      } catch (err) {
        setRouteError(err.message || 'Failed to unassign order from vehicle');
      } finally {
        setIsCalculating(false);
      }
      return;
    }

    const targetPlan = plans.find((p) => p.vehicle?.id === toVehicleId);
    if (!targetPlan) return;

    const currentWeight = targetPlan.orderedOrders.reduce(
      (sum, o) => sum + (Number(o.weightKg) || 0),
      0
    );
    const currentVolume = targetPlan.orderedOrders.reduce(
      (sum, o) => sum + (Number(o.volumeM3) || 0),
      0
    );
    const addedWeight = Number(movedOrder.weightKg) || 0;
    const addedVolume = Number(movedOrder.volumeM3) || 0;

    if (currentWeight + addedWeight > targetPlan.vehicle.capacityKg) {
      setRouteError(
        `Cannot reassign ${movedOrder.customerName}: exceeds ${targetPlan.vehicle.brand} (${targetPlan.vehicle.licensePlate}) weight limit (${targetPlan.vehicle.capacityKg} kg)`
      );
      return;
    }

    if (currentVolume + addedVolume > targetPlan.vehicle.volumeM3) {
      setRouteError(
        `Cannot reassign ${movedOrder.customerName}: exceeds ${targetPlan.vehicle.brand} (${targetPlan.vehicle.licensePlate}) volume limit (${targetPlan.vehicle.volumeM3} m3)`
      );
      return;
    }

    const nextTargetOrders = [...targetPlan.orderedOrders];
    if (toIndex !== null && toIndex >= 0 && toIndex <= nextTargetOrders.length) {
      nextTargetOrders.splice(toIndex, 0, movedOrder);
    } else {
      nextTargetOrders.push(movedOrder);
    }

    setIsCalculating(true);
    setRouteError(null);

    try {
      const targetCalc = await calculateRoute({
        vehicleId: toVehicleId,
        orderIds: nextTargetOrders.map((o) => o.id),
        routeDate: effectiveRouteDate,
        departureTime: effectiveDeparture,
        preserveOrder: true,
      });

      const updatedTargetPlan = {
        ...targetPlan,
        distanceKm: targetCalc.distanceKm,
        durationMin: targetCalc.durationMin,
        geometry: targetCalc.geometry,
        steps: targetCalc.steps || [],
        orderedOrders: targetCalc.orderedOrders,
        preserveOrder: true,
      };

      let updatedSourcePlan = null;
      if (fromVehicleId !== null) {
        const sourcePlan = plans.find((p) => p.vehicle?.id === fromVehicleId);
        if (sourcePlan) {
          const remainingSource = sourcePlan.orderedOrders.filter((o) => o.id !== orderId);
          if (remainingSource.length > 0) {
            const sourceCalc = await calculateRoute({
              vehicleId: fromVehicleId,
              orderIds: remainingSource.map((o) => o.id),
              routeDate: effectiveRouteDate,
              departureTime: effectiveDeparture,
              preserveOrder: true,
            });
            updatedSourcePlan = {
              ...sourcePlan,
              distanceKm: sourceCalc.distanceKm,
              durationMin: sourceCalc.durationMin,
              geometry: sourceCalc.geometry,
              steps: sourceCalc.steps || [],
              orderedOrders: sourceCalc.orderedOrders,
              preserveOrder: true,
            };
          } else {
            updatedSourcePlan = {
              ...sourcePlan,
              distanceKm: 0,
              durationMin: 0,
              geometry: null,
              steps: [],
              orderedOrders: [],
              preserveOrder: true,
            };
          }
        }
      }

      const nextPlans = plans.map((p) => {
        if (p.vehicle?.id === toVehicleId) return updatedTargetPlan;
        if (updatedSourcePlan && p.vehicle?.id === fromVehicleId) return updatedSourcePlan;
        return p;
      });

      const nextUnassigned =
        fromVehicleId === null
          ? unassigned.filter((o) => o.id !== orderId)
          : unassigned;

      setFleetPreview({
        ...fleetPreview,
        plans: nextPlans,
        unassignedOrders: nextUnassigned,
      });
      setSelectedOrderIds(
        nextPlans.flatMap((p) => (p.orderedOrders || []).map((o) => o.id))
      );
    } catch (err) {
      setRouteError(err.message || 'Failed to reassign order across vehicles');
    } finally {
      setIsCalculating(false);
    }
  };

  const handleConfirmFleetPlan = async () => {
    const activePlans = (fleetPreview?.plans || []).filter(
      (p) => (p.orderedOrders || []).length > 0
    );
    if (activePlans.length === 0) return;

    setIsCreatingRoute(true);
    setRouteError(null);

    try {
      let lastRoute = null;
      for (const plan of activePlans) {
        const driverId = plan.driver?.id || plan.vehicle?.currentDriverId;
        if (!driverId) continue;

        lastRoute = await createRoute({
          vehicleId: plan.vehicle.id,
          driverId,
          routeDate: fleetPreview.routeDate || routeDate,
          departureTime: fleetPreview.departureTime || departureTime,
          preserveOrder: Boolean(plan.preserveOrder),
          orderIds: plan.orderedOrders.map((o) => o.id),
        });
      }

      if (lastRoute) {
        setLastCreatedRoute(lastRoute);
      }
      setFleetPreview(null);
      setSelectedOrderIds([]);
      setSelectedVehicleId(null);
      setActiveTab('routes');
    } catch (err) {
      setRouteError(err.message || 'Failed to create distributed routes');
    } finally {
      setIsCreatingRoute(false);
    }
  };

  const handleCreateRoute = async (customDriverId) => {
    if (!previewRoute || !selectedVehicle) return;

    const driverId = customDriverId || selectedVehicle.currentDriverId || selectedVehicle.currentDriver?.id;
    if (!driverId) {
      setRouteError('Selected vehicle has no assigned driver');
      return;
    }

    const orderedIds = previewRoute.orderedOrders?.length
      ? previewRoute.orderedOrders.map((o) => o.id)
      : selectedOrderIds;

    setIsCreatingRoute(true);
    setRouteError(null);

    try {
      const created = await createRoute({
        vehicleId: selectedVehicle.id,
        driverId,
        routeDate,
        departureTime,
        preserveOrder: Boolean(previewRoute.preserveOrder),
        orderIds: orderedIds,
      });

      setLastCreatedRoute(created);
      setPreviewRoute(null);
      setSelectedOrderIds([]);
      setSelectedVehicleId(null);
      setActiveTab('routes');
    } catch (err) {
      setRouteError(err.message || 'Failed to confirm route');
    } finally {
      setIsCreatingRoute(false);
    }
  };

  const handleUpdateRoute = async (routeId, payload) => {
    await updateRoute(routeId, payload);
  };

  const handleCancelRoute = async (routeId) => {
    setCancellingRouteId(routeId);
    setRouteError(null);

    try {
      await cancelRoute(routeId);
      if (lastCreatedRoute?.id === routeId) {
        setLastCreatedRoute(null);
      }
      setPreviewRoute(null);
      setFleetPreview(null);
    } catch (err) {
      setRouteError(err.message || 'Failed to cancel and reset route');
    } finally {
      setCancellingRouteId(null);
    }
  };

  const handleMapClick = (coords) => {
    setEditingOrder(null);
    setMapClickedCoords(coords);
    setIsCreateModalOpen(true);
  };

  const handleOpenCreateModalManual = () => {
    setEditingOrder(null);
    setMapClickedCoords(null);
    setIsCreateModalOpen(true);
  };

  const handleOpenEditOrder = (order) => {
    setMapClickedCoords(null);
    setEditingOrder(order);
    setIsCreateModalOpen(true);
  };

  const handleOrderModalSubmit = async (orderPayload, orderId) => {
    if (orderId) {
      const updated = await updateOrder(orderId, orderPayload);
      if (updated.status !== 'PENDING') {
        setSelectedOrderIds((prev) => prev.filter((id) => id !== orderId));
      }
      setPreviewRoute(null);
      setFleetPreview(null);
    } else {
      await createOrder(orderPayload);
    }
    setIsCreateModalOpen(false);
    setEditingOrder(null);
    setMapClickedCoords(null);
  };

  const handleConfirmDeleteOrder = async () => {
    if (!deletingOrder) return;
    setIsDeletingOrder(true);
    setDeleteOrderError(null);

    try {
      await deleteOrder(deletingOrder.id);
      setSelectedOrderIds((prev) => prev.filter((id) => id !== deletingOrder.id));
      setPreviewRoute(null);
      setFleetPreview(null);
      setDeletingOrder(null);
    } catch (err) {
      setDeleteOrderError(err.message || 'Failed to delete order');
    } finally {
      setIsDeletingOrder(false);
    }
  };

  const pendingOrdersCount = orders.filter((o) => o.status === 'PENDING').length;
  const availableVehiclesCount = vehicles.filter((v) => v.status === 'AVAILABLE').length;

  return (
    <div className="h-screen h-dvh w-screen flex flex-col bg-slate-100 overflow-hidden">
      <header className="h-14 sm:h-16 bg-white border-b border-slate-200 px-3 sm:px-6 flex items-center justify-between gap-2 shrink-0 z-30">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
          <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
            <Truck className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">
              Logistics Dispatcher
            </h1>
            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 truncate">
              <span className="truncate">{user?.fullName}</span>
              <span className="shrink-0">/</span>
              <span className="font-semibold text-indigo-600 shrink-0">{user?.role}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {onBackToAdmin && (
            <button
              type="button"
              onClick={onBackToAdmin}
              className="flex items-center gap-1.5 px-2 sm:px-3 py-1 sm:py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-semibold text-zinc-800 transition-colors cursor-pointer shadow-2xs shrink-0"
              title="Return to Admin Control Center"
            >
              <span className="hidden sm:inline">&larr; Back to Admin</span>
              <span className="sm:hidden">&larr; Admin</span>
            </button>
          )}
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

          <Button
            variant="outline"
            size="sm"
            onClick={refreshAll}
            isLoading={isLoading}
            title="Refresh All Logistics Data"
            aria-label="Refresh All Logistics Data"
            className="px-2 shrink-0"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>

          <button
            type="button"
            onClick={() => setIsProfileModalOpen(true)}
            className="flex items-center gap-2 px-1.5 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 transition-colors cursor-pointer shadow-2xs shrink-0"
            title="My Profile"
            aria-label="My Profile"
          >
            <div className="w-5 h-5 rounded-full bg-zinc-900 text-white flex items-center justify-center font-bold text-[10px]">
              {user?.fullName ? user.fullName.split(' ').filter(Boolean).map((n) => n[0]).join('').toUpperCase().slice(0, 2) : 'U'}
            </div>
            <span className="hidden sm:inline font-medium text-slate-700">{user?.fullName}</span>
          </button>

          <Button
            variant="ghost"
            size="sm"
            onClick={logout}
            title="Sign Out"
            aria-label="Sign Out"
            className="px-2 shrink-0"
          >
            <LogOut className="h-4 w-4 text-slate-600" />
          </Button>
        </div>
      </header>

      {lastDeliveryNotification && (
        <div
          className={`px-3 sm:px-6 py-2 border-b text-xs flex items-center justify-between gap-3 shrink-0 z-20 ${
            lastDeliveryNotification.sent
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Mail className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate font-medium">
              {lastDeliveryNotification.sent
                ? `Delivery receipt sent to ${lastDeliveryNotification.recipient} (${lastDeliveryNotification.customerName})`
                : `Failed to send delivery email to ${lastDeliveryNotification.recipient}`}
            </span>
            {lastDeliveryNotification.previewUrl && (
              <a
                href={lastDeliveryNotification.previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-bold underline shrink-0"
              >
                <span>View Receipt</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
          <button
            type="button"
            onClick={dismissDeliveryNotification}
            className="p-1 rounded hover:bg-black/5 cursor-pointer shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="lg:hidden bg-slate-100 border-b border-slate-200 p-2 flex gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setMobileView('panel')}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold text-center transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            mobileView === 'panel'
              ? 'bg-white text-indigo-600 shadow-2xs'
              : 'text-slate-600'
          }`}
        >
          <List className="h-3.5 w-3.5" />
          <span>Workspace</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileView('map')}
          className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold text-center transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
            mobileView === 'map'
              ? 'bg-white text-indigo-600 shadow-2xs'
              : 'text-slate-600'
          }`}
        >
          <MapIcon className="h-3.5 w-3.5" />
          <span>Dispatch Map</span>
        </button>
      </div>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
        <aside
          className={`w-full lg:w-96 xl:w-104 flex-1 lg:flex-none min-h-0 bg-white border-r border-slate-200 flex flex-col shrink-0 z-20 shadow-xs ${
            mobileView === 'map' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="flex border-b border-slate-200 bg-slate-50/70 p-1.5 gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('orders')}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'orders'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Package className="h-3.5 w-3.5" />
              <span>Orders</span>
              {pendingOrdersCount > 0 && (
                <span className="bg-indigo-100 text-indigo-700 text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                  {pendingOrdersCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('vehicles')}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'vehicles'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Truck className="h-3.5 w-3.5" />
              <span>Vehicles</span>
              {availableVehiclesCount > 0 && (
                <span className="bg-emerald-100 text-emerald-700 text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                  {availableVehiclesCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('routes')}
              className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                activeTab === 'routes'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <RouteIcon className="h-3.5 w-3.5" />
              <span>Build</span>
              {(selectedOrderIds.length > 0 || previewRoute || fleetPreview) && (
                <span className="bg-amber-100 text-amber-700 text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                  {selectedOrderIds.length}
                </span>
              )}
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-hidden">
            {activeTab === 'orders' && (
              <OrdersListPanel
                orders={orders}
                selectedOrderIds={selectedOrderIds}
                onToggleOrder={handleToggleOrder}
                onSelectAll={handleSelectAllOrders}
                onClearSelection={handleClearOrderSelection}
                onOpenCreateModal={handleOpenCreateModalManual}
                onEditOrder={handleOpenEditOrder}
                onDeleteOrder={(order) => {
                  setDeleteOrderError(null);
                  setDeletingOrder(order);
                }}
              />
            )}

            {activeTab === 'vehicles' && (
              <VehiclesListPanel
                vehicles={vehicles}
                selectedVehicleId={selectedVehicleId}
                onSelectVehicle={handleSelectVehicle}
              />
            )}

            {activeTab === 'routes' && (
              <RouteControlPanel
                selectedVehicle={selectedVehicle}
                selectedOrders={selectedOrders}
                routeDate={routeDate}
                departureTime={departureTime}
                onRouteDateChange={handleRouteDateChange}
                onDepartureTimeChange={handleDepartureTimeChange}
                previewRoute={previewRoute}
                fleetPreview={fleetPreview}
                isCalculating={isCalculating}
                isAutoAllocating={isAutoAllocating}
                isAutoDistributing={isAutoDistributing}
                isCreating={isCreatingRoute}
                cancellingRouteId={cancellingRouteId}
                error={routeError}
                routes={routes}
                lastCreatedRoute={lastCreatedRoute}
                onDismissCreatedRoute={() => setLastCreatedRoute(null)}
                onCalculateRoute={handleCalculateRoute}
                onAutoAllocate={handleAutoAllocate}
                onAutoDistribute={handleAutoDistribute}
                onMoveFleetOrder={handleMoveFleetOrder}
                onConfirmFleetPlan={handleConfirmFleetPlan}
                onClearFleetPreview={() => {
                  setFleetPreview(null);
                  setSelectedOrderIds([]);
                  setRouteError(null);
                }}
                onReorderPreviewStop={handleReorderPreviewStop}
                onCreateRoute={handleCreateRoute}
                onEditRoute={(route) => setEditingRoute(route)}
                onCancelRoute={handleCancelRoute}
                onClearPreview={() => {
                  setPreviewRoute(null);
                  setRouteError(null);
                }}
              />
            )}
          </div>
        </aside>

        <main
          className={`flex-1 min-h-0 h-full relative z-0 ${
            mobileView === 'panel' ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <InteractiveMap
            orders={orders}
            routes={routes.filter((r) => r.status === 'ACTIVE')}
            activeRoutes={routes.filter((r) => r.status === 'ACTIVE')}
            previewRoute={previewRoute}
            previewRoutes={fleetPreview?.plans || null}
            selectedOrderIds={selectedOrderIds}
            onMapClick={handleMapClick}
          />

          <div className="hidden sm:block absolute bottom-5 right-5 z-10 bg-white/95 backdrop-blur-xs rounded-xl shadow-md border border-slate-200/80 p-3 text-xs space-y-2 pointer-events-auto">
            <div className="font-bold text-slate-800 text-[11px] uppercase tracking-wider">
              Map Legend
            </div>
            <div className="space-y-1.5 text-slate-600 text-[11px]">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-slate-900 border border-white shrink-0" />
                <span>Central Depot</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-blue-600 border border-white shrink-0" />
                <span>Pending Order</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-orange-500 border border-white shrink-0" />
                <span>In Transit Order</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-emerald-500 border border-white shrink-0" />
                <span>Delivered Order</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-1 bg-blue-600 rounded-sm shrink-0" />
                <span>Active Route</span>
              </div>
              {(previewRoute || fleetPreview) && (
                <div className="flex items-center gap-2">
                  <span className="w-4 h-1 bg-purple-600 rounded-sm shrink-0" />
                  <span>Optimized Preview</span>
                </div>
              )}
            </div>
            <div className="pt-1.5 border-t border-slate-100 text-[10px] text-slate-400">
              Click anywhere on map to add order
            </div>
          </div>
        </main>
      </div>

      <CreateOrderModal
        isOpen={isCreateModalOpen}
        onClose={() => {
          setIsCreateModalOpen(false);
          setEditingOrder(null);
          setMapClickedCoords(null);
        }}
        onSubmit={handleOrderModalSubmit}
        initialCoords={mapClickedCoords}
        orderToEdit={editingOrder}
      />

      <EditRouteModal
        isOpen={Boolean(editingRoute)}
        onClose={() => setEditingRoute(null)}
        route={editingRoute}
        vehicles={vehicles}
        orders={orders}
        onSubmit={handleUpdateRoute}
      />

      <Modal
        isOpen={Boolean(deletingOrder)}
        onClose={() => {
          if (!isDeletingOrder) {
            setDeletingOrder(null);
            setDeleteOrderError(null);
          }
        }}
        title="Delete Delivery Order"
        maxWidth="max-w-md"
        footer={
          <>
            <Button
              variant="outline"
              size="sm"
              disabled={isDeletingOrder}
              onClick={() => {
                setDeletingOrder(null);
                setDeleteOrderError(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              isLoading={isDeletingOrder}
              onClick={handleConfirmDeleteOrder}
            >
              Delete Order
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-sm text-slate-600 leading-relaxed">
            Are you sure you want to delete the order for{' '}
            <strong className="text-slate-900 font-semibold">{deletingOrder?.customerName}</strong> ({deletingOrder?.deliveryAddress})?
          </p>
          <p className="text-xs text-slate-500">
            Orders that are already assigned to an active or completed route cannot be deleted.
          </p>
          {deleteOrderError && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{deleteOrderError}</span>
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

export default DispatcherDashboard;
