/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: {
          50: '#eef1f8',
          100: '#d9e0f0',
          200: '#b5c2e0',
          300: '#889ec9',
          400: '#5874ad',
          500: '#263c7a',
          600: '#142147',
          700: '#0A1128',
          800: '#070d1f',
          900: '#040814',
        },
        brand: {
          50: '#fdf2f7',
          100: '#fce7f1',
          200: '#fad0e4',
          300: '#f7a9ce',
          400: '#ff2d92',
          500: '#d40078',
          600: '#b80068',
          700: '#990056',
          800: '#7a0045',
          900: '#5c0034',
        },
        steel: {
          bg: '#F4F6F9',
          border: '#C0C0C0',
        },
      },
      fontFamily: {
        sans: ['Montserrat', 'Open Sans', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
    },
  },
  plugins: [],
};
