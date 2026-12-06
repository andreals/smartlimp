const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950];

function themeScale(name) {
  return Object.fromEntries(
    SHADES.map((shade) => [shade, `rgb(var(--${name}-${shade}) / <alpha-value>)`]),
  );
}

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        // Paletas baseadas em variáveis CSS (ver src/index.css) para suportar tema claro/escuro.
        slate: themeScale('slate'),
        brand: themeScale('amber'),
        amber: themeScale('amber'),
        emerald: themeScale('emerald'),
        rose: themeScale('rose'),
        /** Fundo de superfícies (cards, inputs, modais): branco no claro, escuro no tema escuro. */
        surface: 'rgb(var(--surface) / <alpha-value>)',
        /** Tom escuro fixo (não inverte no tema escuro) para overlays e sombras. */
        ink: 'rgb(15 23 42 / <alpha-value>)',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 2px 8px -2px rgba(15, 23, 42, 0.06), 0 4px 20px -4px rgba(15, 23, 42, 0.08)',
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 8px 28px -6px rgba(15, 23, 42, 0.1)',
        nav: 'inset 0 1px 0 rgba(255, 255, 255, 0.06)',
      },
      borderRadius: {
        '2xl': '1rem',
        '3xl': '1.25rem',
      },
    },
  },
  plugins: [],
};
