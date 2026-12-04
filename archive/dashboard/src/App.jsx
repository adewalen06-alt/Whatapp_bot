import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect } from 'react';

// Import all your pages
import Home from './components/home';           // The dashboard (after login)
import AuthLogin from './components/AuthLogin';
import AuthSignup from './components/AuthSignup';
import Pair from './components/pair';
import Admin from './components/admin';
import Logout from './components/logout';
import About from './components/about';
import BotSettings from './components/bot-setting';
import BinaryBackground, { BinaryBackgroundProvider } from './components/binary_background';

function Shell() {
  const [serverOnline, setServerOnline] = useState(true);

  useEffect(() => {
    async function checkHealth() {
      try {
        const res = await fetch('/health');
        setServerOnline(res.ok);
      } catch (_) {
        setServerOnline(false);
      }
    }
    checkHealth();
    const interval = setInterval(checkHealth, 15000);
    return () => clearInterval(interval);
  }, []);

  return (
    <BinaryBackgroundProvider>
      <div className="app">
        <BinaryBackground />
        {!serverOnline && (
          <div className="offline-banner">
            Server offline — make sure the bot server is running
          </div>
        )}
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          
          {/* 2. Authentication */}
          <Route path="/login" element={<AuthLogin />} />
          <Route path="/signup" element={<AuthSignup />} />
          <Route path="/logout" element={<Logout />} />
          
          {/* 3. Pairing Flow */}
          <Route path="/pair" element={<Pair />} />
          
          {/* 4. Authenticated Dashboard & Settings */}
          <Route path="/dashboard" element={<Home />} />
          <Route path="/settings" element={<BotSettings />} />
          
          {/* 5. Other Pages */}
          <Route path="/admin" element={<Admin />} />
          <Route path="/about" element={<About />} />
        </Routes>
      </div>
    </BinaryBackgroundProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <Shell />
    </BrowserRouter>
  );
}