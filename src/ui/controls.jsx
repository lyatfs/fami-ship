import {
  Button,
  Input,
  Select,
  Textarea,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@fluentui/react-components';

export {
  Table as FluentTable,
  TableBody as FluentTableBody,
  TableCell as FluentTableCell,
  TableHeader as FluentTableHeader,
  TableRow as FluentTableRow,
};

export function AppButton({ className = '', type = 'button', ...props }) {
  const classes = className.split(' ');
  if (
    !classes.includes('btn') &&
    !classes.includes('icon-btn') &&
    !classes.includes('code-copy')
  ) {
    return <button type={type} className={className} {...props} />;
  }
  const appearance = classes.includes('primary')
    ? 'primary'
    : classes.some((token) => ['ghost', 'link', 'icon-btn', 'code-copy'].includes(token))
      ? 'subtle'
      : 'secondary';
  return (
    <Button
      type={type}
      appearance={appearance}
      size={classes.includes('small') ? 'small' : 'medium'}
      className={className}
      {...props}
    />
  );
}

export function AppInput({ className = '', ...props }) {
  return <Input className={`fami-input ${className}`} {...props} />;
}

export function AppSelect({ className = '', ...props }) {
  return <Select className={`fami-select ${className}`} {...props} />;
}

export function AppTableHeaderCell(props) {
  return <th {...props} />;
}

export function field(name, title, value = '', opts = {}) {
  const id = `field-${name}`;
  const hintId = opts.help ? `${id}-hint` : undefined;
  const common = {
    id,
    name,
    defaultValue: value ?? '',
    required: opts.required,
    'aria-describedby': hintId,
  };
  return (
    <div className={opts.full ? 'field full' : 'field'}>
      <label htmlFor={id}>
        {title}
        {opts.required ? <span className="req"> *</span> : null}
      </label>
      {opts.options ? (
        <AppSelect {...common}>
          {opts.options.map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </AppSelect>
      ) : opts.type === 'textarea' ? (
        <Textarea className="fami-textarea" {...common} placeholder={opts.placeholder} />
      ) : (
        <AppInput
          {...common}
          type={opts.type || 'text'}
          min={opts.min}
          step={opts.step}
          placeholder={opts.placeholder}
        />
      )}
      {opts.help ? <small id={hintId}>{opts.help}</small> : null}
    </div>
  );
}
