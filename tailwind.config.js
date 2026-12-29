/** @type {import('tailwindcss').Config} */
const v = (n) => `rgb(var(--cockpit-${n}) / <alpha-value>)`;

export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        cockpit: {
          bg: v('bg'),
          panel: v('panel'),
          card: v('card'),
          border: v('border'),
          amber: v('amber'),
          cyan: v('cyan'),
          danger: v('danger'),
          ok: v('ok'),
          accent: v('accent')
        }
      },
      fontFamily: {
        bt: ['"BattleTechOldStyle"', 'ui-monospace', 'monospace'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace']
      }
    }
  },
  plugins: []
};
