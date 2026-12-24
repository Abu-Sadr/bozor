import React, { useState } from 'react';

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'min' | 'max'> & {
  value: number;
  onValueChange: (value: number) => void;
  min?: number;
  max?: number;
};

// Пока пользователь печатает, храним строку: поле можно стереть полностью и нет «09666».
export const NumberInput: React.FC<Props> = ({ value, onValueChange, min = 0, max, onBlur, onFocus, ...rest }) => {
  const [text, setText] = useState<string | null>(null);
  const clamp = (n: number) => Math.min(max ?? Number.MAX_SAFE_INTEGER, Math.max(min, n));

  return (
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      value={text ?? String(value)}
      onFocus={(e) => {
        e.target.select();
        onFocus?.(e);
      }}
      onChange={(e) => {
        const next = e.target.value.replace(',', '.').replace(/^0+(?=\d)/, '');
        if (!/^\d*\.?\d*$/.test(next)) return;
        setText(next);
        onValueChange(clamp(Number(next) || 0));
      }}
      onBlur={(e) => {
        setText(null);
        onBlur?.(e);
      }}
    />
  );
};
