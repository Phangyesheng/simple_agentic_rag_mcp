#!/bin/bash

# ACE Guideline MCP Server - Docker Launcher
# This script makes it easy to launch your Singapore ACE guideline MCP server

set -e

echo "🏥 ACE Guideline MCP Server - Docker Launcher"
echo "=============================================="

# Check if Docker is running
if ! docker info >/dev/null 2>&1; then
    echo "❌ Docker is not running. Please start Docker first."
    exit 1
fi

# Check if .env file exists
if [ ! -f .env ]; then
    echo "❌ .env file not found. Please create .env with your OpenAI credentials:"
    echo ""
    echo "OPENAI_API_KEY=your_openai_api_key_here"
    echo "OPENAI_ASSISTANT_ID=your_assistant_id_here"
    echo "PORT=3001"
    echo ""
    exit 1
fi

# Function to start the server
start_server() {
    echo "🚀 Starting ACE Guideline MCP Server..."
    echo "Building Docker image (this may take a moment)..."
    docker-compose up -d --build
    
    echo ""
    echo "⏳ Waiting for server to be ready..."
    sleep 10
    
    # Check if server is healthy
    if docker-compose ps | grep -q "Up (healthy)"; then
        echo "✅ MCP Server is running successfully!"
        echo ""
        echo "📋 Server Details:"
        echo "   • URL: http://localhost:3001"
        echo "   • Health Check: http://localhost:3001/health"
        echo "   • Container: ace-guideline-mcp-server"
        echo ""
        echo "🔧 LM Studio Configuration:"
        echo '   Add this to your MCP servers:'
        echo '   {'
        echo '     "mcpServers": {'
        echo '       "ace-guideline-agent": {'
        echo '         "url": "http://localhost:3001",'
        echo '         "headers": {}'
        echo '       }'
        echo '     }'
        echo '   }'
        echo ""
        echo "📊 View logs: docker-compose logs -f"
        echo "🛑 Stop server: docker-compose down"
    else
        echo "❌ Server failed to start properly. Check logs:"
        docker-compose logs
        exit 1
    fi
}

# Function to stop the server
stop_server() {
    echo "🛑 Stopping ACE Guideline MCP Server..."
    docker-compose down
    echo "✅ Server stopped successfully!"
}

# Function to show status
show_status() {
    echo "📊 ACE Guideline MCP Server Status:"
    echo "=================================="
    docker-compose ps
    echo ""
    if docker-compose ps | grep -q "Up"; then
        echo "🔍 Health Check:"
        curl -f http://localhost:3001/health 2>/dev/null && echo "✅ Server is healthy" || echo "❌ Server is not responding"
    fi
}

# Function to show logs
show_logs() {
    echo "📋 ACE Guideline MCP Server Logs:"
    echo "================================"
    docker-compose logs -f
}

# Parse command line arguments
case "${1:-start}" in
    start)
        start_server
        ;;
    stop)
        stop_server
        ;;
    restart)
        stop_server
        start_server
        ;;
    status)
        show_status
        ;;
    logs)
        show_logs
        ;;
    *)
        echo "Usage: $0 {start|stop|restart|status|logs}"
        echo ""
        echo "Commands:"
        echo "  start   - Start the MCP server (default)"
        echo "  stop    - Stop the MCP server"
        echo "  restart - Restart the MCP server"
        echo "  status  - Show server status"
        echo "  logs    - Show server logs (press Ctrl+C to exit)"
        exit 1
        ;;
esac