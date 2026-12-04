import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import BottomNav from './nav';

export default function Login() {
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  // Check if already logged in (saved from a previous session)
  useEffect(() => {
    const creds = JSON.parse(localStorage.getItem('botCreds') || '{}');
    if (creds.phone) {
      setPhone(creds.phone);
    }
  }, []);

  async function handleLogin(e) {
    e.preventDefault();
    setError('');

    const cleanPhone = phone.replace(/\D/g, '');

    if (!cleanPhone || !password.trim()) {
      setError('Please enter your phone number and password.');
      return;
    }

    setLoading(true);

    try {
      // 👈 FIX: Verify the password against the backend API
      const res = await fetch(`/api/user-config/${cleanPhone}?password=${password}`);
      
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Invalid phone number or password');
      }

      // Save verified credentials to localStorage
      localStorage.setItem('botCreds', JSON.stringify({
        username: cleanPhone, // Use phone as username for consistency
        phone: cleanPhone,
        password: password,
        method: 'qr'
      }));

      // Navigate to dashboard
      navigate('/dashboard');

    } catch (err) {
      setError(err.message || 'Login failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-page">
      <header className="page-header">
        <div className="logo">Topai<span>Bot</span></div>
        <p className="subtitle">Login</p>
      </header>

      <main className="card">
        <h2>Sign In</h2>

        <form onSubmit={handleLogin}>
          <label htmlFor="phone">Phone Number</label>
          <input
            type="tel"
            id="phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="e.g. 2349137250390"
            maxLength="20"
            required
          />

          <label htmlFor="password" style={{ marginTop: 14, display: 'block' }}>
            Password
          </label>
          <input
            type="password" // 👈 Changed from text to password for security
            id="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Enter the password sent to your WhatsApp"
            maxLength="50"
            required
          />

          <div className="btn-row" style={{ marginTop: 24 }}>
            <button
              type="submit"
              className="connect-btn"
              disabled={loading}
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>
            <button
              type="button"
              className="connect-btn"
              style={{ background: '#1a1a00', color: 'var(--warn)', border: '1px solid #3a3a00' }}
              onClick={() => navigate('/pair')}
            >
              Create Account
            </button>
          </div>
        </form>

        {error && (
          <div className="status-badge status-error" style={{ marginTop: 16 }}>
            ❌ {error}
          </div>
        )}
      </main>

      <BottomNav />
    </div>
  );
}