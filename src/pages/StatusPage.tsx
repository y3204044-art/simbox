import React from 'react';
import {
  Signal,
  Wifi,
  ArrowDown,
  ArrowUp,
  Cpu,
  Clock,
  Smartphone,
  RefreshCw,
  Globe,
  Shield,
  Users,
} from 'lucide-react';
import type { DeviceInfo, DeviceStatusSummary } from '../types';

interface Props {
  device: DeviceInfo;
  status: DeviceStatusSummary | null;
  loading: boolean;
  onRefresh: () => void;
}

function formatBytes(bytes: number) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

function formatUptime(sec?: number) {
  if (!sec || sec <= 0) return 'לא זמין';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d} ימים, ${h} שעות`;
  if (h > 0) return `${h} שעות, ${m} דקות`;
  return `${m} דקות`;
}

export const StatusPage: React.FC<Props> = ({ device, status, loading, onRefresh }) => {
  const sig = status?.signal || {};

  return (
    <div className="scroll-page animate-in">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>מצב הנטסטיק והרשת</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--md-text-muted)' }}>
            {device.label} · כתובת <span className="ltr">{device.host}</span>
          </p>
        </div>
        <button className="pill-btn soft" onClick={onRefresh} disabled={loading}>
          <RefreshCw size={16} className={loading ? 'spin' : ''} />
          <span>{loading ? 'מעדכן...' : 'רענן נתונים'}</span>
        </button>
      </div>

      {/* Hero Stats */}
      <div className="stats-grid">
        <div className="stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="stat-icon" style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}>
              <Signal size={24} />
            </div>
            <span className={`chip ${status?.connected ? 'success' : 'danger'}`}>
              {status?.connected ? 'מחובר לאינטרנט' : 'לא מחובר'}
            </span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--md-text-muted)', fontWeight: 600 }}>רשת וספקית</div>
          <div style={{ fontSize: 21, fontWeight: 800 }}>{status?.operator || 'לא זוהה'}</div>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <span className="chip primary ltr">{status?.networkType || 'LTE'}</span>
            {sig.rsrp !== undefined && <span className="chip ltr">RSRP {sig.rsrp}</span>}
            {sig.snr !== undefined && <span className="chip ltr">SNR {sig.snr}</span>}
          </div>
        </div>

        <div className="stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="stat-icon" style={{ background: 'var(--md-primary-container)', color: 'var(--md-primary)' }}>
              <ArrowDown size={24} />
            </div>
            <span className="chip primary">הורדה</span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--md-text-muted)', fontWeight: 600 }}>נתונים שהורדו</div>
          <div className="ltr" style={{ fontSize: 24, fontWeight: 800 }}>{formatBytes(status?.rxBytes || 0)}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--md-text-muted)' }}>
            <ArrowUp size={14} />
            <span>העלאה: <span className="ltr">{formatBytes(status?.txBytes || 0)}</span></span>
          </div>
        </div>

        <div className="stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="stat-icon" style={{ background: 'var(--md-tertiary-container)', color: 'var(--md-tertiary)' }}>
              <Wifi size={24} />
            </div>
            <span className="chip purple">{status?.wifiClients?.length || 0} מחוברים</span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--md-text-muted)', fontWeight: 600 }}>רשת אלחוטית Wi-Fi</div>
          <div className="ltr" style={{ fontSize: 19, fontWeight: 800 }}>{status?.wifiSsid || 'לא זמין'}</div>
          <div style={{ fontSize: 12.5, color: 'var(--md-text-muted)' }}>
            לקוחות DHCP פעילים: {status?.dhcpClients?.length || 0}
          </div>
        </div>

        <div className="stat-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="stat-icon" style={{ background: 'var(--md-warn-container)', color: '#9c5700' }}>
              <Clock size={24} />
            </div>
            <span className="chip warn">זמן פעילות</span>
          </div>
          <div style={{ fontSize: 13, color: 'var(--md-text-muted)', fontWeight: 600 }}>זמן עבודה רצוף</div>
          <div style={{ fontSize: 20, fontWeight: 800 }}>{formatUptime(status?.uptimeSeconds)}</div>
          <div style={{ fontSize: 12.5, color: 'var(--md-text-muted)' }} className="ltr">
            {status?.webuiVersion || device.model}
          </div>
        </div>
      </div>

      {/* Detailed Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16, marginTop: 18 }}>
        <div className="md-card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <Globe size={20} color="var(--md-primary)" />
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>כתובות וחיבור סלולרי</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14 }}>
            <Row label="כתובת IP חיצונית" value={status?.wanIp || 'לא זמין'} ltr />
            <Row label="שער ברירת מחדל" value={status?.gateway || device.host} ltr />
            <Row label="שרת DNS ראשי" value={status?.dns1 || 'לא זמין'} ltr />
            <Row label="שרת DNS משני" value={status?.dns2 || 'לא זמין'} ltr />
            <Row label="עוצמת קליטה RSSI" value={sig.rssi !== undefined ? `${sig.rssi} dBm` : 'לא זמין'} ltr />
            <Row label="עוצמת אות RSRP" value={sig.rsrp !== undefined ? `${sig.rsrp} dBm` : 'לא זמין'} ltr />
            <Row label="איכות אות RSRQ" value={sig.rsrq !== undefined ? `${sig.rsrq} dB` : 'לא זמין'} ltr />
          </div>
        </div>

        <div className="md-card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
            <Cpu size={20} color="var(--md-tertiary)" />
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>חומרה וכרטיס SIM</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 14 }}>
            <Row label="מספר IMEI" value={status?.imei || 'לא זמין'} ltr />
            <Row label="מספר IMSI" value={status?.imsi || 'לא זמין'} ltr />
            <Row label="מספר כרטיס ICCID" value={status?.iccid || 'לא זמין'} ltr />
            <Row label="גרסת תוכנה" value={status?.swVersion || 'לא זמין'} ltr />
            <Row label="גרסת ליבה (Kernel)" value={status?.kernelVersion || 'לא זמין'} ltr />
            <Row label="זיכרון פנוי / כולל" value={status?.memFree ? `${status.memFree} / ${status.memTotal}` : 'לא זמין'} ltr />
            <Row label="כתובת Wi-Fi MAC" value={status?.wifiMac || 'לא זמין'} ltr />
          </div>
        </div>
      </div>

      {/* Connected Clients */}
      <div className="md-card" style={{ padding: 22, marginTop: 18 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14 }}>
          <Users size={20} color="var(--md-secondary)" />
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>מכשירים מחוברים לרשת</h3>
        </div>
        {status?.dhcpClients && status.dhcpClients.length > 0 ? (
          <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
            {status.dhcpClients.map((cl, i) => (
              <div
                key={`${cl.mac}-${i}`}
                style={{
                  padding: 14,
                  borderRadius: 18,
                  background: 'var(--md-surface-tonal)',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div className="icon-btn" style={{ background: 'var(--md-surface)' }}>
                  <Smartphone size={18} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {cl.name || 'מכשיר מחובר'}
                  </div>
                  <div className="ltr" style={{ fontSize: 12, color: 'var(--md-text-muted)' }}>
                    {cl.ip}
                  </div>
                  <div className="ltr" style={{ fontSize: 11, color: 'var(--md-text-muted)' }}>
                    {cl.mac}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ color: 'var(--md-text-muted)', fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shield size={16} />
            <span>אין כרגע לקוחות DHCP נוספים ברשימה</span>
          </div>
        )}
      </div>
    </div>
  );
};

const Row: React.FC<{ label: string; value: string; ltr?: boolean }> = ({ label, value, ltr }) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      padding: '8px 12px',
      borderRadius: 14,
      background: 'var(--md-surface-tonal)',
      gap: 10,
    }}
  >
    <span style={{ color: 'var(--md-text-muted)', fontWeight: 500 }}>{label}</span>
    <span className={ltr ? 'ltr' : ''} style={{ fontWeight: 700 }}>{value}</span>
  </div>
);
