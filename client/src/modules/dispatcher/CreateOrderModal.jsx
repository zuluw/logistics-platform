import { useState, useEffect } from 'react';
import { Modal, Button, Input } from '../../components/index.js';

const EMPTY_FORM = {
  customerName: '',
  customerPhone: '',
  deliveryAddress: '',
  weightKg: '',
  volumeM3: '',
  latitude: '',
  longitude: '',
  timeWindowStart: '',
  timeWindowEnd: '',
  status: 'PENDING',
};

export function CreateOrderModal({ isOpen, onClose, onSubmit, initialCoords, orderToEdit = null }) {
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const isEditMode = Boolean(orderToEdit);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);

    if (orderToEdit) {
      setFormData({
        customerName: orderToEdit.customerName || '',
        customerPhone: orderToEdit.customerPhone || '',
        deliveryAddress: orderToEdit.deliveryAddress || '',
        weightKg: orderToEdit.weightKg !== undefined ? String(orderToEdit.weightKg) : '',
        volumeM3: orderToEdit.volumeM3 !== undefined ? String(orderToEdit.volumeM3) : '',
        latitude: orderToEdit.latitude !== undefined ? String(orderToEdit.latitude) : '',
        longitude: orderToEdit.longitude !== undefined ? String(orderToEdit.longitude) : '',
        timeWindowStart: orderToEdit.timeWindowStart || '',
        timeWindowEnd: orderToEdit.timeWindowEnd || '',
        status: orderToEdit.status || 'PENDING',
      });
    } else {
      setFormData({
        ...EMPTY_FORM,
        latitude: initialCoords?.lat ? String(initialCoords.lat) : '',
        longitude: initialCoords?.lng ? String(initialCoords.lng) : '',
      });
    }
  }, [isOpen, orderToEdit, initialCoords]);

  const handleChange = (e) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const payload = {
        customerName: formData.customerName.trim(),
        customerPhone: formData.customerPhone.trim(),
        deliveryAddress: formData.deliveryAddress.trim(),
        weightKg: Number(formData.weightKg),
        volumeM3: Number(formData.volumeM3),
        latitude: Number(formData.latitude),
        longitude: Number(formData.longitude),
        timeWindowStart: formData.timeWindowStart || null,
        timeWindowEnd: formData.timeWindowEnd || null,
      };

      if (isEditMode) {
        payload.status = formData.status;
      }

      if (!payload.customerName || !payload.customerPhone || !payload.deliveryAddress) {
        throw new Error('Please fill in all required customer details');
      }

      if (isNaN(payload.weightKg) || payload.weightKg <= 0) {
        throw new Error('Weight must be a positive number');
      }

      if (isNaN(payload.volumeM3) || payload.volumeM3 <= 0) {
        throw new Error('Volume must be a positive number');
      }

      if (isNaN(payload.latitude) || payload.latitude < -90 || payload.latitude > 90) {
        throw new Error('Latitude must be between -90 and 90');
      }

      if (isNaN(payload.longitude) || payload.longitude < -180 || payload.longitude > 180) {
        throw new Error('Longitude must be between -180 and 180');
      }

      await onSubmit(payload, orderToEdit?.id || null);
      setFormData(EMPTY_FORM);
      onClose();
    } catch (err) {
      setError(err.message || (isEditMode ? 'Failed to update order' : 'Failed to create order'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditMode ? 'Edit Delivery Order' : 'Create New Delivery Order'}
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
            {error}
          </div>
        )}

        {!isEditMode && initialCoords && (
          <div className="rounded-lg bg-indigo-50 border border-indigo-200 p-2.5 text-xs text-indigo-700 flex items-center justify-between">
            <span>Coordinates captured from map click</span>
            <span className="font-mono">{initialCoords.lat}, {initialCoords.lng}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Customer Name"
            name="customerName"
            placeholder="TechnoSphere LLC"
            value={formData.customerName}
            onChange={handleChange}
            required
          />

          <Input
            label="Customer Phone"
            name="customerPhone"
            placeholder="+375291234567"
            value={formData.customerPhone}
            onChange={handleChange}
            required
          />
        </div>

        <Input
          label="Delivery Address"
          name="deliveryAddress"
          placeholder="10 Independence Ave, Minsk"
          value={formData.deliveryAddress}
          onChange={handleChange}
          required
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Weight (kg)"
            name="weightKg"
            type="number"
            step="0.1"
            placeholder="150"
            value={formData.weightKg}
            onChange={handleChange}
            required
          />

          <Input
            label="Volume (m³)"
            name="volumeM3"
            type="number"
            step="0.1"
            placeholder="1.2"
            value={formData.volumeM3}
            onChange={handleChange}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Latitude"
            name="latitude"
            type="number"
            step="0.000001"
            placeholder="53.8961"
            value={formData.latitude}
            onChange={handleChange}
            required
          />

          <Input
            label="Longitude"
            name="longitude"
            type="number"
            step="0.000001"
            placeholder="27.5503"
            value={formData.longitude}
            onChange={handleChange}
            required
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <Input
            label="Time Window Start"
            name="timeWindowStart"
            type="time"
            value={formData.timeWindowStart}
            onChange={handleChange}
          />

          <Input
            label="Time Window End"
            name="timeWindowEnd"
            type="time"
            value={formData.timeWindowEnd}
            onChange={handleChange}
          />
        </div>

        {isEditMode && (
          <div className="w-full space-y-1.5">
            <label htmlFor="order-status-select" className="block text-xs font-semibold uppercase tracking-wider text-slate-700">
              Order Status
            </label>
            <select
              id="order-status-select"
              name="status"
              value={formData.status}
              onChange={handleChange}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer"
            >
              <option value="PENDING">PENDING</option>
              <option value="ASSIGNED">ASSIGNED</option>
              <option value="IN_TRANSIT">IN_TRANSIT</option>
              <option value="DELIVERED">DELIVERED</option>
              <option value="CANCELLED">CANCELLED</option>
            </select>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
          <Button variant="outline" type="button" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" isLoading={isSubmitting}>
            {isEditMode ? 'Save Changes' : 'Create Order'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default CreateOrderModal;
