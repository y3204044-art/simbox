import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  Search,
  MessageSquare,
  Star,
  Pencil,
  Trash2,
  X,
  Upload,
} from 'lucide-react';
import type { Contact } from '../types';
import { parseContactFile } from '../utils/vcard';

interface Props {
  contacts: Contact[];
  prefillPhone?: string | null;
  onClearPrefill?: () => void;
  onSave: (contact: Partial<Contact>) => Promise<void>;
  onImport: (contacts: Array<{ name: string; phone: string; tag?: string }>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onStartChat: (phone: string) => void;
  notify: (msg: string) => void;
}

export const ContactsPage: React.FC<Props> = ({
  contacts,
  prefillPhone,
  onClearPrefill,
  onSave,
  onImport,
  onDelete,
  onStartChat,
  notify,
}) => {
  const importRef = React.useRef<HTMLInputElement>(null);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const parsed = parseContactFile(file.name, text);
    if (parsed.length === 0) {
      notify('לא נמצאו אנשי קשר תקינים בקובץ שנבחר');
      return;
    }
    await onImport(parsed);
  };
  const [query, setQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(Boolean(prefillPhone));
  const [editing, setEditing] = useState<Partial<Contact>>({
    phone: prefillPhone || '',
    name: '',
    tag: '',
    note: '',
    favorite: false,
  });

  React.useEffect(() => {
    if (prefillPhone) {
      setEditing({ phone: prefillPhone, name: '', tag: '', note: '', favorite: false });
      setModalOpen(true);
      onClearPrefill?.();
    }
  }, [prefillPhone]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = [...contacts].sort((a, b) => Number(Boolean(b.favorite)) - Number(Boolean(a.favorite)));
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        (c.tag || '').toLowerCase().includes(q)
    );
  }, [contacts, query]);

  const openAdd = () => {
    setEditing({ phone: '', name: '', tag: '', note: '', favorite: false });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing.phone?.trim()) return;
    await onSave(editing);
    setModalOpen(false);
  };

  return (
    <div className="scroll-page animate-in">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 22, fontWeight: 800 }}>ספר טלפונים</h2>
          <p style={{ margin: '4px 0 0', fontSize: 13.5, color: 'var(--md-text-muted)' }}>
            נשמר מקומית במחשב שלך ומזוהה אוטומטית בתוך כל שיחות ה-SMS
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <input
            ref={importRef}
            type="file"
            accept=".vcf,.csv,text/vcard,text/csv"
            style={{ display: 'none' }}
            onChange={handleImportFile}
          />
          <div style={{ position: 'relative', width: 220 }}>
            <Search size={16} style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--md-text-muted)' }} />
            <input
              className="md-input"
              style={{ paddingRight: 40, height: 42 }}
              placeholder="חיפוש איש קשר..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <button className="pill-btn soft" onClick={() => importRef.current?.click()} title="ייבוא מ-Google Contacts, אייפון או אנדרואיד">
            <Upload size={17} />
            <span>ייבוא VCF / CSV</span>
          </button>
          <button className="pill-btn primary" onClick={openAdd}>
            <UserPlus size={18} />
            <span>איש קשר חדש</span>
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="md-card" style={{ padding: 48, textAlign: 'center', color: 'var(--md-text-muted)' }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--md-text)', marginBottom: 6 }}>
            ספר הטלפונים עדיין ריק
          </div>
          <div style={{ marginBottom: 16 }}>
            הוסף שמות למספרי הטלפון שלך כדי לראות מי שלח לך כל הודעה בצורה נוחה ויפה
          </div>
          <button className="pill-btn primary" onClick={openAdd}>
            <UserPlus size={17} />
            <span>הוסף איש קשר ראשון</span>
          </button>
        </div>
      ) : (
        <div className="stats-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(270px, 1fr))' }}>
          {filtered.map((c) => (
            <div key={c.id} className="stat-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div className="avatar" style={{ background: c.color || 'var(--md-primary)' }}>
                    {c.name.slice(0, 1).toUpperCase()}
                  </div>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 15.5, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span>{c.name}</span>
                      {c.favorite && <Star size={14} fill="#fbbc04" color="#fbbc04" />}
                    </div>
                    <div className="ltr" style={{ fontSize: 13, color: 'var(--md-text-muted)' }}>
                      {c.phone}
                    </div>
                  </div>
                </div>
                {c.tag && <span className="chip primary">{c.tag}</span>}
              </div>

              {c.note && <div style={{ fontSize: 13, color: 'var(--md-text-muted)' }}>{c.note}</div>}

              <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                <button className="pill-btn soft" style={{ flex: 1, height: 38 }} onClick={() => onStartChat(c.phone)}>
                  <MessageSquare size={15} />
                  <span>שלח הודעה</span>
                </button>
                <button
                  className="icon-btn"
                  style={{ width: 38, height: 38 }}
                  onClick={() => {
                    setEditing(c);
                    setModalOpen(true);
                  }}
                >
                  <Pencil size={15} />
                </button>
                <button
                  className="icon-btn danger"
                  style={{ width: 38, height: 38 }}
                  onClick={() => {
                    if (confirm(`למחוק את ${c.name}?`)) onDelete(c.id);
                  }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <form className="modal-card" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
              <h3 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>
                {editing.id ? 'עריכת איש קשר' : 'איש קשר חדש'}
              </h3>
              <button type="button" className="icon-btn" onClick={() => setModalOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>שם מלא</label>
                <input
                  className="md-input"
                  value={editing.name || ''}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  placeholder="לדוגמה: בנק לאומי / אמא / עבודה"
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>מספר טלפון</label>
                <input
                  className="md-input ltr"
                  value={editing.phone || ''}
                  onChange={(e) => setEditing({ ...editing, phone: e.target.value })}
                  placeholder="0501234567"
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: 13, fontWeight: 600, display: 'block', marginBottom: 6 }}>תווית (אופציונלי)</label>
                <input
                  className="md-input"
                  value={editing.tag || ''}
                  onChange={(e) => setEditing({ ...editing, tag: e.target.value })}
                  placeholder="משפחה / בנקים / עבודה"
                />
              </div>
              <button
                type="button"
                onClick={() => setEditing({ ...editing, favorite: !editing.favorite })}
                style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, fontWeight: 600 }}
              >
                <span className={`switch-btn ${editing.favorite ? 'on' : ''}`} />
                <span>סמן כמועדף</span>
              </button>
              <button className="pill-btn primary lg" type="submit">
                שמור איש קשר
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
