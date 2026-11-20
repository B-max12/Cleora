/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ['class', '[data-theme="dark"]'],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: 'var(--bg)',
        surface: 'var(--surface)',
        'surface-raised': 'var(--surface-raised)',
        text: 'var(--text)',
        'text-muted': 'var(--text-muted)',
        border: 'var(--border)',
        accent: 'var(--accent)',
        'accent-contrast': 'var(--accent-contrast)',
        success: 'var(--success)',
        warning: 'var(--warning)',
        danger: 'var(--danger)',
        focus: 'var(--focus)',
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

