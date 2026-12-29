# Botões de vidro

Dois botões da [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass) (MIT, ver `LICENSE`), copiados no commit `64e8148` de 27/12/2026.

| Botão | Onde |
| --- | --- |
| `GlassActionButton` | "Gerar contrato", na ficha |
| `GlassSlideToConfirm` | confirmação do e-mail em massa |

- Não importe direto: use `src/components/ui/botao-vidro.tsx`, que só baixa o vidro quando a tela precisa e mostra um botão comum enquanto isso.
- Os arquivos são cópia fiel, menos `glass-sweep.ts`, que é nosso (o original faz a página inteira virar, e não usamos).
- `@ui-sdk/core` e `@ui-sdk/react` estão em beta: versão exata no `package.json`, sem `^`. Para atualizar, troque arquivos e pacotes juntos e rode `npm run testar`.
- Não espalhe: em fundo liso o vidro quase não aparece, e custa em computador fraco.
