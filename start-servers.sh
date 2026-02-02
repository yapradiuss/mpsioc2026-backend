#!/bin/bash

# Start All Servers Script
# Starts both backend and frontend servers

echo "🚀 Starting all servers..."
echo ""

# Colors
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Get script directories
SCRIPT_DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" && pwd )"
BACKEND_DIR="$SCRIPT_DIR"
FRONTEND_DIR="$(dirname "$SCRIPT_DIR")/mpsepang-shadcn-21112025"

# Function to check if port is in use
check_port() {
    local PORT=$1
    if lsof -ti:$PORT > /dev/null 2>&1; then
        return 0
    else
        return 1
    fi
}

# Check if ports are already in use
if check_port 3001; then
    echo -e "${YELLOW}⚠️  Port 3001 is already in use${NC}"
    echo "   Backend server may already be running"
else
    echo -e "${GREEN}✓ Port 3001 is available${NC}"
fi

if check_port 3000; then
    echo -e "${YELLOW}⚠️  Port 3000 is already in use${NC}"
    echo "   Frontend server may already be running"
else
    echo -e "${GREEN}✓ Port 3000 is available${NC}"
fi

echo ""
echo "📦 Starting Backend Server (Port 3001)..."
cd "$BACKEND_DIR"
npm run ts:dev > backend.log 2>&1 &
BACKEND_PID=$!
echo "   Backend PID: $BACKEND_PID"
echo "   Logs: $BACKEND_DIR/backend.log"

echo ""
echo "📦 Starting Frontend Server (Port 3000)..."
cd "$FRONTEND_DIR"
npm run dev > frontend.log 2>&1 &
FRONTEND_PID=$!
echo "   Frontend PID: $FRONTEND_PID"
echo "   Logs: $FRONTEND_DIR/frontend.log"

echo ""
echo "⏳ Waiting for servers to start..."
sleep 5

# Check server status
echo ""
echo "📊 Server Status:"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

if check_port 3001; then
    echo -e "${GREEN}✅ Backend Server${NC}  - Running on http://localhost:3001"
else
    echo -e "${RED}❌ Backend Server${NC}  - Not running (check backend.log)"
fi

if check_port 3000; then
    echo -e "${GREEN}✅ Frontend Server${NC} - Running on http://localhost:3000"
else
    echo -e "${RED}❌ Frontend Server${NC} - Not running (check frontend.log)"
fi

echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "💡 Tips:"
echo "   - Backend API: http://localhost:3001"
echo "   - Frontend App: http://localhost:3000"
echo "   - View logs: tail -f backend.log or tail -f frontend.log"
echo "   - Stop servers: ./kill-servers.sh"
echo ""
