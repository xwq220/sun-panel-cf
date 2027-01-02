/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        surface: 'var(--sp-surface)',
        'surface-card': 'var(--sp-surface-card)',
        'surface-hover': 'var(--sp-surface-hover)',
        'surface-elevated': 'var(--sp-surface-elevated)',
        'text-main': 'var(--sp-text-main)',
        'text-muted': 'var(--sp-text-muted)',
        accent: 'var(--sp-accent)',
        'accent-soft': 'var(--sp-accent-soft)',
        'accent-fg': 'var(--sp-accent-fg)',
        'border-main': 'var(--sp-border)',
        'border-strong': 'var(--sp-border-strong)',
      },
      borderRadius: {
        card: 'var(--sp-radius-card)',
      },
      boxShadow: {
        card: 'var(--sp-shadow-card)',
      },
    },
  },
  plugins: [],
}
