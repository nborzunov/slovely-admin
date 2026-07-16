declare module "@fastify/secure-session" {
  interface SessionData {
    adminUser?: string;
    csrfToken?: string;
  }
}

export {};
