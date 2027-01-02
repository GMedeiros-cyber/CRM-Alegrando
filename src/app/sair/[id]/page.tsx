import type { Metadata } from "next";
import Image from "next/image";
import { Sair } from "./sair";

export const metadata: Metadata = { title: "Sair da lista | Alegrando Eventos", robots: { index: false, follow: false } };

/** Abrir a página não tira ninguém da lista: antivírus de e-mail abrem todos os links sozinhos. Só o botão tira. */
export default async function SairPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = await params;
    return (
        <main className="grid min-h-dvh place-items-center bg-[#F6F1E7] px-5 py-10 text-[#171614]">
            <div className="w-full max-w-[420px] rounded-[28px] bg-white p-7 text-center">
                <Image src="/emails/logo.png" alt="Alegrando Eventos" width={396} height={155} className="mx-auto mb-6 h-auto w-[150px]" priority />
                <Sair id={id} />
            </div>
        </main>
    );
}
