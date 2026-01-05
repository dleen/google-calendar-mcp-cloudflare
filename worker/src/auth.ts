import * as jose from 'jose';

// Cache for JWKS
let jwksCache: { keys: jose.JWTVerifyGetKey; expiry: number } | null = null;

export async function verifyToken(
  token: string,
  auth0Domain: string,
  expectedAudience: string
): Promise<jose.JWTPayload> {
  const issuer = `https://${auth0Domain}/`;

  // Get or refresh JWKS
  const now = Date.now();
  if (!jwksCache || jwksCache.expiry < now) {
    const jwks = jose.createRemoteJWKSet(new URL(`${issuer}.well-known/jwks.json`));
    jwksCache = { keys: jwks, expiry: now + 3600000 }; // Cache for 1 hour
  }

  try {
    const { payload } = await jose.jwtVerify(token, jwksCache.keys, {
      issuer,
      audience: expectedAudience,
    });
    return payload;
  } catch (err) {
    // Clear cache on verification failure in case keys rotated
    jwksCache = null;
    throw err;
  }
}

// CIBA (Client-Initiated Backchannel Authentication) types and functions

export interface CibaInitiateResponse {
  auth_req_id: string;
  expires_in: number;
  interval: number;
}

export interface CibaTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

export interface CibaPendingError {
  error: 'authorization_pending';
  error_description: string;
}

export interface CibaError {
  error: string;
  error_description: string;
}

export type CibaPollResult =
  | { status: 'pending' }
  | { status: 'approved'; accessToken: string }
  | { status: 'denied'; error: string }
  | { status: 'expired' };

/**
 * Initiate a CIBA request for user approval of a sensitive operation.
 * Auth0 will send a push notification (Guardian) or email to the user.
 */
export async function initiateCiba(
  auth0Domain: string,
  clientId: string,
  clientSecret: string,
  userSub: string,
  bindingMessage: string,
  scope: string = 'openid',
  audience?: string
): Promise<CibaInitiateResponse> {
  const response = await fetch(`https://${auth0Domain}/bc-authorize`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      scope,
      login_hint: JSON.stringify({
        format: 'iss_sub',
        iss: `https://${auth0Domain}/`,
        sub: userSub,
      }),
      binding_message: bindingMessage,
      ...(audience && { audience }),
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    console.error('CIBA initiation failed:', response.status, error);
    throw new Error(`CIBA initiation failed: ${response.status} - ${error}`);
  }

  return response.json() as Promise<CibaInitiateResponse>;
}

/**
 * Check CIBA authorization status. Returns current status - caller must retry if pending.
 * (Named "check" not "poll" because this is a single check, not a loop)
 */
export async function checkCibaStatus(
  auth0Domain: string,
  clientId: string,
  clientSecret: string,
  authReqId: string
): Promise<CibaPollResult> {
  const response = await fetch(`https://${auth0Domain}/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'urn:openid:params:grant-type:ciba',
      client_id: clientId,
      client_secret: clientSecret,
      auth_req_id: authReqId,
    }),
  });

  if (response.ok) {
    const data = (await response.json()) as CibaTokenResponse;
    return { status: 'approved', accessToken: data.access_token };
  }

  const errorData = (await response.json()) as CibaError;

  if (errorData.error === 'authorization_pending') {
    return { status: 'pending' };
  }

  if (errorData.error === 'expired_token' || errorData.error === 'access_denied') {
    return { status: errorData.error === 'expired_token' ? 'expired' : 'denied', error: errorData.error_description };
  }

  // Other errors
  throw new Error(`CIBA poll failed: ${errorData.error} - ${errorData.error_description}`);
}

export async function exchangeForGoogleToken(
  userToken: string,
  auth0Domain: string,
  clientId: string,
  clientSecret: string,
  connection: string
): Promise<string> {
  const response = await fetch(`https://${auth0Domain}/oauth/token`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      grant_type: 'urn:auth0:params:oauth:grant-type:token-exchange:federated-connection-access-token',
      client_id: clientId,
      client_secret: clientSecret,
      subject_token: userToken,
      subject_token_type: 'urn:ietf:params:oauth:token-type:access_token',
      requested_token_type: 'http://auth0.com/oauth/token-type/federated-connection-access-token',
      connection,
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    console.error('Token exchange failed:', response.status, error);
    throw new Error(`Token exchange failed: ${response.status}`);
  }

  const data = await response.json() as { access_token: string };
  return data.access_token;
}
