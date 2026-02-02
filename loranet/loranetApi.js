const axios = require('axios');

// Loranet API Configuration
// Auth: use "Token key:secret" (capital T) per Loranet login: "token": "Token b18698febf514d8:46f0be8118ca7e0"
const LORANET_API_BASE_URL = process.env.LORANET_API_BASE_URL || 'https://dev.api.loranet.my/api';
const LORANET_BEARER_TOKEN = process.env.LORANET_BEARER_TOKEN || 'b18698febf514d8:46f0be8118ca7e0';
const authHeader = LORANET_BEARER_TOKEN.trim().toLowerCase().startsWith('token ')
  ? LORANET_BEARER_TOKEN
  : `Token ${LORANET_BEARER_TOKEN}`;

// Create axios instance with default configuration
const loranetApi = axios.create({
  baseURL: LORANET_API_BASE_URL,
  timeout: 30000, // 30 seconds timeout
  headers: {
    'Authorization': authHeader,
    'Content-Type': 'application/json',
    'Accept': 'application/json'
  }
});

// Request interceptor for logging
loranetApi.interceptors.request.use(
  (config) => {
    console.log(`🌐 Making request to: ${config.method?.toUpperCase()} ${config.url}`);
    return config;
  },
  (error) => {
    console.error('❌ Request error:', error.message);
    return Promise.reject(error);
  }
);

// Response interceptor for logging
loranetApi.interceptors.response.use(
  (response) => {
    console.log(`✅ Response received: ${response.status} ${response.statusText}`);
    return response;
  },
  (error) => {
    console.error('❌ Response error:', error.response?.status, error.response?.statusText);
    return Promise.reject(error);
  }
);

// Get device streetlight data
async function getDeviceStreetlight() {
  try {
    const response = await loranetApi.get('/method/loranet_technologies.api.get_device_streetlight_loranet_v2');
    
    // Handle the API response format
    const apiResponse = response.data;
    
    return {
      success: true,
      message: apiResponse.message?.message || 'Device Streetlight data fetched successfully',
      total_records: apiResponse.message?.total_records || 0,
      data: apiResponse.message?.data || [],
      timestamp: new Date().toLocaleString('en-MY', { 
        timeZone: 'Asia/Kuala_Lumpur',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      }),
      status: response.status
    };
  } catch (error) {
    console.error('❌ Error fetching streetlight data:', error.message);
    
    return {
      success: false,
      error: error.response?.data?.message || error.message,
      status: error.response?.status || 500,
      timestamp: new Date().toLocaleString('en-MY', { 
        timeZone: 'Asia/Kuala_Lumpur',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      })
    };
  }
}

// Test API connection
async function testApiConnection() {
  try {
    const response = await loranetApi.get('/method/loranet_technologies.api.get_device_streetlight_loranet_v2');
    const apiResponse = response.data;
    
    return {
      success: true,
      message: apiResponse.message?.message || 'API connection successful',
      total_records: apiResponse.message?.total_records || 0,
      status: response.status,
      timestamp: new Date().toLocaleString('en-MY', { 
        timeZone: 'Asia/Kuala_Lumpur',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      })
    };
  } catch (error) {
    return {
      success: false,
      message: 'API connection failed',
      error: error.response?.data?.message || error.message,
      status: error.response?.status || 500,
      timestamp: new Date().toLocaleString('en-MY', { 
        timeZone: 'Asia/Kuala_Lumpur',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      })
    };
  }
}

module.exports = {
  getDeviceStreetlight,
  testApiConnection,
  loranetApi
}; 