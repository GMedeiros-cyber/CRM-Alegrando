"use client";

import { useState } from "react";
import Image from "next/image";
import { Users } from "lucide-react";
import { cn, isValidPhotoUrl } from "@/lib/utils";

/** Tons do avatar sem foto. Sai do telefone, então cada lead tem sempre o mesmo. */
const TONS = ["#FFD2BC", "#F2D9A8", "#D5DEF5", "#E3D9C6", "#DDE8D2", "#CFE3D7"];

function iniciais(nome: string): string {
    const partes = nome.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter((p) => p.length > 2 || /^[A-Z]{2}$/.test(p));
    const base = partes.length > 1 ? partes[0][0] + partes[1][0] : nome.trim().slice(0, 1);
    return base.toUpperCase();
}

export function AvatarLead({ telefone, nome, fotoUrl, grupo, className }: {
    telefone: string;
    nome: string | null;
    fotoUrl: string | null;
    grupo: boolean;
    className?: string;
}) {
    // A foto do WhatsApp expira: guarda QUAL falhou, para uma nova valer.
    const [falhou, setFalhou] = useState<string | null>(null);
    const foto = isValidPhotoUrl(fotoUrl) && fotoUrl !== falhou ? fotoUrl : null;
    const tom = grupo ? "#CFE3D7" : TONS[Number(telefone.replace(/\D/g, "").slice(-2)) % TONS.length];

    return (
        <span
            aria-hidden
            className={cn("flex h-[42px] w-[42px] shrink-0 items-center justify-center overflow-hidden rounded-full font-titulo text-[14px] font-semibold text-[#171614]", className)}
            style={{ backgroundColor: tom }}
        >
            {foto ? (
                <Image
                    src={foto}
                    alt=""
                    width={42}
                    height={42}
                    className="h-full w-full object-cover"
                    onError={() => setFalhou(foto)}
                    unoptimized={foto.includes("pps.whatsapp.net")}
                />
            ) : grupo ? (
                <Users className="h-[18px] w-[18px]" />
            ) : (
                iniciais(nome || telefone)
            )}
        </span>
    );
}
