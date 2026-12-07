/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          teal: '#00D2FF',
          blue: '#0052D4',
          green: '#00E676',
          navy: '#0B132B',
        },
        surface: {
          bg: '#F8FAFC',
          white: '#FFFFFF',
          muted: '#F1F5F9',
          hover: '#F8FAFC',
        },
        text: {
          primary: '#0F172A',
          secondary: '#475569',
          muted: '#64748B',
        },
        border: {
          default: '#E2E8F0',
          subtle: '#F1F5F9',
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(90deg, #00D2FF 0%, #0052D4 100%)',
      },
    },
  },
  plugins: [],
}
