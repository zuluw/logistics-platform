import { ApiError } from '../common/errors/apiError.js';

const NOMINATIM_BASE_URL = 'https://nominatim.openstreetmap.org';
const USER_AGENT = 'LogisticsPlatformApp/1.0';

export class GeocodingService {
  async geocodeAddress(address) {
    if (!address || address.trim().length < 3) {
      throw ApiError.badRequest('Delivery address is too short for geocoding');
    }

    const url = `${NOMINATIM_BASE_URL}/search?format=json&q=${encodeURIComponent(address.trim())}&limit=1&addressdetails=1`;

    let response;
    try {
      response = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          'Accept-Language': 'en',
        },
      });
    } catch {
      throw ApiError.badRequest('Failed to reach geocoding service. Please provide coordinates manually.');
    }

    if (!response.ok) {
      throw ApiError.badRequest('Geocoding service returned an error. Please provide coordinates manually.');
    }

    let results;
    try {
      results = await response.json();
    } catch {
      throw ApiError.badRequest('Invalid response from geocoding service');
    }

    if (!Array.isArray(results) || results.length === 0) {
      throw ApiError.badRequest(
        'Could not find coordinates for the specified address. Please refine the address or select a point on the map.'
      );
    }

    const match = results[0];
    return {
      latitude: Number(parseFloat(match.lat).toFixed(6)),
      longitude: Number(parseFloat(match.lon).toFixed(6)),
      resolvedAddress: match.display_name || address.trim(),
    };
  }

  async reverseGeocode(latitude, longitude) {
    const url = `${NOMINATIM_BASE_URL}/reverse?format=json&lat=${latitude}&lon=${longitude}&addressdetails=1`;

    let response;
    try {
      response = await fetch(url, {
        headers: {
          'User-Agent': USER_AGENT,
          'Accept-Language': 'en',
        },
      });
    } catch {
      throw ApiError.badRequest('Failed to reach reverse geocoding service');
    }

    if (!response.ok) {
      throw ApiError.badRequest('Reverse geocoding service returned an error');
    }

    let data;
    try {
      data = await response.json();
    } catch {
      throw ApiError.badRequest('Invalid response from reverse geocoding service');
    }

    if (!data || data.error) {
      return `Lat: ${latitude}, Lng: ${longitude}`;
    }

    const addr = data.address || {};
    const city = addr.city || addr.town || addr.village || addr.state || '';
    const road = addr.road || addr.pedestrian || addr.suburb || '';
    const house = addr.house_number || '';

    const parts = [city, road, house].filter(Boolean);
    if (parts.length > 0) {
      return parts.join(', ');
    }

    return data.display_name || `Lat: ${latitude}, Lng: ${longitude}`;
  }
}

export const geocodingService = new GeocodingService();
