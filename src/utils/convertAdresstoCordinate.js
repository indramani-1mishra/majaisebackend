const axios = require("axios");
const { GOOGLE_MAPS_API_KEY } = require("../config/serverConfig");


const convertAddressToCordinate = async (address) => {
    try {
        const response = await axios.get(`https://maps.googleapis.com/maps/api/geocode/json?address=${address}&key=${GOOGLE_MAPS_API_KEY}`);
        if (response.data.status === "OK") {
            const { lat, lng } = response.data.results[0].geometry.location;
            return { latitude: lat, longitude: lng };
        } else {
            throw new Error("Address not found");
        }
    } catch (error) {
        throw error;
    }
}

const convertCordinateToAddress = async (lat, lng) => {
    try {
        const response = await axios.get(`https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${GOOGLE_MAPS_API_KEY}`);
        if (response.data.status === "OK") {
            const address = response.data.results[0].formatted_address;
            return address;
        } else {
            throw new Error("Cordinate not found");
        }
    } catch (error) {
        throw error;
    }
}

module.exports = { convertAddressToCordinate, convertCordinateToAddress };