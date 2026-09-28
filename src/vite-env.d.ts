/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** URL del backend. Sin definir, el cliente cae al backend local. */
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
