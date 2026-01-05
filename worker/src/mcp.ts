import * as calendar from './calendar';
import { initiateCiba, checkCibaStatus } from './auth';

interface McpRequest {
  jsonrpc: string;
  method: string;
  params?: Record<string, unknown>;
  id?: string | number;
}

interface McpResponse {
  jsonrpc: string;
  result?: unknown;
  error?: { code: number; message: string };
  id: string | number | null;
}

// Context needed for CIBA operations
export interface CibaContext {
  auth0Domain: string;
  clientId: string;
  clientSecret: string;
  userSub: string;
}

// MCP Tool definitions
export const MCP_TOOLS = [
  {
    name: 'list_calendars',
    description: 'List all calendars the user has access to',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'list_events',
    description: 'List events from a calendar within a time range',
    inputSchema: {
      type: 'object',
      properties: {
        calendarId: {
          type: 'string',
          description: 'Calendar ID (use "primary" for the main calendar)',
          default: 'primary',
        },
        timeMin: {
          type: 'string',
          description: 'Start time in ISO 8601 format (e.g., 2024-01-01T00:00:00Z)',
        },
        timeMax: {
          type: 'string',
          description: 'End time in ISO 8601 format',
        },
        maxResults: {
          type: 'number',
          description: 'Maximum number of events to return',
          default: 10,
        },
      },
      required: [],
    },
  },
  {
    name: 'get_event',
    description: 'Get details of a specific event',
    inputSchema: {
      type: 'object',
      properties: {
        calendarId: {
          type: 'string',
          description: 'Calendar ID',
          default: 'primary',
        },
        eventId: {
          type: 'string',
          description: 'Event ID',
        },
      },
      required: ['eventId'],
    },
  },
  {
    name: 'create_event',
    description: 'Create a new calendar event. Requires user approval via push notification (CIBA). First call initiates approval request and returns auth_req_id. Subsequent calls with auth_req_id check approval status.',
    inputSchema: {
      type: 'object',
      properties: {
        calendarId: {
          type: 'string',
          description: 'Calendar ID',
          default: 'primary',
        },
        summary: {
          type: 'string',
          description: 'Event title',
        },
        description: {
          type: 'string',
          description: 'Event description',
        },
        start: {
          type: 'string',
          description: 'Start time in ISO 8601 format',
        },
        end: {
          type: 'string',
          description: 'End time in ISO 8601 format',
        },
        location: {
          type: 'string',
          description: 'Event location',
        },
        attendees: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of attendee email addresses',
        },
        ciba_auth_req_id: {
          type: 'string',
          description: 'CIBA authorization request ID from previous call. If not provided, initiates new approval request.',
        },
      },
      required: ['summary', 'start', 'end'],
    },
  },
  {
    name: 'update_event',
    description: 'Update an existing calendar event',
    inputSchema: {
      type: 'object',
      properties: {
        calendarId: {
          type: 'string',
          description: 'Calendar ID',
          default: 'primary',
        },
        eventId: {
          type: 'string',
          description: 'Event ID to update',
        },
        summary: {
          type: 'string',
          description: 'New event title',
        },
        description: {
          type: 'string',
          description: 'New event description',
        },
        start: {
          type: 'string',
          description: 'New start time in ISO 8601 format',
        },
        end: {
          type: 'string',
          description: 'New end time in ISO 8601 format',
        },
        location: {
          type: 'string',
          description: 'New event location',
        },
      },
      required: ['eventId'],
    },
  },
  {
    name: 'delete_event',
    description: 'Delete a calendar event',
    inputSchema: {
      type: 'object',
      properties: {
        calendarId: {
          type: 'string',
          description: 'Calendar ID',
          default: 'primary',
        },
        eventId: {
          type: 'string',
          description: 'Event ID to delete',
        },
      },
      required: ['eventId'],
    },
  },
  {
    name: 'search_events',
    description: 'Search for events by query text',
    inputSchema: {
      type: 'object',
      properties: {
        calendarId: {
          type: 'string',
          description: 'Calendar ID',
          default: 'primary',
        },
        query: {
          type: 'string',
          description: 'Search query',
        },
        timeMin: {
          type: 'string',
          description: 'Start time for search range',
        },
        timeMax: {
          type: 'string',
          description: 'End time for search range',
        },
        maxResults: {
          type: 'number',
          description: 'Maximum results',
          default: 10,
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'get_freebusy',
    description: 'Check free/busy status for calendars',
    inputSchema: {
      type: 'object',
      properties: {
        timeMin: {
          type: 'string',
          description: 'Start of time range',
        },
        timeMax: {
          type: 'string',
          description: 'End of time range',
        },
        calendarIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Calendar IDs to check (defaults to primary)',
        },
      },
      required: ['timeMin', 'timeMax'],
    },
  },
  {
    name: 'get_todays_agenda',
    description: "Get today's agenda - all events for today",
    inputSchema: {
      type: 'object',
      properties: {
        calendarId: {
          type: 'string',
          description: 'Calendar ID',
          default: 'primary',
        },
        timezone: {
          type: 'string',
          description: 'Timezone (e.g., America/Los_Angeles)',
        },
      },
      required: [],
    },
  },
  {
    name: 'quick_add',
    description: 'Create an event using natural language (e.g., "Meeting with Bob tomorrow at 3pm")',
    inputSchema: {
      type: 'object',
      properties: {
        calendarId: {
          type: 'string',
          description: 'Calendar ID',
          default: 'primary',
        },
        text: {
          type: 'string',
          description: 'Natural language event description',
        },
      },
      required: ['text'],
    },
  },
];

export async function handleMcpRequest(
  request: McpRequest,
  googleToken?: string,
  cibaContext?: CibaContext
): Promise<McpResponse> {
  const { method, params, id } = request;

  try {
    switch (method) {
      case 'initialize':
        return {
          jsonrpc: '2.0',
          result: {
            protocolVersion: '2024-11-05',
            capabilities: {
              tools: {},
            },
            serverInfo: {
              name: 'google-calendar-mcp',
              version: '1.0.0',
            },
          },
          id: id ?? null,
        };

      case 'tools/list':
        return {
          jsonrpc: '2.0',
          result: { tools: MCP_TOOLS },
          id: id ?? null,
        };

      case 'tools/call':
        if (!googleToken) {
          throw new Error('Google token not available');
        }
        const toolParams = params as { name: string; arguments?: Record<string, unknown> };
        const result = await executeToolCall(toolParams.name, toolParams.arguments || {}, googleToken, cibaContext);
        return {
          jsonrpc: '2.0',
          result: {
            content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
          },
          id: id ?? null,
        };

      case 'ping':
        return {
          jsonrpc: '2.0',
          result: {},
          id: id ?? null,
        };

      default:
        return {
          jsonrpc: '2.0',
          error: { code: -32601, message: `Method not found: ${method}` },
          id: id ?? null,
        };
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return {
      jsonrpc: '2.0',
      error: { code: -32603, message },
      id: id ?? null,
    };
  }
}

// CIBA response types for create_event
interface CibaInitiatedResult {
  status: 'authorization_pending';
  message: string;
  auth_req_id: string;
  expires_in: number;
  interval: number;
  instructions: string;
}

interface CibaApprovedResult {
  status: 'approved';
  event: unknown;
}

interface CibaDeniedResult {
  status: 'denied' | 'expired';
  message: string;
}

type CreateEventResult = CibaInitiatedResult | CibaApprovedResult | CibaDeniedResult | unknown;

async function executeToolCall(
  toolName: string,
  args: Record<string, unknown>,
  googleToken: string,
  cibaContext?: CibaContext
): Promise<unknown> {
  switch (toolName) {
    case 'list_calendars':
      return calendar.listCalendars(googleToken);

    case 'list_events':
      return calendar.listEvents(googleToken, {
        calendarId: (args.calendarId as string) || 'primary',
        timeMin: args.timeMin as string | undefined,
        timeMax: args.timeMax as string | undefined,
        maxResults: (args.maxResults as number) || 10,
      });

    case 'get_event':
      return calendar.getEvent(googleToken, {
        calendarId: (args.calendarId as string) || 'primary',
        eventId: args.eventId as string,
      });

    case 'create_event':
      return handleCreateEventWithCiba(googleToken, args, cibaContext);

    case 'update_event':
      return calendar.updateEvent(googleToken, {
        calendarId: (args.calendarId as string) || 'primary',
        eventId: args.eventId as string,
        summary: args.summary as string | undefined,
        description: args.description as string | undefined,
        start: args.start as string | undefined,
        end: args.end as string | undefined,
        location: args.location as string | undefined,
      });

    case 'delete_event':
      return calendar.deleteEvent(googleToken, {
        calendarId: (args.calendarId as string) || 'primary',
        eventId: args.eventId as string,
      });

    case 'search_events':
      return calendar.searchEvents(googleToken, {
        calendarId: (args.calendarId as string) || 'primary',
        query: args.query as string,
        timeMin: args.timeMin as string | undefined,
        timeMax: args.timeMax as string | undefined,
        maxResults: (args.maxResults as number) || 10,
      });

    case 'get_freebusy':
      return calendar.getFreeBusy(googleToken, {
        timeMin: args.timeMin as string,
        timeMax: args.timeMax as string,
        calendarIds: (args.calendarIds as string[]) || ['primary'],
      });

    case 'get_todays_agenda':
      return calendar.getTodaysAgenda(googleToken, {
        calendarId: (args.calendarId as string) || 'primary',
        timezone: args.timezone as string | undefined,
      });

    case 'quick_add':
      return calendar.quickAdd(googleToken, {
        calendarId: (args.calendarId as string) || 'primary',
        text: args.text as string,
      });

    default:
      throw new Error(`Unknown tool: ${toolName}`);
  }
}

/**
 * Handle create_event with CIBA (Client-Initiated Backchannel Authentication).
 *
 * Flow:
 * 1. If no ciba_auth_req_id provided: Initiate CIBA request, return auth_req_id
 * 2. If ciba_auth_req_id provided: Poll for approval status
 *    - If pending: Return pending status
 *    - If approved: Create the event
 *    - If denied/expired: Return error
 */
async function handleCreateEventWithCiba(
  googleToken: string,
  args: Record<string, unknown>,
  cibaContext?: CibaContext
): Promise<CreateEventResult> {
  const cibaAuthReqId = args.ciba_auth_req_id as string | undefined;
  const summary = args.summary as string;
  const start = args.start as string;
  const end = args.end as string;

  // If no CIBA context, fall back to direct creation (no CIBA protection)
  if (!cibaContext) {
    console.warn('CIBA context not available, creating event without approval');
    return calendar.createEvent(googleToken, {
      calendarId: (args.calendarId as string) || 'primary',
      summary,
      description: args.description as string | undefined,
      start,
      end,
      location: args.location as string | undefined,
      attendees: args.attendees as string[] | undefined,
    });
  }

  // Step 1: If no auth_req_id, initiate CIBA request
  if (!cibaAuthReqId) {
    // Binding message max 64 chars
    const truncatedSummary = summary.length > 40 ? summary.slice(0, 37) + '...' : summary;
    const bindingMessage = `Create event: ${truncatedSummary}`;

    const cibaResponse = await initiateCiba(
      cibaContext.auth0Domain,
      cibaContext.clientId,
      cibaContext.clientSecret,
      cibaContext.userSub,
      bindingMessage
    );

    return {
      status: 'authorization_pending',
      message: 'User approval required. Check your phone for a push notification from Auth0 Guardian.',
      auth_req_id: cibaResponse.auth_req_id,
      expires_in: cibaResponse.expires_in,
      interval: cibaResponse.interval,
      instructions: `Call this tool again with ciba_auth_req_id: "${cibaResponse.auth_req_id}" after ${cibaResponse.interval} seconds to check approval status.`,
    };
  }

  // Step 2: Check CIBA approval status
  const pollResult = await checkCibaStatus(
    cibaContext.auth0Domain,
    cibaContext.clientId,
    cibaContext.clientSecret,
    cibaAuthReqId
  );

  switch (pollResult.status) {
    case 'pending':
      return {
        status: 'authorization_pending',
        message: 'Still waiting for user approval. Check your phone for a push notification.',
        auth_req_id: cibaAuthReqId,
        expires_in: 0, // Unknown at this point
        interval: 5,
        instructions: `Call this tool again with ciba_auth_req_id: "${cibaAuthReqId}" in 5 seconds to check approval status.`,
      };

    case 'approved':
      // User approved - create the event
      const event = await calendar.createEvent(googleToken, {
        calendarId: (args.calendarId as string) || 'primary',
        summary,
        description: args.description as string | undefined,
        start,
        end,
        location: args.location as string | undefined,
        attendees: args.attendees as string[] | undefined,
      });

      return {
        status: 'approved',
        event,
      };

    case 'denied':
      return {
        status: 'denied',
        message: `User denied the request: ${pollResult.error || 'No reason provided'}`,
      };

    case 'expired':
      return {
        status: 'expired',
        message: 'Authorization request expired. Please try again.',
      };
  }
}

/**
 * Format ISO datetime to a human-readable string for the binding message.
 */
function formatDateTime(isoString: string): string {
  try {
    const date = new Date(isoString);
    return date.toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}
