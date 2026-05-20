const puppeteer = require('puppeteer');
const fs = require('fs');

async function inspectForum() {
  let browser;
  try {
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--ignore-certificate-errors']
    });
    const page = await browser.newPage();
    const forumUrl = 'https://www.boursorama.com/bourse/forum/1rPALHAF/';

    console.log('Accès à:', forumUrl);
    await page.goto(forumUrl, { waitUntil: 'networkidle2', timeout: 30000 });

    // Scroller pour charger plus de contenu
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => {
        window.scrollBy(0, window.innerHeight);
      });
      await new Promise(r => setTimeout(r, 1000));
    }

    const content = await page.content();

    // Sauvegarder le HTML pour inspection
    fs.writeFileSync('/tmp/forum-page.html', content);
    console.log('✅ HTML sauvegardé dans /tmp/forum-page.html');

    // Afficher des informations sur la structure
    const cheerio = require('cheerio');
    const $ = cheerio.load(content);

    console.log('\n📊 Analyse de la structure:\n');

    // Chercher tous les textes longs
    const texts = [];
    $('*').each((i, elem) => {
      const $elem = $(elem);
      const text = $elem.contents().filter(function() {
        return this.type === 'text';
      }).text().trim();

      if (text.length > 100 && text.length < 2000) {
        texts.push(text.substring(0, 100));
      }
    });

    console.log('Premiers textes trouvés:');
    texts.slice(0, 10).forEach((t, i) => {
      console.log(`${i + 1}. ${t}...`);
    });

    // Chercher les classes et IDs uniques
    console.log('\n🏷️  Classes/IDs contenant "post", "message", "comment":');
    const patterns = /post|message|comment|topic|thread|reply/i;
    const elements = new Set();

    $('*').each((i, elem) => {
      const $elem = $(elem);
      const classList = $elem.attr('class');
      const id = $elem.attr('id');

      if ((classList && patterns.test(classList)) || (id && patterns.test(id))) {
        elements.add({
          tag: elem.name,
          class: classList,
          id: id
        });
      }
    });

    [...elements].slice(0, 15).forEach((el, i) => {
      console.log(`${i + 1}. <${el.tag}> class="${el.class}" id="${el.id}"`);
    });

    await browser.close();
  } catch (error) {
    console.error('Erreur:', error.message);
    if (browser) await browser.close();
  }
}

inspectForum();
