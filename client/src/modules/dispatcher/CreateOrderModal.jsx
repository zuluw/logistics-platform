import { useState, useEffect } from 'react';
import { Modal, Button, Input } from '../../components/index.js';
import { apiClient } from '../../api/client.js';
import { MapPin, Search } from 'lucide-react';

function getTodayDateInput() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const EMPTY_FORM = {
  customerName: '',
  customerPhone: '',
  customerEmail: '',
  deliveryAddress: '',
  weightKg: '',
  volumeM3: '',
  latitude: '',
  longitude: '',
  deliveryDate: '',
  timeWindowStart: '',
  timeWindowEnd: '',
  status: 'PENDING',
};

export function CreateOrderModal({ isOpen, onClose, onSubmit, initialCoords, orderToEdit = null }) {
  const [formData, setFormData] = useState(EMPTY_FORM);
  const [coordsDirty, setCoordsDirty] = useState(false);
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGeocoding, setIsGeocoding] = useState(false);

  const isEditMode = Boolean(orderToEdit);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setCoordsDirty(false);

    if (orderToEdit) {
      setFormData({
        customerName: orderToEdit.customerName || '',
        customerPhone: orderToEdit.customerPhone || '',
        customerEmail: orderToEdit.customerEmail || '',
        deliveryAddress: orderToEdit.deliveryAddress || '',
        weightKg: orderToEdit.weightKg !== undefined ? String(orderToEdit.weightKg) : '',
        volumeM3: orderToEdit.volumeM3 !== undefined ? String(orderToEdit.volumeM3) : '',
        latitude: orderToEdit.latitude !== undefined ? String(orderToEdit.latitude) : '',
        longitude: orderToEdit.longitude !== undefined ? String(orderToEdit.longitude) : '',
        deliveryDate: orderToEdit.deliveryDate
          ? String(orderToEdit.deliveryDate).slice(0, 10)
          : getTodayDateInput(),
        timeWindowStart: orderToEdit.timeWindowStart || '',
        timeWindowEnd: orderToEdit.timeWindowEnd || '',
        status: orderToEdit.status || 'PENDING',
      });
    } else {
      const hasInitialCoords = Boolean(initialCoords?.lat && initialCoords?.lng);
      setFormData({
        ...EMPTY_FORM,
        deliveryDate: getTodayDateInput(),
        latitude: hasInitialCoords ? String(initialCoords.lat) : '',
        longitude: hasInitialCoords ? String(initialCoords.lng) : '',
      });

      if (hasInitialCoords) {
        setIsGeocoding(true);
        apiClient
          .get(`/orders/reverse-geocode?lat=${initialCoords.lat}&lng=${initialCoords.lng}`)
          .then((res) => {
            if (res?.address) {
              setFormData((prev) => ({
                ...prev,
                deliveryAddress: prev.deliveryAddress || res.address,
              }));
            }
          })
          .catch(() => {})
          .finally(() => {
            setIsGeocoding(false);
          });
      }
    }
  }, [isOpen, orderToEdit, initialCoords]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'deliveryAddress') {
      setCoordsDirty(false);
    } else if (name === 'latitude' || name === 'longitude') {
      setCoordsDirty(true);
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleLookupCoords = async () => {
    const address = formData.deliveryAddress.trim();
    if (address.length < 3) {
      setError('Enter at least 3 characters of the address to find coordinates');
      return;
    }

    setError(null);
    setIsGeocoding(true);
    try {
      const res = await apiClient.get(`/orders/geocode?address=${encodeURIComponent(address)}`);
      setFormData((prev) => ({
        ...prev,
        latitude: String(res.latitude),
        longitude: String(res.longitude),
      }));
      setCoordsDirty(true);
    } catch (err) {
      setError(err.message || 'Could not locate coordinates for this address');
    } finally {
      setIsGeocoding(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const addressTrimmed = formData.deliveryAddress.trim();
      const emailTrimmed = formData.customerEmail.trim();
      const hasLat = formData.latitude.trim() !== '';
      const hasLng = formData.longitude.trim() !== '';

      if (hasLat !== hasLng) {
        throw new Error('Please provide both latitude and longitude, or leave both empty to auto-detect from address');
      }

      if (!addressTrimmed && !hasLat) {
        throw new Error('Please enter a delivery address or coordinates');
      }

      if (isEditMode && addressTrimmed.length < 3) {
        throw new Error('Delivery address must be at least 3 characters long');
      }

      if (addressTrimmed && addressTrimmed.length < 3) {
        throw new Error('Delivery address must be at least 3 characters long');
      }

      let latNum = hasLat ? Number(formData.latitude) : null;
      let lngNum = hasLng ? Number(formData.longitude) : null;

      if (hasLat && (isNaN(latNum) || latNum < -90 || latNum > 90)) {
        throw new Error('Latitude must be between -90 and 90');
      }

      if (hasLng && (isNaN(lngNum) || lngNum < -180 || lngNum > 180)) {
        throw new Error('Longitude must be between -180 and 180');
      }

      if (isEditMode && addressTrimmed !== (orderToEdit.deliveryAddress || '').trim() && !coordsDirty) {
        latNum = null;
        lngNum = null;
      }

      if (!formData.deliveryDate || !/^\d{4}-\d{2}-\d{2}$/.test(formData.deliveryDate)) {
        throw new Error('Please select a valid delivery date');
      }

      if (emailTrimmed && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrimmed)) {
        throw new Error('Please enter a valid customer email address');
      }

      const payload = {
        customerName: formData.customerName.trim(),
        customerPhone: formData.customerPhone.trim(),
        customerEmail: emailTrimmed || null,
        deliveryAddress: addressTrimmed || null,
        weightKg: Number(formData.weightKg),
        volumeM3: Number(formData.volumeM3),
        latitude: latNum,
        longitude: lngNum,
        deliveryDate: formData.deliveryDate,
        timeWindowStart: formData.timeWindowStart || null,
        timeWindowEnd: formData.timeWindowEnd || null,
      };

      if (isEditMode) {
        payload.status = formData.status;
      }

      if (payload.customerName.length < 2 || !/\p{L}/u.test(payload.customerName)) {
        throw new Error('Customer name must be at least 2 characters and contain at least one letter');
      }

      const phoneDigitsCount = payload.customerPhone.replace(/\D/g, '').length;
      if (
        !/^\+?[\d\s\-()]{7,20}$/.test(payload.customerPhone) ||
        phoneDigitsCount < 7 ||
        phoneDigitsCount > 15
      ) {
        throw new Error('Please enter a valid phone number (7-15 digits, e.g. +375291234567)');
      }

      if (isNaN(payload.weightKg) || payload.weightKg <= 0) {
        throw new Error('Weight must be a positive number');
      }

      if (isNaN(payload.volumeM3) || payload.volumeM3 <= 0) {
        throw new Error('Volume must be a positive number');
      }

      if (payload.timeWindowStart && payload.timeWindowEnd && payload.timeWindowStart > payload.timeWindowEnd) {
        throw new Error('Time window start must be earlier than or equal to end');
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
            <span className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5" />
              <span>Coordinates captured from map click</span>
            </span>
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
            type="tel"
            placeholder="+375291234567"
            value={formData.customerPhone}
            onChange={handleChange}
            required
          />
        </div>

        <Input
          label="Customer Email (Optional, for delivery receipt)"
          name="customerEmail"
          type="email"
          placeholder="orders@technosphera.by"
          value={formData.customerEmail}
          onChange={handleChange}
        />

        <div className="space-y-1.5">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Input
                label="Delivery Address (Auto-detects coordinates if left blank below)"
                name="deliveryAddress"
                placeholder={isGeocoding ? 'Resolving address from map...' : 'Minsk, Nezavisimosti Ave 10'}
                value={formData.deliveryAddress}
                onChange={handleChange}
              />
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={handleLookupCoords}
              isLoading={isGeocoding}
              className="shrink-0 h-[38px] gap-1.5 text-xs"
              title="Find coordinates by address"
            >
              <Search className="h-3.5 w-3.5" />
              <span>Find Coords</span>
            </Button>
          </div>
        </div>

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
            label="Latitude (Optional)"
            name="latitude"
            type="number"
            step="0.000001"
            placeholder="Auto-filled from address"
            value={formData.latitude}
            onChange={handleChange}
          />

          <Input
            label="Longitude (Optional)"
            name="longitude"
            type="number"
            step="0.000001"
            placeholder="Auto-filled from address"
            value={formData.longitude}
            onChange={handleChange}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <Input
            label="Delivery Date"
            name="deliveryDate"
            type="date"
            value={formData.deliveryDate}
            onChange={handleChange}
            required
          />

          <Input
            label="Window Start"
            name="timeWindowStart"
            type="time"
            value={formData.timeWindowStart}
            onChange={handleChange}
          />

          <Input
            label="Window End"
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
          <Button variant="primary" type="submit" isLoading={isSubmitting || isGeocoding}>
            {isEditMode ? 'Save Changes' : 'Create Order'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export default CreateOrderModal;
