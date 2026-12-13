export function SwitchButton({ checked, children, className = '', ...props }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className={'switch-control ' + className}
      {...props}
    >
      {children && <span>{children}</span>}
      <span className="switch-track" aria-hidden="true" />
    </button>
  );
}

export function ChoiceButton({ selected, children, className = '', ...props }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={'choice-button ' + className}
      {...props}
    >
      {children}
      <span className="choice-mark" aria-hidden="true" />
    </button>
  );
}
