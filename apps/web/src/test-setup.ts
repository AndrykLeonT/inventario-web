// The tests run as with "show animations" turned off (HT-30): exits do not wait and nothing moves. jsdom has no
// matchMedia of its own.
Object.defineProperty(window, 'matchMedia', {
  configurable: true,
  value: (query: string) => ({
    matches: query.includes('prefers-reduced-motion'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
});
