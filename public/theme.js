// Before the app draws: the theme this visitor picked with the switch in the top bar (look-and-feel.md, Day),
// so a day page never flashes night. Night is the default; the choice is kept in this browser only.
try {
  if (localStorage.getItem("overnight:theme") === "light") {
    document.documentElement.dataset.theme = "light";
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", "#F3F2F9");
  }
} catch {
  // Storage refused (a private window): night.
}
