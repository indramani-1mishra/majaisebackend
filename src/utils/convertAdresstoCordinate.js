const axios = require("axios");
const { GOOGLE_MAPS_API_KEY } = require("../config/serverConfig");

const queryGeocodeCandidate = async (query) => {
    if (!query || typeof query !== "string" || query.trim() === "") return null;
    const cleanQuery = query.trim();

    // 1. Try Google Maps Geocoding API if key is available
    if (GOOGLE_MAPS_API_KEY) {
        try {
            const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(cleanQuery)}&key=${GOOGLE_MAPS_API_KEY}`;
            const response = await axios.get(url, { timeout: 8000 });
            if (response.data.status === "OK" && response.data.results?.length > 0) {
                const { lat, lng } = response.data.results[0].geometry.location;
                return { latitude: lat, longitude: lng };
            }
        } catch (googleError) {
            console.error("[Google Geocode Error]:", googleError.message);
        }
    }

    // 2. Fallback to OpenStreetMap (Nominatim)
    try {
        const osmUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(cleanQuery)}&limit=1`;
        const osmResponse = await axios.get(osmUrl, {
            headers: { "User-Agent": "MaajaisiCare-Healthcare-App/1.0" },
            timeout: 8000
        });
        if (osmResponse.data && osmResponse.data.length > 0) {
            const { lat, lon } = osmResponse.data[0];
            return { latitude: parseFloat(lat), longitude: parseFloat(lon) };
        }
    } catch (osmError) {
        console.error("[OSM Geocode Error]:", osmError.message);
    }

    return null;
};

const convertAddressToCordinate = async (address) => {
    if (!address || typeof address !== "string" || address.trim() === "") {
        throw new Error("Invalid address provided for geocoding");
    }

    const cleanAddress = address.trim();

    // Generate progressive fallback candidate queries:
    // e.g. "pure chak dharni agai post agai, Sultanpur, 228121"
    const candidates = [cleanAddress];

    if (!cleanAddress.toLowerCase().includes("india")) {
        candidates.unshift(`${cleanAddress}, India`);
    }

    // Extract 6-digit Indian PIN code if present
    const pinMatch = cleanAddress.match(/\b\d{6}\b/);
    const pin = pinMatch ? pinMatch[0] : null;

    // Extract city/comma parts
    const parts = cleanAddress.split(",").map(p => p.trim()).filter(Boolean);

    if (parts.length > 1) {
        // e.g., last 2 parts (city, pincode)
        const cityAndPin = parts.slice(1).join(", ");
        candidates.push(`${cityAndPin}, India`);
        candidates.push(cityAndPin);
    }

    if (pin) {
        candidates.push(`${pin}, India`);
    }

    // Try candidates progressively from most specific to broader area
    for (const query of candidates) {
        const result = await queryGeocodeCandidate(query);
        if (result && result.latitude && result.longitude) {
            return result;
        }
    }

    throw new Error(`Address geocoding failed: Could not determine coordinates for "${cleanAddress}".`);
};

const convertCordinateToAddress = async (lat, lng) => {
    if (lat === undefined || lat === null || lng === undefined || lng === null) {
        throw new Error("Coordinates required for reverse geocoding");
    }

    // 1. Try Google Maps Reverse Geocoding
    if (GOOGLE_MAPS_API_KEY) {
        try {
            const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${GOOGLE_MAPS_API_KEY}`;
            const response = await axios.get(url, { timeout: 10000 });
            if (response.data.status === "OK" && response.data.results?.length > 0) {
                return response.data.results[0].formatted_address;
            } else {
                console.warn(`[Google Reverse Geocode] Status: ${response.data.status} | Error: ${response.data.error_message || "No address found"}`);
            }
        } catch (googleError) {
            console.error("[Google Reverse Geocode Error]:", googleError.message);
        }
    }

    // 2. Fallback to OpenStreetMap Reverse Geocoding
    try {
        const osmUrl = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`;
        const osmResponse = await axios.get(osmUrl, {
            headers: { "User-Agent": "MaajaisiCare-Healthcare-App/1.0" },
            timeout: 10000
        });
        if (osmResponse.data && osmResponse.data.display_name) {
            return osmResponse.data.display_name;
        }
    } catch (osmError) {
        console.error("[OSM Reverse Geocode Fallback Error]:", osmError.message);
    }

    throw new Error("Reverse geocoding failed: Coordinate address not found");
};

module.exports = { convertAddressToCordinate, convertCordinateToAddress };