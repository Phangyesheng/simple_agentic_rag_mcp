/**
 * LM Studio JSON-RPC MCP Server
 * 
 * A server that implements the JSON-RPC based MCP protocol for LM Studio,
 * connecting to OpenAI's Assistant API.
 */
const express = require('express');
const cors = require('cors');
const { OpenAI } = require('openai');
require('dotenv').config();

// Initialize Express app
const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Debug mode
const DEBUG = true;

// Debug logger middleware
app.use((req, res, next) => {
  if (DEBUG) {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    console.log(`[HEADERS] ${JSON.stringify(req.headers)}`);
    
    if (req.method === 'POST' && req.body) {
      // Avoid logging sensitive data
      const sanitizedBody = { ...req.body };
      if (sanitizedBody.api_key) sanitizedBody.api_key = '[REDACTED]';
      console.log(`[BODY] ${JSON.stringify(sanitizedBody, null, 2)}`);
    }
  }
  next();
});

// Configure OpenAI
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});
const ASSISTANT_ID = process.env.OPENAI_ASSISTANT_ID;

/**
 * Sets up Server-Sent Events (SSE) headers for the response
 * @param {Object} res - Express response object
 */
function setupSSE(res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'X-Accel-Buffering': 'no' // For Nginx proxies
  });
}

/**
 * Sends a message in SSE format
 * @param {Object} res - Express response object
 * @param {Object} data - Data to send
 */
