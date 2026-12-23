// Loaded blocking in <head> (an external file, so the CSP needs no 'unsafe-inline'):
// it sets the theme before the first paint, so a dark page never flashes light.
try {
  var t = localStorage.getItem('theme')
  var dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
} catch {
  // Storage blocked: stay light.
}
