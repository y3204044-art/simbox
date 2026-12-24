export interface DeviceInfo {
  url: string;
  host: string;
  family: 'ufi' | 'huawei' | 'zte' | 'generic';
  familyLabel: string;
  label: string;
  model: string;
  latencyMs?: number;
  verified?: boolean;
  supportsSms: boolean;
  isDefaultGateway?: boolean;
  hasSavedPassword?: boolean;
  defaultUser?: string;
  capabilities?: {
    sms: boolean;
    status: boolean;
    wifi: boolean;
    network: boolean;
    advanced: boolean;
    system: boolean;
  };
}

export interface Contact {
  id: string;
  name: string;
  phone: string;
  tag?: string;
  note?: string;
  favorite?: boolean;
  color?: string;
  updatedAt?: string;
}

export interface SmsTemplate {
  id: string;
  title: string;
  text: string;
}

export interface SpeedPoint {
  time: number;
  downBps: number;
  upBps: number;
}

export interface SmsMessage {
  id: string;
  ident: string;
  box: 'inbox' | 'outbox';
  direction: 'in' | 'out';
  address: string;
  content: string;
  timestamp: string;
  unread: boolean;
  index?: number;
  archivedOnly?: boolean;
}

export interface AppSettings {
  theme: 'light' | 'dark';
  accent: 'blue' | 'mint' | 'violet' | 'coral';
  requireSystemAuth: boolean;
  autoScanOnLaunch: boolean;
  autoRefreshSeconds: number;
  desktopNotifications: boolean;
  autoArchiveSms: boolean;
}

export interface SecurityMeta {
  os: string;
  vault: string;
  biometricLabel: string;
}

export interface DeviceStatusSummary {
  operator: string;
  networkType: string;
  connected: boolean;
  cardState?: number;
  pinState?: number;
  signal: {
    rssi?: number | string;
    rsrp?: number | string;
    rsrq?: number | string;
    snr?: number | string;
    bars?: number | string;
  };
  imei?: string;
  imsi?: string;
  iccid?: string;
  wanIp?: string;
  gateway?: string;
  dns1?: string;
  dns2?: string;
  wifiSsid?: string;
  wifiMac?: string;
  wifiEnabled?: boolean;
  wifiClients: Array<{ mac?: string; connected_time?: string; expired_time?: string }>;
  dhcpClients: Array<{ mac?: string; ip?: string; name?: string }>;
  uptimeSeconds?: number;
  memTotal?: string;
  memFree?: string;
  swVersion?: string;
  webuiVersion?: string;
  kernelVersion?: string;
  rxBytes: number;
  txBytes: number;
  callDuration?: number;
}

export type NavTab = 'messages' | 'contacts' | 'status' | 'settings' | 'app';
