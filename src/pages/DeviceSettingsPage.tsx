import React, { useEffect, useState } from 'react';
import {
  Wifi,
  Globe,
  Router,
  Shield,
  Sliders,
  Radio,
  Cpu,
  Clock,
  Power,
  ExternalLink,
  Save,
  RefreshCw,
  FileText,
  Lock,
} from 'lucide-react';
import { api } from '../api';
import type { DeviceInfo } from '../types';

interface Props {
  device: DeviceInfo;
  notify: (msg: string) => void;
}

const FIELD_LABELS_HE: Record<string, string> = {
  ssid: 'שם רשת Wi-Fi (SSID)',
  wpa_psk: 'סיסמת רשת Wi-Fi',
  enc: 'סוג הצפנה (open / wpa2-psk)',
  channel: 'ערוץ שידור (0 = אוטומטי)',
  bandwidth: 'רוחב פס (0 = 20MHz, 1 = 40MHz)',
  ignore_broadcast_ssid: 'הסתר שם רשת (0 = גלוי, 1 = מוסתר)',
  disable_wifi: 'כיבוי Wi-Fi (0 = פעיל, 1 = כבוי)',
  gateway_ip: 'כתובת IP של הנטסטיק',
  gateway_name: 'שם מארח מקומי',
  netmask: 'מסכת רשת (Netmask)',
  dhcp_state: 'שרת DHCP (1 = פעיל)',
  dhcp_start: 'תחילת טווח כתובות DHCP',
  dhcp_end: 'סוף טווח כתובות DHCP',
  dhcp_lease: 'זמן חכירה בשניות',
  apn_mode: 'מצב APN (0 = אוטומטי, 2 = ידני)',
  apn_name: 'שם נקודת גישה (APN)',
  username: 'שם משתמש APN',
  password: 'סיסמת APN',
  authtype: 'שיטת אימות APN',
  slot: 'חריץ SIM פעיל (SIM / eSIM)',
  pin_state: 'מצב נעילת PIN',
  pin_retries: 'ניסיונות PIN שנותרו',
  puk_retries: 'ניסיונות PUK שנותרו',
  lte_bands: 'תדרי LTE נתמכים',
  active_band: 'תדר פעיל כרגע',
  ttl: 'ערך TTL',
  enable: 'הפעלה (1 = פעיל, 0 = כבוי)',
  primary_dns: 'שרת DNS ראשי',
  secondary_dns: 'שרת DNS משני',
  timezone: 'אזור זמן',
  traffic_restrict: 'הגבלת נפח גלישה',
  traffic_start_day: 'יום תחילת מחזור חיוב',
  ip: 'כתובת IP',
  host: 'כתובת יעד',
  interval: 'מרווח זמן',
};

const SETTING_SECTIONS = [
  { id: 'wifisetting', label: 'רשת Wi-Fi', desc: 'שם רשת, סיסמה, ערוץ והצפנה', icon: Wifi, color: '#1a73e8' },
  { id: 'mobilesetting', label: 'רשת סלולרית ו-APN', desc: 'מצב LTE/WCDMA והגדרות APN', icon: Globe, color: '#0b8043' },
  { id: 'lansetting', label: 'רשת מקומית ו-DHCP', desc: 'כתובת שער וטווח כתובות IP', icon: Router, color: '#7b61ff' },
  { id: 'simslot', label: 'חריץ SIM / eSIM', desc: 'בחירת סים פיזי או אלקטרוני', icon: Cpu, color: '#00897b' },
  { id: 'simpin', label: 'ניהול קוד PIN', desc: 'הגנה ופתיחה אוטומטית של הסים', icon: Lock, color: '#ea8600' },
  { id: 'band', label: 'תדרי LTE (BAND)', desc: 'בחירת תדרי קליטה פעילים', icon: Radio, color: '#d93025' },
  { id: 'trafficrestrict', label: 'הגבלת נפח גלישה', desc: 'מעקב והתראה על חבילת גלישה', icon: Sliders, color: '#3949ab' },
  { id: 'customdns', label: 'שרתי DNS מותאמים', desc: 'קביעת DNS אישי לחיבור', icon: Shield, color: '#00838f' },
  { id: 'macfilter', label: 'סינון MAC', desc: 'חסימה או הרשאה של מכשירים', icon: Shield, color: '#5e35b1' },
  { id: 'portforward', label: 'הפניית פורטים', desc: 'הגדרות Port Forwarding', icon: Router, color: '#43a047' },
  { id: 'dmz', label: 'הגדרות DMZ', desc: 'חשיפת מארח פנימי לרשת', icon: Globe, color: '#f4511e' },
  { id: 'wifienabler', label: 'מתג Wi-Fi ראשי', desc: 'הדלקה או כיבוי של הרשת האלחוטית', icon: Wifi, color: '#0288d1' },
  { id: 'ttl', label: 'הגדרת TTL', desc: 'שינוי ערך TTL לחבילות נתונים', icon: Sliders, color: '#6d4c41' },
  { id: 'pingcheck', label: 'בדיקת PING אוטומטית', desc: 'שומר חיבור והפעלה מחדש בתקלה', icon: Radio, color: '#2e7d32' },
  { id: 'autoreboot', label: 'הפעלה מחדש אוטומטית', desc: 'תזמון אתחול קבוע למודם', icon: Clock, color: '#ef6c00' },
  { id: 'timezone', label: 'אזור זמן', desc: 'שעון מערכת מקומי של הנטסטיק', icon: Clock, color: '#546e7a' },
  { id: 'telnet', label: 'שירות Telnet', desc: 'גישה מרחוק לניפוי שגיאות', icon: Cpu, color: '#455a64' },
  { id: 'syslog', label: 'יומן מערכת', desc: 'צפייה בלוגים הפנימיים של המכשיר', icon: FileText, color: '#37474f' },
];

