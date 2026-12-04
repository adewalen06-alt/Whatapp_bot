import './src/index.css'
import { createRoot } from 'react-dom/client';
import App from './src/App.jsx';

const container = document.getElementById('root');
if (container) {
  createRoot(container).render(<App />);
}
