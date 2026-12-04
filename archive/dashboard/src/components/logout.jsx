import { useNavigate } from 'react-router-dom';
import BottomNav from './nav';

export default function Logout() {
  const navigate = useNavigate();

  const handleLogout = async () => {
    const token = localStorage.getItem('authToken');
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` }
        });
      } catch (error) {
        console.error('Logout request failed:', error);
      }
    }
    localStorage.removeItem('botCreds');
    localStorage.removeItem('authToken');
    navigate('/login', { replace: true });
  };

  return (
    <div className="logout-page">
      <header className="page-header">
        <div className="logo">Topai<span>Bot</span></div>
        <p className="subtitle">Logout</p>
      </header>

      <main className="card">
        <h2 style={{ textAlign: 'center' }}>Are you sure?</h2>
        <p style={{ color: 'var(--muted)', margin: '12px 0 24px', fontSize: '0.95rem', textAlign: 'center' }}>
          You will be logged out of the bot dashboard.
        </p>
        
        <div className="btn-row">
          <button className="connect-btn" onClick={handleLogout} style={{ background: 'var(--error)', color: '#fff' }}>
            Yes, Logout
          </button>
          
          <button 
            type="button" 
            className="connect-btn" 
            style={{ background: 'transparent', border: '1px solid var(--border)', color: 'var(--text)' }}
            onClick={() => navigate(-1)} // Goes back to previous page
          >
            Cancel
          </button>
        </div>
      </main>

      <footer className="page-footer">
        Topai WhatsApp Bot · Multi-User Edition
      </footer>

      <BottomNav />
    </div>
  );
}