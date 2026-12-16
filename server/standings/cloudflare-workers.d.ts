/** The bindings of the Workers test runtime. Typed loosely here because the Workers type package clashes with the DOM types. */
declare module 'cloudflare:workers' {
  export const env: object;
}
