import { Suspense } from "react";
import { Modelos } from "@/components/modelos/tela";

/** O que sai do CRM com texto pronto: mensagens automáticas, respostas, e-mails e o contrato. */
export default function ModelosPage() {
    return <Suspense><Modelos /></Suspense>;
}
