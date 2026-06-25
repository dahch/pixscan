/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Sleek modern dark mode color palette (Fintech/Logistics style)
        brand: {
          bg: "#0B0F19",
          card: "#151D30",
          border: "#202E4B",
          accent: "#3B82F6",
          accentHover: "#2563EB",
          text: "#F3F4F6",
          textMuted: "#9CA3AF"
        }
      }
    },
  },
  plugins: [],
}

