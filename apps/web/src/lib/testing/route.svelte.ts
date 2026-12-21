// A fake of `page` from `$app/state` for the tests of screens that depend on the address. It is reactive, so a test
// can change the address as the browser would ("atrás", a link) and the screen answers as it does in real life.
export const route = $state({
  url: new URL('http://localhost/'),
  params: {} as Record<string, string>,
});
