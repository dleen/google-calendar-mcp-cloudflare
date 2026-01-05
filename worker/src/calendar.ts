const CALENDAR_API = 'https://www.googleapis.com/calendar/v3';

async function calendarFetch(
  token: string,
  path: string,
  options: RequestInit = {}
): Promise<Response> {
  const response = await fetch(`${CALENDAR_API}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });

  if (!response.ok) {
    const error = await response.text();
    console.error(`Calendar API error: ${response.status}`, error);
    throw new Error(`Calendar API error: ${response.status} - ${error}`);
  }

  return response;
}

export async function listCalendars(token: string) {
  const response = await calendarFetch(token, '/users/me/calendarList');
  const data = await response.json() as { items: unknown[] };
  return data.items;
}

export async function listEvents(
  token: string,
  params: {
    calendarId: string;
    timeMin?: string;
    timeMax?: string;
    maxResults?: number;
  }
) {
  const searchParams = new URLSearchParams();
  if (params.timeMin) searchParams.set('timeMin', params.timeMin);
  if (params.timeMax) searchParams.set('timeMax', params.timeMax);
  if (params.maxResults) searchParams.set('maxResults', params.maxResults.toString());
  searchParams.set('singleEvents', 'true');
  searchParams.set('orderBy', 'startTime');

  const query = searchParams.toString();
  const path = `/calendars/${encodeURIComponent(params.calendarId)}/events${query ? `?${query}` : ''}`;

  const response = await calendarFetch(token, path);
  const data = await response.json() as { items: unknown[] };
  return data.items;
}

export async function getEvent(
  token: string,
  params: { calendarId: string; eventId: string }
) {
  const path = `/calendars/${encodeURIComponent(params.calendarId)}/events/${encodeURIComponent(params.eventId)}`;
  const response = await calendarFetch(token, path);
  return response.json();
}

export async function createEvent(
  token: string,
  params: {
    calendarId: string;
    summary: string;
    description?: string;
    start: string;
    end: string;
    location?: string;
    attendees?: string[];
  }
) {
  const event: Record<string, unknown> = {
    summary: params.summary,
    start: { dateTime: params.start },
    end: { dateTime: params.end },
  };

  if (params.description) event.description = params.description;
  if (params.location) event.location = params.location;
  if (params.attendees) {
    event.attendees = params.attendees.map((email) => ({ email }));
  }

  const path = `/calendars/${encodeURIComponent(params.calendarId)}/events`;
  const response = await calendarFetch(token, path, {
    method: 'POST',
    body: JSON.stringify(event),
  });

  return response.json();
}

export async function updateEvent(
  token: string,
  params: {
    calendarId: string;
    eventId: string;
    summary?: string;
    description?: string;
    start?: string;
    end?: string;
    location?: string;
  }
) {
  // First get the existing event
  const existing = await getEvent(token, {
    calendarId: params.calendarId,
    eventId: params.eventId,
  }) as Record<string, unknown>;

  // Update fields
  if (params.summary) existing.summary = params.summary;
  if (params.description !== undefined) existing.description = params.description;
  if (params.start) existing.start = { dateTime: params.start };
  if (params.end) existing.end = { dateTime: params.end };
  if (params.location !== undefined) existing.location = params.location;

  const path = `/calendars/${encodeURIComponent(params.calendarId)}/events/${encodeURIComponent(params.eventId)}`;
  const response = await calendarFetch(token, path, {
    method: 'PUT',
    body: JSON.stringify(existing),
  });

  return response.json();
}

export async function deleteEvent(
  token: string,
  params: { calendarId: string; eventId: string }
) {
  const path = `/calendars/${encodeURIComponent(params.calendarId)}/events/${encodeURIComponent(params.eventId)}`;
  await calendarFetch(token, path, { method: 'DELETE' });
  return { success: true, message: 'Event deleted' };
}

export async function searchEvents(
  token: string,
  params: {
    calendarId: string;
    query: string;
    timeMin?: string;
    timeMax?: string;
    maxResults?: number;
  }
) {
  const searchParams = new URLSearchParams();
  searchParams.set('q', params.query);
  if (params.timeMin) searchParams.set('timeMin', params.timeMin);
  if (params.timeMax) searchParams.set('timeMax', params.timeMax);
  if (params.maxResults) searchParams.set('maxResults', params.maxResults.toString());
  searchParams.set('singleEvents', 'true');
  searchParams.set('orderBy', 'startTime');

  const path = `/calendars/${encodeURIComponent(params.calendarId)}/events?${searchParams}`;
  const response = await calendarFetch(token, path);
  const data = await response.json() as { items: unknown[] };
  return data.items;
}

export async function getFreeBusy(
  token: string,
  params: {
    timeMin: string;
    timeMax: string;
    calendarIds: string[];
  }
) {
  const response = await calendarFetch(token, '/freeBusy', {
    method: 'POST',
    body: JSON.stringify({
      timeMin: params.timeMin,
      timeMax: params.timeMax,
      items: params.calendarIds.map((id) => ({ id })),
    }),
  });

  return response.json();
}

export async function getTodaysAgenda(
  token: string,
  params: {
    calendarId: string;
    timezone?: string;
  }
) {
  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(now);
  endOfDay.setHours(23, 59, 59, 999);

  return listEvents(token, {
    calendarId: params.calendarId,
    timeMin: startOfDay.toISOString(),
    timeMax: endOfDay.toISOString(),
    maxResults: 50,
  });
}

export async function quickAdd(
  token: string,
  params: {
    calendarId: string;
    text: string;
  }
) {
  const searchParams = new URLSearchParams();
  searchParams.set('text', params.text);

  const path = `/calendars/${encodeURIComponent(params.calendarId)}/events/quickAdd?${searchParams}`;
  const response = await calendarFetch(token, path, { method: 'POST' });
  return response.json();
}
