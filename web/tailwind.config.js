/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: {
          50: "#f5f7fa",
          100: "#e9eef4",
          200: "#cfd9e6",
          300: "#a9b9cd",
          400: "#5a7089",
          500: "#526b88",
          600: "#475d79",
          700: "#3a4c63",
          800: "#2f3d50",
          900: "#1f2b3a",
          950: "#141c27"
        },
        paper: {
          50: "#fcfbf8",
          100: "#f7f4ed",
          200: "#eee8dc",
          300: "#e2d8c6"
        },
        moss: {
          500: "#4f7a63",
          600: "#3f6551"
        },
        ochre: {
          500: "#b07b2c",
          600: "#966722"
        }
      },
      fontFamily: {
        display: ["Georgia", "Cambria", "Times New Roman", "serif"],
        sans: [
          "Inter",
          "Segoe UI",
          "system-ui",
          "-apple-system",
          "sans-serif"
        ]
      },
      boxShadow: {
        card: "0 1px 2px rgba(20, 28, 39, 0.04), 0 8px 24px rgba(20, 28, 39, 0.05)"
      }
    }
  },
  plugins: []
};
