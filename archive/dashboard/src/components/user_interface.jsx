import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import BottomNav from './nav';
import botBackground from './Assets/topai_background.svg';

export default function UserInterface() {
  const navigate = useNavigate();
  
  // --- Typing Animation Logic ---
  const fullText = "TopaiBot";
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

  // --- Fetch Real Stats from API ---
  const [stats, setStats] = useState({ uptime: "Loading...", activeBots: 0 });
  
  useEffect(() => {
    async function fetchStats() {
      try {
        const res = await fetch('/health');
        const data = await res.json();
        // Format uptime (seconds -> hours/mins)
        const hours = Math.floor(data.uptime / 3600);
        const mins = Math.floor((data.uptime % 3600) / 60);
        setStats({
          uptime: `${hours}h ${mins}m`,
          activeBots: data.sessions || 0
        });
      } catch (_) {}
    }
    fetchStats();
    const interval = setInterval(fetchStats, 10000); // Refresh every 10s
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="user-interface-page" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      
      {/* HEADER */}
      <header className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%', maxWidth: '800px', padding: '16px 20px' }}>
        <h2 style={{ margin: 0, fontSize: '1.5rem', color: 'var(--green)' }}>
          Topai<span style={{ color: 'var(--text)' }}>Bot</span>
        </h2>
        <button 
          onClick={() => navigate('/login')}
          className="disconnect-btn" 
          style={{ margin: 0, padding: '8px 16px', borderColor: 'var(--green)', color: 'var(--green)' }}
        >
          Login
        </button>
      </header>

      {/* MAIN CONTENT */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', width: '100%', maxWidth: '800px', margin: '0 auto', padding: '20px' }}>
        
        {/* Bot Picture (Background SVG) with Floating Animation */}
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

        {/* Small Description */}
        <p style={{ color: 'var(--muted)', textAlign: 'center', maxWidth: '400px', marginBottom: '30px', lineHeight: 1.6 }}>
          The ultimate automated WhatsApp assistant. Connect your number, deploy bots, and manage your sessions with lightning-fast, secure, and seamless pairing.
        </p>

        {/* Action Buttons */}
        <div style={{ display: 'flex', gap: '12px', width: '100%', maxWidth: '400px', flexDirection: 'column' }}>
          <button 
            className="connect-btn" 
            onClick={() => navigate('/pair')}
            style={{ margin: 0 }}
          >
            Pair Your Number
          </button>
          
          <button 
            className="connect-btn" 
            onClick={() => navigate('/settings')}
            style={{ margin: 0, background: 'transparent', border: '1px solid var(--border)', color: 'var(--text)' }}
          >
            Bot Settings
          </button>
        </div>
      </main>

      {/* FOOTER (Uptime & Stats) */}
      <footer style={{ 
        width: '100%', 
        maxWidth: '800px', 
        margin: '0 auto', 
        padding: '20px', 
        borderTop: '1px solid var(--border)', 
        display: 'flex', 
        justifyContent: 'space-around', 
        textAlign: 'center',
        marginBottom: '70px'
      }}>
        <div>
          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Uptime</div>
          <div style={{ fontSize: '1rem', fontWeight: 'bold', color: 'var(--green)' }}>{stats.uptime}</div>
        </div>
        <div>
          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Active Bots</div>
          <div style={{ fontSize: '1rem', fontWeight: 'bold', color: 'var(--green)' }}>{stats.activeBots}</div>
        </div>
        <div>
          <div style={{ fontSize: '0.75rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '1px' }}>Status</div>
          <div style={{ fontSize: '1rem', fontWeight: 'bold', color: 'var(--green)' }}>Online</div>
        </div>
      </footer>

      <BottomNav />
    </div>
  );
}