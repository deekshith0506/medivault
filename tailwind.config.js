/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'], display: ['"Plus Jakarta Sans"', 'Inter', 'sans-serif'] },
      colors: {
        brand: { 50:'#ecfdf7',100:'#d1faec',200:'#a7f3da',300:'#6ee7c3',400:'#34d3a6',500:'#10b98c',600:'#059673',700:'#047860',800:'#065f4d',900:'#064e41',950:'#022c25' },
      },
      boxShadow: { glow: '0 0 0 1px rgb(16 185 140 / .25), 0 8px 30px -8px rgb(16 185 140 / .45)' },
      keyframes: {
        'fade-up': { '0%': { opacity: 0, transform: 'translateY(8px)' }, '100%': { opacity: 1, transform: 'none' } },
        pulseRing: { '0%': { transform: 'scale(.8)', opacity: .8 }, '100%': { transform: 'scale(2.2)', opacity: 0 } },
        scan: { '0%,100%': { top: '6%' }, '50%': { top: '90%' } },
      },
      animation: { 'fade-up': 'fade-up .45s ease both', ring: 'pulseRing 1.6s ease-out infinite', scan: 'scan 2.4s ease-in-out infinite' },
    },
  },
  plugins: [],
}
