const axios = require('axios');
const cheerio = require('cheerio');

const BASE_URL = 'https://www.boursorama.com/bourse/forum/';

async function getTopForums() {
  try {
    console.log('🔍 Récupération de la liste des forums...');
    const response = await axios.get(BASE_URL, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8'
      }
    });

    const $ = cheerio.load(response.data);
    const forums = [];
    const seenTitles = new Set();

    // Chercher les forums - plusieurs sélecteurs possibles
    const selectors = [
      'a[href*="/bourse/forum/1r"]',
      '[class*="forum"] a',
      'h3 a, h2 a',
      'a[href*="forum"]'
    ];

    selectors.forEach(selector => {
      $(selector).each((i, elem) => {
        const title = $(elem).text().trim();
        let url = $(elem).attr('href');

        if (title && url && title.length > 2 && !seenTitles.has(title)) {
          if (!url.startsWith('http')) {
            url = new URL(url, BASE_URL).href;
          }

          if (url.includes('/bourse/forum/') && !url.includes('#')) {
            forums.push({
              title: title,
              url: url,
              views: 0
            });
            seenTitles.add(title);
          }
        }
      });
    });

    // Essayer de récupérer les comptages de vues
    forums.forEach((forum, idx) => {
      const parent = $(`a[href="${forum.url}"]`).parent();
      const statsText = parent.next().text() || parent.parent().text();
      const views = parseInt(statsText.replace(/\D/g, ''));
      if (!isNaN(views) && views > 0) {
        forums[idx].views = views;
      }
    });

    return forums
      .sort((a, b) => b.views - a.views)
      .slice(0, 10);

  } catch (error) {
    console.error('❌ Erreur lors de la récupération des forums:', error.message);
    return [];
  }
}

async function getForumComments(forumUrl) {
  try {
    console.log(`🔍 Récupération des commentaires de: ${forumUrl}`);
    const response = await axios.get(forumUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'fr-FR,fr;q=0.9'
      }
    });

    const $ = cheerio.load(response.data);
    const comments = [];
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

    // Chercher les messages/posts du forum
    const selectors = [
      '[class*="post"]',
      '[class*="message"]',
      '[class*="comment"]',
      'article',
      '[class*="topic"]',
      'div[data-date], div[data-time]'
    ];

    selectors.forEach(selector => {
      $(selector).each((i, elem) => {
        const $elem = $(elem);
        const text = $elem.text().trim();

        // Chercher la date
        let dateStr = $elem.find('[class*="date"], time, [data-date]').first().attr('datetime') ||
                      $elem.find('[class*="date"], time, [data-date]').first().text() ||
                      $elem.attr('data-date') ||
                      $elem.attr('data-time');

        if (text.length > 50 && text.length < 5000) {
          comments.push({
            text: text.substring(0, 400),
            date: dateStr || 'Date inconnue',
            relevance: Math.min(text.length / 200, 10),
            timestamp: dateStr
          });
        }
      });
    });

    // Dédupliquer les commentaires
    const uniqueComments = [];
    const seen = new Set();
    comments.forEach(c => {
      const hash = c.text.substring(0, 50);
      if (!seen.has(hash)) {
        uniqueComments.push(c);
        seen.add(hash);
      }
    });

    // Filtrer les commentaires des 3 derniers jours
    const recentComments = uniqueComments.filter(c => {
      if (!c.timestamp) return true; // Garder les commentaires sans date
      try {
        const commentDate = new Date(c.timestamp);
        return isNaN(commentDate.getTime()) || commentDate >= threeDaysAgo;
      } catch {
        return true;
      }
    });

    return recentComments
      .sort((a, b) => b.relevance - a.relevance)
      .slice(0, 10);

  } catch (error) {
    console.error('❌ Erreur lors de la récupération des commentaires:', error.message);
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
    console.log(`   Vues: ${forum.views}\n`);
  });

  if (topForums.length === 0) {
    console.log('⚠️  Aucun forum trouvé. Le site a peut-être changé de structure.');
    return;
  }

  // Récupérer les commentaires du premier forum
  const firstForumUrl = topForums[0].url;
  console.log(`\n💬 Récupération des commentaires du forum: ${topForums[0].title}`);
  console.log('='.repeat(70));

  const comments = await getForumComments(firstForumUrl);

  if (comments.length === 0) {
    console.log('⚠️  Aucun commentaire trouvé des 3 derniers jours.');
    return;
  }

  console.log(`\n✅ ${comments.length} commentaires pertinents trouvés:\n`);
  comments.forEach((comment, index) => {
    console.log(`${index + 1}. ${comment.text}...`);
    console.log(`   📅 Date: ${comment.date}`);
    console.log(`   ⭐ Score: ${comment.relevance.toFixed(2)}\n`);
  });
}

main().catch(console.error);
