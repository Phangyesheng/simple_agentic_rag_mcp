# 🏥 Doctor Helper MCP Server

A comprehensive **Model Control Protocol (MCP) server** that provides healthcare professionals with access to multiple clinical consultation tools and Singapore medical guidelines through LM Studio.

## 🎯 What This Does

**Doctor Helper MCP** connects LM Studio to a multi-disciplinary healthcare support system, enabling doctors to:

- **🩺 Access Singapore ACE Guidelines** - RAG-enabled clinical guidelines database
- **💊 Consult Clinical Pharmacist** - Medication management and drug interactions *(coming soon)*
- **🥗 Consult Registered Dietitian** - Nutritional assessments and meal planning *(coming soon)*
- **👥 Consult Medical Social Worker** - Psychosocial support and discharge planning *(coming soon)*
- **👩‍⚕️ Consult PCN Nurse** - Care coordination and patient education *(coming soon)*

## 🚀 Quick Start

### Prerequisites

- **Docker** and **Docker Compose** installed
- **OpenAI API key** with Assistant API access
- **OpenAI Assistant ID** (pre-configured with Singapore ACE guidelines)
- **LM Studio** installed and configured

### 1. Clone & Setup

```bash
# Clone the repository
git clone <your-repo-url>
cd ace_guideline_agent_mcp

# Create environment file
cp .env.example .env
```

### 2. Configure Environment

Edit `.env` with your OpenAI credentials:

```env
OPENAI_API_KEY=sk-proj-your-api-key-here
OPENAI_ASSISTANT_ID=asst_your-assistant-id-here
PORT=3001
NODE_ENV=production
OPENAI_TIMEOUT=30000
```

### 3. Deploy with Docker

**Option A: One-Command Launch**
```bash
chmod +x start-mcp.sh
./start-mcp.sh
```

**Option B: Manual Docker**
```bash
docker-compose up -d --build
```

### 4. Configure LM Studio

Add to your LM Studio MCP servers configuration:

```json
{
  "mcpServers": {
    "doctor-helper": {
      "url": "http://localhost:3001",
      "headers": {}
    }
  }
}
```

### 5. Test Connection

```bash
# Health check
curl http://localhost:3001/health

# Server info
curl http://localhost:3001/
```

## 🛠️ Available Healthcare Tools

### 1. **ace-guideline** ✅ *Fully Implemented*
- **Purpose**: Singapore ACE (Academic Clinical Excellence) clinical guidelines
- **Technology**: RAG-enabled search of comprehensive medical guidelines
- **Use Cases**: Clinical protocols, diagnostic criteria, treatment guidelines
- **Response Time**: 10-30 seconds (complex medical database search)

**Example Query:**
```
Patient: 65-year-old male with Type 2 diabetes, hypertension, presenting with chest pain. 
Current medications: Metformin 1000mg BD, Amlodipine 5mg OD. 
BP: 150/90, HbA1c: 8.2%, no known allergies.
```

### 2. **pharmacist-helper** 🚧 *Placeholder*
- **Purpose**: Clinical pharmacy consultation for medication management
- **Planned Features**: Drug interactions, dosing optimization, pharmaceutical care plans
- **Use Cases**: Medication reviews, renal/hepatic adjustments, therapeutic monitoring

### 3. **dietician-helper** 🚧 *Placeholder*
- **Purpose**: Registered dietitian consultation for nutritional care
- **Planned Features**: Dietary assessments, therapeutic nutrition, meal planning
- **Use Cases**: Nutritional evaluations, disease-specific diets, supplement recommendations

### 4. **social-worker-helper** 🚧 *Placeholder*
- **Purpose**: Medical social worker consultation for psychosocial support
- **Planned Features**: Discharge planning, community resources, crisis intervention
- **Use Cases**: Psychosocial assessments, family support, care transitions

### 5. **pcn-nurse-helper** 🚧 *Placeholder*
- **Purpose**: Primary Care Network nurse consultation for care coordination
- **Planned Features**: Patient education, chronic disease management, health screening
- **Use Cases**: Care coordination, patient education, community health initiatives

## 📖 Usage Examples

### Complete Patient Profile (Recommended)
```
Send this to LM Studio with the ace-guideline tool:

Patient: 45-year-old female, BMI 28, presenting with polyuria and polydipsia for 3 weeks. 
FPG: 8.5 mmol/L. Family history of T2DM. No current medications.
Physical exam: BP 140/85, no diabetic complications noted.
```

### Specific Guideline Questions
```
- "What are Singapore ACE guidelines for managing acute chest pain in primary care?"
- "First-line antihypertensive medications for diabetic patients per Singapore guidelines?"
- "Screening protocols for diabetic complications in Singapore primary care?"
```

### Future Multi-Professional Consultations
```
- "Need pharmacist consultation for drug interactions in elderly patient on 8 medications"
- "Require dietitian assessment for patient with diabetes and CKD stage 3"
- "Social work consultation needed for elderly patient living alone post-stroke"
```

## 🐳 Docker Management

