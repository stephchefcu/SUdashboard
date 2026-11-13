// Renders docs/guide/guide.html (with the screenshots in docs/guide/shots) to
// public/SU-Dashboard-Guide.pdf, which the website serves and the bot's /guide
// sends. Run through `npm run guide` (it takes fresh screenshots first).
const path = require('path');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto('file://' + path.join(__dirname, 'guide.html'));
  await page.waitForTimeout(800);
  await page.pdf({
    path: path.join(__dirname, '..', '..', 'public', 'SU-Dashboard-Guide.pdf'),
    format: 'A4', printBackground: true,
    margin: { top: '14mm', bottom: '16mm', left: '14mm', right: '14mm' },
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: '<div style="font-size:8px;color:#888;width:100%;text-align:center">SU Dashboard Guide · <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
  });
  await browser.close();
  console.log('Wrote public/SU-Dashboard-Guide.pdf');
})();
