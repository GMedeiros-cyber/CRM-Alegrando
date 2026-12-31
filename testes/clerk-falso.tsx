/**
 * Login de mentira do teste automático (navegador). Só entra no lugar do Clerk
 * quando `next dev` roda com CRM_TESTE=1. Ver next.config.ts.
 */
import type { ReactNode } from "react";

const PESSOA = { user: { id: "u1", fullName: "Gabriel Teste", firstName: "Gabriel", emailAddresses: [] }, isLoaded: true, isSignedIn: true };

export const ClerkProvider = ({ children }: { children: ReactNode }) => <>{children}</>;
/** Como o de verdade: o servidor não desenha nada, e o navegador já desenha na primeira passada quando o Clerk chega antes da página. */
export const UserButton = () => typeof window === "undefined" ? null : <button type="button" className="cl-userButton h-10 w-10 rounded-full" style={{ background: "#d9a27f" }} aria-label="Abrir menu do usuário">GT</button>;
export const useUser = () => PESSOA;
export const SignIn = () => <p>Tela de entrada (teste)</p>;
export const SignUp = () => null;
