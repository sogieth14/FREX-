export type Severity = "Low" | "Moderate" | "High" | "Critical";
export type TriageSource = "ai" | "demo";

export interface TriageResult {
  severity: Severity;
  condition: string;
  call_emergency: boolean;
  confidence?: number;
  instructions: string[];
  warnings: string[];
  source: TriageSource;
  transcript?: string;
  /** Why demo guidance was used, when it was. */
  reason?: string;
}

export interface Responder {
  id: string;
  name: string;
  role: string;
  lat: number;
  lng: number;
  accuracy?: number;
  available: boolean;
  lastSeen: number;
  /** Simulated responders are created per incident in demo mode. */
  simulated?: boolean;
  simIncidentId?: string;
  /**
   * Phone number, only stored when the responder agreed to share it at sign-up.
   * Sent to the bystander only after this responder accepts their alert.
   */
  phone?: string;
  /** sha256 of the responder's device token. Never sent to clients. */
  tokenHash?: string;
  /**
   * Lock-screen alerts (web push) are on for this phone. Such a responder
   * stays on call while the screen is off, at their last known location.
   */
  push?: boolean;
  /** When this responder last asked for a test alert. */
  pushTestAt?: number;
  /** The phone has not shared a location yet: lat/lng are a placeholder, never used for distance. */
  noLocation?: boolean;
}

/** A browser push subscription (PushSubscription.toJSON()). */
export interface PushSub {
  endpoint: string;
  keys?: { p256dh?: string; auth?: string };
}

export type IncidentStatus = "searching" | "accepted" | "resolved" | "cancelled" | "exhausted";

export interface Incident {
  id: string;
  createdAt: number;
  updatedAt: number;
  lat: number;
  lng: number;
  accuracy?: number;
  reporterName: string;
  severity: Severity;
  condition: string;
  transcript?: string;
  status: IncidentStatus;
  /** Index into RADIUS_LADDER_M. */
  radiusIndex: number;
  radiusM: number;
  simulate: boolean;
  /** Who needs help: the person who pressed SOS, or someone they are with. */
  who?: "me" | "other";
  /** Area name for the scene (e.g. "Sabo, Yaba"), looked up once for responder alerts. */
  place?: string;
  acceptedBy: string[];
  log: { at: number; text: string }[];
  /** DEMO: every phone on call was alerted, whatever its distance or location. */
  demoBroadcast?: boolean;
  /** The reporter's own responder id, if their phone is on call: it is never alerted for its own SOS. */
  reporterResponderId?: string;
}

export type AlertStatus = "pending" | "accepted" | "declined" | "expired" | "stood_down";

export interface Alert {
  id: string;
  incidentId: string;
  responderId: string;
  responderName: string;
  responderRole: string;
  distanceM: number;
  radiusM: number;
  status: AlertStatus;
  sentAt: number;
  respondedAt?: number;
  simulated?: boolean;
  simDecision?: "accept" | "decline" | "ignore";
  simDecideAt?: number;
  /** Lock-screen alerts sent for this alert: when the last went, how many, and what happened. */
  lastPushAt?: number;
  pushes?: number;
  pushResult?: string;
  /** The responder had not shared a location, so the distance is not known. */
  distanceUnknown?: boolean;
  /** Sent by the demo "alert every phone on call" setting. */
  demoBroadcast?: boolean;
}

export interface IncidentView {
  incident: Incident;
  alerts: Alert[];
  responders: PublicResponder[];
}

export type PublicResponder = Omit<Responder, "tokenHash">;

export interface PublicConfig {
  realtime: "sse" | "supabase";
  store: "memory" | "supabase";
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  integrations: { ai: boolean; transcription: boolean; sms: boolean; supabase: boolean; maps: boolean; push: boolean };
  model: string;
  alertTimeoutMs: number;
  hostedWithoutDatabase: boolean;
  /** DEMO setting: an SOS alerts every phone on call, at any distance or with no location. */
  demoAlertAll: boolean;
}
