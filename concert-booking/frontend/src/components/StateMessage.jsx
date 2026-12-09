// One consistent panel for empty, error and "coming soon" situations.
// `level` is the heading level: 1 when the message is the whole page, 2 inside a page that has its own h1.
// Errors are announced immediately (role="alert"); other messages politely (role="status").
export default function StateMessage({ title, children, actions, tone = 'neutral', level = 2 }) {
  const Heading = `h${level}`;
  return (
    <div className={`state-message state-message--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Heading className="state-message__title">{title}</Heading>
      {children && <p className="state-message__text">{children}</p>}
      {actions && <div className="state-message__actions">{actions}</div>}
    </div>
  );
}
