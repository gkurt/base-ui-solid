// Upstream guards dev-only checks with process.env.NODE_ENV; vite.config.ts defines it.
declare const process: { env: { NODE_ENV?: string; [key: string]: string | undefined } };
