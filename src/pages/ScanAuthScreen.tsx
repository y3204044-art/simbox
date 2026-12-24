import React, { useEffect, useState } from 'react';
import {
  Wifi,
  Radar,
  ShieldCheck,
  Fingerprint,
  KeyRound,
  Plus,
  RefreshCw,
  CheckCircle2,
  Router,
  Smartphone,
  ArrowLeft,
  Trash2,
  Sun,
  Moon,
  Sparkles,
  Globe,
} from 'lucide-react';
import { api } from '../api';
import type { AppSettings, DeviceInfo, SecurityMeta } from '../types';

interface Props {
  security: SecurityMeta;
  settings: AppSettings;
  onToggleTheme: () => void;
  onConnected: (device: DeviceInfo, username: string) => void;
  notify: (msg: string) => void;
}

export const ScanAuthScreen: React.FC<Props> = ({
  security,
  settings,
  onToggleTheme,
  onConnected,
  notify,
}) => {
  const [scanning, setScanning] = useState(false);
  const [scanMeta, setScanMeta] = useState<{ scannedCount: number; durationMs: number; defaultGateway: string | null } | null>(null);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [selected, setSelected] = useState<DeviceInfo | null>(null);

  const [manualUrl, setManualUrl] = useState('');
  const [showManual, setShowManual] = useState(false);
  const [probing, setProbing] = useState(false);

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [rememberPassword, setRememberPassword] = useState(true);
  const [loggingIn, setLoggingIn] = useState(false);
  const [error, setError] = useState('');

  const runScan = async () => {
    setScanning(true);
    setError('');
    try {
      const res = await api.scan();
      if (res.ok) {
        setDevices(res.devices);
        setScanMeta({
          scannedCount: res.scannedCount,
          durationMs: res.durationMs,
          defaultGateway: res.defaultGateway,
        });
        if (res.devices.length > 0 && !selected) {
          setSelected(res.devices[0]);
          setUsername(res.devices[0].defaultUser || 'admin');
        }
      }
    } catch {
      setError('שגיאה בזמן סריקת כתובות הרשת');
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    if (settings.autoScanOnLaunch) {
      runScan();
    }
  }, []);

  const handleProbeManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualUrl.trim()) return;
    setProbing(true);
    setError('');
    const res = await api.probe(manualUrl.trim());
    setProbing(false);
    if (!res.ok || !res.device) {
      setError(res.error || 'לא נמצא מכשיר בכתובת הזו');
      return;
    }
    setDevices((prev) => [res.device!, ...prev.filter((d) => d.url !== res.device!.url)]);
    setSelected(res.device);
    setUsername(res.device.defaultUser || 'admin');
    setShowManual(false);
    setManualUrl('');
    notify('הכתובת אומתה בהצלחה!');
  };

  const handleLogin = async (useSaved = false) => {
    if (!selected) return;
    setError('');

    if (useSaved && settings.requireSystemAuth) {
      const verify = await api.systemVerify(`אימות זהות להתחברות אל ${selected.label}`);
      if (!verify.verified) {
        setError(verify.error || 'אימות הזהות בוטל');
        return;
      }
    }

    setLoggingIn(true);
    const res = await api.login({
      url: selected.url,
      family: selected.family,
      label: selected.label,
      username: username.trim() || 'admin',
      password: useSaved ? undefined : password,
      rememberPassword: !useSaved && rememberPassword,
      useSaved,
    });
    setLoggingIn(false);

    if (!res.ok) {
      setError(res.error || 'ההתחברות נכשלה');
      return;
    }

    notify(`התחברת אל ${selected.host}`);
    onConnected(
      { ...selected, hasSavedPassword: res.hasSavedPassword ?? selected.hasSavedPassword },
      res.username || username
    );
  };

  const handleForget = async () => {
    if (!selected) return;
    await api.forgetPassword(selected.url, username);
    setDevices((prev) =>
      prev.map((d) => (d.url === selected.url ? { ...d, hasSavedPassword: false } : d))
    );
    setSelected({ ...selected, hasSavedPassword: false });
    notify('הסיסמה השמורה הוסרה מהכספת');
  };

  return (
    <div className="auth-shell">
      <div style={{ position: 'absolute', top: 20, left: 20, zIndex: 5, display: 'flex', gap: 10 }}>
        <button className="icon-btn" onClick={onToggleTheme} title="החלף מצב תצוגה">
          {settings.theme === 'dark' ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </div>

      <div className="auth-card animate-in">
        {/* Header */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center' }}>
          <div className={`radar-orb ${scanning ? 'scanning' : ''}`}>
            {scanning ? <Radar size={42} className="spin" /> : <Wifi size={42} />}
          </div>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 800, letterSpacing: '-0.02em' }}>
            נטסטיק האב
          </h1>
          <p style={{ margin: '8px 0 0', fontSize: 15, color: 'var(--md-text-muted)', maxWidth: 460 }}>
            {scanning
              ? 'סורק אוטומטית כתובות נטסטיק וראוטרים נפוצים ברשת...'
              : devices.length > 0
              ? `נמצאו ${devices.length} מכשירים זמינים — בחר כתובת והתחבר בקליק`
              : 'לא זוהה נטסטיק מחובר כרגע — ניתן לסרוק שוב או להזין כתובת ידנית'}
          </p>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14, justifyContent: 'center' }}>
            <button className="pill-btn soft" onClick={runScan} disabled={scanning}>
              <RefreshCw size={16} className={scanning ? 'spin' : ''} />
              <span>{scanning ? 'סורק עכשיו...' : 'סריקה מחדש'}</span>
            </button>
            <button className="pill-btn" onClick={() => setShowManual((v) => !v)}>
              <Plus size={16} />
              <span>כתובת ידנית</span>
            </button>
            {scanMeta && !scanning && (
              <span className="chip">
                <Sparkles size={13} />
                <span>נבדקו {scanMeta.scannedCount} כתובות ב-{(scanMeta.durationMs / 1000).toFixed(1)} שניות</span>
              </span>
            )}
          </div>
        </div>

        {/* Manual address form */}
        {showManual && (
          <form
            onSubmit={handleProbeManual}
            className="animate-in"
            style={{
              marginTop: 18,
              padding: 14,
              borderRadius: 22,
              background: 'var(--md-surface-tonal)',
              display: 'flex',
              gap: 10,
              alignItems: 'center',
            }}
          >
            <input
              className="md-input ltr"
              placeholder="192.168.100.1 או http://192.168.8.1"
              value={manualUrl}
              onChange={(e) => setManualUrl(e.target.value)}
            />
            <button className="pill-btn primary" type="submit" disabled={probing}>
              {probing ? 'מאמת...' : 'אמת כתובת'}
            </button>
          </form>
        )}

        {/* Discovered Devices Verification Cards */}
        {devices.length > 0 && (
          <div className="device-grid">
            {devices.map((d) => {
              const isSelected = selected?.url === d.url;
              return (
                <button
                  key={d.url}
                  className={`device-card ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    setSelected(d);
                    setUsername(d.defaultUser || 'admin');
                    setError('');
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
                    <div
                      className="stat-icon"
                      style={{
                        background: d.supportsSms ? 'var(--md-primary-container)' : 'var(--md-surface-high)',
                        color: d.supportsSms ? 'var(--md-primary)' : 'var(--md-text-muted)',
                      }}
                    >
                      {d.supportsSms ? <Smartphone size={22} /> : d.family === 'generic' ? <Globe size={22} /> : <Router size={22} />}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {d.verified && (
                        <span className="chip success">
                          <CheckCircle2 size={12} />
                          <span>מאומת</span>
                        </span>
                      )}
                      {d.isDefaultGateway && (
                        <span className="chip purple">שער פעיל</span>
                      )}
                    </div>
                  </div>
                  <div style={{ width: '100%' }}>
                    <div style={{ fontWeight: 700, fontSize: 15.5 }}>{d.label}</div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                      <span className="ltr" style={{ fontSize: 13, color: 'var(--md-text-muted)', fontWeight: 500 }}>
                        {d.host}
                      </span>
                      <span className="chip">{d.familyLabel}</span>
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {d.supportsSms && <span className="chip primary">SMS מלא</span>}
                    {d.hasSavedPassword && (
                      <span className="chip warn">
                        <KeyRound size={11} />
                        <span>סיסמה שמורה</span>
                      </span>
                    )}
                    {typeof d.latencyMs === 'number' && (
                      <span className="chip ltr">{d.latencyMs} ms</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Verification & Login Panel */}
        {selected && selected.family === 'generic' && (
          <div
            className="animate-in"
            style={{
              marginTop: 22,
              padding: 22,
              borderRadius: 26,
              background: 'var(--md-surface-tonal)',
              border: '1px solid var(--md-outline)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              textAlign: 'center',
              alignItems: 'center',
            }}
          >
            <span className="chip warn">זהו ראוטר רשת רגיל — לא נטסטיק SMS</span>
            <div style={{ fontWeight: 700, fontSize: 16 }}>
              הכתובת <span className="ltr">{selected.host}</span> אינה נטסטיק סלולרי תומך הודעות
            </div>
            <div style={{ fontSize: 13.5, color: 'var(--md-text-muted)', maxWidth: 480 }}>
              כדי לראות הודעות SMS, אנשי קשר, עוצמת קליטה והגדרות מודם אמיתיות — חבר את הנטסטיק שלך למחשב (לרוב בכתובת <span className="ltr">192.168.100.1</span>) ולחץ על סריקה מחדש.
            </div>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 4 }}>
              <button className="pill-btn primary" onClick={runScan} disabled={scanning}>
                <RefreshCw size={16} className={scanning ? 'spin' : ''} />
                <span>סרוק שוב לנטסטיק</span>
              </button>
              <a
                href={selected.url}
                target="_blank"
                rel="noreferrer"
                className="pill-btn"
                style={{ textDecoration: 'none' }}
              >
                <Globe size={16} />
                <span>פתח ממשק <span className="ltr">{selected.host}</span></span>
              </a>
            </div>
          </div>
        )}

        {selected && selected.family !== 'generic' && (
          <div
            className="animate-in"
            style={{
              marginTop: 22,
              padding: 22,
              borderRadius: 26,
              background: 'var(--md-surface-tonal)',
              border: '1px solid var(--md-outline)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <ShieldCheck size={20} color="var(--md-primary)" />
                <span style={{ fontWeight: 700, fontSize: 15 }}>
                  התחברות אל <span className="ltr">{selected.host}</span>
                </span>
              </div>
              <span className="chip">{security.vault}</span>
            </div>

            {selected.hasSavedPassword && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: 14,
                  borderRadius: 20,
                  background: 'var(--md-surface)',
                  marginBottom: 14,
                  border: '1px solid var(--md-outline)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div className="icon-btn" style={{ background: 'var(--md-secondary-container)', color: 'var(--md-on-secondary-container)' }}>
                    <Fingerprint size={22} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>נמצאה סיסמה שמורה בכספת</div>
                    <div style={{ fontSize: 12.5, color: 'var(--md-text-muted)' }}>
                      {settings.requireSystemAuth
                        ? `פתיחה מאובטחת באמצעות ${security.biometricLabel}`
                        : 'כניסה מהירה בלחיצה אחת'}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button className="icon-btn danger" onClick={handleForget} title="מחק סיסמה שמורה">
                    <Trash2 size={16} />
                  </button>
                  <button className="pill-btn primary" onClick={() => handleLogin(true)} disabled={loggingIn}>
                    <Fingerprint size={17} />
                    <span>{loggingIn ? 'מתחבר...' : 'כניסה מהירה'}</span>
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--md-text-muted)', marginBottom: 6, display: 'block' }}>
                  שם משתמש
                </label>
                <input
                  className="md-input ltr"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="admin"
                />
              </div>
              <div>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--md-text-muted)', marginBottom: 6, display: 'block' }}>
                  סיסמה
                </label>
                <input
                  className="md-input ltr"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleLogin(false)}
                  placeholder="הזן סיסמה (ברירת מחדל: admin)"
                />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginTop: 14,
                flexWrap: 'wrap',
                gap: 10,
              }}
            >
              <button
                type="button"
                onClick={() => setRememberPassword((v) => !v)}
                style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13.5, fontWeight: 600 }}
              >
                <span className={`switch-btn ${rememberPassword ? 'on' : ''}`} />
                <span>שמור סיסמה בצורה מאובטחת בכספת המחשב</span>
              </button>

              <button className="pill-btn primary lg" onClick={() => handleLogin(false)} disabled={loggingIn}>
                <span>{loggingIn ? 'מתחבר...' : 'התחבר למכשיר'}</span>
                <ArrowLeft size={18} />
              </button>
            </div>

            {error && (
              <div
                style={{
                  marginTop: 12,
                  padding: '10px 14px',
                  borderRadius: 16,
                  background: 'var(--md-danger-container)',
                  color: 'var(--md-on-danger-container)',
                  fontSize: 13.5,
                  fontWeight: 600,
                }}
              >
                {error}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