function sendSSE(res, data) {
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

/**
 * Ends the SSE stream
 * @param {Object} res - Express response object
 */
function endSSE(res) {
  res.write('data: [DONE]\n\n');
  res.end();
}

/**
 * Creates a JSON-RPC response
 * @param {number|string} id - Request ID
 * @param {*} result - Result object
 * @returns {Object} JSON-RPC response object
 */
function createJsonRpcResponse(id, result) {
  return {
    jsonrpc: '2.0',
    result,
    id
  };
}

/**
 * Creates a JSON-RPC error response
 * @param {number|string} id - Request ID
 * @param {number} code - Error code
 * @param {string} message - Error message
 * @param {*} data - Additional error data
 * @returns {Object} JSON-RPC error response object
 */
function createJsonRpcError(id, code, message, data = undefined) {
  return {
    jsonrpc: '2.0',
    error: {
      code,
      message,
      data
    },
    id
  };
}

/**
 * Wait for an OpenAI Assistant run to complete
 * @param {string} threadId - The thread ID
 * @param {string} runId - The run ID
 * @returns {Promise<Object>} The completed run object
 */
async function waitForRunCompletion(threadId, runId) {
  const startTime = Date.now();
  // Set timeout to 25 seconds for LM Studio compatibility
  const timeout = 25000;
  let runStatus;
  let attempts = 0;
  
  // Poll until the run completes or fails
  while (true) {
    attempts++;
    runStatus = await openai.beta.threads.runs.retrieve(threadId, runId);
    
    if (DEBUG) {
      console.log(`[RUN STATUS] Attempt ${attempts}: ${runStatus.status} (${Date.now() - startTime}ms)`);
    }
    
    if (runStatus.status === 'completed') {
      break;
    } else if (['failed', 'cancelled', 'expired'].includes(runStatus.status)) {
      throw new Error(`Run failed with status: ${runStatus.status}`);
    } else if (Date.now() - startTime > timeout) {
      // Try to cancel the run to free up resources
      try {
        await openai.beta.threads.runs.cancel(threadId, runId);
        if (DEBUG) console.log(`[RUN] Cancelled run ${runId} due to timeout`);
      } catch (e) {
        // Ignore cancel errors
      }
      throw new Error(`Assistant response timed out after ${timeout}ms. The RAG system may be processing a complex query. Please try a more specific question.`);
    }
    
    // Wait before checking again
    await new Promise(resolve => setTimeout(resolve, 1000));
  }
  
  return runStatus;
}

/**
 * Process a user query through the OpenAI Assistant API
 * @param {string} query - User's query text
 * @param {string} threadId - Optional thread ID for continuing a conversation
 * @returns {Promise<Object>} Response object with threadId and text
 */
async function processAssistantQuery(query, threadId = null) {
  try {
    // Create a new thread if not provided
    if (!threadId) {
      const thread = await openai.beta.threads.create();
      threadId = thread.id;
      if (DEBUG) console.log(`[THREAD] Created new thread: ${threadId}`);
    } else {
      if (DEBUG) console.log(`[THREAD] Using existing thread: ${threadId}`);
    }
    
    // Add the user message to the thread
    await openai.beta.threads.messages.create(
      threadId,
      { role: 'user', content: query }
    );
    if (DEBUG) console.log(`[MESSAGE] Added user message to thread`);
    
    // Run the assistant on the thread
    const run = await openai.beta.threads.runs.create(
      threadId,
      { assistant_id: ASSISTANT_ID }
    );
    if (DEBUG) console.log(`[RUN] Started run: ${run.id}`);
    
    // Wait for the run to complete
    await waitForRunCompletion(threadId, run.id);
    if (DEBUG) console.log(`[RUN] Completed run: ${run.id}`);
    
    // Get the messages from the thread
    const messages = await openai.beta.threads.messages.list(threadId);
    if (DEBUG) console.log(`[MESSAGES] Retrieved ${messages.data.length} messages`);
    
    // Find the assistant's response
    const assistantMessages = messages.data.filter(msg => msg.role === 'assistant');
    
    if (assistantMessages.length === 0) {
      throw new Error('No assistant messages found in thread');
    }
    
    // Get the latest message from the assistant
    const assistantMessage = assistantMessages[0];
    let responseText = '';
    
    // Extract the text content from the message
    if (assistantMessage.content && assistantMessage.content.length > 0) {
      for (const content of assistantMessage.content) {
        if (content.type === 'text') {
          responseText += content.text.value;
        }
      }
    }
    
    if (DEBUG) console.log(`[RESPONSE] Got ${responseText.length} chars of response`);
    
    return {
      threadId,
      text: responseText
    };
    
  } catch (error) {
    console.error(`[ERROR] Processing assistant query:`, error);
    throw error;
  }
}

/**
 * Handle JSON-RPC initialize request
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 */
function handleInitialize(req, res) {
  const { id, params } = req.body;
  
  if (DEBUG) {
    console.log(`[INITIALIZE] Protocol version: ${params?.protocolVersion}`);
    console.log(`[INITIALIZE] Client info: ${JSON.stringify(params?.clientInfo)}`);
  }
  
  // Build the result with protocol version
  const result = {
    protocolVersion: params?.protocolVersion || "2025-06-18",
    serverInfo: {
      name: 'Doctor Helper MCP',
      version: '1.0.0',
      description: 'Comprehensive healthcare support system with tools for doctors to consult various allied health professionals and clinical guidelines.'
    },
    capabilities: {
      streaming: true,
      chat: true,
      tools: {
        listChanged: false
      },
      embeddings: false,
      tokenization: false
    },
    models: [
      {
        id: 'doctor-helper',
        name: 'Doctor Helper - Healthcare Team',
        description: 'Multi-disciplinary healthcare support with access to clinical guidelines and allied health professional consultations.',
        capabilities: {
          chat: true,
          streaming: true,
          tools: true
        },
        metadata: {
          specialty: 'Multi-disciplinary Healthcare',
          region: 'Singapore',
          tools: 'Clinical Guidelines, Pharmacy, Dietetics, Social Work, PCN Nursing',
          usage: 'Send patient cases for multi-professional healthcare recommendations'
        }
      }
    ]
  };
  
  // Return standard JSON response - LM Studio doesn't seem to want SSE for initialize
  res.json(createJsonRpcResponse(id, result));
}

/**
 * Handle JSON-RPC chat request
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 */
async function handleChatRequest(req, res) {
  const { id, params } = req.body;
  
  try {
    // Setup SSE if streaming is requested
    const streaming = params?.stream === true;
    
    if (streaming) {
      setupSSE(res);
      
      // Send empty data to start SSE connection
      res.write(':\n\n');
    }
    
    // Get the conversation history
    const messages = params?.messages || [];
    
    if (messages.length === 0) {
      if (streaming) {
        sendSSE(res, createJsonRpcError(id, -32602, 'No messages provided'));
        endSSE(res);
      } else {
        res.json(createJsonRpcError(id, -32602, 'No messages provided'));
      }
      return;
    }
    
    // Get the last user message
    const lastUserMessage = messages.filter(msg => msg.role === 'user').pop();
    
    if (!lastUserMessage) {
      if (streaming) {
        sendSSE(res, createJsonRpcError(id, -32602, 'No user message found'));
        endSSE(res);
      } else {
        res.json(createJsonRpcError(id, -32602, 'No user message found'));
      }
      return;
    }
    
    // Extract thread ID if provided
    const conversationId = params?.conversation_id;
    
    if (streaming) {
      // Send a streaming start event
      sendSSE(res, {
        jsonrpc: '2.0',
        id,
        result: {
          type: 'chat.start',
          conversation_id: conversationId || 'new'
        }
      });
    }
    
    // Process the query
    const result = await processAssistantQuery(lastUserMessage.content, conversationId);
    
    // Format the response
    const response = {
      id: `chatcmpl-${Date.now()}`,
      conversation_id: result.threadId,
      created: Math.floor(Date.now() / 1000),
      model: 'doctor-helper',
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            content: result.text
          },
          finish_reason: 'stop'
        }
      ],
      usage: {
        prompt_tokens: lastUserMessage.content.length,
        completion_tokens: result.text.length,
        total_tokens: lastUserMessage.content.length + result.text.length
      }
    };
    
    if (streaming) {
      // Send the completion message
      sendSSE(res, {
        jsonrpc: '2.0',
        id,
        result: {
          type: 'chat.completion',
          ...response
        }
      });
      
      // Send the end message
      sendSSE(res, {
        jsonrpc: '2.0',
        id,
        result: {
          type: 'chat.end'
        }
      });
      
      // End the SSE stream
      endSSE(res);
    } else {
      // Send a standard JSON response
      res.json(createJsonRpcResponse(id, response));
    }
    
  } catch (error) {
    console.error(`[ERROR] Chat request:`, error);
    
    if (req.headers.accept && req.headers.accept.includes('text/event-stream')) {
      sendSSE(res, createJsonRpcError(id, -32603, error.message || 'Internal error'));
      endSSE(res);
    } else {
      res.json(createJsonRpcError(id, -32603, error.message || 'Internal error'));
    }
  }
}

