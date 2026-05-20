const puppeteer = require('puppeteer');
const cheerio = require('cheerio');

const BASE_URL = 'https://www.boursorama.com/bourse/forum/';

async function getTopForums() {
  let browser;
  try {
    console.log('🔍 Récupération de la liste des forums...');
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--ignore-certificate-errors']
    });
    const page = await browser.newPage();
    await page.goto(BASE_URL, { waitUntil: 'networkidle2', timeout: 30000 });

    const content = await page.content();
    const $ = cheerio.load(content);
    const forums = [];
    const seenTitles = new Set();

    // Chercher les forums dans la table
    $('tbody tr').each((i, row) => {
      const $row = $(row);
      const $titleCell = $row.find('td').first();
      const $link = $titleCell.find('a').first();

      const title = $link.text().trim();
      let url = $link.attr('href');

      if (title && url && !seenTitles.has(title)) {
        if (!url.startsWith('http')) {
          url = new URL(url, BASE_URL).href;
        }

        // Récupérer les stats (vues/messages)
        const cells = $row.find('td');
        let views = 0;
        $(cells).each((j, cell) => {
          const text = $(cell).text();
          const match = text.match(/(\d+)/);
          if (match && j > 0) {
            views = Math.max(views, parseInt(match[1]));
          }
        });

        forums.push({
          title: title,
          url: url,
          views: views
        });
        seenTitles.add(title);
      }
    });

    await browser.close();

    return forums
      .sort((a, b) => b.views - a.views)
      .slice(0, 10);

  } catch (error) {
    console.error('❌ Erreur:', error.message);
    if (browser) await browser.close();
    return [];
  }
}

async function getForumComments(forumUrl, forumTitle) {
  let browser;
  try {
    console.log(`🔍 Récupération des commentaires du forum "${forumTitle}"...`);
    browser = await puppeteer.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox', '--ignore-certificate-errors']
    });
    const page = await browser.newPage();

    // Aller sur la page du forum
    await page.goto(forumUrl, { waitUntil: 'networkidle2', timeout: 30000 });

    // Scroller pour charger plus de posts
    for (let i = 0; i < 2; i++) {
      await page.evaluate(() => {
        window.scrollBy(0, window.innerHeight);
      });
      await new Promise(r => setTimeout(r, 1000));
    }

    const content = await page.content();
    const $ = cheerio.load(content);
    const posts = [];
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

    // Chercher les messages de forum
    // La structure des forums utilise souvent article ou des div spécifiques
    $('article, [data-post], [class*="post-item"], [class*="forum-post"]').each((i, elem) => {
      const $elem = $(elem);
      const text = $elem.text().trim();

      if (text.length > 100 && text.length < 3000) {
        // Extraire la date
        const $dateElem = $elem.find('time, [class*="date"]').first();
        let dateStr = $dateElem.attr('datetime') ||
                      $dateElem.attr('title') ||
                      $dateElem.text() ||
                      'Date non disponible';

        posts.push({
          text: text.substring(0, 600),
          date: dateStr,
          author: $elem.find('[class*="author"], [class*="user"]').first().text().trim() || 'Auteur inconnu',
          relevance: text.split(/\s+/).length / 30
        });
      }
    });

    // Si pas de posts trouvés avec les sélecteurs ci-dessus, essayer une approche plus générique
    if (posts.length === 0) {
      // Chercher les conteneurs de contenu textuel
      $('div, section, li').each((i, elem) => {
        const $elem = $(elem);
        const text = $elem.contents().filter(function() {
          return this.type === 'text';
        }).text().trim();

        if (text.length > 150 && text.length < 2000 && !text.includes('javascript') && !text.includes('function')) {
          posts.push({
            text: text.substring(0, 400),
            date: 'Date non trouvée',
            author: 'Auteur non trouvé',
            relevance: text.split(/\s+/).length / 25
          });
        }
      });
    }

    // Dédupliquer les posts
    const uniquePosts = [];
    const seen = new Set();
    posts.forEach(p => {
      const hash = p.text.substring(0, 50);
      if (!seen.has(hash) && p.text.length > 100) {
        uniquePosts.push(p);
        seen.add(hash);
      }
    });

    await browser.close();

    return uniquePosts
      .sort((a, b) => b.relevance - a.relevance)
      .slice(0, 10);

  } catch (error) {
    console.error('❌ Erreur:', error.message);
    if (browser) await browser.close();
    return [];
  }
}

async function main() {
  console.log('📊 Scraping Boursorama Forums\n');

  // Récupérer le top 10 des forums
  const topForums = await getTopForums();

  console.log('\n📋 TOP 10 DES FORUMS LES PLUS LUS:');
  console.log('=====================================');
  topForums.forEach((forum, index) => {
    console.log(`${index + 1}. ${forum.title}`);
    console.log(`   📍 URL: ${forum.url}`);
    console.log(`   👥 Activité: ${forum.views} messages/vues\n`);
  });

  if (topForums.length === 0) {
    console.log('⚠️  Aucun forum trouvé.');
    return;
  }

  // Récupérer les commentaires du premier forum
  const firstForumUrl = topForums[0].url;
  console.log(`\n💬 COMMENTAIRES LES PLUS PERTINENTS DU FORUM: ${topForums[0].title}`);
  console.log('='.repeat(90));

  const comments = await getForumComments(firstForumUrl, topForums[0].title);

  if (comments.length === 0) {
    console.log('⚠️  Aucun commentaire trouvé sur ce forum.');
    return;
  }

  console.log(`\n✅ ${comments.length} commentaires trouvés (triés par pertinence):\n`);
  comments.forEach((comment, index) => {
    console.log(`\n${index + 1}. ${comment.text.substring(0, 300)}...`);
    console.log(`   👤 Auteur: ${comment.author}`);
    console.log(`   📅 Date: ${comment.date}`);
    console.log(`   ⭐ Score de pertinence: ${(comment.relevance * 10).toFixed(1)}/10`);
  });
}

main().catch(console.error);
