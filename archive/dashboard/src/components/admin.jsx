import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import BottomNav from './nav';
import { ConfigRenderer, updateAtPath } from './bot-setting';

const API_BASE = import.meta.env?.VITE_API_BASE || '';

export default function Admin() {
  const navigate = useNavigate();
  const token = localStorage.getItem('authToken');
  const [users, setUsers] = useState([]);
  const [commands, setCommands] = useState([]);
  const [globallyDisabled, setGloballyDisabled] = useState([]);
  const [selectedPhone, setSelectedPhone] = useState('');
  const [userConfig, setUserConfig] = useState(null);
  const [globalConfig, setGlobalConfig] = useState(null);
  const [adminSetup, setAdminSetup] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const selectedUser = useMemo(
    () => users.find(user => user.phone === selectedPhone) || null,
    [users, selectedPhone]
  );

  const api = useCallback(async (url, options = {}) => {
    const res = await fetch(`${API_BASE}${url}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers
      }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        navigate('/login', { replace: true });
      }
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  }, [navigate, token]);

  const loadAdminData = useCallback(async () => {
    setError('');
    try {
      const [userData, commandData] = await Promise.all([
        api('/api/admin/users'),
        api('/api/admin/commands')
      ]);
      const nextUsers = userData.users || [];
      setUsers(nextUsers);
      setCommands(commandData.commands || []);
      setGloballyDisabled(commandData.disabledCommands || []);

      const nextPhone = selectedPhone && nextUsers.some(user => user.phone === selectedPhone)
        ? selectedPhone
        : nextUsers[0]?.phone || '';
      setSelectedPhone(nextPhone);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [api, selectedPhone]);

  useEffect(() => {
    if (!token) {
      navigate('/login', { replace: true });
      return;
    }
    Promise.all([
      api('/api/admin/global-config'),
      api('/api/admin/setup')
    ]).then(([globalData, setupData]) => {
      setGlobalConfig(globalData.config);
      setAdminSetup(setupData);
    }).catch(err => setError(err.message));
    loadAdminData();
    const timer = setInterval(loadAdminData, 15000);
    return () => clearInterval(timer);
  }, [loadAdminData, navigate, token]);

  useEffect(() => {
    setUserConfig(selectedUser?.config || null);
  }, [selectedUser?.phone]);

  async function toggleGlobal(command, enabled) {
    setBusy(true);
    setError('');
    try {
      const result = await api(`/api/admin/commands/${encodeURIComponent(command)}`, {
        method: 'PUT',
        body: JSON.stringify({ enabled })
      });
      setGloballyDisabled(result.disabledCommands || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleUserCommand(command, enabled) {
    if (!selectedUser) return;
    setBusy(true);
    setError('');
    try {
      const result = await api(`/api/admin/users/${selectedPhone}/commands/${encodeURIComponent(command)}`, {
        method: 'PUT',
        body: JSON.stringify({ enabled })
      });
      setUsers(current => current.map(user => user.phone === selectedPhone
        ? { ...user, config: { ...user.config, disabledCommands: result.disabledCommands } }
        : user));
      setUserConfig(current => current
        ? { ...current, disabledCommands: result.disabledCommands }
        : current);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveConfig() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(`/api/admin/users/${selectedPhone}/config`, {
        method: 'PUT',
        body: JSON.stringify({ config: userConfig })
      });
      setNotice('User config saved.');
      await loadAdminData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function saveGlobalConfig() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('/api/admin/global-config', {
        method: 'PUT',
        body: JSON.stringify({ config: globalConfig })
      });
      setNotice('Global config saved and applied to running handler code.');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function stopBot() {
    if (!selectedUser) return;
    setBusy(true);
    setError('');
    try {
      await api(`/api/admin/users/${selectedPhone}/stop`, { method: 'POST' });
      setNotice(`Bot for +${selectedPhone} stopped; account and session files were preserved.`);
      await loadAdminData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function connectBot() {
    if (!selectedUser) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api('/api/connect', {
        method: 'POST',
        body: JSON.stringify({ phone: selectedPhone, method: 'pair' })
      });
      if (result.success === false) throw new Error(result.error || 'Could not start bot');
      setNotice(`Connection started for +${selectedPhone}. Open pairing to view the connection code if requested.`);
      await loadAdminData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resetBot() {
    if (!selectedUser || !window.confirm(`Reset WhatsApp pairing for +${selectedPhone}? The saved session will be removed and the bot will need to be paired again.`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(`/api/session/reset/${selectedPhone}`, { method: 'POST' });
      setNotice(`WhatsApp pairing reset for +${selectedPhone}. Pair the account again to reconnect.`);
      await loadAdminData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteUser() {
    if (!selectedUser || !window.confirm(`Permanently delete +${selectedPhone}, its config, and all WhatsApp session files? This cannot be undone.`)) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api(`/api/admin/users/${selectedPhone}`, { method: 'DELETE' });
      setNotice(`Deleted +${selectedPhone} and its saved data.`);
      setSelectedPhone('');
      await loadAdminData();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const disabledForUser = userConfig?.disabledCommands || [];
  const activeUsers = users.filter(user => /online|connected|running/i.test(user.status || '')).length;

  return (
    <div className="home-layout admin-panel" style={{ width: '100%' }}>
      <header className="home-header admin-header">
        <div className="admin-welcome">
          <span className="admin-welcome-icon" aria-hidden="true">✦</span>
          <div>
            <span className="admin-eyebrow">CONTROL CENTER</span>
            <h2>Welcome back, <span>Admin</span></h2>
            <p>Manage accounts, bot settings, and command access in one place.</p>
          </div>
        </div>
        <button className="header-login-btn" onClick={() => navigate('/dashboard')}>Back to dashboard</button>
      </header>

      <main className="home-main admin-main">
        {error && <div className="alert alert-error" role="alert">{error}</div>}
        {notice && <div className="alert alert-success" role="status">{notice}</div>}

        <section className="admin-overview" aria-label="Admin overview">
          <div className="admin-stat-card">
            <span className="admin-stat-label">Total accounts</span>
            <strong>{loading ? '…' : users.length}</strong>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Active bots</span>
            <strong>{loading ? '…' : activeUsers}</strong>
          </div>
          <div className="admin-stat-card">
            <span className="admin-stat-label">Available commands</span>
            <strong>{loading ? '…' : commands.length}</strong>
          </div>
        </section>

        <section className="card admin-section">
          <div className="admin-section-heading">
            <div>
              <span className="admin-eyebrow">APPLIES TO ALL USERS</span>
              <h3>Global bot settings</h3>
              <p>Edit the shared defaults. Expand a group to view its settings.</p>
            </div>
            <button className="connect-btn" disabled={busy || !globalConfig} onClick={saveGlobalConfig}>
              {busy ? 'Saving…' : 'Save global settings'}
            </button>
          </div>
          {globalConfig ? (
            <div className="settings-body admin-settings-body">
              <ConfigRenderer
                value={globalConfig}
                onChange={(path, value) => setGlobalConfig(current => updateAtPath(current, path, value))}
                disabled={busy}
              />
            </div>
          ) : (
            <p className="admin-muted">{loading ? 'Loading global settings…' : 'Global settings are unavailable.'}</p>
          )}
        </section>

        <details className="admin-setup">
          <summary>Admin account setup</summary>
          <div className="admin-setup-content">
            <p>
              Admin phone: <strong>{adminSetup?.adminPhone ? `+${adminSetup.adminPhone}` : 'not configured'}</strong>
              <span aria-hidden="true"> · </span>
              Password: <strong>{adminSetup?.adminPasswordConfigured ? 'configured (value hidden)' : 'not configured'}</strong>
            </p>
            <p>To change the password, update the backend environment and restart the backend. Do not put credentials in config.js.</p>
            <code>ADMIN_PHONE=your_phone ADMIN_PASSWORD='your_strong_password' npm run dev</code>
          </div>
        </details>

        <div className="admin-grid">
          <section className="card admin-sidebar">
            <div className="admin-section-heading">
              <div>
                <h3>Accounts</h3>
                <p>{loading ? 'Loading accounts…' : `${users.length} registered`}</p>
              </div>
            </div>
            {users.length === 0 && !loading && <p className="admin-muted">No user accounts found.</p>}
            <div className="admin-user-list">
              {users.map(user => (
                <button
                  key={user.phone}
                  className={`admin-user-option${selectedPhone === user.phone ? ' selected' : ''}`}
                  aria-pressed={selectedPhone === user.phone}
                  onClick={() => setSelectedPhone(user.phone)}
                >
                  <span className="admin-user-avatar" aria-hidden="true">{user.phone.slice(-2)}</span>
                  <span className="admin-user-info">
                    <strong>{user.config?.botName || user.botName || 'TopaiBot'}</strong>
                    <small>+{user.phone}</small>
                    <small>{user.status}</small>
                  </span>
                  <span className="admin-user-arrow" aria-hidden="true">›</span>
                </button>
              ))}
            </div>
          </section>

          <div className="admin-content">
            {selectedUser ? (
              <>
                <section className="card admin-section">
                  <div className="admin-section-heading admin-user-heading">
                    <div>
                      <span className="admin-eyebrow">ACCOUNT SETTINGS</span>
                      <h3>{userConfig?.botName || selectedUser.botName || 'TopaiBot'}</h3>
                      <p>Account: +{selectedPhone}</p>
                      <p>
                        Status: <strong>{selectedUser.status}</strong>
                        {selectedUser.botNumber && <> · Connected as <strong>+{selectedUser.botNumber}</strong></>}
                      </p>
                    </div>
                    <div className="admin-actions">
                    <button
                      className="connect-btn admin-secondary-button"
                      disabled={busy}
                      onClick={() => navigate(`/pair?phone=${encodeURIComponent(selectedPhone)}`)}
                    >
                      Open pairing
                    </button>
                    <button className="connect-btn" disabled={busy} onClick={connectBot}>Start / reconnect</button>
                    <button className="connect-btn admin-secondary-button" disabled={busy} onClick={stopBot}>Stop bot</button>
                    <button className="connect-btn admin-secondary-button" disabled={busy} onClick={resetBot}>Reset pairing</button>
                    <button className="connect-btn admin-danger-button" disabled={busy} onClick={deleteUser}>Delete account</button>
                    </div>
                  </div>
                  {userConfig ? (
                    <div className="settings-body admin-settings-body">
                      <ConfigRenderer
                        value={userConfig}
                        onChange={(path, value) => setUserConfig(current => updateAtPath(current, path, value))}
                        disabled={busy}
                      />
                    </div>
                  ) : <p className="admin-muted">This account has no editable settings.</p>}
                  <div className="admin-save-row">
                    <button className="connect-btn" disabled={busy || !userConfig} onClick={saveConfig}>
                      {busy ? 'Saving…' : 'Save account settings'}
                    </button>
                  </div>
                </section>

                <section className="card admin-section">
                  <div className="admin-section-heading">
                    <div>
                      <h3>Commands for this account</h3>
                      <p>Choose which commands this account can use.</p>
                    </div>
                  </div>
                  <div className="command-grid admin-command-grid">
                    {commands.map(command => (
                      <label key={command} className="admin-command-option">
                        <input
                          type="checkbox"
                          checked={!disabledForUser.includes(command)}
                          disabled={busy}
                          onChange={event => toggleUserCommand(command, event.target.checked)}
                        />
                        <span>{command}</span>
                      </label>
                    ))}
                  </div>
                </section>
              </>
            ) : (
              <section className="card admin-empty-state">
                <span aria-hidden="true">☝</span>
                <h3>Select an account</h3>
                <p>Choose an account to view its settings and manage its bot.</p>
              </section>
            )}

            <section className="card admin-section">
              <div className="admin-section-heading">
                <div>
                  <h3>Global commands</h3>
                  <p>Commands disabled here are unavailable to every account.</p>
                </div>
              </div>
              <div className="command-grid admin-command-grid">
                {commands.map(command => (
                  <label key={command} className="admin-command-option">
                    <input
                      type="checkbox"
                      checked={!globallyDisabled.includes(command)}
                      disabled={busy}
                      onChange={event => toggleGlobal(command, event.target.checked)}
                    />
                    <span>{command}</span>
                  </label>
                ))}
              </div>
            </section>
          </div>
        </div>
      </main>
      <BottomNav />
    </div>
  );
}
