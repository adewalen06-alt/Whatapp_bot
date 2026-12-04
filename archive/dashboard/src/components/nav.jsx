import { useLocation, useNavigate } from 'react-router-dom';

// Exact capital "A" matching your Assets folder
import loginIcon from './Assets/topai-login-icon.svg';
import adminIcon from './Assets/topai-owner.svg';
import pairIcon from './Assets/topai-pair.svg';
import settingsIcon from './Assets/topai-settings.svg';
import homeIcon from './Assets/topai-home.svg';
import aboutIcon from './Assets/topai-about.svg';

const TABS = [
  { path: '/dashboard', label: 'Home', icon: homeIcon },
  { path: '/pair', label: 'Pair', icon: pairIcon },
  { path: '/settings', label: 'Settings', icon: settingsIcon },
  { path: '/about', label: 'About', icon: aboutIcon }
];

export default function BottomNav() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  let credentials = null;
  try {
    credentials = JSON.parse(localStorage.getItem('botCreds') || 'null');
  } catch {}
  const signedIn = Boolean(localStorage.getItem('authToken') && credentials?.phone);
  const tabs = signedIn
    ? [
        ...TABS,
        ...(credentials.role === 'admin' ? [{ path: '/admin', label: 'Admin', icon: adminIcon }] : []),
        { path: '/logout', label: 'Log out', icon: loginIcon }
      ]
    : [{ path: '/login', label: 'Login', icon: loginIcon }, { path: '/about', label: 'About', icon: aboutIcon }];

  return (
    <nav className="bottom-nav">
      {tabs.map((tab) => (
        <button
          key={tab.path}
          className={pathname === tab.path ? 'active' : ''}
          onClick={() => navigate(tab.path)}
        >
          <img src={tab.icon} alt={tab.label} width={24} height={24} />
          <span>{tab.label}</span>
        </button>
      ))}
    </nav>
  );
}
                                                                                                                                                                                                                                            