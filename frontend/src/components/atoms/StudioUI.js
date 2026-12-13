import { Link } from 'react-router-dom';
export function Brand() {
  return (
    <Link className="brand" to="/">
      <img src="/afterglow.svg" alt="" />
      afterglow
    </Link>
  );
}
export function Art() {
  return <img className="art" alt="" src="/camera.svg" />;
}
export function Action({ tone = Action.defaultProps.tone, to, href, ...props }) {
  const Tag = to ? Link : href ? 'a' : 'button';
  return <Tag className={'action ' + tone} {...(to ? { to } : href ? { href } : {})} {...props} />;
}
Action.defaultProps = { tone: 'dark' };
export function Field({
  label,
  type = Field.defaultProps.type,
  required = Field.defaultProps.required,
  ...props
}) {
  return (
    <label className="field">
      {label}
      <input type={type} required={required} {...props} />
    </label>
  );
}
Field.defaultProps = { type: 'text', required: true };