### Start/Stop Server
```bash
# Start server
./start-mcp.sh

# Stop server  
./start-mcp.sh stop

# Restart server
./start-mcp.sh restart

# View logs
./start-mcp.sh logs

# Check status
./start-mcp.sh status
```

### Manual Docker Commands
```bash
# Build and start
docker-compose up -d --build

# View logs
docker-compose logs -f doctor-helper-mcp

# Stop and remove
docker-compose down

# Health check
curl http://localhost:3001/health
```

## 🔧 Development Setup

### Local Development (without Docker)

1. **Install Dependencies**
```bash
npm install
```

2. **Set Environment Variables**
```bash
cp .env.example .env
# Edit .env with your OpenAI credentials
```

3. **Run Server**
```bash
node lm_studio_jsonrpc_mcp.js
```

### Project Structure
```
doctor-helper-mcp/
├── 📄 .env.example              # Environment template
├── 📄 .gitignore                # Git ignore rules
├── 📄 .dockerignore             # Docker ignore rules
├── 📄 docker-compose.yml        # Docker orchestration
├── 📄 Dockerfile               # Container definition
├── 📄 DOCKER.md                # Docker deployment guide
├── 📄 lm_studio_jsonrpc_mcp.js # 🔥 Main MCP server
├── 📄 package.json             # Node.js dependencies
├── 📄 README.md                # This file
└── 📄 start-mcp.sh             # Easy launcher script
```

## 🛡️ Security & Best Practices

### Environment Security
- ✅ **Never commit `.env` files** - Use `.env.example` as template
- ✅ **Rotate API keys regularly**
- ✅ **Use environment-specific configurations**
- ✅ **Monitor API usage and costs**

### Docker Security  
- ✅ **Non-root user** execution in containers
- ✅ **Minimal Alpine Linux** base image
- ✅ **Health monitoring** and automatic restarts
- ✅ **Network isolation** with Docker networks

## 🔍 Troubleshooting

### Common Issues

**Server won't start:**
```bash
# Check Docker status
docker-compose ps

# View detailed logs
docker-compose logs doctor-helper-mcp

# Rebuild with no cache
docker-compose build --no-cache
```

**LM Studio connection issues:**
- Verify server is running: `curl http://localhost:3001/health`
- Check port mapping in `docker-compose.yml`
- Ensure MCP server configuration in LM Studio matches server URL

**OpenAI API errors:**
- Verify API key is valid and has Assistant API access
- Check Assistant ID exists and is accessible
- Monitor API rate limits and quotas

**Slow responses from ace-guideline:**
- Normal for complex medical queries (10-30 seconds)
- Be specific in queries for faster results
- Check OpenAI API status if consistently slow

### Port Conflicts
```bash
# Change host port in docker-compose.yml
ports:
  - '3002:3001'  # Use port 3002 instead

# Update LM Studio configuration accordingly
```

### Resource Issues
```bash
# Check container resource usage
docker stats doctor-helper-mcp-server

# Increase memory limits if needed
# Add to docker-compose.yml:
deploy:
  resources:
    limits:
      memory: 1G
```

## 📊 Monitoring & Logs

### Health Monitoring
```bash
# Health endpoint
curl http://localhost:3001/health

# Server info
curl http://localhost:3001/

# Container health
docker-compose ps
```

### Log Analysis
```bash
# Real-time logs
docker-compose logs -f doctor-helper-mcp

# Recent logs
docker-compose logs --tail=50 doctor-helper-mcp

# Debug mode logs (shows all requests/responses)
# Already enabled in production for troubleshooting
```

## 🤝 Contributing

### Adding New Healthcare Tools

1. **Update tools list** in `handleToolsList()` function
2. **Add tool handler** in `handleToolsCall()` switch statement  
3. **Update documentation** in README.md
4. **Test with LM Studio** integration

### Development Workflow

1. **Make changes** to `lm_studio_jsonrpc_mcp.js`
2. **Test locally** with `node lm_studio_jsonrpc_mcp.js`
3. **Test with Docker** using `docker-compose up --build`
4. **Update documentation** as needed
5. **Test LM Studio integration**

## 📝 License

This project is licensed under the MIT License - see the LICENSE file for details.

## 🆘 Support

### Quick Support Commands
```bash
# Server status
./start-mcp.sh status

# View logs
./start-mcp.sh logs  

# Restart server
./start-mcp.sh restart

# Health check
curl http://localhost:3001/health
```

### Getting Help

- **Health Check**: `curl http://localhost:3001/health`
- **Server Logs**: `./start-mcp.sh logs`
- **Container Status**: `docker-compose ps`
- **Rebuild Clean**: `docker-compose build --no-cache`

---

## 🎯 Summary

**Doctor Helper MCP** is a production-ready healthcare consultation system that:

- ✅ **Works out-of-the-box** with Docker deployment
- ✅ **Integrates seamlessly** with LM Studio  
- ✅ **Provides real clinical value** through Singapore ACE guidelines
- ✅ **Scales for future** multi-professional healthcare tools
- ✅ **Follows security best practices** for production deployment

**Get started in 3 steps**: Clone → Configure `.env` → Run `./start-mcp.sh`