import React, { useMemo, useState, useRef, useEffect } from 'react';
import {
  Search,
  Send,
  RefreshCw,
  Trash2,
  UserPlus,
  Plus,
  Copy,
  MessageSquare,
  Check,
  X,
  Paperclip,
  Loader2,
  Sparkles,
  Archive,
} from 'lucide-react';
import { api } from '../api';
import type { Contact, SmsMessage, SmsTemplate } from '../types';
import {
  canonicalPhoneKey,
  dialablePhone,
  formatDisplayPhone,
  formatHebrewDateHeading,
  formatSidebarTimestamp,
  formatTimeOnly,
  getDateDayKey,
  getSmsEpoch,
} from '../utils/phone';

interface Props {
  messages: SmsMessage[];
  contacts: Contact[];
  templates: SmsTemplate[];
  loading: boolean;
  initialPhone?: string | null;
  onClearInitialPhone?: () => void;
  onRefresh: () => void;
  onSend: (address: string, content: string) => Promise<boolean>;
  onMarkRead: (idents: string[]) => void;
  onDelete: (box: 'inbox' | 'outbox', idents: string[], alsoArchive?: boolean) => void;
  onSaveTemplates: (templates: SmsTemplate[]) => Promise<void>;
  onQuickSaveContact: (phone: string) => void;
  notify: (msg: string) => void;
}

function extractOtp(text: string): string | null {
  const m = String(text || '').match(/\b(\d{4,8})\b/);
  if (!m) return null;
  const lower = text.toLowerCase();
  if (
    lower.includes('code') ||
    lower.includes('otp') ||
    lower.includes('verify') ||
    text.includes('קוד') ||
    text.includes('אימות') ||
    text.includes('סיסמה')
  ) {
    return m[1];
  }
  return null;
}

function countSmsSegments(text: string) {
  const isUnicode = /[^\x00-\x7F]/.test(text);
  const len = text.length;
  if (len === 0) return { len: 0, limit: isUnicode ? 70 : 160, parts: 1, isUnicode };
  const single = isUnicode ? 70 : 160;
  const multi = isUnicode ? 67 : 153;
  const parts = len <= single ? 1 : Math.ceil(len / multi);
  return { len, limit: parts === 1 ? single : parts * multi, parts, isUnicode };
}

function avatarColor(seed: string) {
  const palette = ['#4285F4', '#34A853', '#EA4335', '#7B61FF', '#00ACC1', '#FF7043', '#EC407A'];
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

function renderMessageWithLinks(text: string) {
  const parts = String(text || '').split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, i) =>
    /^https?:\/\//i.test(part) ? (
      <a
        key={i}
        href={part}
        target="_blank"
        rel="noreferrer"
        className="ltr"
        style={{ color: 'inherit', textDecoration: 'underline', fontWeight: 600 }}
      >
        {part}
      </a>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    )
  );
}

