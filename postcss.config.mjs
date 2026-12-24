import textSize from "./scripts/css/text-size.mjs";

const config = {
  // Tests never look at sizes, and their CSS loader only takes plugins by name.
  plugins: process.env.VITEST
    ? { "@tailwindcss/postcss": {} }
    : ["@tailwindcss/postcss", textSize()],
};

export default config;
