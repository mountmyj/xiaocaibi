/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: '#faf7f0',
        ink: '#2b2a26',
        pencil: '#e8a33d',
      },
      boxShadow: {
        float: '0 10px 30px -12px rgba(48, 42, 30, 0.22)',
      },
      fontFamily: {
        hand: ['KaiTi', 'STKaiti', 'Segoe Print', 'cursive'],
      },
    },
  },
  plugins: [],
}
