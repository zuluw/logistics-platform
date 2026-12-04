import { useState, useEffect, useMemo } from 'react';
import { Modal, Button } from '../../components/index.js';
import { apiClient } from '../../api/client.js';
import { ArrowUp, ArrowDown, Trash2, Plus, AlertTriangle, GripVertical } from 'lucide-react';

export function EditRouteModal({
  isOpen,
  onClose,
  route,
  vehicles = [],
  orders = [],
  onSubmit,
}) {
  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [stops, setStops] = useState([]);
  const [drivers, setDrivers] = useState([]);
  const [selectedAddOrderId, setSelectedAddOrderId] = useState('');
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [isLoadingDrivers, setIsLoadingDrivers] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!isOpen || !route) return;

    setError(null);
    setVehicleId(route.vehicleId || route.vehicle?.id || '');
    setDriverId(route.driverId || route.driver?.id || '');
    setSelectedAddOrderId('');
    setDraggedIndex(null);
    setDragOverIndex(null);

    const sortedStops = [...(route.routePoints || [])]
      .sort((a, b) => a.stopSequence - b.stopSequence)
      .map((pt) => pt.order)
      .filter(Boolean);
    setStops(sortedStops);

    setIsLoadingDrivers(true);
    apiClient
      .get('/vehicles/drivers')
      .then((res) => setDrivers(res?.data || res || []))
      .catch(() => {})
      .finally(() => setIsLoadingDrivers(false));
  }, [isOpen, route]);

  const selectableVehicles = useMemo(() => {
    const list = vehicles.filter(
      (v) => v.status === 'AVAILABLE' || v.id === (route?.vehicleId || route?.vehicle?.id)
    );
    if (route?.vehicle && !list.some((v) => v.id === route.vehicle.id)) {
      return [route.vehicle, ...list];
    }
    return list;
  }, [vehicles, route]);

  const selectedVehicle = useMemo(() => {
    return selectableVehicles.find((v) => v.id === vehicleId) || route?.vehicle || null;
  }, [selectableVehicles, vehicleId, route]);

  const routeDateStr = route?.routeDate ? String(route.routeDate).slice(0, 10) : '';

  const availablePendingOrders = useMemo(() => {
    const currentStopIds = new Set(stops.map((s) => s.id));
    return orders.filter((o) => {
      if (o.status !== 'PENDING' || currentStopIds.has(o.id)) return false;
      if (routeDateStr && o.deliveryDate) {
        return String(o.deliveryDate).slice(0, 10) === routeDateStr;
      }
      return true;
    });
  }, [orders, stops, routeDateStr]);

  const totalWeight = stops.reduce((sum, s) => sum + (Number(s.weightKg) || 0), 0);
  const totalVolume = stops.reduce((sum, s) => sum + (Number(s.volumeM3) || 0), 0);
  const capacityKg = selectedVehicle?.capacityKg || 0;
  const volumeM3 = selectedVehicle?.volumeM3 || 0;
  const isOverweight = capacityKg > 0 && totalWeight > capacityKg;
  const isOvervolume = volumeM3 > 0 && totalVolume > volumeM3;

  const handleMoveUp = (index) => {
    if (index <= 0) return;
    if (stops[index].status === 'DELIVERED' || stops[index - 1].status === 'DELIVERED') return;
    setStops((prev) => {
      const next = [...prev];
      const temp = next[index - 1];
      next[index - 1] = next[index];
      next[index] = temp;
      return next;
    });
    setError(null);
  };

  const handleMoveDown = (index) => {
    if (index >= stops.length - 1) return;
    if (stops[index].status === 'DELIVERED' || stops[index + 1].status === 'DELIVERED') return;
    setStops((prev) => {
      const next = [...prev];
      const temp = next[index + 1];
      next[index + 1] = next[index];
      next[index] = temp;
      return next;
    });
    setError(null);
  };

  const handleDragStart = (e, index) => {
    if (stops[index]?.status === 'DELIVERED') {
      e.preventDefault();
      return;
    }
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleDragOver = (e, index) => {
    if (draggedIndex === null || stops[index]?.status === 'DELIVERED') return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDrop = (e, dropIndex) => {
    e.preventDefault();
    if (
      draggedIndex === null ||
      draggedIndex === dropIndex ||
      stops[draggedIndex]?.status === 'DELIVERED' ||
      stops[dropIndex]?.status === 'DELIVERED'
    ) {
      setDraggedIndex(null);
      setDragOverIndex(null);
      return;
    }

    setStops((prev) => {
      const next = [...prev];
      const [moved] = next.splice(draggedIndex, 1);
      next.splice(dropIndex, 0, moved);
      return next;
    });
    setError(null);
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
  };

  const handleRemoveStop = (orderId) => {
    const target = stops.find((s) => s.id === orderId);
    if (!target || target.status === 'DELIVERED' || stops.length <= 1) return;
    setStops((prev) => prev.filter((s) => s.id !== orderId));
    setError(null);
  };

  const handleAddStop = () => {
    if (!selectedAddOrderId) return;
    const orderToAdd = availablePendingOrders.find((o) => o.id === selectedAddOrderId);
    if (!orderToAdd) return;
    setStops((prev) => [...prev, orderToAdd]);
    setSelectedAddOrderId('');
    setError(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!route) return;
    setError(null);

    if (!vehicleId) {
      setError('Please select a vehicle');
      return;
    }

    if (!driverId) {
      setError('Please select a driver');
      return;
    }

    if (stops.length === 0) {
      setError('Route must have at least one stop');
      return;
    }

    if (isOverweight) {
      setError('Total cargo weight exceeds selected vehicle capacity');
      return;
    }

    if (isOvervolume) {
      setError('Total cargo volume exceeds selected vehicle volume capacity');
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmit(route.id, {
        vehicleId,
        driverId,
        orderIds: stops.map((s) => s.id),
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to update route');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Edit Route Plan"
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
              Vehicle
            </label>
            <select
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              {selectableVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.brand} ({v.licensePlate}) - {v.capacityKg} kg / {v.volumeM3} m3
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
              Assigned Driver
            </label>
            <select
              value={driverId}
              onChange={(e) => setDriverId(e.target.value)}
              disabled={isLoadingDrivers}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer disabled:opacity-50"
            >
              <option value="">-- Select Driver --</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName} {d.phone ? `(${d.phone})` : d.email ? `(${d.email})` : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-slate-500">Total Weight: </span>
            <strong className={isOverweight ? 'text-rose-600' : 'text-slate-900'}>
              {totalWeight.toFixed(1)} / {capacityKg} kg
            </strong>
          </div>
          <div>
            <span className="text-slate-500">Total Volume: </span>
            <strong className={isOvervolume ? 'text-rose-600' : 'text-slate-900'}>
              {totalVolume.toFixed(1)} / {volumeM3} m<sup>3</sup>
            </strong>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-700">
            <span>Stops Sequence ({stops.length})</span>
            <span className="text-[11px] font-normal normal-case text-slate-500">
              Drag stops to reorder or remove undelivered
            </span>
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {stops.map((stop, idx) => {
              const isDelivered = stop.status === 'DELIVERED';
              const canMoveUp = idx > 0 && !isDelivered && stops[idx - 1].status !== 'DELIVERED';
              const canMoveDown = idx < stops.length - 1 && !isDelivered && stops[idx + 1].status !== 'DELIVERED';
              const canRemove = !isDelivered && stops.length > 1;
              const isDragging = draggedIndex === idx;
              const isDragTarget = dragOverIndex === idx && draggedIndex !== idx && !isDelivered;

              return (
                <div
                  key={stop.id}
                  draggable={!isDelivered}
                  onDragStart={(e) => handleDragStart(e, idx)}
                  onDragOver={(e) => handleDragOver(e, idx)}
                  onDrop={(e) => handleDrop(e, idx)}
                  onDragEnd={handleDragEnd}
                  className={`p-2.5 flex items-center justify-between gap-2 text-xs transition-colors ${
                    !isDelivered ? 'cursor-grab active:cursor-grabbing' : ''
                  } ${isDragging ? 'opacity-45 bg-slate-50' : ''} ${
                    isDragTarget ? 'bg-indigo-50 ring-2 ring-inset ring-indigo-400' : ''
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <GripVertical
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isDelivered ? 'text-slate-200' : 'text-slate-400'
                      }`}
                    />
                    <span className="w-5 h-5 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="font-semibold text-slate-900 truncate">{stop.customerName}</p>
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 font-semibold border border-slate-200 shrink-0">
                          {stop.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 truncate">
                        {stop.deliveryAddress} &bull; {stop.weightKg} kg / {stop.volumeM3} m<sup>3</sup>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={!canMoveUp}
                      onClick={() => handleMoveUp(idx)}
                      title="Move stop up"
                      className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!canMoveDown}
                      onClick={() => handleMoveDown(idx)}
                      title="Move stop down"
                      className="p-1 rounded hover:bg-slate-100 text-slate-500 disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer disabled:cursor-not-allowed"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!canRemove}
                      onClick={() => handleRemoveStop(stop.id)}
                      title={isDelivered ? 'Delivered stops cannot be removed' : 'Remove stop from route'}
                      className="p-1 rounded hover:bg-rose-50 text-slate-400 hover:text-rose-600 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-slate-400 cursor-pointer disabled:cursor-not-allowed"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
            Add Pending Order to Route
          </label>
          <div className="flex items-center gap-2">
            <select
              value={selectedAddOrderId}
              onChange={(e) => setSelectedAddOrderId(e.target.value)}
              className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              <option value="">
                {availablePendingOrders.length > 0
                  ? '-- Select pending order to add --'
                  : '-- No matching pending orders available --'}
              </option>
              {availablePendingOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.customerName} ({o.deliveryAddress}) - {o.weightKg} kg / {o.volumeM3} m3
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!selectedAddOrderId}
              onClick={handleAddStop}
              className="gap-1 shrink-0 h-[34px]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
          <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="primary"
            isLoading={isSubmitting}
            disabled={isOverweight || isOvervolume || stops.length === 0}
          >
            Save & Recalculate Route
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default EditRouteModal;
