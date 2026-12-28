/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        cockpit: {
          bg: '#0b1120',
          panel: '#111a2e',
          card: '#18243f',
          border: '#27385c',
          amber: '#f59e0b',
          cyan: '#38bdf8',
          danger: '#ef4444',
          ok: '#22c55e'
        }
      }
    }
  },
  plugins: []
};
