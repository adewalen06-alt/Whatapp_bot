import { Link, useNavigate } from 'react-router-dom';
import BottomNav from './nav';

export default function About() {
  const navigate = useNavigate();

  return (
    <div className="about-page">
      <header className="page-header">
        <div className="logo">Topai<span>Bot</span></div>
        <p className="subtitle">About</p>
      </header>

      <main className="card">
        <h2 style={{ textAlign: 'center', marginBottom: '16px' }}>Topai WhatsApp Bot</h2>
        
        <div className="about-text">
          <strong>Version:</strong> 2.0.0<br />
          <strong>Description:</strong> Multi-User WhatsApp MD Bot with web pairing UI<br />
          <br />
          <strong>Features:</strong><br />
          • Pair Code & QR Code connection<br />
          • Multiple WhatsApp sessions<br />
          • Real-time status updates (SSE)<br />
          • Session persistence<br />
          • HuggingFace Spaces compatible<br />
          <br />
          <strong>Built with:</strong><br />
          • Baileys (@whiskeysockets/baileys)<br />
          • Express.js + React<br />
          • Vite<br />
          <br />
          <strong>License:</strong> MIT
        </div>

        <div style={{ marginTop: 24, textAlign: 'center' }}>
          <Link to="/" style={{ color: 'var(--green)', textDecoration: 'none' }}>
            ← Back to Login
          </Link>
        </div>
      </main>

      <footer className="page-footer">
        Topai WhatsApp Bot · Multi-User Edition · Powered by Baileys
      </footer>

      <BottomNav />
    </div>
  );
}