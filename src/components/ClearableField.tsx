import type { InputHTMLAttributes, KeyboardEventHandler } from 'preact';
import { useRef } from 'preact/hooks';
import { XMarkIcon } from './Icon';
import styles from './ClearableField.module.css';

type ClearableFieldProps = {
  id?: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string | undefined;
  inputMode?: InputHTMLAttributes<HTMLInputElement>['inputMode'];
  autoComplete?: string | undefined;
  autoFocus?: boolean | undefined;
  disabled?: boolean;
  'aria-label'?: string | undefined;
  maxLength?: number | undefined;
  className?: string | undefined;
  wrapClassName?: string | undefined;
  onKeyDown?: KeyboardEventHandler<HTMLInputElement> | undefined;
} & ({ type?: 'text' } | { type: 'email' });

export function ClearableField({
  value,
  onChange,
  className,
  wrapClassName,
  ...rest
}: ClearableFieldProps) {
  const ref = useRef<HTMLInputElement | null>(null);
  const wrapClass = `${styles.wrap}${wrapClassName ? ` ${wrapClassName}` : ''}`;
  const inputClass = `field-input ${styles.input}${className ? ` ${className}` : ''}`;
  return (
    <div className={wrapClass}>
      <input
        {...rest}
        ref={ref}
        value={value}
        onInput={(e) => onChange(e.currentTarget.value)}
        className={inputClass}
      />
      <button
        type="button"
        disabled={rest.disabled}
        onClick={() => {
          onChange('');
          ref.current?.focus();
        }}
        className={`${styles.clear}${value.length > 0 ? ` ${styles.clearVisible}` : ''}`}
        tabIndex={value.length > 0 ? 0 : -1}
        aria-hidden={value.length === 0}
        aria-label="Clear"
      >
        <XMarkIcon size={14} />
      </button>
    </div>
  );
}
