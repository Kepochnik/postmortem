declare module '*.css';
declare module '*?raw' {
  const src: string;
  export default src;
}
// the one form of Vite's import.meta.glob used here (art.ts)
interface ImportMeta {
  glob(pattern: string, options: { eager: true; query: '?url'; import: 'default' }): Record<string, string>;
}
