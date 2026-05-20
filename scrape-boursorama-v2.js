const puppeteer = require('puppeteer');
const cheerio = require('cheerio');

const BASE_URL = 'https://www.boursorama.com/bourse/forum/';

async function getTopForums() {
  let browser;
  try {
    console.log('🔍 Récupération de la liste des forums...');
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-web-security', '--ignore-certificate-errors']
    });
    const page = await browser.newPage();
    await page.goto(BASE_URL, { waitUntil: 'networkidle2', timeout: 30000 });

    const content = await page.content();
    const $ = cheerio.load(content);
    const forums = [];
    const seenTitles = new Set();

    // Chercher les forums
    $('a[href*="/bourse/forum/1r"]').each((i, elem) => {
      const title = $(elem).text().trim();
      let url = $(elem).attr('href');

      if (title && url && title.length > 2 && !seenTitles.has(title)) {
        if (!url.startsWith('http')) {
          url = new URL(url, BASE_URL).href;
        }

        if (url.includes('/bourse/forum/') && !url.includes('#')) {
          // Récupérer les vues depuis l'élément parent
          const $parent = $(elem).parent();
          const statsText = $parent.text() + ' ' + $parent.next().text();
          const viewsMatch = statsText.match(/(\d+)\s*(messages?|réponses?|lectures?|vues?)/i);
          const views = viewsMatch ? parseInt(viewsMatch[1]) : 0;

          forums.push({
            title: title,
            url: url,
            views: views
          });
          seenTitles.add(title);
        }
      }
    });

    await browser.close();

    return forums
      .sort((a, b) => b.views - a.views)
      .slice(0, 10);

  } catch (error) {
    console.error('❌ Erreur lors de la récupération des forums:', error.message);
    if (browser) await browser.close();
    return [];
  }
}

async function getForumComments(forumUrl, forumTitle) {
  let browser;
  try {
    console.log(`🔍 Récupération des commentaires...`);
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--ignore-certificate-errors']
    });
    const page = await browser.newPage();
    await page.goto(forumUrl, { waitUntil: 'networkidle2', timeout: 30000 });

    // Scroller pour charger plus de contenu
    for (let i = 0; i < 3; i++) {
      await page.evaluate(() => {
        window.scrollBy(0, window.innerHeight);
      });
      await new Promise(r => setTimeout(r, 1000));
    }

    const content = await page.content();
    const $ = cheerio.load(content);
    const comments = [];
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

    // Chercher les messages
    $('[class*="post"], [class*="message"], [class*="comment"], article').each((i, elem) => {
      const $elem = $(elem);
      const text = $elem.text().trim();

      if (text.length > 50 && text.length < 5000) {
        // Chercher la date
        const $dateElem = $elem.find('[class*="date"], time');
        let dateStr = $dateElem.attr('datetime') || $dateElem.attr('title') || $dateElem.text();

        comments.push({
          text: text.substring(0, 500),
          date: dateStr || 'Date non disponible',
          relevance: Math.min(text.split(/\s+/).length / 20, 10) // Plus de mots = plus pertinent
        });
      }
    });

    // Dédupliquer
    const uniqueComments = [];
    const seen = new Set();
    comments.forEach(c => {
      const hash = c.text.substring(0, 50);
      if (!seen.has(hash)) {
        uniqueComments.push(c);
        seen.add(hash);
      }
    });

    await browser.close();

    return uniqueComments
      .sort((a, b) => b.relevance - a.relevance)
      .slice(0, 10);

  } catch (error) {
    console.error('❌ Erreur lors de la récupération des commentaires:', error.message);
    if (browser) await browser.close();
    return [];
  }
}

async function main() {
  console.log('📊 Scraping Boursorama Forums\n');

  // Récupérer le top 10 des forums
  const topForums = await getTopForums();

  console.log('\n📋 Top 10 des forums les plus lus:');
  console.log('=====================================');
  topForums.forEach((forum, index) => {
    console.log(`${index + 1}. ${forum.title}`);
    console.log(`   URL: ${forum.url}`);
    console.log(`   Vues/Messages: ${forum.views}\n`);
  });

  if (topForums.length === 0) {
    console.log('⚠️  Aucun forum trouvé.');
    return;
  }

  // Récupérer les commentaires du premier forum
  const firstForumUrl = topForums[0].url;
  console.log(`\n💬 Récupération des commentaires du forum: ${topForums[0].title}`);
  console.log('='.repeat(80));

  const comments = await getForumComments(firstForumUrl, topForums[0].title);

  if (comments.length === 0) {
    console.log('⚠️  Aucun commentaire trouvé.');
    return;
  }

  console.log(`\n✅ ${comments.length} commentaires les plus pertinents:\n`);
  comments.forEach((comment, index) => {
    console.log(`${index + 1}. ${comment.text.substring(0, 200)}...`);
    console.log(`   📅 Date: ${comment.date}`);
    console.log(`   ⭐ Score de pertinence: ${comment.relevance.toFixed(2)}\n`);
  });
}

main().catch(console.error);