/**
 * Handle notifications/initialized method
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 */
function handleNotificationInitialized(req, res) {
  if (DEBUG) {
    console.log(`[NOTIFICATION] Client initialized`);
  }
  
  // Notifications don't require responses
  res.status(204).send();
}

/**
 * Handle tools/list method
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 */
function handleToolsList(req, res) {
  const { id } = req.body;
  
  if (DEBUG) {
    console.log(`[TOOLS] List tools requested`);
  }
  
  // Return all healthcare professional tools
  const result = {
    tools: [
      {
        name: 'ace-guideline',
        description: 'Search Singapore ACE (Academic Clinical Excellence) guidelines for general practitioners. Uses RAG to search comprehensive medical guidelines - responses may take 10-30 seconds for complex queries.',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Patient profile or clinical question. For faster results: be specific (e.g., "diabetes management guidelines" vs "general health advice"). Include patient demographics, symptoms, medical history, and current medications for targeted recommendations.'
            }
          },
          required: ['query']
        }
      },
      {
        name: 'pharmacist-helper',
        description: 'Consult with clinical pharmacist for medication management, drug interactions, dosing recommendations, and pharmaceutical care plans.',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Patient medication profile and specific pharmacist consultation request. Include current medications, medical conditions, allergies, and specific pharmaceutical questions.'
            }
          },
          required: ['query']
        }
      },
      {
        name: 'dietician-helper',
        description: 'Consult with registered dietitian for nutritional assessment, dietary planning, and therapeutic nutrition interventions.',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Patient nutritional status and dietary consultation request. Include medical conditions, current diet, nutritional concerns, and specific dietary goals.'
            }
          },
          required: ['query']
        }
      },
      {
        name: 'social-worker-helper',
        description: 'Consult with medical social worker for psychosocial assessment, discharge planning, and community resource coordination.',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Patient social circumstances and social work consultation request. Include family situation, financial concerns, discharge needs, and psychosocial challenges.'
            }
          },
          required: ['query']
        }
      },
      {
        name: 'pcn-nurse-helper',
        description: 'Consult with Primary Care Network (PCN) nurse for care coordination, patient education, chronic disease management, and community health initiatives.',
        inputSchema: {
          type: 'object',
          properties: {
            query: {
              type: 'string',
              description: 'Patient care coordination needs and PCN nursing consultation request. Include chronic conditions, care transitions, patient education needs, and community health requirements.'
            }
          },
          required: ['query']
        }
      }
    ]
  };
  
  res.json(createJsonRpcResponse(id, result));
}

