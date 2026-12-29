"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useUser } from "@clerk/nextjs";
import { supabase } from "@/lib/supabase/client";

export type Theme = "light" | "dark";

export function useTheme() {
    const { user, isLoaded } = useUser();
    const [theme, setTheme] = useState<Theme>("light");
    const [isMounted, setIsMounted] = useState(false);

    // Clique logo ao abrir: a leitura do banco chegava depois e desfazia a troca.
    const escolheu = useRef(false);

    const applyTheme = useCallback((t: Theme) => {
        if (t === "dark") {
            document.documentElement.setAttribute("data-theme", "dark");
        } else {
            document.documentElement.removeAttribute("data-theme");
        }
    }, []);

    useEffect(() => {
        setIsMounted(true);
        if (!isLoaded) return;

        async function loadTheme() {
            if (user?.id) {
                // maybeSingle (não single): linha pode não existir ainda quando
                // o usuário acabou de logar — `.single()` retornaria HTTP 406.
                const { data } = await supabase
                    .from("users")
                    .select("theme")
                    .eq("clerk_id", user.id)
                    .maybeSingle();
                if (escolheu.current) return;

                if (data?.theme) {
                    const t = data.theme as Theme;
                    setTheme(t);
                    applyTheme(t);
                    localStorage.setItem("crm-theme", t);
                    return;
                }
            }

            const saved = localStorage.getItem("crm-theme") as Theme | null;
            const t = saved || "light";
            setTheme(t);
            applyTheme(t);
        }

        loadTheme();
    }, [isLoaded, user, applyTheme]);

    const toggleTheme = useCallback(async () => {
        escolheu.current = true;
        // Pelo que está na tela: antes de o banco responder, `theme` ainda é "light".
        const next: Theme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";

        setTheme(next);
        applyTheme(next);
        localStorage.setItem("crm-theme", next);

        if (user?.id) {
            await supabase
                .from("users")
                .update({ theme: next, updated_at: new Date().toISOString() })
                .eq("clerk_id", user.id);
        }
    }, [user, applyTheme]);

    return { theme, toggleTheme, isMounted };
}
