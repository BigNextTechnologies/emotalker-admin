import type { Config } from 'tailwindcss';
import animate from 'tailwindcss-animate';

// EmoTalker palette. Components use these token names only, never raw hex.
// Each colour has one job: see README "Look and feel".
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    container: { center: true, padding: '24px', screens: { '2xl': '1400px' } },
    extend: {
      colors: {
        night: '#1F0E2B',
        deep: '#2A1238',
        surface: '#2D1840',
        line: '#47295E',
        cream: '#FFF3E8',
        soft: '#C9B5D3',
        mute: '#9F88A9',
        rose: '#FF4D6D',
        magenta: '#E23C8E',
        berry: '#C2307F',
        marigold: '#FFB020',
        lagoon: '#22B8A7',
        lilac: '#9B7BFF',
        // shadcn semantic aliases, driven by CSS variables in index.css
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
        primary: { DEFAULT: 'hsl(var(--primary))', foreground: 'hsl(var(--primary-foreground))' },
        muted: { DEFAULT: 'hsl(var(--muted))', foreground: 'hsl(var(--muted-foreground))' },
        popover: { DEFAULT: 'hsl(var(--popover))', foreground: 'hsl(var(--popover-foreground))' },
        card: { DEFAULT: 'hsl(var(--card))', foreground: 'hsl(var(--card-foreground))' },
        destructive: { DEFAULT: 'hsl(var(--destructive))', foreground: 'hsl(var(--destructive-foreground))' },
      },
      borderRadius: { card: '18px', control: '14px', pill: '99px' },
      fontFamily: {
        display: ['"Baloo 2"', 'system-ui', 'sans-serif'],
        sans: ['Manrope', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
      },
      backgroundImage: {
        brand: 'linear-gradient(120deg,#FFB020,#FF4D6D 50%,#C2307F)',
        primary: 'linear-gradient(90deg,#FF4D6D,#E23C8E)',
      },
      boxShadow: {
        glow: '0 8px 24px -8px rgba(255,77,109,.55)',
        card: '0 1px 0 rgba(255,243,232,.04) inset, 0 12px 32px -18px rgba(0,0,0,.6)',
      },
      maxWidth: { content: '1400px' },
    },
  },
  plugins: [animate],
} satisfies Config;
