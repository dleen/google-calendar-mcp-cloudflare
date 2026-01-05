import { verifyToken, exchangeForGoogleToken } from './auth';
import { handleMcpRequest, MCP_TOOLS, CibaContext } from './mcp';

export interface Env {
  AUTH0_DOMAIN: string;
  GOOGLE_CONNECTION: string;
  MCP_TOKEN_VAULT_CLIENT_ID: string;
  MCP_TOKEN_VAULT_CLIENT_SECRET: string;
  MCP_CIBA_CLIENT_ID: string;
  MCP_CIBA_CLIENT_SECRET: string;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // CORS headers for preflight
    if (request.method === 'OPTIONS') {
      return new Response(null, {
        headers: corsHeaders(request),
      });
    }

    // OAuth Protected Resource Metadata (RFC 9728)
    if (url.pathname === '/.well-known/oauth-protected-resource') {
      return jsonResponse({
        resource: `${url.origin}/mcp`,
        authorization_servers: [`https://${env.AUTH0_DOMAIN}`],
        scopes_supported: [],
        bearer_methods_supported: ['header'],
      }, request);
    }

    // MCP endpoint
    if (url.pathname === '/mcp' || url.pathname === '/') {
      // Handle GET for SSE (Server-Sent Events) - not implemented yet
      if (request.method === 'GET') {
        return new Response('MCP Server. Use POST for JSON-RPC requests.', {
          status: 200,
          headers: corsHeaders(request),
        });
      }

      if (request.method !== 'POST') {
        return jsonResponse({ error: 'Method not allowed' }, request, 405);
      }

      // Verify JWT
      const authHeader = request.headers.get('Authorization');
      if (!authHeader?.startsWith('Bearer ')) {
        return new Response(null, {
          status: 401,
          headers: {
            ...corsHeaders(request),
            'WWW-Authenticate': `Bearer realm="${url.origin}", authorization_servers="${`https://${env.AUTH0_DOMAIN}`}"`,
          },
        });
      }

      const token = authHeader.slice(7);

      try {
        // Verify the Auth0 JWT
        const payload = await verifyToken(token, env.AUTH0_DOMAIN, `${url.origin}/mcp`);

        // Parse MCP request
        const body = await request.json() as { jsonrpc: string; method: string; params?: Record<string, unknown>; id?: string | number };

        // Exchange for Google token if needed for tool calls
        let googleToken: string | undefined;
        let cibaContext: CibaContext | undefined;

        if (body.method === 'tools/call') {
          googleToken = await exchangeForGoogleToken(
            token,
            env.AUTH0_DOMAIN,
            env.MCP_TOKEN_VAULT_CLIENT_ID,
            env.MCP_TOKEN_VAULT_CLIENT_SECRET,
            env.GOOGLE_CONNECTION
          );

          // Build CIBA context for sensitive operations (uses dedicated CIBA client)
          cibaContext = {
            auth0Domain: env.AUTH0_DOMAIN,
            clientId: env.MCP_CIBA_CLIENT_ID,
            clientSecret: env.MCP_CIBA_CLIENT_SECRET,
            userSub: payload.sub as string,
          };
        }

        // Handle MCP request
        const result = await handleMcpRequest(body, googleToken, cibaContext);
        return jsonResponse(result, request);
      } catch (err) {
        console.error('Error:', err);
        const message = err instanceof Error ? err.message : 'Unknown error';

        if (message.includes('token') || message.includes('JWT') || message.includes('expired')) {
          return new Response(JSON.stringify({ error: message }), {
            status: 401,
            headers: {
              ...corsHeaders(request),
              'Content-Type': 'application/json',
              'WWW-Authenticate': `Bearer realm="${url.origin}", error="invalid_token"`,
            },
          });
        }

        return jsonResponse({
          jsonrpc: '2.0',
          error: { code: -32603, message },
          id: null,
        }, request, 500);
      }
    }

    return new Response('Not found', { status: 404, headers: corsHeaders(request) });
  },
};

function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin') || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
  };
}

function jsonResponse(data: unknown, request: Request, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders(request),
      'Content-Type': 'application/json',
    },
  });
}
