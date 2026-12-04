import { useState, useEffect } from 'react';
import { Button } from '../../components/index.js';
import {
  Route,
  Navigation,
  Clock,
  AlertTriangle,
  CheckCircle,
  RotateCcw,
  User,
  Printer,
  Calendar,
  Layers,
  ArrowUp,
  ArrowDown,
  Edit2,
} from 'lucide-react';
import { apiClient } from '../../api/client.js';
import { printWaybill } from '../../utils/printWaybill.js';

const PREVIEW_COLORS = ['#7c3aed', '#2563eb', '#059669', '#ea580c', '#db2777', '#0891b2'];

export function RouteControlPanel({
  selectedVehicle,
  selectedOrders = [],
  routeDate = '',
  departureTime = '09:00',
  onRouteDateChange,
  onDepartureTimeChange,
  previewRoute = null,
  fleetPreview = null,
  isCalculating = false,
  isAutoAllocating = false,
  isAutoDistributing = false,
  isCreating = false,
  cancellingRouteId = null,
  error = null,
  routes = [],
  lastCreatedRoute = null,
  onDismissCreatedRoute,
  onCalculateRoute,
  onAutoAllocate,
  onAutoDistribute,
  onConfirmFleetPlan,
  onClearFleetPreview,
  onReorderPreviewStop,
  onCreateRoute,
  onEditRoute,
  onCancelRoute,
  onClearPreview,
}) {
  const [drivers, setDrivers] = useState([]);
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [confirmResetRouteId, setConfirmResetRouteId] = useState(null);

  useEffect(() => {
    apiClient
      .get('/vehicles/drivers')
      .then((res) => setDrivers(res?.data || res || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const defaultDriverId = selectedVehicle?.currentDriverId || selectedVehicle?.currentDriver?.id || '';
    setSelectedDriverId(defaultDriverId);
  }, [selectedVehicle]);

  const totalWeight = selectedOrders.reduce((sum, o) => sum + (Number(o.weightKg) || 0), 0);
  const totalVolume = selectedOrders.reduce((sum, o) => sum + (Number(o.volumeM3) || 0), 0);
  const capacity = selectedVehicle ? selectedVehicle.capacityKg : 0;
  const volumeCapacity = selectedVehicle ? selectedVehicle.volumeM3 : 0;
  const weightPercentage = capacity > 0 ? Math.round((totalWeight / capacity) * 100) : 0;
  const volumePercentage = volumeCapacity > 0 ? Math.round((totalVolume / volumeCapacity) * 100) : 0;
  const isOverweight = capacity > 0 && totalWeight > capacity;
  const isOvervolume = volumeCapacity > 0 && totalVolume > volumeCapacity;

  const selectedOrderDates = [
    ...new Set(
      selectedOrders
        .map((o) => (o.deliveryDate ? String(o.deliveryDate).slice(0, 10) : null))
        .filter(Boolean)
    ),
  ];
  const hasMixedOrderDates = selectedOrderDates.length > 1;
  const hasDateMismatch =
    !hasMixedOrderDates &&
    Boolean(routeDate) &&
    selectedOrderDates.length === 1 &&
    selectedOrderDates[0] !== routeDate;

  const canOptimize =
    selectedVehicle &&
    selectedOrders.length > 0 &&
    !isOverweight &&
    !isOvervolume &&
    !hasMixedOrderDates &&
    !hasDateMismatch &&
    Boolean(routeDate) &&
    Boolean(departureTime) &&
    selectedVehicle.status === 'AVAILABLE';

  const canAutoAllocate =
    selectedVehicle &&
    selectedVehicle.status === 'AVAILABLE' &&
    Boolean(routeDate) &&
    Boolean(departureTime) &&
    !isCalculating &&
    !isAutoAllocating &&
    !isAutoDistributing;

  const canAutoDistribute =
    Boolean(routeDate) &&
    Boolean(departureTime) &&
    !isCalculating &&
    !isAutoAllocating &&
    !isAutoDistributing;

  const effectiveDriverId = selectedDriverId || selectedVehicle?.currentDriverId || selectedVehicle?.currentDriver?.id;

  const canCreate =
    previewRoute &&
    selectedVehicle &&
    effectiveDriverId &&
    !isCreating;

  const activeRoutesList = (routes || []).filter((r) => r.status === 'ACTIVE');
  const cancelledRoutesList = (routes || []).filter(
    (r) =>
      r.status === 'COMPLETED' &&
      (r.routePoints || []).some((p) => p.order?.status === 'CANCELLED')
  );

  const handleConfirmReset = async (routeId) => {
    await onCancelRoute?.(routeId);
    setConfirmResetRouteId(null);
  };

  return (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      <div className="p-4 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <Route className="h-5 w-5 text-indigo-600" />
          <h2 className="text-base font-bold text-slate-900">Route Builder</h2>
        </div>
        <p className="text-xs text-slate-500 mt-1">
          Combine fleet vehicle and orders pool manually, or run automated capacity-based allocation.
        </p>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {error && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {lastCreatedRoute && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
                <CheckCircle className="h-4 w-4 text-emerald-600" />
                <span>Route Successfully Created</span>
              </div>
              {onDismissCreatedRoute && (
                <button
                  type="button"
                  onClick={onDismissCreatedRoute}
                  className="text-slate-400 hover:text-slate-600 text-sm font-bold leading-none cursor-pointer"
                  title="Dismiss"
                >
                  &times;
                </button>
              )}
            </div>

            <div className="rounded-lg bg-white border border-emerald-100 p-2.5 space-y-1 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">
                  {lastCreatedRoute.vehicle?.brand} ({lastCreatedRoute.vehicle?.licensePlate})
                </span>
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-100 text-emerald-700">
                  {lastCreatedRoute.status}
                </span>
              </div>
              <div className="text-slate-600">
                Driver: <span className="font-semibold text-slate-800">{lastCreatedRoute.driver?.fullName || 'Assigned'}</span>
              </div>
              <div className="text-[11px] text-slate-500">
                {Number(lastCreatedRoute.totalDistanceKm || 0).toFixed(1)} km &bull; {lastCreatedRoute.totalDurationMin} min &bull; {(lastCreatedRoute.routePoints || []).length} stops
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full gap-1.5 text-xs border-emerald-300 text-emerald-800 hover:bg-emerald-100 bg-white"
              onClick={() => printWaybill(lastCreatedRoute)}
              title="Print Official Waybill"
            >
              <Printer className="h-3.5 w-3.5 text-emerald-700" />
              <span>Print Waybill</span>
            </Button>
          </div>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Selected Vehicle</span>
            {selectedVehicle ? (
              <span className="text-indigo-600 font-bold">{selectedVehicle.licensePlate}</span>
            ) : (
              <span className="text-amber-600 font-normal">None selected</span>
            )}
          </div>

          {selectedVehicle ? (
            <div className="text-xs space-y-1">
              <div className="text-sm font-bold text-slate-900">{selectedVehicle.brand}</div>
              <div className="text-slate-600">
                Max Payload: <strong>{selectedVehicle.capacityKg} kg</strong> | Volume: <strong>{selectedVehicle.volumeM3} m<sup>3</sup></strong>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-400">
              Choose a vehicle from the Vehicles tab, or use Auto-Distribute Fleet below.
            </p>
          )}
        </div>

        {selectedVehicle && (
          <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span className="flex items-center gap-1.5">
                <User className="h-3.5 w-3.5 text-slate-400" />
                <span>Assigned Route Driver</span>
              </span>
              {selectedVehicle.currentDriver && (
                <span className="text-[10px] text-emerald-600 font-bold uppercase tracking-wider bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                  Fleet Assigned
                </span>
              )}
            </div>

            <select
              value={selectedDriverId}
              onChange={(e) => setSelectedDriverId(e.target.value)}
              className="w-full text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-2 bg-white text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              <option value="">-- Choose Assigned Driver --</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName} {d.phone ? `(${d.phone})` : d.email ? `(${d.email})` : ''}
                </option>
              ))}
            </select>

            {!effectiveDriverId && (
              <p className="text-[11px] text-amber-600 font-medium">
                Vehicle has no driver attached. Select a driver above to dispatch this route.
              </p>
            )}
          </div>
        )}

        <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-slate-400" />
              <span>Delivery Schedule</span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-600">
                Route Date
              </label>
              <input
                type="date"
                value={routeDate}
                onChange={(e) => onRouteDateChange?.(e.target.value)}
                className="w-full text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-slate-600">
                Departure Time
              </label>
              <input
                type="time"
                value={departureTime}
                onChange={(e) => onDepartureTimeChange?.(e.target.value)}
                className="w-full text-xs font-medium border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-indigo-500 cursor-pointer"
              />
            </div>
          </div>

          {hasMixedOrderDates && (
            <div className="text-xs text-rose-600 font-medium flex items-start gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>
                Selected orders have different delivery dates ({selectedOrderDates.join(', ')}).
              </span>
            </div>
          )}

          {hasDateMismatch && (
            <div className="text-xs text-amber-700 font-medium flex items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5">
              <span>Orders are scheduled for {selectedOrderDates[0]}.</span>
              <button
                type="button"
                onClick={() => onRouteDateChange?.(selectedOrderDates[0])}
                className="text-indigo-600 hover:text-indigo-800 font-bold underline shrink-0 cursor-pointer"
              >
                Use {selectedOrderDates[0]}
              </button>
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 space-y-3">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
            <span>Orders Batch ({selectedOrders.length})</span>
            <span className={isOverweight ? 'text-rose-600 font-bold' : 'text-slate-700 font-bold'}>
              {totalWeight.toFixed(1)} / {capacity} kg
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
              <div
                className={`h-2 rounded-full transition-all ${
                  isOverweight
                    ? 'bg-rose-500'
                    : weightPercentage > 85
                    ? 'bg-amber-500'
                    : 'bg-indigo-600'
                }`}
                style={{ width: `${Math.min(weightPercentage, 100)}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Capacity utilization</span>
              <span className={isOverweight ? 'font-bold text-rose-600' : 'font-medium'}>
                {weightPercentage}%
              </span>
            </div>
          </div>

          <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Cargo volume</span>
              <span className={isOvervolume ? 'font-bold text-rose-600' : 'font-bold text-slate-700'}>
                {totalVolume.toFixed(1)} / {volumeCapacity} m<sup>3</sup>
              </span>
            </div>

            <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
              <div
                className={`h-2 rounded-full transition-all ${
                  isOvervolume
                    ? 'bg-rose-500'
                    : volumePercentage > 85
                    ? 'bg-amber-500'
                    : 'bg-indigo-600'
                }`}
                style={{ width: `${Math.min(volumePercentage, 100)}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Volume utilization</span>
              <span className={isOvervolume ? 'font-bold text-rose-600' : 'font-medium'}>
                {volumePercentage}%
              </span>
            </div>
          </div>

          {isOverweight && (
            <div className="text-xs text-rose-600 font-medium flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>Weight limit exceeded! Remove some orders.</span>
            </div>
          )}

          {isOvervolume && (
            <div className="text-xs text-rose-600 font-medium flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              <span>Volume limit exceeded! Remove some orders.</span>
            </div>
          )}

          {selectedOrders.length === 0 && (
            <p className="text-xs text-slate-400">
              Select orders manually from the Orders tab or use automatic packing below.
            </p>
          )}
        </div>

        {!previewRoute && !fleetPreview && (
          <div className="space-y-2">
            <Button
              variant="primary"
              className="w-full gap-2 py-2.5 shadow-sm"
              disabled={!canOptimize}
              isLoading={isCalculating}
              onClick={onCalculateRoute}
            >
              <Navigation className="h-4 w-4" />
              <span>Optimize & Build Route</span>
            </Button>

            {selectedVehicle && onAutoAllocate && (
              <Button
                type="button"
                variant="outline"
                className="w-full gap-2 py-2 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50 bg-white"
                disabled={!canAutoAllocate}
                isLoading={isAutoAllocating}
                onClick={onAutoAllocate}
                title="Automatically pack heaviest pending orders fitting this vehicle capacity and schedule"
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Auto-Pack Orders for Vehicle</span>
              </Button>
            )}

            {onAutoDistribute && (
              <Button
                type="button"
                variant="outline"
                className="w-full gap-2 py-2 text-xs border-slate-300 text-slate-700 hover:bg-slate-50 bg-white"
                disabled={!canAutoDistribute}
                isLoading={isAutoDistributing}
                onClick={onAutoDistribute}
                title="Distribute all pending orders across all available fleet vehicles with assigned drivers"
              >
                <Layers className="h-3.5 w-3.5 text-slate-500" />
                <span>Auto-Distribute Fleet</span>
              </Button>
            )}
          </div>
        )}

        {fleetPreview && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-700">
                <Layers className="h-4 w-4 text-indigo-600" />
                <span>Auto-Distribution Plan ({fleetPreview.plans?.length || 0} routes)</span>
              </div>
              <button
                type="button"
                onClick={onClearFleetPreview}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                title="Discard Fleet Plan"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-0.5">
              {(fleetPreview.plans || []).map((plan, idx) => {
                const color = PREVIEW_COLORS[idx % PREVIEW_COLORS.length];
                return (
                  <div
                    key={plan.vehicle?.id || idx}
                    className="rounded-lg bg-white border border-indigo-100 p-2.5 space-y-2 text-xs shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        <span className="font-bold text-slate-900 truncate">
                          {plan.vehicle?.brand} ({plan.vehicle?.licensePlate})
                        </span>
                      </div>
                      <span className="text-[11px] font-semibold text-slate-600 shrink-0">
                        {Number(plan.distanceKm || 0).toFixed(1)} km &bull; {plan.durationMin} min
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500">
                      Driver: <strong className="text-slate-700">{plan.driver?.fullName || 'Unassigned'}</strong>
                    </div>

                    <div className="divide-y divide-slate-100 border-t border-slate-100 pt-1">
                      {(plan.orderedOrders || []).map((order, stopIdx) => (
                        <div key={order.id} className="py-1 flex items-center justify-between gap-2 text-[11px]">
                          <span className="truncate text-slate-700">
                            <strong className="text-slate-900">#{stopIdx + 1}</strong> {order.customerName}
                          </span>
                          {order.estimatedArrivalTime && (
                            <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.2 rounded shrink-0">
                              ETA {order.estimatedArrivalTime}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {fleetPreview.unassignedOrders?.length > 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-800 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                  <span>{fleetPreview.unassignedOrders.length} order(s) left unassigned</span>
                </div>
                <p className="text-amber-700">
                  Exceeded fleet capacity, delivery date, or time windows.
                </p>
              </div>
            )}

            <Button
              variant="primary"
              className="w-full gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 focus:ring-emerald-500"
              disabled={!fleetPreview.plans?.length || isCreating}
              isLoading={isCreating}
              onClick={onConfirmFleetPlan}
            >
              <CheckCircle className="h-3.5 w-3.5" />
              <span>Confirm & Dispatch All ({fleetPreview.plans?.length || 0})</span>
            </Button>
          </div>
        )}

        {previewRoute && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-700">
                <CheckCircle className="h-4 w-4 text-indigo-600" />
                <span>Calculated Plan Preview</span>
              </div>
              <button
                type="button"
                onClick={onClearPreview}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
                title="Discard Preview"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-white p-2.5 border border-indigo-100 shadow-2xs">
                <div className="flex items-center justify-center gap-1 text-slate-500 text-xs mb-1">
                  <Navigation className="h-3.5 w-3.5 text-indigo-500" />
                  <span>Total Distance</span>
                </div>
                <span className="text-lg font-extrabold text-slate-900">
                  {previewRoute.distanceKm.toFixed(1)} km
                </span>
              </div>

              <div className="rounded-lg bg-white p-2.5 border border-indigo-100 shadow-2xs">
                <div className="flex items-center justify-center gap-1 text-slate-500 text-xs mb-1">
                  <Clock className="h-3.5 w-3.5 text-indigo-500" />
                  <span>Est. Duration</span>
                </div>
                <span className="text-lg font-extrabold text-slate-900">
                  {previewRoute.durationMin} min
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                <span>Waypoints Sequence ({previewRoute.orderedOrders?.length || 0} stops):</span>
                {previewRoute.orderedOrders?.length > 1 && (
                  <span className="text-[10px] font-normal text-slate-500">Manual order</span>
                )}
              </div>
              <div className="max-h-52 overflow-y-auto divide-y divide-indigo-100/60 rounded-lg bg-white border border-indigo-100 p-2 text-xs">
                {previewRoute.orderedOrders?.map((order, idx) => (
                  <div key={order.id} className="py-1.5 flex items-start gap-2">
                    <span className="flex items-center justify-center w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] font-bold shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-slate-800 truncate">{order.customerName}</p>
                        {order.estimatedArrivalTime && (
                          <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded shrink-0">
                            ETA {order.estimatedArrivalTime}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">{order.deliveryAddress}</p>
                      {(order.timeWindowStart || order.timeWindowEnd) && (
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          Window: {order.timeWindowStart || '00:00'} - {order.timeWindowEnd || '23:59'}
                        </p>
                      )}
                    </div>
                    {onReorderPreviewStop && previewRoute.orderedOrders.length > 1 && (
                      <div className="flex flex-col gap-0.5 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0 || isCalculating}
                          onClick={() => onReorderPreviewStop(idx, idx - 1)}
                          title="Move up"
                          className="p-0.5 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === previewRoute.orderedOrders.length - 1 || isCalculating}
                          onClick={() => onReorderPreviewStop(idx, idx + 1)}
                          title="Move down"
                          className="p-0.5 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {previewRoute.skippedOrders?.length > 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-800">
                {previewRoute.skippedOrders.length} order(s) did not fit capacity or time windows and remained PENDING.
              </div>
            )}

            {!effectiveDriverId && (
              <p className="text-xs text-rose-600 font-medium">
                The selected vehicle does not have a driver assigned. Assign a driver before confirming.
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                className="flex-1 gap-1.5 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50 bg-white"
                onClick={() =>
                  printWaybill({
                    ...previewRoute,
                    id: 'PREVIEW-ROUTE',
                    routeDate: routeDate || new Date(),
                    vehicle: selectedVehicle,
                    driver: drivers.find((d) => d.id === effectiveDriverId),
                    dispatcher: { fullName: 'Logistics Dispatcher' },
                  })
                }
                title="Print Waybill (PDF)"
              >
                <Printer className="h-3.5 w-3.5 text-indigo-600" />
                <span>Print Waybill</span>
              </Button>

              <Button
                variant="primary"
                className="flex-1 gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 focus:ring-emerald-500"
                disabled={!canCreate || isCalculating}
                isLoading={isCreating}
                onClick={() => onCreateRoute(effectiveDriverId)}
              >
                <CheckCircle className="h-3.5 w-3.5" />
                <span>Confirm & Create</span>
              </Button>
            </div>
          </div>
        )}

        {activeRoutesList.length > 0 && (
          <div className="space-y-3 pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-700">
              <div className="flex items-center gap-1.5">
                <Route className="h-3.5 w-3.5 text-slate-500" />
                <span>Active Dispatched Routes ({activeRoutesList.length})</span>
              </div>
            </div>

            <div className="space-y-2.5">
              {activeRoutesList.map((route) => {
                const isConfirming = confirmResetRouteId === route.id;
                const isCancelling = cancellingRouteId === route.id;
                const scheduledDate = route.routeDate ? String(route.routeDate).slice(0, 10) : '';
                const scheduledTime = route.routeDate ? String(route.routeDate).slice(11, 16) : '';

                return (
                  <div
                    key={route.id}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-2 transition-all hover:border-slate-300"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {route.vehicle ? `${route.vehicle.brand} (${route.vehicle.licensePlate})` : 'Assigned Fleet'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
                        {route.status}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-600 space-y-0.5">
                      <div>
                        Driver: <span className="font-semibold text-slate-800">{route.driver?.fullName || 'Unassigned'}</span>
                      </div>
                      {scheduledDate && (
                        <div className="text-slate-500">
                          Schedule: <span className="font-medium text-slate-700">{scheduledDate} {scheduledTime}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-slate-500 pt-0.5">
                        <span>{Number(route.totalDistanceKm || 0).toFixed(1)} km &bull; {route.totalDurationMin} min</span>
                        <span>{(route.routePoints || []).length} stops</span>
                      </div>
                    </div>

                    {isConfirming ? (
                      <div className="p-2.5 bg-white border border-rose-200 rounded-md space-y-2">
                        <p className="text-[11px] text-slate-700 font-medium">
                          Reset this route? Vehicle will become AVAILABLE and undelivered orders will return to PENDING.
                        </p>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            isLoading={isCancelling}
                            onClick={() => handleConfirmReset(route.id)}
                            className="flex-1 text-xs py-1"
                          >
                            Confirm Reset
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isCancelling}
                            onClick={() => setConfirmResetRouteId(null)}
                            className="text-xs py-1 bg-white"
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="flex-1 gap-1.5 text-xs text-slate-700 hover:text-slate-900 bg-white"
                          onClick={() => printWaybill(route)}
                          title="Print Waybill (PDF)"
                        >
                          <Printer className="h-3.5 w-3.5 text-slate-500" />
                          <span>Waybill</span>
                        </Button>

                        {onEditRoute && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="gap-1.5 text-xs border-indigo-200 text-indigo-700 hover:bg-indigo-50 bg-white"
                            onClick={() => onEditRoute(route)}
                            title="Manually Adjust Route Plan"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </Button>
                        )}

                        {onCancelRoute && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            isLoading={isCancelling}
                            className="gap-1.5 text-xs border-rose-200 text-rose-700 hover:bg-rose-50 bg-white"
                            onClick={() => setConfirmResetRouteId(route.id)}
                            title="Cancel and Reset Route"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Reset</span>
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {cancelledRoutesList.length > 0 && (
          <div className="space-y-3 pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-amber-700">
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                <span>Routes with Cancelled Stops ({cancelledRoutesList.length})</span>
              </div>
            </div>

            <div className="space-y-2.5">
              {cancelledRoutesList.map((route) => {
                const isConfirming = confirmResetRouteId === route.id;
                const isCancelling = cancellingRouteId === route.id;
                const cancelledCount = (route.routePoints || []).filter(
                  (p) => p.order?.status === 'CANCELLED'
                ).length;

                return (
                  <div
                    key={route.id}
                    className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {route.vehicle ? `${route.vehicle.brand} (${route.vehicle.licensePlate})` : 'Assigned Fleet'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-amber-100 text-amber-800 border border-amber-200 shrink-0">
                        {cancelledCount} Cancelled
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-600 space-y-0.5">
                      <div>
                        Driver: <span className="font-semibold text-slate-800">{route.driver?.fullName || 'Unassigned'}</span>
                      </div>
                      <div className="flex items-center justify-between text-slate-500 pt-0.5">
                        <span>{Number(route.totalDistanceKm || 0).toFixed(1)} km &bull; {route.totalDurationMin} min</span>
                        <span>{(route.routePoints || []).length} stops</span>
                      </div>
                    </div>

                    {isConfirming ? (
                      <div className="p-2.5 bg-white border border-rose-200 rounded-md space-y-2">
                        <p className="text-[11px] text-slate-700 font-medium">
                          Reset cancelled stops back to PENDING so they can be re-planned?
                        </p>
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            isLoading={isCancelling}
                            onClick={() => handleConfirmReset(route.id)}
                            className="flex-1 text-xs py-1"
                          >
                            Confirm Reset
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={isCancelling}
                            onClick={() => setConfirmResetRouteId(null)}
                            className="text-xs py-1 bg-white"
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="flex-1 gap-1.5 text-xs text-slate-700 hover:text-slate-900 bg-white"
                          onClick={() => printWaybill(route)}
                          title="Print Waybill (PDF)"
                        >
                          <Printer className="h-3.5 w-3.5 text-slate-500" />
                          <span>Print Waybill</span>
                        </Button>

                        {onCancelRoute && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            isLoading={isCancelling}
                            className="gap-1.5 text-xs border-amber-300 text-amber-800 hover:bg-amber-100 bg-white"
                            onClick={() => setConfirmResetRouteId(route.id)}
                            title="Reset Cancelled Stops to Pending"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Reset Cancelled</span>
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default RouteControlPanel;
