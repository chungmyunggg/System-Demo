// Runs before every test file (see vitest.config.js). jsdom has no matchMedia, which
// useMediaQuery asks for the moment a page that uses it renders, so every page test would
// otherwise need its own copy of this.
window.matchMedia = (query) => ({
  matches: false,
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {}
});
