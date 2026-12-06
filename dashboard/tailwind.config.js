/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        hull: {
          950: '#0a0d12',
          900: '#10141b',
          850: '#141a23',
          800: '#1a212c',
          700: '#232c39',
          600: '#333f50',
          500: '#4a5a70',
          400: '#7688a0',
          300: '#a3b2c4',
        },
        signal: {
          mint: '#35d9a8',
          amber: '#f0a33c',
          rose: '#ef5a6f',
          violet: '#8d7bf0',
          azure: '#4fa8e0',
        },
      },
      fontFamily: {
        display: ['"IBM Plex Sans"', 'system-ui', 'sans-serif'],
        mono: ['"IBM Plex Mono"', 'ui-monospace', 'monospace'],
      },
      boxShadow: {
        panel: '0 1px 0 0 rgba(255,255,255,0.04) inset, 0 8px 24px -12px rgba(0,0,0,0.6)',
      },
    },
  },
  plugins: [],
};
