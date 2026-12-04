import { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { apiClient } from '../api/client.js';
import { useAuth } from './AuthContext.jsx';
import { useSocket } from './SocketContext.jsx';

const LogisticsContext = createContext(null);

export function LogisticsProvider({ children }) {
  const { isAuthenticated, isDispatcher, isDriver } = useAuth();
  const { socket } = useSocket();

  const [orders, setOrders] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [routes, setRoutes] = useState([]);
  const [activeRoute, setActiveRoute] = useState(null);
  const [lastDeliveryNotification, setLastDeliveryNotification] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchOrders = useCallback(async () => {
    try {
      const firstPage = await apiClient.get('/orders?page=1&limit=100');
      const items = firstPage?.data || firstPage || [];
      const totalPages = firstPage?.meta?.totalPages || 1;

      if (totalPages > 1) {
        const remainingRequests = [];
        for (let page = 2; page <= totalPages; page += 1) {
          remainingRequests.push(apiClient.get(`/orders?page=${page}&limit=100`));
        }
        const remainingResponses = await Promise.all(remainingRequests);
        const remainingItems = remainingResponses.flatMap((res) => res?.data || res || []);
        setOrders([...items, ...remainingItems]);
      } else {
        setOrders(items);
      }
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const fetchVehicles = useCallback(async () => {
    try {
      const data = await apiClient.get('/vehicles');
      setVehicles(data || []);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const fetchRoutes = useCallback(async () => {
    try {
      const data = await apiClient.get('/routes');
      setRoutes(data || []);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const fetchMyActiveRoute = useCallback(async () => {
    try {
      const data = await apiClient.get('/routes/my');
      setActiveRoute(data);
    } catch {
      setActiveRoute(null);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsLoading(true);
    setError(null);
    try {
      if (isDispatcher) {
        await Promise.all([fetchOrders(), fetchVehicles(), fetchRoutes()]);
      } else if (isDriver) {
        await fetchMyActiveRoute();
      }
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated, isDispatcher, isDriver, fetchOrders, fetchVehicles, fetchRoutes, fetchMyActiveRoute]);

  useEffect(() => {
    if (isAuthenticated) {
      refreshAll();
    } else {
      setOrders([]);
      setVehicles([]);
      setRoutes([]);
      setActiveRoute(null);
      setLastDeliveryNotification(null);
    }
  }, [isAuthenticated, refreshAll]);

  useEffect(() => {
    if (!socket) return;

    const handleRouteCreated = (newRoute) => {
      setRoutes((prev) => [newRoute, ...prev.filter((r) => r.id !== newRoute.id)]);
      fetchOrders();
      fetchVehicles();
    };

    const handleRouteAssigned = (assignedRoute) => {
      setActiveRoute(assignedRoute);
    };

    const handleRouteUpdated = (updatedRoute) => {
      setRoutes((prev) =>
        prev.map((r) => (r.id === updatedRoute.id ? updatedRoute : r))
      );
      setActiveRoute((prev) =>
        prev && prev.id === updatedRoute.id ? updatedRoute : prev
      );
      if (isDispatcher) {
        fetchOrders();
        fetchVehicles();
      }
    };

    const handleRouteCancelled = ({ routeId }) => {
      setRoutes((prev) => prev.filter((r) => r.id !== routeId));
      setActiveRoute((prev) => (prev && prev.id === routeId ? null : prev));
      if (isDispatcher) {
        fetchRoutes();
        fetchOrders();
        fetchVehicles();
      } else if (isDriver) {
        fetchMyActiveRoute();
      }
    };

    const handleRouteVehicleUpdated = (updatedRoute) => {
      setActiveRoute((prev) => {
        if (!prev || prev.id !== updatedRoute.id) return prev;
        return {
          ...prev,
          vehicle: updatedRoute.vehicle,
          vehicleId: updatedRoute.vehicleId,
        };
      });

      setRoutes((prev) =>
        prev.map((r) =>
          r.id === updatedRoute.id
            ? { ...r, vehicle: updatedRoute.vehicle, vehicleId: updatedRoute.vehicleId }
            : r
        )
      );

      fetchVehicles();
    };

    const handleOrderStatusChanged = ({
      routeId,
      pointId,
      status,
      actualArrival,
      isCompleted,
      routeStatus,
      deliveryNotification,
    }) => {
      setRoutes((prev) =>
        prev.map((r) => {
          if (r.id !== routeId) return r;
          return {
            ...r,
            status: isCompleted ? routeStatus || 'COMPLETED' : r.status,
            routePoints: r.routePoints.map((p) =>
              p.id === pointId
                ? {
                    ...p,
                    actualArrival: actualArrival ?? p.actualArrival,
                    order: { ...p.order, status },
                  }
                : p
            ),
          };
        })
      );

      setActiveRoute((prev) => {
        if (!prev || prev.id !== routeId) return prev;
        return {
          ...prev,
          status: isCompleted ? routeStatus || 'COMPLETED' : prev.status,
          routePoints: prev.routePoints.map((p) =>
            p.id === pointId
              ? {
                  ...p,
                  actualArrival: actualArrival ?? p.actualArrival,
                  order: { ...p.order, status },
                }
              : p
          ),
        };
      });

      if (deliveryNotification?.recipient) {
        setLastDeliveryNotification(deliveryNotification);
      }

      fetchOrders();
      if (isCompleted) {
        fetchVehicles();
      }
    };

    socket.on('route:created', handleRouteCreated);
    socket.on('route:assigned', handleRouteAssigned);
    socket.on('route:updated', handleRouteUpdated);
    socket.on('route:cancelled', handleRouteCancelled);
    socket.on('route:vehicle_updated', handleRouteVehicleUpdated);
    socket.on('order:status_changed', handleOrderStatusChanged);

    return () => {
      socket.off('route:created', handleRouteCreated);
      socket.off('route:assigned', handleRouteAssigned);
      socket.off('route:updated', handleRouteUpdated);
      socket.off('route:cancelled', handleRouteCancelled);
      socket.off('route:vehicle_updated', handleRouteVehicleUpdated);
      socket.off('order:status_changed', handleOrderStatusChanged);
    };
  }, [socket, isDispatcher, isDriver, fetchOrders, fetchVehicles, fetchRoutes, fetchMyActiveRoute]);

  const dismissDeliveryNotification = useCallback(() => {
    setLastDeliveryNotification(null);
  }, []);

  const createOrder = useCallback(async (orderData) => {
    const newOrder = await apiClient.post('/orders', orderData);
    setOrders((prev) => [newOrder, ...prev]);
    return newOrder;
  }, []);

  const updateOrder = useCallback(async (orderId, orderData) => {
    const updatedOrder = await apiClient.patch(`/orders/${orderId}`, orderData);
    setOrders((prev) => prev.map((o) => (o.id === orderId ? updatedOrder : o)));
    return updatedOrder;
  }, []);

  const deleteOrder = useCallback(async (orderId) => {
    await apiClient.delete(`/orders/${orderId}`);
    setOrders((prev) => prev.filter((o) => o.id !== orderId));
  }, []);

  const updateVehicle = useCallback(
    async (vehicleId, vehicleData) => {
      const updatedVehicle = await apiClient.patch(`/vehicles/${vehicleId}`, vehicleData);
      await fetchVehicles();
      return updatedVehicle;
    },
    [fetchVehicles]
  );

  const deleteVehicle = useCallback(async (vehicleId) => {
    await apiClient.delete(`/vehicles/${vehicleId}`);
    setVehicles((prev) => prev.filter((v) => v.id !== vehicleId));
  }, []);

  const calculateRoute = useCallback(async (payload) => {
    return apiClient.post('/routes/calculate', payload);
  }, []);

  const autoAllocateRoute = useCallback(async (payload) => {
    return apiClient.post('/routes/auto-allocate', payload);
  }, []);

  const autoDistributeFleet = useCallback(async (payload) => {
    return apiClient.post('/routes/auto-distribute', payload);
  }, []);

  const createRoute = useCallback(async (payload) => {
    const route = await apiClient.post('/routes', payload);
    return route;
  }, []);

  const updateRoute = useCallback(
    async (routeId, payload) => {
      const updated = await apiClient.patch(`/routes/${routeId}`, payload);
      setRoutes((prev) => prev.map((r) => (r.id === routeId ? updated : r)));
      await Promise.all([fetchOrders(), fetchVehicles()]);
      return updated;
    },
    [fetchOrders, fetchVehicles]
  );

  const updatePointStatus = useCallback(async (routeId, pointId, status) => {
    const updated = await apiClient.patch(`/routes/${routeId}/points/${pointId}`, { status });
    setActiveRoute(updated);
    return updated;
  }, []);

  const reassignRouteVehicle = useCallback(
    async (routeId, vehicleId) => {
      const updated = await apiClient.patch(`/routes/${routeId}/vehicle`, { vehicleId });
      await Promise.all([fetchRoutes(), fetchVehicles()]);
      return updated;
    },
    [fetchRoutes, fetchVehicles]
  );

  const cancelRoute = useCallback(
    async (routeId) => {
      const result = await apiClient.delete(`/routes/${routeId}`);
      await Promise.all([fetchRoutes(), fetchOrders(), fetchVehicles()]);
      return result;
    },
    [fetchRoutes, fetchOrders, fetchVehicles]
  );

  const value = useMemo(
    () => ({
      orders,
      vehicles,
      routes,
      activeRoute,
      lastDeliveryNotification,
      dismissDeliveryNotification,
      isLoading,
      error,
      refreshAll,
      fetchOrders,
      fetchVehicles,
      fetchRoutes,
      fetchMyActiveRoute,
      createOrder,
      updateOrder,
      deleteOrder,
      updateVehicle,
      deleteVehicle,
      calculateRoute,
      autoAllocateRoute,
      autoDistributeFleet,
      createRoute,
      updateRoute,
      updatePointStatus,
      reassignRouteVehicle,
      cancelRoute,
    }),
    [
      orders,
      vehicles,
      routes,
      activeRoute,
      lastDeliveryNotification,
      dismissDeliveryNotification,
      isLoading,
      error,
      refreshAll,
      fetchOrders,
      fetchVehicles,
      fetchRoutes,
      fetchMyActiveRoute,
      createOrder,
      updateOrder,
      deleteOrder,
      updateVehicle,
      deleteVehicle,
      calculateRoute,
      autoAllocateRoute,
      autoDistributeFleet,
      createRoute,
      updateRoute,
      updatePointStatus,
      reassignRouteVehicle,
      cancelRoute,
    ]
  );

  return <LogisticsContext.Provider value={value}>{children}</LogisticsContext.Provider>;
}

export function useLogistics() {
  const context = useContext(LogisticsContext);
  if (!context) {
    throw new Error('useLogistics must be used within a LogisticsProvider');
  }
  return context;
}

export default LogisticsContext;
