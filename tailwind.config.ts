/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'rgb(var(--bg-rgb) / <alpha-value>)',
        surface: 'rgb(var(--surface-rgb) / <alpha-value>)',
        'surface-raised': 'rgb(var(--surface-raised-rgb) / <alpha-value>)',
        text: 'rgb(var(--text-rgb) / <alpha-value>)',
        'text-muted': 'rgb(var(--text-muted-rgb) / <alpha-value>)',
        border: 'rgb(var(--border-rgb) / <alpha-value>)',
        accent: 'rgb(var(--accent-rgb) / <alpha-value>)',
        'accent-contrast': 'rgb(var(--accent-contrast-rgb) / <alpha-value>)',
        secondary: 'rgb(var(--secondary-rgb) / <alpha-value>)',
        third: 'rgb(var(--third-rgb) / <alpha-value>)',
        success: 'rgb(var(--success-rgb) / <alpha-value>)',
        warning: 'rgb(var(--warning-rgb) / <alpha-value>)',
        danger: 'rgb(var(--danger-rgb) / <alpha-value>)',
        focus: 'rgb(var(--focus-rgb) / <alpha-value>)',
      },
      borderRadius: {
        input: '8px',
        card: '12px',
        dialog: '14px',
      },
      fontFamily: {
        sans: ["'Inter'", "'Segoe UI'", "'Roboto'", "'Noto Sans'", "'Arial'", 'sans-serif'],
        mono: ["'JetBrains Mono'", "'Cascadia Mono'", "'Consolas'", "'Courier New'", 'monospace'],
      },
    },
  },
  plugins: [],
};
