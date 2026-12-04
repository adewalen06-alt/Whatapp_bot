import { useState, useMemo } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import topaiIcon from './Assets/Topai_icon.svg';

const API_BASE = import.meta.env?.VITE_API_BASE || '';

export default function AuthSignup() {
  const navigate = useNavigate();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Password strength score from 0 to 4.
  const strength = useMemo(() => {
    let s = 0;
    if (password.length >= 8) s++;
    if (password.length >= 10) s++;
    if (/[A-Z]/.test(password) && /[a-z]/.test(password)) s++;
    if (/\d/.test(password)) s++;
    if (/[^A-Za-z0-9]/.test(password)) s++;
    return Math.min(s, 4);
  }, [password]);

  const strengthLabel = ['', 'Weak', 'Fair', 'Good', 'Strong'][strength];
  const strengthColor = ['var(--muted)', '#ff4d4f', '#faad14', '#52c41a', 'var(--green)'][strength];

  async function handleSubmit(e) {
    e.preventDefault();
    const cleanPhone = phone.replace(/\D/g, '');
    if (cleanPhone.length < 7) return setError('Enter a valid phone number with country code.');
    if (password.length < 8) return setError('Password must be at least 8 characters.');
    if (password !== confirm) return setError('Passwords do not match.');

    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/api/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: cleanPhone, password })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Signup failed (${res.status})`);

      localStorage.setItem('authToken', data.token);
      localStorage.setItem('botCreds', JSON.stringify({
        username: cleanPhone,
        phone: cleanPhone,
        role: data.user?.role || 'user',
        botName: 'TopaiBot'
      }));
      navigate('/pair', { state: { autoConnect: true } });
    } catch (err) {
      setError(err.message);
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
        <Link to="/login" style={{ color: 'var(--green)', textDecoration: 'none', fontSize: '0.9rem' }}>
          Already have an account →
        </Link>
      </header>

      <main className="card" style={{ margin: '20px auto', flex: 1, maxWidth: 420, width: '100%' }}>
        <div className="pair-logo" style={{ textAlign: 'center', marginBottom: '20px' }}>
          Topai<span>Bot</span>
        </div>
        <h2 style={{ textAlign: 'center', marginTop: 0 }}>Create your account</h2>
        <p style={{ textAlign: 'center', color: 'var(--muted)', marginTop: 0 }}>
          One account, unlimited bots
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label htmlFor="signup-phone">Phone Number</label>
          <input
            id="signup-phone"
            type="tel"
            placeholder="e.g. 2347026096039"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            autoComplete="username"
          />

          <label htmlFor="signup-pw">Password</label>
          <div style={{ position: 'relative' }}>
            <input
              id="signup-pw"
              type={showPw ? 'text' : 'password'}
              placeholder="Create a password (8+ characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              style={{ width: '100%' }}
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

          {password && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
              <div style={{ flex: 1, height: 6, background: 'var(--border)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{
                  width: `${(strength / 4) * 100}%`,
                  height: '100%',
                  background: strengthColor,
                  transition: 'width 0.2s ease'
                }} />
              </div>
              <span style={{ color: strengthColor, minWidth: 52 }}>{strengthLabel}</span>
            </div>
          )}

          <label htmlFor="signup-confirm">Confirm Password</label>
          <input
            id="signup-confirm"
            type={showPw ? 'text' : 'password'}
            placeholder="Re-enter password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="new-password"
          />
          {confirm && confirm !== password && (
            <span style={{ color: '#ff4d4f', fontSize: '0.8rem' }}>Passwords don't match</span>
          )}

          {error && <div className="status-badge status-error">{error}</div>}

          <button
            type="submit"
            className="connect-btn"
            disabled={loading || (confirm && confirm !== password)}
            style={{ marginTop: 8 }}
          >
            {loading ? 'Creating account…' : 'Create Account'}
          </button>
        </form>

        <p style={{ textAlign: 'center', marginTop: 20, color: 'var(--muted)', fontSize: '0.9rem' }}>
          Already have an account? <Link to="/login" style={{ color: 'var(--green)' }}>Log in</Link>
        </p>
      </main>

      <footer className="page-footer" style={{ marginBottom: '80px', textAlign: 'center', color: 'var(--muted)', fontSize: '0.8rem' }}>
        Topai WhatsApp Bot · Sign Up
      </footer>
    </div>
  );
}