export const DeviceSettingsPage: React.FC<Props> = ({ device, notify }) => {
  const [activeId, setActiveId] = useState('wifisetting');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState<Record<string, any> | null>(null);
  const [rawMode, setRawMode] = useState(false);
  const [rawText, setRawText] = useState('');

  const activeMeta = SETTING_SECTIONS.find((s) => s.id === activeId)!;

  const loadEndpoint = async (endpoint: string) => {
    setLoading(true);
    setData(null);
    const res = await api.getSetting(device.url, endpoint);
    setLoading(false);
    if (!res.ok) {
      notify(res.error || 'לא ניתן לטעון את ההגדרה הזו');
      return;
    }
    setData(res.data || {});
    setRawText(JSON.stringify(res.data || {}, null, 2));
  };

  useEffect(() => {
    if (device.family === 'ufi') {
      loadEndpoint(activeId);
    }
  }, [activeId, device.url]);

  const handleSave = async () => {
    if (!data) return;
    let payload = data;
    if (rawMode) {
      try {
        payload = JSON.parse(rawText);
      } catch {
        notify('המבנה שהוזן אינו JSON תקין');
        return;
      }
    }
    setSaving(true);
    const res = await api.setSetting(device.url, activeId, payload);
    setSaving(false);
    if (res.ok) {
      notify('ההגדרות נשמרו בנטסטיק בהצלחה!');
      loadEndpoint(activeId);
    } else {
      notify(res.error || 'שמירת ההגדרות נכשלה');
    }
  };

  const handleReboot = async () => {
    if (!confirm('להפעיל מחדש את הנטסטיק עכשיו? החיבור יתנתק לכדקה.')) return;
    const res = await api.setSetting(device.url, 'reboot', {});
    if (res.ok) {
      notify('פקודת הפעלה מחדש נשלחה לנטסטיק');
    } else {
      notify(res.error || 'שגיאה בהפעלה מחדש');
    }
  };

  if (device.family !== 'ufi') {
    return (
      <div className="scroll-page animate-in">
        <div className="md-card" style={{ padding: 36, textAlign: 'center' }}>
          <h2 style={{ marginTop: 0 }}>ניהול הגדרות עבור {device.label}</h2>
          <p style={{ color: 'var(--md-text-muted)' }}>
            לדגם הזה ניתן לפתוח ישירות את ממשק הניהול המלא שלו בלחיצה אחת:
          </p>
          <a
            href={device.url}
            target="_blank"
            rel="noreferrer"
            className="pill-btn primary lg"
            style={{ textDecoration: 'none' }}
          >
            <ExternalLink size={18} />
            <span>פתח ממשק {device.host}</span>
          </a>
        </div>
      </div>
    );
  }

  const fields = data ? Object.entries(data) : [];

  return (
    <div className="sms-layout animate-in" style={{ gridTemplateColumns: '290px minmax(0, 1fr)' }}>
      {/* Sections sidebar */}
      <div className="md-card thread-list-panel">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>כל ממשקי המכשיר</h2>
            <span style={{ fontSize: 12, color: 'var(--md-text-muted)' }}>
              {SETTING_SECTIONS.length} הגדרות זמינות
            </span>
          </div>
          <button className="icon-btn danger" onClick={handleReboot} title="הפעלה מחדש לנטסטיק">
            <Power size={18} />
          </button>
        </div>

        <div className="thread-scroll">
          {SETTING_SECTIONS.map((s) => {
            const Icon = s.icon;
            const active = s.id === activeId;
            return (
              <button
                key={s.id}
                className={`thread-item ${active ? 'active' : ''}`}
                style={{ padding: '10px 12px' }}
                onClick={() => setActiveId(s.id)}
              >
                <div
                  className="stat-icon"
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 12,
                    background: active ? 'var(--md-surface)' : `${s.color}18`,
                    color: s.color,
                    flexShrink: 0,
                  }}
                >
                  <Icon size={18} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>{s.label}</div>
                  <div style={{ fontSize: 11.5, opacity: 0.72, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {s.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        <a
          href={device.url}
          target="_blank"
          rel="noreferrer"
          className="pill-btn"
          style={{ textDecoration: 'none', width: '100%' }}
        >
          <ExternalLink size={15} />
          <span>פתח ממשק מקורי בדפדפן</span>
        </a>
      </div>

      {/* Editor panel */}
      <div className="md-card scroll-page" style={{ padding: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 21, fontWeight: 800 }}>{activeMeta.label}</h2>
            <div style={{ fontSize: 13, color: 'var(--md-text-muted)', marginTop: 3 }}>
              {activeMeta.desc} · <span className="ltr">/cgi-bin/{activeId}.cgi</span>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="pill-btn" onClick={() => setRawMode((v) => !v)}>
              {rawMode ? 'תצוגת טופס' : 'מצב JSON מתקדם'}
            </button>
            <button className="icon-btn" onClick={() => loadEndpoint(activeId)} disabled={loading} title="רענן">
              <RefreshCw size={17} className={loading ? 'spin' : ''} />
            </button>
            {activeId !== 'syslog' && (
              <button className="pill-btn primary" onClick={handleSave} disabled={saving || loading}>
                <Save size={16} />
                <span>{saving ? 'שומר...' : 'שמור שינויים'}</span>
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--md-text-muted)' }}>
            טוען נתונים מהנטסטיק...
          </div>
        ) : rawMode ? (
          <textarea
            className="md-textarea ltr"
            rows={18}
            style={{ fontFamily: 'ui-monospace, SFMono-Regular, monospace', fontSize: 13 }}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
          />
        ) : fields.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', color: 'var(--md-text-muted)' }}>
            אין שדות להצגה בהגדרה הזו כרגע
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 14 }}>
            {fields.map(([key, val]) => {
              const isObj = typeof val === 'object' && val !== null;
              return (
                <div
                  key={key}
                  style={{
                    padding: 14,
                    borderRadius: 18,
                    background: 'var(--md-surface-tonal)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    gridColumn: isObj || String(val).length > 80 ? '1 / -1' : undefined,
                  }}
                >
                  <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--md-text)', display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                    <span>{FIELD_LABELS_HE[key] || key}</span>
                    {FIELD_LABELS_HE[key] && (
                      <span className="ltr" style={{ fontSize: 11, color: 'var(--md-text-muted)', fontWeight: 500 }}>
                        {key}
                      </span>
                    )}
                  </label>
                  {isObj ? (
                    <textarea
                      className="md-textarea ltr"
                      rows={4}
                      style={{ fontSize: 12.5, background: 'var(--md-surface)' }}
                      value={JSON.stringify(val, null, 2)}
                      onChange={(e) => {
                        try {
                          const parsed = JSON.parse(e.target.value);
                          setData({ ...data, [key]: parsed });
                        } catch {
                          // keep editing
                        }
                      }}
                    />
                  ) : typeof val === 'boolean' ? (
                    <button
                      type="button"
                      onClick={() => setData({ ...data, [key]: !val })}
                      style={{ display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600 }}
                    >
                      <span className={`switch-btn ${val ? 'on' : ''}`} />
                      <span>{val ? 'פעיל' : 'כבוי'}</span>
                    </button>
                  ) : (
                    <input
                      className="md-input ltr"
                      style={{ background: 'var(--md-surface)', height: 40 }}
                      value={String(val ?? '')}
                      onChange={(e) => {
                        const nextVal = typeof val === 'number' && !Number.isNaN(Number(e.target.value)) && e.target.value !== ''
                          ? Number(e.target.value)
                          : e.target.value;
                        setData({ ...data, [key]: nextVal });
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
