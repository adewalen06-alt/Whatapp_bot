import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import BottomNav from './nav';

const API_BASE = import.meta.env?.VITE_API_BASE || '';
const HIDDEN_KEYS = new Set(['password', 'passwordHash', 'role']);

function labelFor(key) {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]/g, ' ')
    .replace(/\b\w/g, character => character.toUpperCase());
}

export function updateAtPath(value, path, nextValue) {
  const [key, ...remaining] = path;
  if (!remaining.length) return { ...value, [key]: nextValue };
  return {
    ...value,
    [key]: updateAtPath(value[key], remaining, nextValue)
  };
}

function isSensitive(key, path) {
  return /key|token|secret|sessionid/i.test(key) || path.includes('apiKeys');
}

function Section({ title, children, description }) {
  return (
    <section className="settings-section">
      <div className="section-header">
        <h3 className="section-title">{title}</h3>
        {description && <p className="section-desc">{description}</p>}
      </div>
      <div className="section-fields">
        {children}
      </div>
    </section>
  );
}

function FieldGroup({ title, children }) {
  return (
    <details className="field-group">
      <summary className="field-group-title">{title}</summary>
      <div className="field-group-content">
        {children}
      </div>
    </details>
  );
}

function Field({ label, children, hint, sensitive, readOnly, className = '' }) {
  return (
    <label className={`field ${className}`.trim()}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

function SwitchField({ label, checked, onChange, disabled, hint }) {
  return (
    <label className="field field-switch">
      <span className="field-label">{label}</span>
      <div className="switch-wrapper">
        <input
          type="checkbox"
          checked={checked}
          onChange={onChange}
          disabled={disabled}
          className="switch-input"
        />
        <span className="switch-slider" />
      </div>
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

function InputField({ label, value, onChange, type = 'text', placeholder, readOnly, sensitive, disabled }) {
  return (
    <Field label={label} sensitive={sensitive} readOnly={readOnly}>
      <input
        type={sensitive ? 'password' : type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        readOnly={readOnly}
        disabled={disabled}
        className="field-input"
        autoComplete="new-password"
      />
    </Field>
  );
}

function TextareaField({ label, value, onChange, rows = 4, placeholder, readOnly, className = '', disabled }) {
  return (
    <Field label={label} readOnly={readOnly} className={className}>
      <textarea
        value={value}
        onChange={onChange}
        rows={rows}
        placeholder={placeholder}
        readOnly={readOnly}
        disabled={disabled}
        className="field-textarea"
      />
    </Field>
  );
}

function SelectField({ label, value, onChange, options, readOnly }) {
  return (
    <Field label={label} readOnly={readOnly}>
      <select
        value={value}
        onChange={onChange}
        disabled={readOnly}
        className="field-select"
      >
        {options.map(opt => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </Field>
  );
}

function ArrayField({ label, value, onChange, itemType = 'string', placeholder, disabled }) {
  const handleChange = (newValue) => {
    if (itemType === 'string') {
      onChange(newValue.split('\n').filter(item => item.length > 0));
    } else {
      try {
        const parsed = JSON.parse(newValue);
        if (Array.isArray(parsed)) onChange(parsed);
      } catch {}
    }
  };

  return (
    <Field label={label} className="field-wide">
      <textarea
        value={itemType === 'string' ? value.join('\n') : JSON.stringify(value, null, 2)}
        onChange={e => handleChange(e.target.value)}
        rows={Math.min(Math.max(value.length, 2), 6)}
        placeholder={placeholder || (itemType === 'string' ? 'One value per line' : 'Enter valid JSON array')}
        className="field-textarea"
        disabled={disabled}
        style={{ fontFamily: 'monospace' }}
      />
      <span className="field-hint">
        {itemType === 'string' ? 'One value per line.' : 'Enter a valid JSON array.'}
      </span>
    </Field>
  );
}

function NumberField({ label, value, onChange, min, max, readOnly, disabled }) {
  return (
    <Field label={label} readOnly={readOnly}>
      <input
        type="number"
        value={value}
        onChange={e => onChange(e.target.value === '' ? 0 : Number(e.target.value))}
        min={min}
        max={max}
        readOnly={readOnly}
        disabled={disabled}
        className="field-input"
      />
    </Field>
  );
}

export function ConfigRenderer({ value, path = [], onChange, depth = 0, disabled = false }) {
  if (!value || typeof value !== 'object') return null;

  return Object.entries(value).map(([key, current]) => {
    if (HIDDEN_KEYS.has(key)) return null;
    const fieldPath = [...path, key];
    const update = (nextValue) => onChange(fieldPath, nextValue);

    if (current && typeof current === 'object' && !Array.isArray(current)) {
      return (
        <FieldGroup key={key} title={labelFor(key)}>
          <ConfigRenderer value={current} path={fieldPath} onChange={onChange} depth={depth + 1} disabled={disabled} />
        </FieldGroup>
      );
    }

    if (Array.isArray(current)) {
      const stringArray = current.every(item => typeof item === 'string');
      return (
        <ArrayField
          key={key}
          label={labelFor(key) + (key === 'ownerNumber' ? ' (digits, country code)' : '')}
          value={current}
          onChange={update}
          itemType={stringArray ? 'string' : 'json'}
          disabled={disabled}
        />
      );
    }

    if (typeof current === 'boolean') {
      return (
        <SwitchField
          key={key}
          label={labelFor(key)}
          checked={current}
          onChange={e => update(e.target.checked)}
          disabled={disabled}
        />
      );
    }

    if (typeof current === 'number') {
      return (
        <NumberField
          key={key}
          label={labelFor(key)}
          value={current}
          onChange={update}
          disabled={disabled}
        />
      );
    }

    const textValue = current == null ? '' : String(current);
    const sensitive = isSensitive(key, path);
    const multiline = textValue.includes('\n');
    const readOnly = key === 'phone' || key === 'createdAt';

    if (multiline) {
      return (
        <TextareaField
          key={key}
          label={labelFor(key)}
          value={textValue}
          onChange={e => update(e.target.value)}
          rows={5}
          readOnly={readOnly}
          className="field-wide"
          disabled={disabled}
        />
      );
    }

    return (
      <InputField
        key={key}
        label={labelFor(key)}
        value={textValue}
        onChange={e => update(e.target.value)}
        sensitive={sensitive}
        readOnly={readOnly}
        disabled={disabled}
      />
    );
  });
}

export default function BotSettings() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    let active = true;
    const token = localStorage.getItem('authToken');
    let creds = {};
    try {
      creds = JSON.parse(localStorage.getItem('botCreds') || '{}');
    } catch {}

    if (!token || !creds.phone) {
      navigate('/login', { replace: true });
      return () => { active = false; };
    }

    setPhone(creds.phone);
    fetch(`${API_BASE}/api/user-config/${encodeURIComponent(creds.phone)}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(async res => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load settings');
        if (active) setConfig(data);
      })
      .catch(err => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [navigate]);

  const update = useCallback((path, value) => {
    setConfig(current => updateAtPath(current, path, value));
    setSuccess('');
  }, []);

  async function save() {
    const token = localStorage.getItem('authToken');
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const res = await fetch(`${API_BASE}/api/user-config/${encodeURIComponent(phone)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ updates: config })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save settings');
      setSuccess('All bot settings saved successfully.');
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="home-layout settings-page">
        <div className="loading-screen">
          <div className="spinner" />
          <p>Loading settings…</p>
        </div>
        <BottomNav active="settings" />
      </div>
    );
  }

  return (
    <div className="home-layout settings-page">
      <header className="home-header">
        <div className="settings-page-heading">
          <span className="settings-eyebrow">PERSONALIZE YOUR BOT</span>
          <h2 style={{ color: 'var(--text)' }}>Bot <span style={{ color: 'var(--green)' }}>Settings</span></h2>
          <p style={{ color: 'var(--muted)', marginBottom: 0 }}>Manage preferences and behavior for <strong>+{phone}</strong></p>
        </div>
        <button className="header-login-btn settings-back" onClick={() => navigate('/dashboard')}>
          <span aria-hidden="true">←</span> Dashboard
        </button>
      </header>

      <main className="home-main" style={{ maxWidth: 900, alignItems: 'stretch' }}>
        {error && (
          <div className="alert alert-error" role="alert">
            {error}
          </div>
        )}
        {success && (
          <div className="alert alert-success" role="status">
            {success}
          </div>
        )}

        {!config ? (
          <div className="card empty-state">
            <p style={{ color: 'var(--muted)', textAlign: 'center' }}>No configuration available for this account.</p>
          </div>
        ) : (
          <div className="card settings-card">
            <div className="settings-header">
              <div>
                <span className="settings-eyebrow">YOUR WORKSPACE</span>
                <h3 style={{ color: 'var(--text)', margin: '6px 0 0' }}>Bot configuration</h3>
                <p style={{ color: 'var(--muted)', margin: '8px 0 0' }}>
                  Changes apply to this account only. Expand a section to edit its settings.
                </p>
              </div>
              <span className="settings-account-pill">● &nbsp; +{phone}</span>
            </div>

            <div className="settings-body">
              <ConfigRenderer value={config} onChange={update} />
            </div>

            <div className="settings-actions">
              <button
                className="connect-btn"
                disabled={saving || loading}
                onClick={save}
                style={{ marginTop: 20, width: '100%' }}
              >
                {saving ? 'Saving…' : 'Save all settings'}
              </button>
            </div>
          </div>
        )}
      </main>
      <BottomNav active="settings" />
    </div>
  );
}