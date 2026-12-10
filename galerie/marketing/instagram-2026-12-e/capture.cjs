// Capture du générateur d'autorisation (page /droit-image-photographe) pour le carrousel.
// Lancer depuis galerie/ avec un serveur sur web/ : python3 -m http.server 8001
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1180, height: 1000 }, deviceScaleFactor: 2 });
  await p.goto('http://localhost:8001/droit-image-photographe.html');
  await p.fill('input[name=studio]', 'Little Dream Photos');
  await p.fill('input[name=email]', 'bonjour@littledream.be');
  await p.click('text=Un enfant');
  await p.waitForTimeout(300);
  await p.addStyleTag({ content: '.nav { display: none !important; }' });
  await p.locator('.g-builder-grid').screenshot({ path: __dirname + '/ui-droit-image.png' });
  await b.close();
})();
