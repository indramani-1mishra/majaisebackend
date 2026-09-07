const axios = require("axios");
const { GOOGLE_MAPS_API_KEY } = require("../config/serverConfig");

const convertAddressToCordinate = async (address) => {
    if (!address || typeof address !== "string" || address.trim() === "") {
        throw new Error("Invalid address provided for geocoding");
    }

    const cleanAddress = address.trim();

    // 1. Try Google Maps Geocoding API if key is configured
    if (GOOGLE_MAPS_API_KEY) {
        try {
            const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(cleanAddress)}&key=${GOOGLE_MAPS_API_KEY}`;
            const response = await axios.get(url, { timeout: 10000 });
            if (response.data.status === "OK" && response.data.results?.length > 0) {
                const { lat, lng } = response.data.results[0].geometry.location;
                return { latitude: lat, longitude: lng };
            } else {
                console.warn(`[Google Geocode] Status: ${response.data.status} | Error: ${response.data.error_message || "No results found"}`);
            }
        } catch (googleError) {
            console.error("[Google Geocode Error]:", googleError.message);
        }
    } else {
        console.warn("[Geocode] GOOGLE_MAPS_API_KEY is not set in environment variables.");
    }

    // 2. Fallback to OpenStreetMap (Nominatim) if Google Maps fails or key is missing/restricted
    try {
        const osmUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(cleanAddress)}&limit=1`;
        const osmResponse = await axios.get(osmUrl, {
            headers: { "User-Agent": "SafeHand-Healthcare-App/1.0" },
            timeout: 10000
        });
        if (osmResponse.data && osmResponse.data.length > 0) {
            const { lat, lon } = osmResponse.data[0];
            return { latitude: parseFloat(lat), longitude: parseFloat(lon) };
        }
    } catch (osmError) {
        console.error("[OSM Geocode Fallback Error]:", osmError.message);
    }

    throw new Error("Address geocoding failed: Could not determine coordinates for the given address.");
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
            headers: { "User-Agent": "SafeHand-Healthcare-App/1.0" },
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