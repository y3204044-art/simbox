import React, { useEffect, useRef, useState } from 'react';
import {
  MessageSquare,
  Users,
  Activity,
  SlidersHorizontal,
  Settings,
  Wifi,
  Sun,
  Moon,
  LogOut,
  Signal,
} from 'lucide-react';
import { api } from './api';
import { ScanAuthScreen } from './pages/ScanAuthScreen';
import { MessagesPage } from './pages/MessagesPage';
import { ContactsPage } from './pages/ContactsPage';
import { StatusPage } from './pages/StatusPage';
import { DeviceSettingsPage } from './pages/DeviceSettingsPage';
import { AppPrefsPage } from './pages/AppPrefsPage';
import type {
  AppSettings,
  Contact,
  DeviceInfo,
  DeviceStatusSummary,
  NavTab,
  SecurityMeta,
  SmsMessage,
} from './types';

const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  accent: 'blue',
  requireSystemAuth: false,
  autoScanOnLaunch: true,
  autoRefreshSeconds: 20,
  desktopNotifications: true,
};

export function App() {
  const [booted, setBooted] = useState(false);
  const [security, setSecurity] = useState<SecurityMeta>({
    os: 'macOS',
    vault: 'Apple Keychain',
    biometricLabel: 'Touch ID או סיסמת המק',
  });
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [contacts, setContacts] = useState<Contact[]>([]);

  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [tab, setTab] = useState<NavTab>('messages');

  const [messages, setMessages] = useState<SmsMessage[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [smsLoading, setSmsLoading] = useState(false);

  const [status, setStatus] = useState<DeviceStatusSummary | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);

  const [chatTargetPhone, setChatTargetPhone] = useState<string | null>(null);
  const [contactPrefillPhone, setContactPrefillPhone] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const smsInFlightRef = useRef(false);
  const statusInFlightRef = useRef(false);
  const lastCountsRef = useRef<{ inbox: number; outbox: number; unread: number } | null>(null);
  const lastFingerprintRef = useRef('');

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3200);
  };

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
    document.documentElement.setAttribute('data-accent', settings.accent);
  }, [settings.theme, settings.accent]);

  useEffect(() => {
    (async () => {
      const res = await api.bootstrap();
      if (res.ok) {
        setSecurity(res.security);
        setSettings(res.settings);
        setContacts(res.contacts);
      }
      setBooted(true);
    })();
  }, []);

  const updateAppSettings = async (patch: Partial<AppSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    await api.saveAppSettings(patch);
  };

  const fetchSms = async (targetUrl: string, { silent = false }: { silent?: boolean } = {}) => {
    if (smsInFlightRef.current) return;
    smsInFlightRef.current = true;
    if (!silent) setSmsLoading(true);
    try {
      const res = await api.getAllSms(targetUrl);
      if (res.sessionExpired) {
        notify('פג תוקף ההתחברות — יש להתחבר מחדש');
        setDevice(null);
        return;
      }
      if (res.ok) {
        const expectedTotal = (res.inboxCount || 0) + (res.outboxCount || 0);
        // Protect against transient empty responses wiping existing conversations
        if (expectedTotal > 0 && res.messages.length === 0) {
          return;
        }
        lastCountsRef.current = {
          inbox: res.inboxCount || 0,
          outbox: res.outboxCount || 0,
          unread: res.unreadCount || 0,
        };
        setUnreadCount(res.unreadCount || 0);
        setMessages((prev) => {
          let nextList = res.messages;
          // If modem dropped a couple items transiently, merge with previous known messages
          if (expectedTotal > res.messages.length && prev.length > 0) {
            const byKey = new Map<string, SmsMessage>();
            for (const m of prev) byKey.set(`${m.box}:${m.ident}`, m);
            for (const m of res.messages) byKey.set(`${m.box}:${m.ident}`, m);
            nextList = [...byKey.values()].sort((a, b) =>
              (b.timestamp || '').localeCompare(a.timestamp || '')
            );
          }
          const fp = nextList.map((m) => `${m.box}:${m.ident}:${m.unread ? 1 : 0}`).join('|');
          if (fp === lastFingerprintRef.current) return prev;
          lastFingerprintRef.current = fp;
          return nextList;
        });
      }
    } finally {
      smsInFlightRef.current = false;
      if (!silent) setSmsLoading(false);
    }
  };

  const fetchStatus = async (targetUrl: string, { silent = false }: { silent?: boolean } = {}) => {
    if (statusInFlightRef.current) return;
    statusInFlightRef.current = true;
    if (!silent) setStatusLoading(true);
    try {
      const res = await api.getStatus(targetUrl);
      if (res.ok && res.summary) {
        setStatus(res.summary);
      }
    } finally {
      statusInFlightRef.current = false;
      if (!silent) setStatusLoading(false);
    }
  };

  const handleConnected = (dev: DeviceInfo) => {
    lastCountsRef.current = null;
    lastFingerprintRef.current = '';
    setDevice(dev);
    setTab(dev.supportsSms ? 'messages' : 'settings');
    if (dev.family !== 'generic') {
      // Load SMS first, then status sequentially so we never race the tiny modem
      fetchSms(dev.url).then(() => fetchStatus(dev.url));
    }
  };

  // Smart differential polling: ONLY checks tiny counts (2 fast GETs),
  // and ONLY reloads full SMS list when a message was actually added/removed!
  useEffect(() => {
    if (!device || device.family === 'generic') return;
    const intervalMs = Math.max(25, settings.autoRefreshSeconds) * 1000;
    const id = setInterval(async () => {
      if (smsInFlightRef.current || statusInFlightRef.current) return;
      const check = await api.checkSmsCounts(device.url);
      if (check.sessionExpired) {
        notify('פג תוקף ההתחברות — יש להתחבר מחדש');
        setDevice(null);
        return;
      }
      if (check.ok && !check.unsupported) {
        const prev = lastCountsRef.current;
        const changed =
          !prev ||
          prev.inbox !== (check.inboxCount || 0) ||
          prev.outbox !== (check.outboxCount || 0) ||
          prev.unread !== (check.unreadCount || 0);
        if (changed) {
          await fetchSms(device.url, { silent: true });
        }
      }
    }, intervalMs);
    return () => clearInterval(id);
  }, [device?.url, settings.autoRefreshSeconds]);

  const handleLogout = async () => {
    if (device) await api.logout(device.url);
    setDevice(null);
    setMessages([]);
    setStatus(null);
    setUnreadCount(0);
  };

  const handleSendSms = async (address: string, content: string) => {
    if (!device) return false;
    const res = await api.sendSms(device.url, address, content);
    if (!res.ok) {
      notify(res.error || 'השליחה נכשלה');
      return false;
    }
    notify('ההודעה נשלחה בהצלחה!');
    await fetchSms(device.url);
    return true;
  };

  const handleMarkRead = async (idents: string[]) => {
    if (!device) return;
    setMessages((prev) =>
      prev.map((m) => (idents.includes(m.ident) && m.box === 'inbox' ? { ...m, unread: false } : m))
    );
    setUnreadCount((c) => Math.max(0, c - idents.length));
    for (const id of idents) {
      await api.markRead(device.url, id);
    }
  };

  const handleDeleteSms = async (box: 'inbox' | 'outbox', idents: string[]) => {
    if (!device) return;
    const res = await api.deleteSms(device.url, box, idents);
    if (res.ok) {
      notify('ההודעה נמחקה');
      fetchSms(device.url);
    }
  };

  const handleSaveContact = async (contact: Partial<Contact>) => {
    const res = await api.saveContact(contact);
    if (res.ok) {
      setContacts(res.contacts);
      notify('איש הקשר נשמר!');
    }
  };

  const handleDeleteContact = async (id: string) => {
    const res = await api.deleteContact(id);
    if (res.ok) {
      setContacts(res.contacts);
      notify('איש הקשר הוסר');
    }
  };

  if (!booted) {
    return (
      <div className="auth-shell">
        <div className="radar-orb scanning">
          <Wifi size={40} />
        </div>
      </div>
    );
  }

  if (!device) {
    return (
      <>
        <ScanAuthScreen
          security={security}
          settings={settings}
          onToggleTheme={() => updateAppSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
          onConnected={handleConnected}
          notify={notify}
        />
        {toast && <div className="toast-bar">{toast}</div>}
      </>
    );
  }

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ size?: number | string }>; badge?: number }> = [
    { id: 'messages', label: 'הודעות', icon: MessageSquare, badge: unreadCount },
    { id: 'contacts', label: 'אנשי קשר', icon: Users },
    { id: 'status', label: 'סטטוס', icon: Activity },
    { id: 'settings', label: 'ממשק המכשיר', icon: SlidersHorizontal },
    { id: 'app', label: 'הגדרות', icon: Settings },
  ];

  return (
    <div className="app-shell">
      {/* Material You Navigation Rail */}
      <aside className="nav-rail">
        <div className="rail-logo" title="נטסטיק האב">
          <Wifi size={26} />
        </div>

        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              className={`rail-item ${active ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              <span className="rail-pill">
                <Icon size={21} />
                {item.badge && item.badge > 0 ? <span className="badge-dot">{item.badge}</span> : null}
              </span>
              <span>{item.label}</span>
            </button>
          );
        })}

        <div style={{ flex: 1 }} />

        <button
          className="icon-btn"
          onClick={() => updateAppSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })}
          title="החלף מצב בהיר/כהה"
        >
          {settings.theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
        </button>
        <button className="icon-btn danger" onClick={handleLogout} title="התנתק וחזור לסריקה">
          <LogOut size={18} />
        </button>
      </aside>

      {/* Main Content */}
      <div className="app-main">
        <header className="topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>נטסטיק האב</h1>
            <span className="chip primary ltr">{device.host}</span>
            {status?.operator && (
              <span className="chip success">
                <Signal size={13} />
                <span>{status.operator} · {status.networkType}</span>
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span className="chip">{device.familyLabel}</span>
          </div>
        </header>

        <main className="workspace">
          {tab === 'messages' && (
            <MessagesPage
              messages={messages}
              contacts={contacts}
              loading={smsLoading}
              initialPhone={chatTargetPhone}
              onClearInitialPhone={() => setChatTargetPhone(null)}
              onRefresh={() => fetchSms(device.url)}
              onSend={handleSendSms}
              onMarkRead={handleMarkRead}
              onDelete={handleDeleteSms}
              onQuickSaveContact={(phone) => {
                setContactPrefillPhone(phone);
                setTab('contacts');
              }}
              notify={notify}
            />
          )}
          {tab === 'contacts' && (
            <ContactsPage
              contacts={contacts}
              prefillPhone={contactPrefillPhone}
              onClearPrefill={() => setContactPrefillPhone(null)}
              onSave={handleSaveContact}
              onDelete={handleDeleteContact}
              onStartChat={(phone) => {
                setChatTargetPhone(phone);
                setTab('messages');
              }}
            />
          )}
          {tab === 'status' && (
            <StatusPage
              device={device}
              status={status}
              loading={statusLoading}
              onRefresh={() => fetchStatus(device.url)}
            />
          )}
          {tab === 'settings' && <DeviceSettingsPage device={device} notify={notify} />}
          {tab === 'app' && (
            <AppPrefsPage
              settings={settings}
              security={security}
              messages={messages}
              contacts={contacts}
              onUpdate={updateAppSettings}
              onRescan={handleLogout}
              notify={notify}
            />
          )}
        </main>
      </div>

      {toast && <div className="toast-bar">{toast}</div>}
    </div>
  );
}
export default App;
