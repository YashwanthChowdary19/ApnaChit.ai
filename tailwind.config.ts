import type { Config } from 'tailwindcss';

/**
 * ApnaChit Tailwind theme token definitions.
 * Mirrored in src/index.css @theme for Tailwind CSS v4 runtime utilities.
 */
const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          50: '#EEF4FF',
          100: '#DBE7FE',
          200: '#BFD5FE',
          300: '#93B8FD',
          400: '#6092FA',
          500: '#3B6DF6',
          600: '#1D4ED8',
          700: '#0B3B8C',
          800: '#092F72',
          900: '#072459',
          950: '#04163A',
        },
        accent: {
          50: '#ECFDF5',
          100: '#D1FAE5',
          200: '#A7F3D0',
          300: '#6EE7B7',
          400: '#34D399',
          500: '#10B981',
          600: '#059669',
          700: '#047857',
          800: '#065F46',
          900: '#064E3B',
        },
        surface: {
          canvas: '#FFFFFF',
          subtle: '#F8FAFC',
          muted: '#F1F5F9',
          border: '#E2E8F0',
        },
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      spacing: {
        'nav-height': '4.25rem',
        'section-sm': '3.5rem',
        'section-md': '5rem',
        'section-lg': '6.5rem',
        'card-pad': '1.5rem',
        'card-pad-lg': '2rem',
      },
      borderRadius: {
        xl: '0.75rem',
      },
      boxShadow: {
        card: '0 1px 2px 0 rgba(15, 23, 42, 0.04), 0 1px 3px 0 rgba(15, 23, 42, 0.06)',
        'card-hover': '0 4px 12px -2px rgba(11, 59, 140, 0.08), 0 2px 4px -1px rgba(15, 23, 42, 0.04)',
      },
    },
  },
  plugins: [],
};

export default config;
