import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';

/** Web only: the parts we did not draw (selection, focus, scrollbar) also carry the palette. */
export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="sl">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#F6F5FA" />
        <meta name="description" content="Anonimen 2-minutni kviz o treningu in regeneraciji. Brez registracije, brez osebnih podatkov." />
        <title>Regeneracija – kviz</title>
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: css }} />
      </head>
      <body>{children}</body>
    </html>
  );
}

const css = `
html, body { background: #F6F5FA; }
::selection { background: #D9D3F5; color: #28245F; }
* { scrollbar-width: thin; scrollbar-color: #C9C4E6 transparent; }
*:focus-visible { outline: 3px solid #7B6FD6; outline-offset: 3px; border-radius: 14px; }
[role="radio"]:focus-visible, [role="button"]:focus-visible { outline-offset: 2px; }
`;
