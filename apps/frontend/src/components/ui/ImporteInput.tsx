import {
  useRef,
  type ChangeEvent,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from 'react';
import {
  finalizeImporteInput,
  formatImporteInput,
  getImporteCaretIndex,
} from '@/utils/format';

type NativeInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'onChange' | 'inputMode'
>;

interface ImporteInputProps extends NativeInputProps {
  value: string;
  onChange: (value: string) => void;
}

function isDecimalSeparatorKey(event: KeyboardEvent<HTMLInputElement>): boolean {
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  return (
    event.key === ',' ||
    event.key === '.' ||
    event.key === 'Decimal' ||
    event.code === 'NumpadDecimal'
  );
}

function applyCaret(
  el: HTMLInputElement | null,
  start: number,
  end: number = start
): void {
  requestAnimationFrame(() => {
    if (!el) return;
    const max = el.value.length;
    el.setSelectionRange(Math.min(start, max), Math.min(end, max));
  });
}

/**
 * Input de importe argentino: miles con punto y decimales con coma
 * (ej. 1.234.567,89). Coma o punto (incluido el del numérico) abren los decimales.
 */
export function ImporteInput({
  value,
  onChange,
  onBlur,
  onKeyDown,
  className = '',
  placeholder = '0,00',
  ...props
}: ImporteInputProps) {
  const ref = useRef<HTMLInputElement>(null);

  const beginDecimals = () => {
    const base = value.trim() ? formatImporteInput(value) : '0';
    const commaAt = base.indexOf(',');
    const withComma = commaAt === -1 ? `${base},` : base;
    const comma = withComma.indexOf(',');
    const decimals = withComma.slice(comma + 1);
    onChange(withComma);

    if (!decimals || /^0+$/.test(decimals)) {
      applyCaret(ref.current, comma + 1, withComma.length);
    } else {
      applyCaret(ref.current, withComma.length);
    }
  };

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const raw = input.value;
    const rawCursor = input.selectionStart ?? raw.length;
    const next = formatImporteInput(raw);
    onChange(next);

    const caret = getImporteCaretIndex(raw, rawCursor, next);
    applyCaret(ref.current, caret);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented) return;

    if (isDecimalSeparatorKey(event)) {
      event.preventDefault();
      beginDecimals();
      return;
    }

    const el = event.currentTarget;
    const start = el.selectionStart ?? 0;
    const end = el.selectionEnd ?? 0;
    if (event.key !== 'Backspace' || start !== end || !value) return;

    const comma = value.indexOf(',');
    if (comma === -1) return;

    if (start > comma) {
      const decimals = value.slice(comma + 1);
      const onlyZeros = /^0*$/.test(decimals);
      if (onlyZeros || (start === value.length && decimals.endsWith('0') && decimals.length === 2)) {
        event.preventDefault();
        const intDigits = value.slice(0, comma).replace(/\D/g, '');
        const nextInt = intDigits.slice(0, -1);
        const next = nextInt ? formatImporteInput(nextInt) : '';
        onChange(next);
        requestAnimationFrame(() => {
          const node = ref.current;
          if (!node || !next) return;
          const pos = next.indexOf(',');
          node.setSelectionRange(pos === -1 ? next.length : pos, pos === -1 ? next.length : pos);
        });
      }
    } else if (start === comma + 1 || start === comma) {
      event.preventDefault();
      const next = formatImporteInput(value.slice(0, comma));
      onChange(next);
      applyCaret(ref.current, next.length);
    }
  };

  const handleBlur: InputHTMLAttributes<HTMLInputElement>['onBlur'] = (event) => {
    if (value) {
      const finalized = finalizeImporteInput(value);
      if (finalized !== value) onChange(finalized);
    }
    onBlur?.(event);
  };

  return (
    <input
      {...props}
      ref={ref}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      spellCheck={false}
      value={value}
      placeholder={placeholder}
      onChange={handleChange}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
      className={`tabular-nums ${className}`}
    />
  );
}
