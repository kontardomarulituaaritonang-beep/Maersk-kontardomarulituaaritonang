import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: '#0B1F3A', 800: '#0F2A52', 700: '#14335F' },
        primary: { DEFAULT: '#42B0D5', 100: '#D6EEF7', 700: '#2E93B6', 600: '#3AA9CC' },
        surface: '#F5F7FA',
      },
    },
  },
  plugins: [],
};
export default config;