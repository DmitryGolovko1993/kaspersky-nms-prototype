import type { EndpointGeo } from './geo.js';

export type Role = 'soc' | 'admin';
export type EventType = 'connection' | 'ips' | 'antivirus' | 'url';
export type EventResult = 'allowed' | 'blocked' | 'detected';
export type Severity = 'critical' | 'high' | 'medium' | 'low';
export type Protocol = 'any' | 'TCP' | 'UDP';
export type AttemptStatus = 'waiting' | 'applying' | 'success' | 'error';
export interface RuleInput { name: string; source: string; destination: string; protocol: Protocol; port: number | null; action: 'allow' | 'deny'; }
export interface Rule extends RuleInput { id: string; position: number; }
export interface Policy { id: string; name: string; version: number; rules: Rule[]; targetDeviceIds: string[]; }
export interface Device { id: string; name: string; group: string; appliedVersion: number; status: AttemptStatus; }
export interface NmsEvent {
  id: string; timestamp: string; type: EventType; deviceId: string; connectionId: string;
  source: string; sourcePort: number; destination: string; destinationPort: number;
  sourceGeo?: EndpointGeo; destinationGeo?: EndpointGeo;
  protocol: 'TCP' | 'UDP'; application: string; result: EventResult;
  mechanism: 'firewall' | 'ips' | 'antivirus' | 'url' | 'none';
  ruleId: string; policyVersion: number; ruleSnapshot: Rule;
  severity: Severity | null; detection?: string; signatureId?: string;
  fileName?: string; url?: string; urlCategory?: string;
}
export interface EventFilters {
  from?: string; to?: string; deviceIds?: string[]; types?: EventType[];
  source?: string; destination?: string; endpointSearch?: string; applications?: string[];
  results?: EventResult[]; ruleIds?: string[]; severities?: (Severity | 'none')[];
  detection?: string; urlCategories?: string[];
}
export interface UiState {
  role: Role; screen: 'dashboards' | 'events' | 'rules' | 'demo'; tab: 'security' | 'traffic';
  analyticsFilters: EventFilters; filters: EventFilters; page: number; sort: 'asc' | 'desc';
}
export interface DeploymentTarget { deviceId: string; status: AttemptStatus; errorCode?: string; message?: string; requestId?: string; }
export interface DeploymentOperation {
  id: string; requestId: string; version: number; snapshot: Policy; targetDeviceIds: string[];
  startedAt: string; finishedAt: string | null; status: 'running' | 'applied' | 'partial' | 'failed'; targets: DeploymentTarget[];
}
export type Scenario = 'none' | 'deployment-fail' | 'ngfw3-offline' | 'events-error' | 'events-timeout' | 'dashboard-error' | 'dashboard-timeout';
export interface DomainState { ui: UiState; policy: Policy; devices: Device[]; operation: DeploymentOperation | null; scenario: Scenario; }
export interface EventPage { items: NmsEvent[]; total: number; page: number; pageSize: number; }
export interface WidgetItem { key: string; label: string; value: number; filters: EventFilters; }
export interface DashboardWidget { id: string; title: string; unit: string; items: WidgetItem[]; }
export interface DashboardData { kind: 'security' | 'traffic'; total: number; connectionCount: number; protectionCount: number; blockedCount: number; widgets: DashboardWidget[]; }
export interface DomainAction { action: string; component: 'policy' | 'deployment' | 'demo' | 'ui'; requestId: string; outcome: 'success' | 'error' | 'started'; errorCode?: string; policyVersion?: number; operationId?: string; deviceId?: string; scenarioCode?: Scenario; }
export const DEMO_END = '2026-11-12T09:00:00.000Z';
export const DEMO_START = '2026-11-05T09:00:00.000Z';
export const DEMO_SEED = 20261112;
export const DATASET_VERSION = '1';
export const STORY_ADMIN_EVENT = 'conn-000001';
export const STORY_SOC_EVENT = 'ips-000001';
