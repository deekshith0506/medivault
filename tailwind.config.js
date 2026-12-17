/** @type {import('tailwindcss').Config} */
const scale = (name) => Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((k) => [k, `rgb(var(--${name}-${k}) / <alpha-value>)`]))

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'], display: ['"Plus Jakarta Sans"', 'Inter', 'sans-serif'] },
      // brand + accent come from the active palette (src/lib/palettes.js)
      colors: { brand: scale('brand'), accent: scale('accent'), ink: { 900: '#0b1224', 950: '#060a17' } },
      boxShadow: { glow: '0 0 0 1px rgb(var(--brand-500) / .25), 0 8px 30px -8px rgb(var(--brand-500) / .5)' },
      keyframes: {
        'fade-up': { '0%': { opacity: 0, transform: 'translateY(8px)' }, '100%': { opacity: 1, transform: 'none' } },
        pulseRing: { '0%': { transform: 'scale(.8)', opacity: .8 }, '100%': { transform: 'scale(2.2)', opacity: 0 } },
        scan: { '0%,100%': { top: '6%' }, '50%': { top: '90%' } },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
        'gradient-x': { '0%,100%': { backgroundPosition: '0% 50%' }, '50%': { backgroundPosition: '100% 50%' } },
      },
      animation: { 'fade-up': 'fade-up .45s ease both', ring: 'pulseRing 1.6s ease-out infinite', scan: 'scan 2.4s ease-in-out infinite', shimmer: 'shimmer 1.6s infinite', 'gradient-x': 'gradient-x 6s ease infinite' },
    },
  },
  plugins: [],
}
