/** Versão do package.json, injetada pelo Vite no build (`define` em vite.config.ts). */
declare const __APP_VERSION__: string;

interface ImportMetaEnv {
  /** URL do projeto Supabase. Sem ela, contas e "Meus sorteios" ficam desligados. */
  readonly VITE_SUPABASE_URL?: string;
  /** Chave publicável (sb_publishable_...). Nunca a service_role. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}
