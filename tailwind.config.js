/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './*.tsx', './components/**/*.{ts,tsx}', './hooks/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // I colori "brand" sono variabili CSS (index.css): blu nel tema chiaro, corallo in quello scuro
        brand: {
          50: 'rgb(var(--brand-50) / <alpha-value>)',
          100: 'rgb(var(--brand-100) / <alpha-value>)',
          200: 'rgb(var(--brand-200) / <alpha-value>)',
          300: 'rgb(var(--brand-300) / <alpha-value>)',
          400: 'rgb(var(--brand-400) / <alpha-value>)',
          500: 'rgb(var(--brand-500) / <alpha-value>)',
          600: 'rgb(var(--brand-600) / <alpha-value>)',
          700: 'rgb(var(--brand-700) / <alpha-value>)',
          800: 'rgb(var(--brand-800) / <alpha-value>)',
          900: 'rgb(var(--brand-900) / <alpha-value>)',
          950: 'rgb(var(--brand-950) / <alpha-value>)',
        },
        // Tema scuro "blu marino": al posto del grigio slate
        night: {
          50: '#f4fafc',
          100: '#e8f4f9',
          200: '#d3e9f2',
          300: '#bfddeb',
          400: '#a6bfdb',
          500: '#8ca3c6',
          600: '#46608f',
          700: '#2b3f68',
          800: '#22345a',
          900: '#18294d',
          950: '#0f1f3d',
        },
        // Tema chiaro: al posto del grigio, azzurro tenue e blu marino
        slate: {
          50: '#eff6f9',
          100: '#e3f0f6',
          200: '#c9dfea',
          300: '#a3c4d6',
          400: '#5f7397',
          500: '#4c608a',
          600: '#384b72',
          700: '#24365c',
          800: '#172a4e',
          900: '#0f1f3d',
          950: '#0a1630',
        },
        neon: { cyan: '#22e4f0', green: '#34f0b0', violet: '#a58bff', amber: '#ffb86b', rose: '#ff6b8a' },
      },
      boxShadow: {
        soft: '0 1px 2px 0 rgba(15, 23, 42, 0.04), 0 4px 16px -4px rgba(15, 23, 42, 0.08)',
        softer: '0 1px 2px 0 rgba(15, 23, 42, 0.03)',
        card: '0 1px 3px 0 rgba(15, 23, 42, 0.06), 0 1px 2px -1px rgba(15, 23, 42, 0.06)',
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