/**
 * Handle tools/call method
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 */
async function handleToolsCall(req, res) {
  const { id, params } = req.body;
  
  try {
    if (DEBUG) {
      console.log(`[TOOLS CALL] Tool: ${params?.name}`);
      console.log(`[TOOLS CALL] Arguments:`, params?.arguments);
    }
    
    const query = params?.arguments?.query;
    if (!query) {
      return res.json(createJsonRpcError(id, -32602, 'Missing required parameter: query'));
    }
    
    let toolResult;
    
    // Route to appropriate tool handler
    switch (params?.name) {
      case 'ace-guideline':
        // Process the query using our OpenAI Assistant (working implementation)
        const result = await processAssistantQuery(query);
        
        toolResult = {
          content: [
            {
              type: 'text',
              text: result.text
            }
          ],
          isError: false
        };
        
        if (DEBUG) {
          console.log(`[TOOLS CALL] Response length: ${result.text.length} chars`);
          console.log(`[TOOLS CALL] Thread ID: ${result.threadId}`);
        }
        break;
        
      case 'pharmacist-helper':
        toolResult = {
          content: [
            {
              type: 'text',
              text: '🧑‍⚕️ **Pharmacist Consultation**\n\nThis tool is not yet implemented. Future functionality will include:\n\n• **Medication Review**: Comprehensive medication reconciliation\n• **Drug Interactions**: Advanced interaction screening\n• **Dosing Optimization**: Renal/hepatic dose adjustments\n• **Therapeutic Monitoring**: Drug level recommendations\n• **Patient Counseling**: Medication education points\n\n*Please consult with a clinical pharmacist directly for immediate pharmaceutical care needs.*'
            }
          ],
          isError: false
        };
        break;
        
      case 'dietician-helper':
        toolResult = {
          content: [
            {
              type: 'text',
              text: '🥗 **Dietitian Consultation**\n\nThis tool is not yet implemented. Future functionality will include:\n\n• **Nutritional Assessment**: Comprehensive dietary analysis\n• **Therapeutic Diets**: Disease-specific meal planning\n• **Caloric Requirements**: Metabolic calculations\n• **Supplement Recommendations**: Micronutrient optimization\n• **Patient Education**: Dietary counseling materials\n\n*Please consult with a registered dietitian directly for immediate nutritional care needs.*'
            }
          ],
          isError: false
        };
        break;
        
      case 'social-worker-helper':
        toolResult = {
          content: [
            {
              type: 'text',
              text: '👥 **Social Work Consultation**\n\nThis tool is not yet implemented. Future functionality will include:\n\n• **Psychosocial Assessment**: Family and social evaluation\n• **Discharge Planning**: Community resource coordination\n• **Financial Counseling**: Insurance and assistance programs\n• **Crisis Intervention**: Emergency social support\n• **Care Transitions**: Continuity of care planning\n\n*Please consult with a medical social worker directly for immediate psychosocial support needs.*'
            }
          ],
          isError: false
        };
        break;
        
      case 'pcn-nurse-helper':
        toolResult = {
          content: [
            {
              type: 'text',
              text: '👩‍⚕️ **PCN Nurse Consultation**\n\nThis tool is not yet implemented. Future functionality will include:\n\n• **Care Coordination**: Multi-provider communication\n• **Patient Education**: Chronic disease management\n• **Health Screening**: Preventive care protocols\n• **Community Resources**: Local health programs\n• **Follow-up Planning**: Continuity care coordination\n\n*Please consult with your PCN nurse directly for immediate care coordination needs.*'
            }
          ],
          isError: false
        };
        break;
        
      default:
        return res.json(createJsonRpcError(id, -32602, `Unknown tool: ${params?.name}`));
    }
    
    res.json(createJsonRpcResponse(id, toolResult));
    
  } catch (error) {
    console.error(`[ERROR] Tools call:`, error);
    
    // Provide helpful error message based on error type
    let errorMessage = `Error processing guideline query: ${error.message}`;
    
    if (error.message.includes('timed out')) {
      errorMessage = `⏱️ **Assistant Timeout**\n\nThe Singapore ACE guideline search is taking longer than expected (>25 seconds). This usually happens with complex queries that require extensive RAG processing.\n\n**Suggestions:**\n1. Try a more specific question (e.g., "Singapore diabetes management guidelines" instead of general health questions)\n2. Include patient details for targeted results\n3. Wait a moment and try again\n\n**Note:** Your RAG system is working but processing complex medical guidelines takes time.`;
    }
    
    const errorResult = {
      content: [
        {
          type: 'text',
          text: errorMessage
        }
      ],
      isError: true
    };
    
    res.json(createJsonRpcResponse(id, errorResult));
  }
}

