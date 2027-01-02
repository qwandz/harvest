// Screens and the reader load on demand. Vite also announces each of those files with <link rel="modulepreload">.
// In WebKit (every iPhone browser) a file that fails once while announced stays failed for the page, and after a
// reload too, with no new request. Without the announcement a retry asks the server again. Styles still load first.
export default {build:{modulePreload:{resolveDependencies:(file,deps)=>deps.filter(d=>d.endsWith('.css'))}}};
