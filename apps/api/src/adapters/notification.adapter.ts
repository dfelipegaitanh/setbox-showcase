export type NotificationChannel = "push" | "whatsapp" | "email";

export interface NotificationPayload {
  workspaceId: string;
  userId: string;
  channel: NotificationChannel;
  recipient: string; // Push endpoint/token, E.164 phone number, or email address
  title: string;
  body: string;
  url?: string;
  idempotencyKey?: string;
  metadata?: Record<string, string>;
}

export interface NotificationResult {
  delivered: boolean;
  providerMessageId?: string;
  errorMessage?: string;
}

export interface NotificationAdapter {
  readonly channel: NotificationChannel;
  send(payload: NotificationPayload): Promise<NotificationResult>;
}
