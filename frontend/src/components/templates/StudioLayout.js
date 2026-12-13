import { Link, useNavigate } from 'react-router-dom';
import { Brand } from '../atoms/StudioUI';
import { api } from '../../services/studio';
import '../../studio.css';
export default function StudioLayout({ section, children, mobile = false }) {
  const navigate = useNavigate();
  return (
    <div className="studio">
      <main className={mobile ? 'mobile' : ''}>
        {section && (
          <header>
            <Brand />
            <Link to="/dashboard">My event　/　{section}</Link>
            <button
              className="push"
              onClick={async () => {
                await api('session', { action: 'logout' });
                navigate('/');
              }}
            >
              Log out
            </button>
          </header>
        )}
        {children}
      </main>
    </div>
  );
}
