/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./features/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "BlinkMacSystemFont", "sans-serif"],
      },
      colors: {
        brand: {
          50: "#eff6ff",
          100: "#dbeafe",
          200: "#bfdbfe",
          300: "#93c5fd",
          400: "#60a5fa",
          500: "#3b82f6",
          600: "#2563eb",
          700: "#1d4ed8",
          800: "#1e40af",
          900: "#1e3a8a",
        },
      },
      fontSize: {
        // Consistent, readable font sizes with proper line heights
        'xs': ['0.75rem', { lineHeight: '1rem' }],      // 12px - minimum readable
        'sm': ['0.875rem', { lineHeight: '1.25rem' }],  // 14px - body small
        'base': ['1rem', { lineHeight: '1.5rem' }],     // 16px - body default
        'lg': ['1.125rem', { lineHeight: '1.75rem' }],  // 18px - emphasis
        'xl': ['1.25rem', { lineHeight: '1.75rem' }],   // 20px - headings
        '2xl': ['1.5rem', { lineHeight: '2rem' }],      // 24px - page titles
      },
      spacing: {
        // Consistent spacing scale
        'safe': 'env(safe-area-inset-bottom, 0px)',
        'safe-top': 'env(safe-area-inset-top, 0px)',
        'safe-left': 'env(safe-area-inset-left, 0px)',
        'safe-right': 'env(safe-area-inset-right, 0px)',
      },
      minHeight: {
        // Platform-specific minimum touch targets
        'touch': '44px',          // iOS Human Interface Guidelines minimum
        'touch-android': '48px',  // Material Design minimum
        'nav': '66px',            // Bottom navigation height
      },
      minWidth: {
        'touch': '44px',
        'touch-android': '48px',
      },
      borderRadius: {
        // Consistent corner radius
        'card': '1rem',      // 16px - standard card
        'button': '0.75rem', // 12px - buttons
        'input': '0.75rem',  // 12px - inputs
        'modal': '1.5rem',   // 24px - modals/sheets
      },
      boxShadow: {
        'card': '0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)',
        'modal': '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)',
      },
      animation: {
        'pulse-subtle': 'pulse 3s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
    },
  },
  plugins: [],
};
