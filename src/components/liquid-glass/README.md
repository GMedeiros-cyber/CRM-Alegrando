# Botões de vidro

Dois botões da [Liquid Glass UI](https://github.com/bilalgursen/liquid-glass) (MIT, ver `LICENSE`), copiados no commit `64e8148` de 27/12/2026.

| Botão | Onde |
| --- | --- |
| `GlassActionButton` | "Gerar contrato", na ficha |
| `GlassSlideToConfirm` | confirmação do e-mail em massa |

- Não importe direto: use `src/components/ui/botao-vidro.tsx`, que só baixa o vidro quando a tela precisa e mostra um botão comum enquanto isso.
- **O WebGL está desligado** em `engine.ts` (`getGlassEngine` devolve `null`) e deve continuar assim. No Windows, o Chrome parou de desenhar por mais de 10 segundos, a tela inteira e não só o botão, logo depois de uma página com o vidro (29/12/2026, nas gravações do `npm run testar`). No Linux não acontece. A suspeita é a conversão do shader para Direct3D. A própria biblioteca cai para CSS, com a mesma animação de arrastar. `testes/base.ts` acusa se o WebGL voltar.
- **O arraste só confirma a partir de 90% do caminho.** O original também confirmava um puxão rápido solto depois da metade, e isso disparava o e-mail em massa sem querer. Tiramos o atalho de `glass-slide-to-confirm.tsx`; não traga de volta ao atualizar.
- Os arquivos são cópia fiel, menos essas duas mudanças e `glass-sweep.ts`, que é nosso (o original faz a página inteira virar, e não usamos).
- `@ui-sdk/core` e `@ui-sdk/react` estão em beta: versão exata no `package.json`, sem `^`. Para atualizar, troque arquivos e pacotes juntos e rode `npm run testar`.
- Não espalhe: em fundo liso o vidro quase não aparece, e custa em computador fraco.
