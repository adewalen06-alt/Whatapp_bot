import { useState, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import topaiIcon from './Assets/Topai_icon.svg';
import { useBinaryBackground } from './binary_background';

const API_BASE = import.meta.env?.VITE_API_BASE || '';

export default function AuthLogin() {
  const navigate = useNavigate();
  const { setError: triggerBinaryError } = useBinaryBackground();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [shakeError, setShakeError] = useState(false);
  const passwordInputRef = useRef(null);

  async function handleSubmit(e) {
    e.preventDefault();
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 7) return setError('Enter a valid phone number with country code.');
    if (!password) return setError('Enter your password.');

    setLoading(true);
    setError(null);
    setGlitchError(false);
    try {
      const res = await fetch(`${API_BASE}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanPhone, password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Login failed (${res.status})`);

      localStorage.setItem('authToken', data.token);
      localStorage.setItem('botCreds', JSON.stringify({
        username: cleanPhone,
        phone: cleanPhone,
        role: data.user?.role || 'user',
        botName: data.user?.botName || 'TopaiBot'
      }));
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
      setShakeError(true);
      triggerBinaryError(2000);
      if (passwordInputRef.current) {
        passwordInputRef.current.focus();
      }
      setTimeout(() => setShakeError(false), 1500);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-page" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <header className="home-header" style={{ justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <img src={topaiIcon} alt="Topai Logo" style={{ width: '32px', height: '32px' }} />
          <span style={{ fontSize: '1.2rem', fontWeight: 700, color: 'var(--green)' }}>
            Topai<span style={{ color: 'var(--text)' }}>Bot</span>
          </span>
        </div>
        <Link to="/signup" style={{ color: 'var(--green)', textDecoration: 'none', fontSize: '0.9rem' }}>
          Create account →
        </Link>
      </header>

      <main className="card" style={{ margin: '20px auto', flex: 1, maxWidth: 420, width: '100%' }}>
        <div className="pair-logo" style={{ textAlign: 'center', marginBottom: '20px' }}>
          Topai<span>Bot</span>
        </div>
        <h2 style={{ textAlign: 'center', marginTop: 0 }}>Welcome back</h2>
        <p style={{ textAlign: 'center', color: 'var(--muted)', marginTop: 0 }}>
          Log in to manage your bots
        </p>
        <p style={{ color: 'var(--muted)', fontSize: '0.85rem', lineHeight: 1.5 }}>
          To configure the admin account, start the backend with <code>ADMIN_PHONE</code> and
          <code> ADMIN_PASSWORD</code> set in its environment, then sign in with those credentials.
          Keep the password out of config files.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label htmlFor="login-phone">Phone Number</label>
          <input
            id="login-phone"
            type="tel"
            placeholder="e.g. 2347026096039"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="username"
          />

          <label htmlFor="login-pw">Password</label>
          <div style={{ position: 'relative' }}>
            <input
              ref={passwordInputRef}
              id="login-pw"
              type={showPw ? 'text' : 'password'}
              placeholder="Your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              style={{ width: '100%' }}
              className={shakeError ? 'input-error-shake' : ''}
            />
            <button
              type="button"
              onClick={() => setShowPw(v => !v)}
              style={{
                position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)',
                background: 'transparent', border: 'none', color: 'var(--muted)', cursor: 'pointer'
              }}
            >
              {showPw ? 'Hide' : 'Show'}
            </button>
          </div>

          {error && <div className="status-badge status-error">{error}</div>}

          <button
            type="submit"
            className="connect-btn"
            disabled={loading}
            style={{ marginTop: 8 }}
          >
            {loading ? 'Logging in…' : 'Log In'}
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: 20, color: 'var(--muted)', fontSize: '0.9rem' }}>
          Don't have an account? <Link to="/signup" style={{ color: 'var(--green)' }}>Sign up</Link>
        </p>
      </main>

      <footer className="page-footer" style={{ marginBottom: '80px', textAlign: 'center', color: 'var(--muted)', fontSize: '0.8rem' }}>
        Topai WhatsApp Bot · Secure Login
      </footer>
    </div>
  );
}