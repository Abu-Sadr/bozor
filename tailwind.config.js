/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      opacity: { 15: "0.15" },
      colors: {
        "bg": "rgb(var(--color-bg-rgb) / <alpha-value>)",
        "surface": "rgb(var(--color-surface-rgb) / <alpha-value>)",
        "surfaceAlt": "rgb(var(--color-surface-alt-rgb) / <alpha-value>)",
        "border": "rgb(var(--color-border-rgb) / <alpha-value>)",
        "textPrimary": "rgb(var(--color-text-primary-rgb) / <alpha-value>)",
        "textSecondary": "rgb(var(--color-text-secondary-rgb) / <alpha-value>)",
        "accent": "rgb(var(--color-accent-rgb) / <alpha-value>)",
        "accentHover": "rgb(var(--color-accent-hover-rgb) / <alpha-value>)",
        "accentText": "rgb(var(--color-accent-text-rgb) / <alpha-value>)",
        "accentSoft": "rgb(var(--color-accent-soft-rgb) / <alpha-value>)",
        "accentSoftText": "rgb(var(--color-accent-soft-text-rgb) / <alpha-value>)",
        "success": "rgb(var(--color-success-rgb) / <alpha-value>)",
        "warning": "rgb(var(--color-warning-rgb) / <alpha-value>)",
        "danger": "rgb(var(--color-danger-rgb) / <alpha-value>)",
        "info": "rgb(var(--color-info-rgb) / <alpha-value>)"
      }
    }
  },
  plugins: []
};