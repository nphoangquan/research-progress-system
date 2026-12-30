// The values live in src/index.css, once for light and once for dark
const scale = (name) =>
  Object.fromEntries(
    [50, 100, 200, 300, 400, 500, 600, 700, 800, 900].map((step) => [
      step,
      `var(--${name}-${step})`,
    ]),
  );

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      // One neutral family, amber for waiting, red for late. The Tailwind hue names stay usable
      colors: {
        white: 'var(--white)',
        gray: scale('gray'),
        primary: scale('pri'),
        blue: scale('pri'),
        indigo: scale('pri'),
        purple: scale('pri'),
        success: scale('ok'),
        green: scale('ok'),
        warning: scale('warn'),
        yellow: scale('warn'),
        orange: scale('warn'),
        error: scale('err'),
        red: scale('err'),
      },
      fontFamily: {
        sans: ['"Be Vietnam Pro"', '"Segoe UI"', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      fontSize: {
        xs: ['0.75rem', { lineHeight: '1rem' }],
        sm: ['0.875rem', { lineHeight: '1.25rem' }],
        base: ['1rem', { lineHeight: '1.5rem' }],
        lg: ['1.125rem', { lineHeight: '1.75rem' }],
        xl: ['1.25rem', { lineHeight: '1.75rem' }],
        '2xl': ['1.5rem', { lineHeight: '2rem' }],
        '3xl': ['1.875rem', { lineHeight: '2.25rem' }],
        '4xl': ['2.25rem', { lineHeight: '2.5rem' }],
      },
      spacing: {
        18: '4.5rem',
        88: '22rem',
        128: '32rem',
      },
      borderRadius: {
        xl: '0.5rem',
        '2xl': '0.5rem',
        '3xl': '0.5rem',
      },
      // Nothing see-through: borders separate layers, and loading blocks stay solid
      boxShadow: Object.fromEntries(
        ['sm', 'DEFAULT', 'md', 'lg', 'xl', '2xl', 'inner', 'soft', 'medium', 'large'].map(
          (size) => [size, 'none'],
        ),
      ),
      animation: { pulse: 'none' },
    },
  },
  plugins: [],
};
