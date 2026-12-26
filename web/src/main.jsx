import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import Home from './Home.jsx';
import Admin from './Admin.jsx';
import './style.css';

function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => { const f = () => setHash(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return hash === '#/admin' ? <Admin /> : <Home />;
}
createRoot(document.getElementById('root')).render(<App />);
