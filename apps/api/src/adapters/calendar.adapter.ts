export type ExternalCalendarProvider = "google" | "outlook";

export interface CalendarEvent {
  id: string;
  calendarId: string;
  title: string;
  description?: string;
  location?: string;
  startAt: string; // ISO-8601 timestamp
  endAt: string;   // ISO-8601 timestamp
  allDay: boolean;
  updatedAt?: string;
}

export interface ListCalendarEventsInput {
  accessToken: string;
  calendarId: string;
  timeMin?: string; // ISO-8601 timestamp
  timeMax?: string; // ISO-8601 timestamp
  syncToken?: string;
}

export interface ListCalendarEventsResult {
  events: CalendarEvent[];
  nextSyncToken?: string;
}

export interface CreateCalendarEventInput {
  accessToken: string;
  calendarId: string;
  title: string;
  description?: string;
  location?: string;
  startAt: string;
  endAt: string;
  allDay?: boolean;
}

export interface UpdateCalendarEventInput {
  accessToken: string;
  calendarId: string;
  eventId: string;
  title?: string;
  description?: string;
  location?: string;
  startAt?: string;
  endAt?: string;
  allDay?: boolean;
}

export interface DeleteCalendarEventInput {
  accessToken: string;
  calendarId: string;
  eventId: string;
}

export interface CalendarProvider {
  readonly provider: ExternalCalendarProvider;
  listEvents(input: ListCalendarEventsInput): Promise<ListCalendarEventsResult>;
  createEvent(input: CreateCalendarEventInput): Promise<CalendarEvent>;
  updateEvent(input: UpdateCalendarEventInput): Promise<CalendarEvent>;
  deleteEvent(input: DeleteCalendarEventInput): Promise<void>;
}
