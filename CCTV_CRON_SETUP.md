# CCTV Snapshot Cron Job Setup

## Overview

The CCTV snapshot cron job automatically fetches snapshots from all CCTV cameras at regular intervals and caches them in memory. This improves performance by:

- **Pre-fetching snapshots** before users request them
- **Reducing API load** by batching requests
- **Faster response times** when users access the CCTV feed page
- **Better reliability** with cached snapshots as fallback

## Current Configuration

### Frontend Auto-Refresh
- **Interval**: 10 minutes (`REFRESH_INTERVAL = 10 * 60 * 1000`)
- **Cache Expiration**: 10 minutes (`MAX_CACHE_AGE = 10 * 60 * 1000`)

### Backend Cron Job (NEW)
- **Default Interval**: 5 minutes (`CCTV_CRON_INTERVAL = 300000`)
- **Status**: Enabled by default (`CCTV_CRON_ENABLED=true`)

## Recommended Cron Frequency

### Option 1: Every 5 Minutes (Recommended)
```env
CCTV_CRON_INTERVAL=300000
```
- **Pros**: Fresh snapshots, good balance between freshness and server load
- **Cons**: More API calls
- **Best for**: Production environments with moderate traffic

### Option 2: Every 10 Minutes (Current Frontend Setting)
```env
CCTV_CRON_INTERVAL=600000
```
- **Pros**: Matches frontend refresh, fewer API calls
- **Cons**: Slightly less fresh snapshots
- **Best for**: Lower traffic or when API has rate limits

### Option 3: Every 2-3 Minutes (High Frequency)
```env
CCTV_CRON_INTERVAL=120000  # 2 minutes
# or
CCTV_CRON_INTERVAL=180000  # 3 minutes
```
- **Pros**: Very fresh snapshots, near real-time
- **Cons**: High server load, more API calls
- **Best for**: Critical monitoring scenarios

### Option 4: Every 15-30 Minutes (Low Frequency)
```env
CCTV_CRON_INTERVAL=900000   # 15 minutes
# or
CCTV_CRON_INTERVAL=1800000  # 30 minutes
```
- **Pros**: Minimal server load
- **Cons**: Less fresh snapshots
- **Best for**: Non-critical monitoring or when API has strict rate limits

## Configuration

### Environment Variables

Add to `.env` file:

```env
# CCTV Snapshot Cron Job Configuration
CCTV_CRON_INTERVAL=300000      # Interval in milliseconds (5 minutes)
CCTV_CRON_ENABLED=true         # Enable/disable cron job
```

### Interval Options

| Interval | Milliseconds | Use Case |
|----------|--------------|----------|
| 1 minute | 60000 | Real-time monitoring (high load) |
| 2 minutes | 120000 | High-frequency updates |
| **5 minutes** | **300000** | **Recommended (balanced)** |
| 10 minutes | 600000 | Matches frontend refresh |
| 15 minutes | 900000 | Moderate updates |
| 30 minutes | 1800000 | Low-frequency updates |

## How It Works

1. **Cron Job Starts**: When backend server starts, cron job begins
2. **Initial Fetch**: Immediately fetches all snapshots on startup
3. **Scheduled Fetches**: Fetches snapshots at configured intervals
4. **Parallel Processing**: Processes 5 devices concurrently to avoid overload
5. **In-Memory Cache**: Stores snapshots in memory for fast access
6. **API Integration**: Frontend can check cache first, then fallback to API

## Benefits

### Performance
- ✅ **Faster page loads**: Snapshots already cached
- ✅ **Reduced latency**: No waiting for API calls
- ✅ **Better UX**: Instant snapshot display

### Reliability
- ✅ **Fallback cache**: If API fails, cached snapshots available
- ✅ **Reduced API load**: Batched requests instead of individual calls
- ✅ **Error resilience**: Continues working even if some devices fail

### Cost Efficiency
- ✅ **Fewer API calls**: Pre-fetched snapshots reduce redundant requests
- ✅ **Optimized batching**: Processes devices in parallel efficiently

## Monitoring

The cron job logs its activity:

```
[CCTV Cron] Starting snapshot fetch for 25 devices...
[CCTV Cron] ✓ c8155800002f - Snapshot cached
[CCTV Cron] ✗ c81558000086 - No image data received
[CCTV Cron] Completed: 23 success, 2 errors in 45000ms
```

## Disabling Cron Job

To disable the cron job temporarily:

```env
CCTV_CRON_ENABLED=false
```

## Manual Trigger

You can manually trigger a snapshot fetch by calling:

```typescript
import { triggerSnapshotFetch } from './jobs/cctv-snapshot-cron';
await triggerSnapshotFetch();
```

Or via API endpoint (if you add it to routes).

## Best Practices

1. **Match Frontend Refresh**: Set cron interval to match or be slightly faster than frontend refresh
2. **Monitor API Limits**: Ensure cron frequency doesn't exceed API rate limits
3. **Adjust Based on Traffic**: Increase frequency during peak hours, decrease during off-hours
4. **Monitor Logs**: Check cron logs regularly for errors or performance issues
5. **Test Intervals**: Start with 10 minutes, then adjust based on needs

## Recommended Setup

For most production environments:

```env
# Backend cron: Fetch every 5 minutes
CCTV_CRON_INTERVAL=300000
CCTV_CRON_ENABLED=true

# Frontend: Refresh every 10 minutes (already configured)
# This ensures cache is always fresh when users visit
```

This setup ensures:
- Snapshots are refreshed every 5 minutes on backend
- Frontend cache (10 min) is always fresh
- Users get instant snapshots from cache
- API load is optimized with batching
