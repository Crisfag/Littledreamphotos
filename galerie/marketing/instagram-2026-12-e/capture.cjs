// Captures du générateur d'autorisation (droit à l'image), une par langue,
// pour le carrousel et les stories. Depuis galerie/, avec un serveur sur web/ :
//   (cd web && python3 -m http.server 8001) puis node marketing/instagram-2026-12-e/capture.cjs
const { chromium } = require('playwright');
const PAGES = [
  ['fr', '/droit-image-photographe.html', 'bonjour@littledream.be', 'ui-droit-image.png'],
  ['en', '/en/image-rights-photographer.html', 'hello@littledream.be', 'ui-droit-image-en.png'],
  ['nl', '/nl/portretrecht-fotograaf.html', 'hallo@littledream.be', 'ui-droit-image-nl.png'],
];
(async () => {
  const b = await chromium.launch();
  for (const [lang, url, email, out] of PAGES) {
    const p = await b.newPage({ viewport: { width: 1180, height: 1000 }, deviceScaleFactor: 2 });
    await p.goto('http://localhost:8001' + url);
    await p.fill('input[name=studio]', 'Little Dream Photos');
    await p.fill('input[name=email]', email);
    await p.check('input[name=person][value=minor]', { force: true });
    await p.waitForTimeout(300);
    await p.addStyleTag({ content: '.nav { display: none !important; }' });
    await p.locator('.g-builder-grid').screenshot({ path: __dirname + '/' + out });
    await p.close();
    console.log(lang, out);
  }
  await b.close();
})();
