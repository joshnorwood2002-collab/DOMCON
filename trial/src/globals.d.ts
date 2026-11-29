// Compile-time constants injected by scripts/build.ts.
declare const __VERSION__: string;
declare const __DEV__: boolean;
declare const __TITLE__: string;
declare const __TAGLINE__: string;

// Stylesheets are bundled by esbuild; TypeScript only needs to know the import is allowed.
declare module '*.css';

// The compiled script. scripts/build.ts reads story/*.docket, checks it and
// hands the result to the bundle under this name.
declare module 'story:compiled' {
  import type { Story } from './contracts.ts';
  const story: Story;
  export default story;
}
