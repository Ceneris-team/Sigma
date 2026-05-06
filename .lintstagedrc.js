module.exports = {
  'frontend/**/*.{js,jsx,ts,tsx}': [
    'npm --prefix frontend run lint:fix',
    'npm --prefix frontend exec prettier --write',
  ],
};