export const MessagesPage: React.FC<Props> = ({
  messages,
  contacts,
  templates,
  loading,
  initialPhone,
  onClearInitialPhone,
  onRefresh,
  onSend,
  onMarkRead,
  onDelete,
  onSaveTemplates,
  onQuickSaveContact,
  notify,
}) => {
  const [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [newTplTitle, setNewTplTitle] = useState('');
  const [newTplText, setNewTplText] = useState('');

  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [newText, setNewText] = useState('');
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      notify('הקובץ גדול מדי (מקסימום 15MB)');
      return;
    }
    setUploading(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error('שגיאה בקריאת הקובץ'));
        reader.readAsDataURL(file);
      });
      const res = await api.uploadAttachment(file.name, file.type || 'application/octet-stream', base64, '72h');
      if (!res.ok || !res.url) {
        notify(res.error || 'העלאת הקובץ נכשלה');
        return;
      }
      const line = `קובץ מצורף (${file.name}): ${res.url}`;
      setDraft((prev) => (prev.trim() ? `${prev.trim()}\n${line}` : line));
      notify('הקובץ הועלה והקישור צורף להודעה (זמין ל-72 שעות)');
    } catch {
      notify('שגיאה בהעלאת הקובץ');
    } finally {
      setUploading(false);
    }
  };

  const contactMap = useMemo(() => {
    const map = new Map<string, Contact>();
    for (const c of contacts) {
      const k = canonicalPhoneKey(c.phone);
      if (k) map.set(k, c);
    }
    return map;
  }, [contacts]);

  // Group ALL incoming + outgoing messages under ONE canonical phone key
  // (+972501234567, 972501234567, 050-123-4567, 0501234567 all merge seamlessly!)
  const threads = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        dialPhone: string;
        displayPhone: string;
        contact?: Contact;
        messages: SmsMessage[];
        unreadCount: number;
        lastMessage: SmsMessage;
        lastEpoch: number;
      }
    >();

    for (const msg of messages) {
      const key = canonicalPhoneKey(msg.address) || msg.address || 'unknown';
      const epoch = getSmsEpoch(msg.timestamp);
      const existing = map.get(key);
      if (existing) {
        existing.messages.push(msg);
        if (msg.unread) existing.unreadCount++;
        if (epoch >= existing.lastEpoch) {
          existing.lastMessage = msg;
          existing.lastEpoch = epoch;
        }
      } else {
        map.set(key, {
          key,
          dialPhone: dialablePhone(msg.address),
          displayPhone: formatDisplayPhone(msg.address),
          contact: contactMap.get(key),
          messages: [msg],
          unreadCount: msg.unread ? 1 : 0,
          lastMessage: msg,
          lastEpoch: epoch,
        });
      }
    }

    // If user clicked "שלח הודעה" from Contacts to a number with no messages yet, show empty ready thread
    if (selectedKey && !map.has(selectedKey)) {
      const contact = contactMap.get(selectedKey);
      if (contact || selectedKey !== 'unknown') {
        map.set(selectedKey, {
          key: selectedKey,
          dialPhone: dialablePhone(contact?.phone || selectedKey),
          displayPhone: formatDisplayPhone(contact?.phone || selectedKey),
          contact,
          messages: [],
          unreadCount: 0,
          lastMessage: {
            id: 'empty',
            ident: 'empty',
            box: 'outbox',
            direction: 'out',
            address: contact?.phone || selectedKey,
            content: 'שיחה חדשה — כתוב הודעה למטה',
            timestamp: '',
            unread: false,
          },
          lastEpoch: Date.now(),
        });
      }
    }

    const list = [...map.values()].map((t) => ({
      ...t,
      messages: [...t.messages].sort((a, b) => {
        const diff = getSmsEpoch(a.timestamp) - getSmsEpoch(b.timestamp);
        if (diff !== 0) return diff;
        return (a.timestamp || '').localeCompare(b.timestamp || '');
      }),
    }));

    list.sort((a, b) => b.lastEpoch - a.lastEpoch);

    const q = query.trim().toLowerCase();
    if (!q) return list;
    const qKey = canonicalPhoneKey(q);
    return list.filter(
      (t) =>
        t.key.toLowerCase().includes(q) ||
        t.displayPhone.toLowerCase().includes(q) ||
        (qKey && t.key.includes(qKey)) ||
        (t.contact?.name || '').toLowerCase().includes(q) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [messages, contactMap, query, selectedKey]);

  useEffect(() => {
    if (initialPhone) {
      setSelectedKey(canonicalPhoneKey(initialPhone));
      onClearInitialPhone?.();
    } else if (!selectedKey && threads.length > 0) {
      setSelectedKey(threads[0].key);
    }
  }, [initialPhone, threads.length]);

  const activeThread = threads.find((t) => t.key === selectedKey) || null;

  useEffect(() => {
    if (activeThread && activeThread.unreadCount > 0) {
      const unreadIds = activeThread.messages.filter((m) => m.unread).map((m) => m.ident);
      if (unreadIds.length > 0) onMarkRead(unreadIds);
    }
  }, [selectedKey]);

  const prevSelectedRef = useRef<string | null>(null);
  const prevMsgCountRef = useRef<number>(0);

  useEffect(() => {
    if (!activeThread) return;
    const switchedThread = prevSelectedRef.current !== selectedKey;
    const msgIncreased = activeThread.messages.length > prevMsgCountRef.current;

    if (switchedThread) {
      bottomRef.current?.scrollIntoView({ behavior: 'auto' });
    } else if (msgIncreased) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }

    prevSelectedRef.current = selectedKey;
    prevMsgCountRef.current = activeThread.messages.length;
  }, [activeThread?.messages.length, selectedKey]);

  const seg = countSmsSegments(draft);

  const handleSendCurrent = async () => {
    if (!activeThread || !draft.trim() || sending) return;
    setSending(true);
    const ok = await onSend(activeThread.dialPhone, draft.trim());
    setSending(false);
    if (ok) {
      setDraft('');
    }
  };

  const handleSendNew = async (e: React.FormEvent) => {
    e.preventDefault();
    const manualList = newPhone
      .split(/[,;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const recipients = [...new Set([...selectedRecipients, ...manualList].map(dialablePhone))].filter(Boolean);
    if (recipients.length === 0 || !newText.trim()) return;

    setSending(true);
    let sentOk = 0;
    for (const r of recipients) {
      const ok = await onSend(r, newText.trim());
      if (ok) sentOk++;
    }
    setSending(false);
    if (sentOk > 0) {
      if (recipients.length > 1) {
        notify(`נשלח בהצלחה ל-${sentOk} מתוך ${recipients.length} נמענים!`);
      }
      setSelectedKey(canonicalPhoneKey(recipients[0]));
      setNewPhone('');
      setSelectedRecipients([]);
      setNewText('');
      setNewChatOpen(false);
    }
  };

  const handleAddTemplate = async () => {
    if (!newTplTitle.trim() || !newTplText.trim()) return;
    const next = [
      ...templates,
      { id: `tpl_${Date.now()}`, title: newTplTitle.trim(), text: newTplText.trim() },
    ];
    await onSaveTemplates(next);
    setNewTplTitle('');
    setNewTplText('');
  };

  const canReplyToActive = Boolean(activeThread && !activeThread.key.startsWith('alpha:'));

  return (
    <div className="sms-layout animate-in">
      {/* Conversations list */}
      <div className="md-card thread-list-panel">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>הודעות</h2>
            <span style={{ fontSize: 12.5, color: 'var(--md-text-muted)' }}>
              {threads.length} שיחות מאוחדות · {messages.length} הודעות סה״כ
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="icon-btn" onClick={onRefresh} disabled={loading} title="רענן הודעות">
              <RefreshCw size={18} className={loading ? 'spin' : ''} />
            </button>
            <button className="icon-btn primary" onClick={() => setNewChatOpen(true)} title="הודעה חדשה">
              <Plus size={20} />
            </button>
          </div>
        </div>

        <div style={{ position: 'relative' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              right: 14,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--md-text-muted)',
            }}
          />
          <input
            className="md-input"
            style={{ paddingRight: 40, height: 42 }}
            placeholder="חיפוש שם, מספר או תוכן..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <div className="thread-scroll">
          {threads.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 30, color: 'var(--md-text-muted)', fontSize: 14 }}>
              {loading ? 'טוען את כל ההיסטוריה מהנטסטיק...' : 'אין הודעות להצגה כרגע'}
            </div>
          ) : (
            threads.map((t) => {
              const active = t.key === selectedKey;
              const title = t.contact?.name || t.displayPhone;
              const initial = (t.contact?.name || t.displayPhone || '#').slice(0, 1).toUpperCase();
              return (
                <button
                  key={t.key}
                  className={`thread-item ${active ? 'active' : ''}`}
                  onClick={() => setSelectedKey(t.key)}
                >
                  <div className="avatar" style={{ background: t.contact?.color || avatarColor(t.key) }}>
                    {initial}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span
                        className={!t.contact ? 'ltr' : ''}
                        style={{ fontWeight: 700, fontSize: 14.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                      >
                        {title}
                      </span>
                      <span style={{ fontSize: 11, opacity: 0.72, flexShrink: 0 }} className="ltr">
                        {formatSidebarTimestamp(t.lastMessage.timestamp)}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, marginTop: 3 }}>
                      <span
                        style={{
                          fontSize: 12.5,
                          opacity: active ? 0.9 : 0.7,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {t.messages.length > 0 && t.lastMessage.direction === 'out' ? 'אתה: ' : ''}
                        {t.lastMessage.content}
                      </span>
                      {t.unreadCount > 0 && (
                        <span
                          style={{
                            minWidth: 20,
                            height: 20,
                            padding: '0 6px',
                            borderRadius: 999,
                            background: 'var(--md-primary)',
                            color: '#fff',
                            fontSize: 11,
                            fontWeight: 700,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          {t.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Chat view */}
      <div className="md-card chat-panel">
        {activeThread ? (
          <>
            <div className="chat-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div
                  className="avatar"
                  style={{ background: activeThread.contact?.color || avatarColor(activeThread.key) }}
                >
                  {(activeThread.contact?.name || activeThread.displayPhone).slice(0, 1).toUpperCase()}
                </div>
                <div>
                  <div style={{ fontWeight: 800, fontSize: 16 }}>
                    {activeThread.contact?.name || <span className="ltr">{activeThread.displayPhone}</span>}
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--md-text-muted)', display: 'flex', gap: 6, alignItems: 'center' }}>
                    <span className="ltr">{activeThread.displayPhone}</span>
                    <span>·</span>
                    <span>{activeThread.messages.length} הודעות בשיחה</span>
                    {activeThread.contact?.tag && (
                      <>
                        <span>·</span>
                        <span>{activeThread.contact.tag}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {!activeThread.contact && (
                  <button
                    className="pill-btn soft"
                    onClick={() => onQuickSaveContact(activeThread.dialPhone)}
                  >
                    <UserPlus size={16} />
                    <span>שמור איש קשר</span>
                  </button>
                )}
                <button
                  className="icon-btn"
                  onClick={() => {
                    navigator.clipboard.writeText(activeThread.dialPhone);
                    notify('המספר הועתק');
                  }}
                  title="העתק מספר"
                >
                  <Copy size={17} />
                </button>
              </div>
            </div>

            <div className="chat-body">
              {activeThread.messages.length === 0 ? (
                <div style={{ textAlign: 'center', padding: 40, color: 'var(--md-text-muted)', fontSize: 14 }}>
                  עדיין אין הודעות בשיחה הזו — כתוב הודעה למטה כדי להתחיל להתכתב
                </div>
              ) : (
                activeThread.messages.map((m, idx) => {
                  const prev = idx > 0 ? activeThread.messages[idx - 1] : null;
                  const showDateDivider =
                    !prev || getDateDayKey(prev.timestamp) !== getDateDayKey(m.timestamp);
                  const otp = m.direction === 'in' ? extractOtp(m.content) : null;

                  return (
                    <React.Fragment key={`${m.box}-${m.ident}`}>
                      {showDateDivider && (
                        <div
                          style={{
                            alignSelf: 'center',
                            margin: '8px 0 4px',
                            padding: '5px 14px',
                            borderRadius: 999,
                            background: 'var(--md-surface-tonal)',
                            color: 'var(--md-text-muted)',
                            fontSize: 12,
                            fontWeight: 700,
                            border: '1px solid var(--md-outline)',
                          }}
                        >
                          {formatHebrewDateHeading(m.timestamp)}
                        </div>
                      )}

                      <div className={`bubble-row ${m.direction}`}>
                        <div className="bubble">{renderMessageWithLinks(m.content)}</div>
                        {otp && (
                          <button
                            className="otp-pill"
                            onClick={() => {
                              navigator.clipboard.writeText(otp);
                              notify(`קוד האימות ${otp} הועתק!`);
                            }}
                          >
                            <Copy size={13} />
                            <span>העתק קוד {otp}</span>
                          </button>
                        )}
                        <div
                          title={m.timestamp}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            marginTop: 4,
                            fontSize: 11,
                            color: 'var(--md-text-muted)',
                          }}
                        >
                          <span className="ltr">{formatTimeOnly(m.timestamp)}</span>
                          {m.archivedOnly && (
                            <span
                              title="נשמר בארכיון המקומי לאחר שנמחק מהנטסטיק"
                              style={{ display: 'inline-flex', alignItems: 'center', gap: 3, opacity: 0.8 }}
                            >
                              <Archive size={11} />
                              <span>ארכיון</span>
                            </span>
                          )}
                          {m.direction === 'out' && <Check size={12} />}
                          <button
                            title={m.archivedOnly ? 'מחק מהארכיון המקומי' : 'מחק הודעה מהנטסטיק'}
                            onClick={() => {
                              const msgPrompt = m.archivedOnly
                                ? 'למחוק את ההודעה הזו לצמיתות מהארכיון המקומי?'
                                : 'למחוק את ההודעה מהנטסטיק? (עותק נשמר בארכיון המקומי)';
                              if (confirm(msgPrompt)) {
                                onDelete(m.box, [m.archivedOnly ? m.id : m.ident], Boolean(m.archivedOnly));
                              }
                            }}
                            style={{ opacity: 0.6, padding: 2 }}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={bottomRef} />
            </div>

            {canReplyToActive ? (
              <div>
                {showTemplates && (
                  <div
                    style={{
                      padding: '10px 16px',
                      borderTop: '1px solid var(--md-outline)',
                      background: 'var(--md-surface-tonal)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {templates.map((tpl) => (
                        <div key={tpl.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
                          <button
                            type="button"
                            className="chip primary"
                            style={{ cursor: 'pointer', padding: '6px 12px' }}
                            onClick={() => {
                              setDraft((prev) => (prev.trim() ? `${prev.trim()} ${tpl.text}` : tpl.text));
                              setShowTemplates(false);
                            }}
                          >
                            {tpl.title}
                          </button>
                          <button
                            type="button"
                            title="מחק תבנית"
                            style={{ opacity: 0.5, padding: 2 }}
                            onClick={() => onSaveTemplates(templates.filter((t) => t.id !== tpl.id))}
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        className="md-input"
                        style={{ height: 34, width: 130, fontSize: 12.5, background: 'var(--md-surface)' }}
                        placeholder="כותרת תבנית..."
                        value={newTplTitle}
                        onChange={(e) => setNewTplTitle(e.target.value)}
                      />
                      <input
                        className="md-input"
                        style={{ height: 34, flex: 1, fontSize: 12.5, background: 'var(--md-surface)' }}
                        placeholder="טקסט תבנית מהירה..."
                        value={newTplText}
                        onChange={(e) => setNewTplText(e.target.value)}
                      />
                      <button type="button" className="pill-btn soft" style={{ height: 34, padding: '0 12px', fontSize: 12.5 }} onClick={handleAddTemplate}>
                        הוסף
                      </button>
                    </div>
                  </div>
                )}
                <div className="chat-composer">
                  <input
                    ref={fileInputRef}
                    type="file"
                    style={{ display: 'none' }}
                    onChange={handleFilePick}
                  />
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 46, height: 46 }}
                    onClick={() => fileInputRef.current?.click()}
                    disabled={uploading || sending}
                    title="צרף תמונה או קובץ (יוצר קישור קצר להודעת SMS)"
                  >
                    {uploading ? <Loader2 size={19} className="spin" /> : <Paperclip size={19} />}
                  </button>
                  <button
                    type="button"
                    className={`icon-btn ${showTemplates ? 'primary' : ''}`}
                    style={{ width: 46, height: 46 }}
                    onClick={() => setShowTemplates((v) => !v)}
                    title="תבניות הודעה מהירות"
                  >
                    <Sparkles size={19} />
                  </button>
                  <div style={{ flex: 1 }}>
                  <textarea
                    className="md-textarea"
                    rows={2}
                    placeholder="כתוב הודעת SMS בעברית או באנגלית..."
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendCurrent();
                      }
                    }}
                  />
                  <div style={{ fontSize: 11.5, color: 'var(--md-text-muted)', marginTop: 4, paddingRight: 8 }}>
                    {seg.len}/{seg.limit} תווים · {seg.parts} הודעות · {seg.isUnicode ? 'עברית / Unicode' : 'אנגלית / GSM-7'}
                  </div>
                </div>
                  <button
                    className="icon-btn primary"
                    style={{ width: 52, height: 52 }}
                    onClick={handleSendCurrent}
                    disabled={sending || !draft.trim()}
                    title="שלח הודעה"
                  >
                    <Send size={20} />
                  </button>
                </div>
              </div>
            ) : (
              <div
                style={{
                  padding: '12px 20px',
                  borderTop: '1px solid var(--md-outline)',
                  textAlign: 'center',
                  fontSize: 13,
                  color: 'var(--md-text-muted)',
                  background: 'var(--md-surface-tonal)',
                }}
              >
                שולח אוטומטי (שם מערכת ללא מספר טלפון) — לא ניתן להשיב להודעה זו
              </div>
            )}
          </>
        ) : (
          <div
            style={{
              flex: 1,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 12,
              color: 'var(--md-text-muted)',
            }}
          >
            <div className="stat-icon" style={{ width: 68, height: 68, background: 'var(--md-primary-container)', color: 'var(--md-primary)' }}>
              <MessageSquare size={30} />
            </div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--md-text)' }}>בחר שיחה או התחל הודעה חדשה</div>
            <button className="pill-btn primary" onClick={() => setNewChatOpen(true)}>
              <Plus size={18} />
              <span>הודעה חדשה</span>
            </button>
          </div>
        )}
      </div>

      {/* New SMS Modal */}
      {newChatOpen && (
        <div className="modal-backdrop" onClick={() => setNewChatOpen(false)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleSendNew}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>שליחת הודעה חדשה</h3>
              <button type="button" className="icon-btn" onClick={() => setNewChatOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>
                  מספר טלפון (ניתן להפריד בפסיק לשליחה למספר נמענים)
                </label>
                <input
                  className="md-input ltr"
                  list="contacts-datalist"
                  placeholder="0501234567 או 0501234567, 0529876543"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  required={selectedRecipients.length === 0}
                />
                <datalist id="contacts-datalist">
                  {contacts.map((c) => (
                    <option key={c.id} value={c.phone}>
                      {c.name}
                    </option>
                  ))}
                </datalist>
                {contacts.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8, maxHeight: 82, overflowY: 'auto' }}>
                    {contacts.slice(0, 12).map((c) => {
                      const picked = selectedRecipients.includes(c.phone);
                      return (
                        <button
                          key={c.id}
                          type="button"
                          className={`chip ${picked ? 'primary' : ''}`}
                          style={{ cursor: 'pointer' }}
                          onClick={() =>
                            setSelectedRecipients((prev) =>
                              picked ? prev.filter((p) => p !== c.phone) : [...prev, c.phone]
                            )
                          }
                        >
                          {picked ? '✓ ' : '+ '}
                          {c.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>תוכן ההודעה</label>
                <textarea
                  className="md-textarea"
                  rows={4}
                  placeholder="כתוב כאן את ההודעה..."
                  value={newText}
                  onChange={(e) => setNewText(e.target.value)}
                  required
                />
              </div>
              <button className="pill-btn primary lg" type="submit" disabled={sending}>
                <Send size={18} />
                <span>{sending ? 'שולח...' : 'שלח עכשיו'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
