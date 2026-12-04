import { useState, useEffect, useRef, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import topaiIcon from './Assets/Topai_icon.svg';
import BottomNav from './nav';

const API_BASE = import.meta.env?.VITE_API_BASE || '';

function readAuth() {
  try {
    const token = localStorage.getItem('authToken');
    const creds = JSON.parse(localStorage.getItem('botCreds') || 'null');
    return { token, creds };
  } catch {
    return { token: null, creds: null };
  }
}

export default function Pair() {
  const [params] = useSearchParams();
  const navigate = useNavigate();

  // ── Auth guard ──
  const [{ token, creds }, setAuth] = useState(() => readAuth());
  useEffect(() => {
    if (!token) navigate('/login', { replace: true });
  }, [token, navigate]);

  // Prefill phone: URL param > logged-in user's phone
  const initialPhone = params.get('phone') || creds?.phone || '';
  const [phone, setPhone] = useState(initialPhone);
  const [method, setMethod] = useState(params.get('method') || 'pair');

  const [state, setState] = useState({
    status: 'idle',
    verified: false,
    pairCode: null,
    botNumber: null,
    error: null,
    copied: false
  });

  const esRef = useRef(null);
  const cleanPhoneRef = useRef(phone.replace(/\D/g, ''));

  useEffect(() => {
    cleanPhoneRef.current = phone.replace(/\D/g, '');
  }, [phone]);

  useEffect(() => {
    const targetPhone = phone.replace(/\D/g, '');
    if (!token || !targetPhone) return undefined;
    let active = true;

    fetch(`${API_BASE}/api/status/${encodeURIComponent(targetPhone)}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store'
    })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || `Status request failed (${response.status})`);
        if (!active || data.status === 'not_found') return;
        setState(previous => previous.status !== 'idle' ? previous : ({
          ...previous,
          status: data.status || previous.status,
          verified: data.verified ?? previous.verified,
          pairCode: data.pairCode ?? previous.pairCode,
          botNumber: data.botNumber ?? previous.botNumber,
          error: data.error ?? null
        }));
      })
      .catch(error => {
        if (active) console.error('Could not load current WhatsApp session status:', error.message);
      });

    return () => { active = false; };
  }, [phone, token]);

  const authHeaders = useMemo(
    () => (token ? { Authorization: `Bearer ${token}` } : {}),
    [token]
  );

  // ── Backend liveness ──
  const [backendOnline, setBackendOnline] = useState(null);
  useEffect(() => {
    let cancelled = false;
    let timer;
    const ping = async () => {
      try {
        const r = await fetch(`${API_BASE}/api/ping`, { cache: 'no-store' });
        if (!cancelled) setBackendOnline(r.ok);
      } catch {
        if (!cancelled) setBackendOnline(false);
      } finally {
        if (!cancelled) timer = setTimeout(ping, 5000);
      }
    };
    ping();
    return () => { cancelled = true; clearTimeout(timer); };
  }, []);

  // ── SSE: connect only while pending ──
  useEffect(() => {
    const pendingStates = ['connecting', 'reconnecting', 'awaiting_pair', 'pair_code'];
    if (!pendingStates.includes(state.status)) {
      if (esRef.current) { esRef.current.close(); esRef.current = null; }
      return;
    }

    const targetPhone = cleanPhoneRef.current;
    if (!targetPhone) return;
    if (esRef.current) return;

    console.log(`📡 [SSE] Connecting to ${API_BASE}/api/events/${targetPhone}`);
    const es = new EventSource(`${API_BASE}/api/events/${targetPhone}?token=${encodeURIComponent(token)}`);
    esRef.current = es;

    es.onmessage = (e) => {
      let data;
      try { data = JSON.parse(e.data); } catch { return; }
      console.log('📥 [SSE] Received:', data);

      setState(prev => ({
        ...prev,
        status: data.status || prev.status,
        verified: data.verified ?? prev.verified,
        pairCode: data.pairCode ?? prev.pairCode,
        botNumber: data.botNumber ?? prev.botNumber,
        error: data.error ?? (data.status === 'error' ? prev.error : null),
        copied: data.pairCode ? false : prev.copied
      }));

      if (data.status === 'connected') {
        es.close();
        esRef.current = null;
        // Merge — don't overwrite the auth token that's already in storage
        const merged = {
          ...(creds || {}),
          username: targetPhone,
          phone: targetPhone,
          method
        };
        localStorage.setItem('botCreds', JSON.stringify(merged));
        setAuth(readAuth());
        setTimeout(() => navigate('/dashboard'), 800);
      }
      if (data.status === 'logged_out' || data.status === 'disconnected') {
        es.close();
        esRef.current = null;
      }
    };

    es.onerror = () => {
      console.warn('⚠️ [SSE] Stream error (will auto-retry)');
    };

    return () => {
      if (esRef.current) { esRef.current.close(); esRef.current = null; }
    };
  }, [state.status, method, navigate, creds]);

  // ── Connect handler ──
  async function handleConnect(methodType) {
    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone || cleanPhone.length < 7) {
      setState(prev => ({ ...prev, error: 'Please enter a valid phone number with country code.' }));
      return;
    }

    if (esRef.current) { esRef.current.close(); esRef.current = null; }

    setMethod(methodType);
    setState({
      status: 'connecting',
      verified: false,
      pairCode: null,
      botNumber: null,
      error: null,
      copied: false
    });

    try {
      const res = await fetch(`${API_BASE}/api/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders },
        body: JSON.stringify({ phone: cleanPhone, method: methodType })
      });

      if (res.status === 401) {
        localStorage.removeItem('authToken');
        setAuth(readAuth());
        navigate('/login', { replace: true });
        return;
      }

      const text = await res.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; }
      catch { throw new Error(`Server returned invalid response (status ${res.status})`); }

      if (!res.ok) throw new Error(data.error || `Server error ${res.status}`);

      if (!data.success && data.error !== 'Already connected') {
        setState(prev => ({
          ...prev,
          status: 'error',
          error: data.error || 'Failed to connect'
        }));
      }
    } catch (err) {
      setState(prev => ({ ...prev, error: err.message || 'Connection failed' }));
    }
  }

  async function disconnect() {
    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone) return;
    try {
      await fetch(`${API_BASE}/api/disconnect/${cleanPhone}`, {
        method: 'POST',
        headers: authHeaders
      });
    } catch {}
    if (esRef.current) { esRef.current.close(); esRef.current = null; }
    // Keep the user logged in — just leave the pair screen
    navigate('/dashboard');
  }

  async function resetPairingSession() {
    const cleanPhone = phone.replace(/\D/g, '');
    if (!cleanPhone) return;
    setState(prev => ({ ...prev, error: null }));
    try {
      const res = await fetch(`${API_BASE}/api/session/reset/${cleanPhone}`, {
        method: 'POST',
        headers: authHeaders
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Reset failed (${res.status})`);
      if (esRef.current) { esRef.current.close(); esRef.current = null; }
      setState({
        status: 'idle',
        verified: false,
        pairCode: null,
        botNumber: null,
        error: null,
        copied: false
      });
    } catch (err) {
      setState(prev => ({ ...prev, error: err.message || 'Could not reset WhatsApp session' }));
    }
  }

  async function handleLogout() {
    try {
      await fetch(`${API_BASE}/api/auth/logout`, {
        method: 'POST',
        headers: authHeaders
      });
    } catch {}
    localStorage.removeItem('authToken');
    localStorage.removeItem('botCreds');
    setAuth(readAuth());
    navigate('/login', { replace: true });
  }

  const isConnected = state.status === 'connected';
  const isConnecting = ['connecting', 'reconnecting'].includes(state.status);
  const showPairCode = ['awaiting_pair', 'pair_code'].includes(state.status) && state.pairCode;

  if (!token) return null; // redirect is in flight

  return (
    <div className="home-layout pair-page" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>

      {/* HEADER */}
      <header className="home-header" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <img src={topaiIcon} alt="Topai Logo" style={{ width: '32px', height: '32px' }} />
          <span style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--green)' }}>
            Topai<span style={{ color: 'var(--text)' }}>Bot</span>
          </span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span
            title={backendOnline === null ? 'Checking backend…' : backendOnline ? 'Backend online' : 'Backend unreachable'}
            style={{
              display: 'inline-block',
              width: 8, height: 8, borderRadius: '50%',
              background: backendOnline === null ? 'var(--muted)'
                        : backendOnline ? 'var(--green)' : '#ff4d4f'
            }}
          />
          <button
            onClick={handleLogout}
            className="disconnect-btn"
            style={{ margin: 0, padding: '6px 12px', borderColor: 'var(--border)', color: 'var(--text)', fontSize: '0.85rem' }}
          >
            Log out
          </button>
        </div>
      </header>

      <main className="card" style={{ margin: '20px auto', flex: 1 }}>
        <div className="pair-logo" style={{ textAlign: 'center', marginBottom: '20px' }}>
          Topai<span>Bot</span>
        </div>

        {creds?.phone && (
          <p style={{ color: 'var(--muted)', fontSize: '0.85rem', textAlign: 'center', marginTop: 0 }}>
            Logged in as <strong style={{ color: 'var(--green)' }}>+{creds.phone}</strong>
          </p>
        )}

        <label htmlFor="phone-input">Phone Number (with country code)</label>
        <input
          type="tel"
          id="phone-input"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="e.g. 2347026096039"
          maxLength="20"
          disabled={isConnected}
        />

        <div className="btn-row">
          <button
            type="button"
            className="connect-btn"
            onClick={() => handleConnect('pair')}
            disabled={isConnecting || isConnected || !!showPairCode || backendOnline === false}
          >
            📲 Pair Code
          </button>
        </div>

        {backendOnline === false && (
          <div className="status-badge status-error" style={{ marginTop: 16 }}>
            🔌 Backend is offline — please check that the server is running.
          </div>
        )}

        {state.error && (
          <div className="status-badge status-error" style={{ marginTop: 16 }}>
            ❌ {state.error}
          </div>
        )}

        {isConnecting && (
          <div className="status-badge status-connecting" style={{ marginTop: 16 }}>
            <span className="spinner" /> {state.status === 'reconnecting' ? 'Reconnecting...' : 'Waiting for WhatsApp...'}
          </div>
        )}

        {showPairCode && (
          <>
            <div className="status-badge status-pair" style={{ marginTop: 16 }}>📲 Enter this code in WhatsApp</div>
            <div className="pair-instructions" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <strong style={{ marginRight: '8px' }}>Pairing Code:</strong>
              <span style={{ fontFamily: 'monospace', fontSize: '1.5rem', color: 'var(--green)', letterSpacing: '4px', background: '#0d1a10', padding: '12px 20px', borderRadius: '10px', border: '1px solid var(--border)', minWidth: '200px', textAlign: 'center' }}>
                {state.pairCode}
              </span>
              <button
                onClick={() => {
                  navigator.clipboard.writeText(state.pairCode);
                  setState(prev => ({ ...prev, copied: true }));
                  setTimeout(() => setState(prev => ({ ...prev, copied: false })), 2000);
                }}
                className="connect-btn"
                style={{ padding: '10px 20px', fontSize: '0.85rem', height: 'fit-content', background: state.copied ? 'var(--green)' : 'transparent', borderColor: state.copied ? 'var(--green)' : 'var(--border)', color: state.copied ? '#000' : 'var(--green)' }}
              >
                {state.copied ? '✓ Copied!' : 'Copy'}
              </button>
            </div>
          </>
        )}

        {isConnected && (
          <div className="connected-display">
            <div className="check">🎉</div>
            <p>Bot successfully connected{state.verified ? ' & verified' : ''} as</p>
            <div className="number">+{state.botNumber || phone.replace(/\D/g, '')}</div>
            <button className="disconnect-btn" onClick={disconnect}>Disconnect</button>
          </div>
        )}

        {state.status === 'logged_out' && (
          <>
            <div className="status-badge status-error" style={{ marginTop: 16 }}>
              🚪 WhatsApp logged this device out. Reset its saved pairing data before trying again.
            </div>
            <button type="button" className="disconnect-btn" onClick={resetPairingSession}>
              Reset saved pairing and try again
            </button>
          </>
        )}

        {state.status === 'error' && (
          <button type="button" className="disconnect-btn" onClick={resetPairingSession}>
            Reset saved pairing and try again
          </button>
        )}

        <div className="pair-instructions" style={{ marginTop: '20px' }}>
          <strong>How to connect:</strong><br />
          1. Enter your phone number with country code (e.g., 2347026096039)<br />
          2. Click <strong>Pair Code</strong><br />
          3. Open WhatsApp → Linked Devices → Link a Device → "Link with phone number instead" → Enter your number + the code above
        </div>
      </main>

      <footer className="page-footer" style={{ marginBottom: '80px' }}>
        Topai WhatsApp Bot · Multi-User Edition · Powered by Baileys
      </footer>

      <BottomNav />
    </div>
  );
}