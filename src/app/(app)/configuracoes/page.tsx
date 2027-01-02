import { Suspense } from "react";
import { Configuracoes } from "@/components/configuracoes/tela";

/** O catálogo de passeios, que é o que a IA sabe, e a saúde de cada conexão do CRM. */
export default function ConfiguracoesPage() {
    return <Suspense><Configuracoes /></Suspense>;
}
