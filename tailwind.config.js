/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./public/**/*.{html,js}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        display: ['"Plus Jakarta Sans"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif']
      },
      colors: {
        brand: {
          DEFAULT: '#CA5C7E',
          light: '#DF7A99',
          dark: '#A64160',
          subtle: 'rgba(202, 92, 126, 0.12)',
          border: 'rgba(202, 92, 126, 0.35)'
        },
        surface: {
          light: '#FFFFFF',
          dark: '#141C28'
        },
        canvas: {
          light: '#F8FAFC',
          dark: '#0B0F17'
        }
      }
    }
  },
  plugins: []
};
