export const toggleTheme = () => {
  const dark = document.documentElement.classList.toggle('dark')
  try { localStorage.setItem('sdl-theme', dark ? 'dark' : 'light') } catch { /* not saved */ }
}
export const toggleFocus = () => { document.documentElement.classList.toggle('focus-mode') }