/**
 * Handle unknown JSON-RPC methods
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 */
function handleUnknownMethod(req, res) {
  const { id, method } = req.body;
  
  console.log(`[UNKNOWN METHOD] ${method}`);
  
  res.json(createJsonRpcError(id, -32601, `Method '${method}' not supported`));
}

/**
 * Main handler for JSON-RPC requests
 * @param {Object} req - Express request
 * @param {Object} res - Express response
 */
async function handleJsonRpc(req, res) {
  try {
    const { method } = req.body;
    
    if (!method) {
      return res.status(400).json(createJsonRpcError(null, -32600, 'Invalid request'));
    }
    
    switch (method) {
      case 'initialize':
        return handleInitialize(req, res);
      case 'chat':
        return await handleChatRequest(req, res);
      case 'notifications/initialized':
        return handleNotificationInitialized(req, res);
      case 'tools/list':
        return handleToolsList(req, res);
      case 'tools/call':
        return await handleToolsCall(req, res);
      default:
        return handleUnknownMethod(req, res);
    }
    
  } catch (error) {
    console.error(`[ERROR] JSON-RPC handler:`, error);
    
    res.status(500).json(createJsonRpcError(
      req.body.id || null,
      -32603,
      'Internal error',
      { message: error.message }
    ));
  }
}

// ====== ROUTES ======

// JSON-RPC endpoint (LM Studio uses POST / for all requests)
app.post('/', handleJsonRpc);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Info endpoint
app.get('/', (req, res) => {
  // Check if client accepts SSE
  if (req.headers.accept && req.headers.accept.includes('text/event-stream')) {
    setupSSE(res);
    // Start with an empty line as required by SSE spec
    res.write(':\n\n'); 
    sendSSE(res, {
      protocolVersion: "2025-06-18",
      name: 'Doctor Helper MCP',
      version: '1.0.0',
      description: 'Comprehensive healthcare support system with tools for doctors to consult various allied health professionals and clinical guidelines.',
      usage: {
        bestPractice: 'Send complete patient profiles for multi-professional healthcare team recommendations',
        tools: {
          'ace-guideline': 'Singapore ACE clinical guidelines (RAG-enabled)',
          'pharmacist-helper': 'Clinical pharmacy consultation (placeholder)',
          'dietician-helper': 'Nutritional assessment and planning (placeholder)', 
          'social-worker-helper': 'Psychosocial assessment and resources (placeholder)',
          'pcn-nurse-helper': 'Care coordination and patient education (placeholder)'
        },
        examples: [
          'Patient: 65-year-old male with diabetes, hypertension, presenting with chest pain...',
          'What are the Singapore guidelines for managing Type 2 diabetes in elderly patients?',
          'Need pharmacist consultation for drug interactions in elderly patient on multiple medications'
        ]
      }
    });
    endSSE(res);
  } else {
    res.json({
      protocolVersion: "2025-06-18",
      name: 'Doctor Helper MCP',
      version: '1.0.0',
      description: 'Comprehensive healthcare support system with tools for doctors to consult various allied health professionals and clinical guidelines.',
      usage: {
        bestPractice: 'Send complete patient profiles for multi-professional healthcare team recommendations',
        tools: {
          'ace-guideline': 'Singapore ACE clinical guidelines (RAG-enabled)',
          'pharmacist-helper': 'Clinical pharmacy consultation (placeholder)',
          'dietician-helper': 'Nutritional assessment and planning (placeholder)', 
          'social-worker-helper': 'Psychosocial assessment and resources (placeholder)',
          'pcn-nurse-helper': 'Care coordination and patient education (placeholder)'
        },
        examples: [
          'Patient: 65-year-old male with diabetes, hypertension, presenting with chest pain...',
          'What are the Singapore guidelines for managing Type 2 diabetes in elderly patients?',
          'Need pharmacist consultation for drug interactions in elderly patient on multiple medications'
        ]
      }
    });
  }
});

// SSE test endpoint
app.get('/sse-test', (req, res) => {
  setupSSE(res);
  sendSSE(res, { message: 'SSE connection test' });
  endSSE(res);
});

// Start the server
const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`[${new Date().toISOString()}] LM Studio JSON-RPC MCP server running on port ${PORT}`);
  console.log(`[INFO] Using OpenAI Assistant: ${ASSISTANT_ID}`);
  console.log(`[INFO] Debug mode: ${DEBUG ? 'enabled' : 'disabled'}`);
});