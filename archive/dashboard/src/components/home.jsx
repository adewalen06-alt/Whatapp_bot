import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import BottomNav from './nav';
import botBackground from './Assets/topai_background.svg';

const API_BASE = import.meta.env?.VITE_API_BASE || ''; // works in CRA + Vite

export default function UserInterface() {
  const navigate = useNavigate();
  const [account, setAccount] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('botCreds') || 'null');
    } catch {
      return null;
    }
  });
  const [bot, setBot] = useState({ status: 'checking', botNumber: null, error: null });
  const [botAction, setBotAction] = useState('');
  const [botError, setBotError] = useState('');

  useEffect(() => {
    if (!localStorage.getItem('authToken') || !account?.phone) {
      navigate('/login', { replace: true });
    }
  }, [account?.phone, navigate]);

  useEffect(() => {
    const token = localStorage.getItem('authToken');
    if (!token || !account?.phone) return undefined;
    let active = true;

    const loadBot = async () => {
      try {
        const response = await fetch(
          `${API_BASE}/api/status/${encodeURIComponent(account.phone)}`,
          { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
        );
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load bot status');
        if (active) {
          setBotError('');
          setBot({
            status: data.status === 'not_found' ? 'stopped' : data.status,
            botNumber: data.botNumber || null,
            error: data.error || null
          });
        }
      } catch (error) {
        if (active) setBotError(error.message);
      }
    };

    loadBot();
    const interval = setInterval(loadBot, 5000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [account?.phone]);

  async function stopBot() {
    const token = localStorage.getItem('authToken');
    if (!token || !account?.phone) return;
    setBotAction('stop');
    setBotError('');
    try {
      const response = await fetch(
        `${API_BASE}/api/disconnect/${encodeURIComponent(account.phone)}`,
        { method: 'POST', headers: { Authorization: `Bearer ${token}` } }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not stop bot');
      setBot(current => ({ ...current, status: 'stopped' }));
    } catch (error) {
      setBotError(error.message);
    } finally {
      setBotAction('');
    }
  }

  // --- Typing Animation Logic ---
  const fullText = 'TopaiBot';
  const [currentText, setCurrentText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [loopNum, setLoopNum] = useState(0);

  useEffect(() => {
    let timer;
    const handleType = () => {
      const i = loopNum % (fullText.length + 1);
      const updatedText = fullText.substring(0, i);
      setCurrentText(updatedText);

      if (i === fullText.length) {
        timer = setTimeout(() => setIsDeleting(true), 2000);
      } else if (isDeleting && i === 0) {
        setIsDeleting(false);
        setLoopNum(loopNum + 1);
      } else {
        const speed = isDeleting ? 100 : 150;
        timer = setTimeout(handleType, speed);
      }
    };
    timer = setTimeout(handleType, 100);
    return () => clearTimeout(timer);
  }, [currentText, isDeleting, loopNum]);

  // --- Backend status ---
  const [stats, setStats] = useState({
    uptime: '—',
    activeBots: '—',
    online: null,        // null = unknown, true = online, false = offline
    serverTime: null,
    lastChecked: null
  });
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;

    const fetchStatus = async () => {
      try {
        const r = await fetch(`${API_BASE}/api/status`, { cache: 'no-store' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const s = await r.json();
        if (!aliveRef.current) return;

        setStats({
          uptime: s.uptimeHuman || '—',
          activeBots: s.sessions?.connected ?? s.sessions?.total ?? 0,
          online: s.online === true,
          serverTime: s.serverTime,
          lastChecked: new Date()
        });
      } catch (err) {
        if (!aliveRef.current) return;
        setStats(prev => ({
          ...prev,
          online: false,
          lastChecked: new Date()
        }));
      }
    };

    fetchStatus();
    const interval = setInterval(fetchStatus, 10000); // every 10s

    return () => {
      aliveRef.current = false;
      clearInterval(interval);
    };
  }, []);

  // --- Derived UI helpers ---
  const statusLabel =
    stats.online === null ? 'Checking…' :
    stats.online ? 'Online' : 'Offline';

  const statusColor =
    stats.online === null ? 'var(--muted)' :
    stats.online ? 'var(--green)' : '#ff4d4f';

  return (
    <div
      className="user-interface-page"
      style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}
    >
      {/* HEADER */}
      <header
        className="page-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          width: '100%',
          maxWidth: '800px',
          padding: '16px 20px'
        }}
      >
        <h2 style={{ margin: 0, fontSize: '1.5rem', color: 'var(--green)' }}>
          Topai<span style={{ color: 'var(--text)' }}>Bot</span>
        </h2>
        <div className="dashboard-account-actions">
          <span className="dashboard-account-phone">+{account?.phone}</span>
          <button
            onClick={() => navigate('/logout')}
            className="disconnect-btn"
            style={{ margin: 0, padding: '8px 16px', borderColor: 'var(--green)', color: 'var(--green)' }}
          >
            Log out
          </button>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          width: '100%',
          maxWidth: '800px',
          margin: '0 auto',
          padding: '20px'
        }}
      >
        <section className="dashboard-bot-card">
          <div className="dashboard-bot-heading">
            <div>
              <span className="dashboard-bot-eyebrow">YOUR BOT</span>
              <h2>{account?.botName || 'TopaiBot'}</h2>
            </div>
            <span className={`dashboard-bot-status status-${bot.status}`}>
              <span aria-hidden="true" />
              {bot.status.replaceAll('_', ' ')}
            </span>
          </div>
          <p className="dashboard-bot-description">
            {bot.status === 'connected'
              ? `Connected to WhatsApp${bot.botNumber ? ` as +${bot.botNumber}` : ''}.`
              : bot.status === 'connecting' || bot.status === 'reconnecting'
                ? 'Your bot is connecting to WhatsApp.'
                : 'Your bot is created. Pair a WhatsApp number to bring it online.'}
          </p>
          {bot.error && <p className="dashboard-bot-error" role="status">{bot.error}</p>}
          {botError && <p className="dashboard-bot-error" role="alert">{botError}</p>}
          <div className="dashboard-bot-actions">
            <button
              className="connect-btn"
              onClick={() => navigate(`/pair?phone=${encodeURIComponent(account?.phone || '')}`)}
            >
              {bot.status === 'connected' ? 'Manage WhatsApp connection' : 'Pair / connect bot'}
            </button>
            <button
              className="connect-btn dashboard-edit-button"
              onClick={() => navigate('/settings')}
            >
              Edit bot settings
            </button>
            {bot.status === 'connected' && (
              <button
                className="disconnect-btn"
                disabled={Boolean(botAction)}
                onClick={stopBot}
              >
                {botAction === 'stop' ? 'Stopping…' : 'Stop bot'}
              </button>
            )}
          </div>
        </section>

        {/* Bot Picture */}
        <div style={{ width: '100%', maxWidth: '400px', marginBottom: '20px', display: 'flex', justifyContent: 'center' }}>
          <img
            src={botBackground}
            alt="Bot Character"
            className="floating-img"
            style={{ width: '100%', maxHeight: '300px', objectFit: 'contain' }}
          />
        </div>

        {/* Bot Name with Typing Loop */}
        <h1 style={{ fontSize: '3rem', fontWeight: 800, margin: '0 0 10px 0', letterSpacing: '-1px' }}>
          <span style={{ color: 'var(--green)' }}>{currentText}</span>
          <span className="cursor">|</span>
        </h1>

        {/* Description */}
        <p style={{ color: 'var(--muted)', textAlign: 'center', maxWidth: '400px', marginBottom: '30px', lineHeight: 1.6 }}>
          The ultimate automated WhatsApp assistant. Connect your number, deploy bots, and manage your sessions with lightning-fast, secure, and seamless pairing.
        </p>

      </main>

      {/* FOOTER (Uptime & Stats) */}
      <footer
        style={{
          width: '100%',
          maxWidth: '800px',
          margin: '0 auto',
          padding: '20px',
          borderTop: '1px solid var(--border)',
          display: 'flex',
          justifyContent: 'space-around',
          textAlign: 'center',
          marginBottom: '70px'
        }}
      >
        <div>
          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>
            Uptime
          </div>
          <div style={{ fontSize: '1rem', fontWeight: 'bold', color: 'var(--green)' }}>
            {stats.uptime}
          </div>
        </div>

        <div>
          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>
            Active Bots
          </div>
          <div style={{ fontSize: '1rem', fontWeight: 'bold', color: 'var(--green)' }}>
            {stats.activeBots}
          </div>
        </div>

        <div title={stats.serverTime ? `Server time: ${new Date(stats.serverTime).toLocaleString()}` : ''}>
          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>
            Status
          </div>
          <div style={{ fontSize: '1rem', fontWeight: 'bold', color: statusColor }}>
            {stats.online === true && '🟢 '}
            {stats.online === false && '🔴 '}
            {statusLabel}
          </div>
        </div>
      </footer>

      <BottomNav />
    </div>
  );
}