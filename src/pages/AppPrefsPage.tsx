import React from 'react';
import {
  Palette,
  Fingerprint,
  Radar,
  Sun,
  Moon,
  LogOut,
  ShieldCheck,
  Download,
} from 'lucide-react';
import type { AppSettings, Contact, SecurityMeta, SmsMessage } from '../types';

interface Props {
  settings: AppSettings;
  security: SecurityMeta;
  messages: SmsMessage[];
  contacts: Contact[];
  onUpdate: (patch: Partial<AppSettings>) => void;
  onRescan: () => void;
  notify: (msg: string) => void;
}

const ACCENTS: Array<{ id: AppSettings['accent']; label: string; color: string }> = [
  { id: 'blue', label: 'כחול גוגל', color: '#1a73e8' },
  { id: 'mint', label: 'מנטה רענן', color: '#00897b' },
  { id: 'violet', label: 'סגול מודרני', color: '#6d4aff' },
  { id: 'coral', label: 'אלמוג חם', color: '#e85d3f' },
];

export const AppPrefsPage: React.FC<Props> = ({
  settings,
  security,
  messages,
  contacts,
  onUpdate,
  onRescan,
  notify,
}) => {
  const exportBackup = () => {
    const blob = new Blob(
      [JSON.stringify({ exportedAt: new Date().toISOString(), contacts, messages }, null, 2)],
      { type: 'application/json' }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `netstick-hub-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('קובץ הגיבוי של ההודעות ואנשי הקשר הורד בהצלחה');
  };

  return (
    <div className="scroll-page animate-in">
      <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 800 }}>הגדרות האפליקציה</h2>
      <p style={{ margin: '0 0 18px', fontSize: 13.5, color: 'var(--md-text-muted)' }}>
        התאמה אישית של הצבעים, האבטחה והגיבוי המקומי
      </p>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
        {/* Appearance */}
        <div className="md-card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <Palette size={20} color="var(--md-primary)" />
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>עיצוב וצבעי Material You</h3>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>מצב תצוגה</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                className={`pill-btn ${settings.theme === 'light' ? 'primary' : ''}`}
                style={{ height: 38 }}
                onClick={() => onUpdate({ theme: 'light' })}
              >
                <Sun size={16} />
                <span>בהיר</span>
              </button>
              <button
                className={`pill-btn ${settings.theme === 'dark' ? 'primary' : ''}`}
                style={{ height: 38 }}
                onClick={() => onUpdate({ theme: 'dark' })}
              >
                <Moon size={16} />
                <span>כהה</span>
              </button>
            </div>
          </div>

          <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 10 }}>ערכת צבעים</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
            {ACCENTS.map((a) => (
              <button
                key={a.id}
                onClick={() => onUpdate({ accent: a.id })}
                style={{
                  padding: '10px 14px',
                  borderRadius: 18,
                  background: settings.accent === a.id ? 'var(--md-primary-container)' : 'var(--md-surface-tonal)',
                  border: `2px solid ${settings.accent === a.id ? a.color : 'transparent'}`,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  fontWeight: 700,
                  fontSize: 13.5,
                }}
              >
                <span style={{ width: 18, height: 18, borderRadius: '50%', background: a.color }} />
                <span>{a.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Security */}
        <div className="md-card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <Fingerprint size={20} color="var(--md-secondary)" />
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>אבטחה וכספת מערכת</h3>
          </div>

          <div style={{ padding: 14, borderRadius: 18, background: 'var(--md-surface-tonal)', marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 14 }}>
              <ShieldCheck size={16} color="var(--md-secondary)" />
              <span>כספת פעילה: {security.vault}</span>
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--md-text-muted)', marginTop: 4 }}>
              סיסמאות הנטסטיק נשמרות מוצפנות בכספת המובנית של {security.os} ולעולם לא בקובץ טקסט גלוי.
            </div>
          </div>

          <ToggleRow
            label={`דרוש אימות מחשב (${security.biometricLabel})`}
            desc="יבקש אישור ביומטרי או סיסמת מחשב לפני שליפת סיסמה שמורה"
            value={settings.requireSystemAuth}
            onToggle={() => onUpdate({ requireSystemAuth: !settings.requireSystemAuth })}
          />
          <ToggleRow
            label="סריקה חד-פעמית אוטומטית בהפעלה"
            desc="מאתר אוטומטית כתובות נטסטיק וראוטרים בכל פתיחה"
            value={settings.autoScanOnLaunch}
            onToggle={() => onUpdate({ autoScanOnLaunch: !settings.autoScanOnLaunch })}
          />
          <ToggleRow
            label="התראות שולחן עבודה וצליל על SMS חדש"
            desc="מתריע מיד כשהודעה חדשה מתקבלת ברקע"
            value={settings.desktopNotifications}
            onToggle={() => {
              if (!settings.desktopNotifications && typeof Notification !== 'undefined' && Notification.permission === 'default') {
                Notification.requestPermission().catch(() => {});
              }
              onUpdate({ desktopNotifications: !settings.desktopNotifications });
            }}
          />
          <ToggleRow
            label="ארכיון מקומי אוטומטי להודעות"
            desc="שומר במחשב עותק של כל הודעה גם אם תמחק אותה מהנטסטיק"
            value={settings.autoArchiveSms !== false}
            onToggle={() => onUpdate({ autoArchiveSms: settings.autoArchiveSms === false })}
          />
        </div>

        {/* Backup & Connection */}
        <div className="md-card" style={{ padding: 22 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
            <Radar size={20} color="var(--md-tertiary)" />
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>גיבוי וחיבור מכשיר</h3>
          </div>
          <p style={{ fontSize: 13.5, color: 'var(--md-text-muted)', marginTop: 0 }}>
            שמור לעצמך קובץ גיבוי מסודר הכולל את כל {messages.length} ההודעות ו-{contacts.length} אנשי הקשר שלך.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button className="pill-btn soft" onClick={exportBackup}>
              <Download size={17} />
              <span>ייצא גיבוי מלא (JSON)</span>
            </button>
            <button className="pill-btn" onClick={onRescan}>
              <LogOut size={17} />
              <span>החלף מכשיר / חזור למסך סריקה</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

const ToggleRow: React.FC<{ label: string; desc: string; value: boolean; onToggle: () => void }> = ({
  label,
  desc,
  value,
  onToggle,
}) => (
  <button
    type="button"
    onClick={onToggle}
    style={{
      width: '100%',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 12,
      padding: '10px 0',
      textAlign: 'right',
    }}
  >
    <div>
      <div style={{ fontWeight: 700, fontSize: 14 }}>{label}</div>
      <div style={{ fontSize: 12.5, color: 'var(--md-text-muted)' }}>{desc}</div>
    </div>
    <span className={`switch-btn ${value ? 'on' : ''}`} />
  </button>
);
