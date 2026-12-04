/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js}'],
  theme: {
    extend: {
      colors: {
        forest: { DEFAULT: '#003B20', 600: '#0B4D2D', 400: '#2F6B4C', 200: '#9DB8A8' },
        mint: '#F4F8F5',
        lime: { DEFAULT: '#B7F000', 600: '#9ACC00', 100: '#F1FFC7' },
        flame: { DEFAULT: '#FF6900', 600: '#E55E00', 100: '#FFE9D9' }
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        display: ['Sora', 'Inter', 'system-ui', 'sans-serif']
      },
      boxShadow: {
        soft: '0 10px 40px -12px rgba(0, 59, 32, 0.18)',
        glow: '0 0 0 4px rgba(183, 240, 0, 0.35)'
      },
      keyframes: {
        float: { '0%,100%': { transform: 'translateY(0) rotate(0)' }, '50%': { transform: 'translateY(-16px) rotate(4deg)' } },
        marquee: { from: { transform: 'translateX(0)' }, to: { transform: 'translateX(-50%)' } },
        pop: { '0%': { transform: 'scale(.6)', opacity: 0 }, '70%': { transform: 'scale(1.08)', opacity: 1 }, '100%': { transform: 'scale(1)' } },
        shimmer: { from: { backgroundPosition: '-200% 0' }, to: { backgroundPosition: '200% 0' } },
        'spin-slow': { to: { transform: 'rotate(360deg)' } },
        wiggle: { '0%,100%': { transform: 'rotate(-6deg)' }, '50%': { transform: 'rotate(6deg)' } }
      },
      animation: {
        float: 'float 7s ease-in-out infinite',
        'float-late': 'float 9s ease-in-out 1.5s infinite',
        marquee: 'marquee 30s linear infinite',
        pop: 'pop .6s cubic-bezier(.2,.9,.3,1.3) both',
        shimmer: 'shimmer 2.5s linear infinite',
        'spin-slow': 'spin-slow 18s linear infinite',
        wiggle: 'wiggle 1.2s ease-in-out infinite'
      }
    }
  },
  plugins: []
}
