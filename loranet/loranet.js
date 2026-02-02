const express = require('express');
const router = express.Router();
const { getDeviceStreetlight, testApiConnection } = require('../services/loranetApi');
const { mainPool } = require('../config/database');

// Mock data for testing (remove this when API authentication is resolved)
const mockStreetlightData = {
  "message": {
    "success": true,
    "message": "Device Streetlight data fetched successfully",
    "total_records": 2455,
    "data": [
      {
        "device_name": "OTAA2F9821",
        "device_status": "active",
        "status_power": "OFF",
        "brand": "NULL",
        "model": "NULL",
        "latitude": "2.851843166666667",
        "longitude": "101.70613733333334",
        "light_type": "LED",
        "device_id": "e6633032172f9821",
        "vendor": "Loranet",
        "power_source": "Electric",
        "dim_value": 100
      },
      {
        "device_name": "OTAA2F9822",
        "device_status": "active",
        "status_power": "ON",
        "brand": "NULL",
        "model": "NULL",
        "latitude": "2.851843166666668",
        "longitude": "101.70613733333335",
        "light_type": "LED",
        "device_id": "e6633032172f9822",
        "vendor": "Loranet",
        "power_source": "Electric",
        "dim_value": 80
      }
    ]
  }
};

// Mock endpoint for testing (remove when API is working)
router.get('/mock', (req, res) => {
  res.json({
    success: true,
    message: mockStreetlightData.message.message,
    total_records: mockStreetlightData.message.total_records,
    data: mockStreetlightData.message.data,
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
    note: "This is mock data for testing purposes"
  });
});

// Test Loranet API connection
router.get('/health', async (req, res) => {
  try {
    const result = await testApiConnection();
    res.json(result);
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to test API connection',
      message: error.message,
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
    });
  }
});

// Get streetlight device data
router.get('/streetlight', async (req, res) => {
  try {
    const result = await getDeviceStreetlight();
    // Store the full JSON response in MariaDB
    try {
      await mainPool.execute(
        'INSERT INTO loranet_api_logs (data) VALUES (?)',
        [JSON.stringify(result)]
      );
    } catch (dbErr) {
      console.error('❌ Failed to store Loranet API data in MariaDB:', dbErr.message);
    }
    
    if (result.success) {
      res.json(result);
    } else {
      res.status(result.status || 500).json(result);
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to fetch streetlight data',
      message: error.message,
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
    });
  }
});

// Get streetlight data with caching (optional)
router.get('/streetlight/cached', async (req, res) => {
  try {
    // Simple in-memory cache (in production, use Redis or similar)
    const cacheKey = 'streetlight_data';
    const cacheTimeout = 5 * 60 * 1000; // 5 minutes
    
    // Check if we have cached data
    if (global[cacheKey] && (Date.now() - global[cacheKey].timestamp) < cacheTimeout) {
      return res.json({
        success: true,
        data: global[cacheKey].data,
        cached: true,
        cache_age: Math.floor((Date.now() - global[cacheKey].timestamp) / 1000) + ' seconds',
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
      });
    }
    
    // Fetch fresh data
    const result = await getDeviceStreetlight();
    
    if (result.success) {
      // Cache the result
      global[cacheKey] = {
        data: result.data,
        timestamp: Date.now()
      };
      
      res.json({
        ...result,
        cached: false
      });
    } else {
      res.status(result.status || 500).json(result);
    }
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to fetch streetlight data',
      message: error.message,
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
    });
  }
});

// Clear cache endpoint
router.delete('/streetlight/cache', (req, res) => {
  const cacheKey = 'streetlight_data';
  if (global[cacheKey]) {
    delete global[cacheKey];
    res.json({
      success: true,
      message: 'Cache cleared successfully',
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
    });
  } else {
    res.json({
      success: true,
      message: 'No cache to clear',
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
    });
  }
});

// Get latest stored data from database
router.get('/streetlight/db', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT * FROM loranet_api_logs ORDER BY created_at DESC LIMIT 1'
    );
    
    if (rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'No data found in database',
        message: 'No stored data available'
      });
    }
    
    const storedData = JSON.parse(rows[0].data);
    
    res.json({
      ...storedData,
      source: 'database',
      stored_at: rows[0].created_at,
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
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to fetch data from database',
      message: error.message,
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
    });
  }
});

// Get all stored data from database
router.get('/streetlight/history', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      'SELECT id, created_at, LEFT(data, 200) as data_preview FROM loranet_api_logs ORDER BY created_at DESC LIMIT 10'
    );
    
    res.json({
      success: true,
      message: 'Database history retrieved',
      count: rows.length,
      data: rows,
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
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: 'Failed to fetch history from database',
      message: error.message,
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
    });
  }
});

module.exports = router; 