import defaultTheme from 'tailwindcss/defaultTheme'

// Compact enterprise density (docs/DESIGN_SYSTEM.md, Section 3.6).
// The spacing scale is 0.8x the Tailwind default (4px -> 3.2px per unit) and
// the font-size scale is explicitly compacted, so existing utilities such as
// `p-4`, `gap-3`, `text-sm` and `text-2xl` all render at the compact size
// without page-level overrides or a CSS zoom/scale hack.
const compactSpacing = Object.fromEntries(
  Object.entries(defaultTheme.spacing).map(([key, value]) => {
    if (key === 'px') {
      return [key, '1px']
    }
    const match = /^(-?[\d.]+)rem$/.exec(value)
    if (!match) {
      return [key, value]
    }
    const scaled = Number(match[1]) * 0.8
    return [key, `${Number(scaled.toFixed(4))}rem`]
  }),
)

/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    spacing: compactSpacing,
    fontSize: {
      xs: ['0.6875rem', { lineHeight: '1rem' }], // 11px
      sm: ['0.75rem', { lineHeight: '1.0625rem' }], // 12px / 17px
      base: ['0.8125rem', { lineHeight: '1.1875rem' }], // 13px / 19px
      lg: ['0.875rem', { lineHeight: '1.25rem' }], // 14px
      xl: ['0.9375rem', { lineHeight: '1.3125rem' }], // 15px
      '2xl': ['1.1875rem', { lineHeight: '1.5rem' }], // 19px
      '3xl': ['1.375rem', { lineHeight: '1.75rem' }], // 22px
      '4xl': ['1.75rem', { lineHeight: '2.125rem' }], // 28px
      '5xl': ['2.25rem', { lineHeight: '2.5rem' }],
      '6xl': ['2.75rem', { lineHeight: '1' }],
      '7xl': ['3.25rem', { lineHeight: '1' }],
      '8xl': ['4rem', { lineHeight: '1' }],
      '9xl': ['5rem', { lineHeight: '1' }],
    },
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
