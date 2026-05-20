const FirecrawlApp = require('@mendable/firecrawl-js').default;

const BASE_URL = 'https://www.boursorama.com/bourse/forum/';

async function main() {
  // Vérifier si la clé API existe
  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!apiKey) {
    console.error('❌ Erreur: FIRECRAWL_API_KEY non définie');
    console.log('Veuillez définir votre clé API: export FIRECRAWL_API_KEY=votre_clé');
    process.exit(1);
  }

  const app = new FirecrawlApp({ apiKey });

  console.log('📊 Scraping Boursorama Forums avec Firecrawl\n');

  // 1. Récupérer la page principale des forums
  console.log('🔍 Récupération de la liste des forums...');
  try {
    const forumListResult = await app.scrapeUrl(BASE_URL, {
      formats: ['markdown', 'html'],
      timeout: 30000
    });

    if (!forumListResult.success) {
      console.error('❌ Erreur lors du scraping:', forumListResult.error);
      return;
    }

    const content = forumListResult.markdown || forumListResult.html;

    // Parser les forums
    const lines = content.split('\n');
    const forums = [];
    const seenTitles = new Set();

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Chercher les patterns qui ressemblent à des forums
      if (line.includes('forum') || line.includes('Forum')) {
        const match = line.match(/\[([^\]]+)\]\((\/bourse\/forum\/[^)]+)\)/);
        if (match && !seenTitles.has(match[1])) {
          forums.push({
            title: match[1],
            url: BASE_URL.replace('/bourse/forum/', '') + match[2],
            views: 0
          });
          seenTitles.add(match[1]);
        }
      }
    }

    // Afficher les forums trouvés
    console.log('\n📋 TOP 10 DES FORUMS LES PLUS LUS:');
    console.log('=====================================');

    if (forums.length === 0) {
      console.log('Aucun forum trouvé, affichage du contenu brut...\n');
      console.log(content.substring(0, 2000));
      return;
    }

    forums.slice(0, 10).forEach((forum, index) => {
      console.log(`${index + 1}. ${forum.title}`);
      console.log(`   📍 URL: ${forum.url}\n`);
    });

    // 2. Scraper le premier forum pour obtenir les commentaires
    const firstForumUrl = forums[0].url;
    console.log(
      `\n💬 COMMENTAIRES LES PLUS PERTINENTS DU FORUM: ${forums[0].title}`
    );
    console.log('='.repeat(90));
    console.log(`\n🔍 Récupération des commentaires...`);

    const forumResult = await app.scrapeUrl(firstForumUrl, {
      formats: ['markdown'],
      timeout: 30000
    });

    if (!forumResult.success) {
      console.error('❌ Erreur lors du scraping du forum:', forumResult.error);
      return;
    }

    const forumContent = forumResult.markdown;

    // Extraire les commentaires
    const comments = [];
    const sections = forumContent.split('\n\n');

    sections.forEach((section, idx) => {
      if (
        section.length > 100 &&
        section.length < 2000 &&
        !section.includes('javascript')
      ) {
        comments.push({
          text: section.substring(0, 400),
          relevance: section.split(/\s+/).length / 20,
          index: idx
        });
      }
    });

    if (comments.length === 0) {
      console.log('⚠️  Aucun commentaire trouvé.');
      console.log('\nContenu du forum:\n');
      console.log(forumContent.substring(0, 2000));
      return;
    }

    // Trier par pertinence
    const topComments = comments
      .sort((a, b) => b.relevance - a.relevance)
      .slice(0, 10);

    console.log(
      `\n✅ ${topComments.length} commentaires trouvés (triés par pertinence):\n`
    );

    topComments.forEach((comment, index) => {
      console.log(`\n${index + 1}. ${comment.text}...`);
      console.log(`   ⭐ Score de pertinence: ${(comment.relevance * 10).toFixed(1)}/10`);
    });
  } catch (error) {
    console.error('❌ Erreur:', error.message);
  }
}

main();
