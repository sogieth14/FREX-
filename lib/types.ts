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
  acceptedBy: string[];
  log: { at: number; text: string }[];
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
  integrations: { ai: boolean; transcription: boolean; sms: boolean; supabase: boolean; maps: boolean };
  model: string;
  alertTimeoutMs: number;
  hostedWithoutDatabase: boolean;
}
