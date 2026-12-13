import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Action, Art, Brand, Field } from '../atoms/StudioUI';
import StudioLayout from '../templates/StudioLayout';
import { api } from '../../services/studio';
export default function Account({ mode = Account.defaultProps.mode }) {
  const [message, set] = useState(''),
    [help, show] = useState(false),
    [busy, wait] = useState(false);
  const navigate = useNavigate(),
    params = useParams();
  const signup = mode === 'signup',
    reset = mode === 'reset',
    forgot = mode === 'forgot';
  async function submit(e) {
    e.preventDefault();
    wait(true);
    try {
      const session = await api('session', { ...Object.fromEntries(new FormData(e.target)), action: mode, ...params });
      if (forgot) set('If registered, your reset link has been sent.');
      else navigate(session.role === 'admin' ? '/management' : '/dashboard');
    } catch (err) {
      set(err.message);
    } finally {
      wait(false);
    }
  }
  return (
    <StudioLayout>
      <header className="landing">
        <Brand />
        {signup && (
          <>
            <button className="push" onClick={() => show(!help)}>
              How it works
            </button>
            <Link to="/login">Log in</Link>
            <Action href="#signup">Get started</Action>
          </>
        )}
      </header>
      {help && (
        <div className="panel">
          Create an event, share its QR code, then select guest photos to build and email your album.
        </div>
      )}
      {signup && (
        <section className="hero">
          <div>
            <small>THE SHARED PHOTO STUDIO</small>
            <h1>
              Every moment.
              <br />
              Everyone’s lens.
            </h1>
            <p>Create an event, share a QR code and collect the memories in one place.</p>
            <Action href="#signup">Create your event</Action>
            <p>No app needed for guests.</p>
          </div>
          <div className="poster">
            <Art />
          </div>
        </section>
      )}
      <section id="signup" className={'panel ' + (signup ? 'signup' : 'login')}>
        <div>
          <h1>{signup ? 'Make it yours.' : forgot || reset ? 'Reset password' : 'Welcome back.'}</h1>
          <p>
            {signup
              ? 'One account. Every memory.'
              : forgot
                ? 'Enter your account email.'
                : reset
                  ? 'Choose a new password.'
                  : 'Log in to your events.'}
          </p>
          {signup && <Art />}
        </div>
        <form onSubmit={submit}>
          {signup && <Field label="Full name" name="name" placeholder="Your name" />}
          {!reset && <Field type="email" name="email" label="Email" placeholder="you@example.com" />}
          {!forgot && (
            <Field
              type="password"
              name="password"
              label="Password"
              minLength={signup || reset ? 8 : 1}
              placeholder={signup ? 'At least 8 characters' : 'Enter password'}
            />
          )}
          {mode === 'login' && (
            <Link className="push" to="/forgot">
              Forgot password?
            </Link>
          )}
          {message && <p role="alert">{message}</p>}
          <Action disabled={busy}>
            {signup ? 'Create account' : forgot ? 'Send reset link' : reset ? 'Save password' : 'Log in'}
          </Action>
          <Link to={mode === 'login' ? '/#signup' : '/login'}>
            {mode === 'login'
              ? 'New here? Create an account'
              : signup
                ? 'Already registered? Log in'
                : 'Log in'}
          </Link>
        </form>
      </section>
    </StudioLayout>
  );
}
Account.defaultProps = { mode: 'signup' };
