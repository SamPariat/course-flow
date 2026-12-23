/** @type {import('prettier').Config} */
const config = {
  printWidth: 120,
  singleQuote: true,
  plugins: ['prettier-plugin-packagejson', 'prettier-plugin-tailwindcss'],
  tailwindStylesheet: './apps/web/src/app/index.css',
};

export default config;
