const fs = require('fs');
const https = require('https');

const API_KEY = fs.readFileSync('openai_api_key.txt', 'utf-8').trim();

async function callOpenAI(productName, categoryName) {
    return new Promise((resolve, reject) => {
        const prompt = `Tu es un assistant pour un menu de brasserie. Transforme ce nom de produit d'inventaire en nom de menu professionnel.

Règles:
- Tout en MAJUSCULES
- Corrige les fautes d'orthographe
- Garde le nom simple et reconnaissable (pas de créativité)
- Supprime les détails techniques inutiles (comme les tailles en cl, les marques redondantes)
- Format menu de brasserie classique

Produit: "${productName}"
Catégorie: ${categoryName}

Réponds UNIQUEMENT avec le nom suggéré, rien d'autre.`;

        const data = JSON.stringify({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: prompt }],
            max_tokens: 50,
            temperature: 0.3
        });

        const options = {
            hostname: 'api.openai.com',
            path: '/v1/chat/completions',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${API_KEY}`
            }
        };

        const req = https.request(options, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(body);
                    if (json.choices && json.choices[0]) {
                        resolve(json.choices[0].message.content.trim());
                    } else {
                        console.error('Erreur API:', body);
                        resolve(productName.toUpperCase()); // fallback
                    }
                } catch (e) {
                    console.error('Erreur parse:', e);
                    resolve(productName.toUpperCase());
                }
            });
        });

        req.on('error', (e) => {
            console.error('Erreur requête:', e);
            resolve(productName.toUpperCase());
        });

        req.write(data);
        req.end();
    });
}

async function processFile(filename) {
    console.log(`\nTraitement de ${filename}...`);

    const content = fs.readFileSync(filename, 'utf-8');
    const lignes = content.split('\n');

    // Ajouter la colonne au header
    const header = lignes[0].replace(/\r$/, '') + ';"suggested_name"';
    const newLines = [header];

    for (let i = 1; i < lignes.length; i++) {
        const ligne = lignes[i];
        if (!ligne.trim()) continue;

        const colonnes = ligne.split(';');
        const productName = colonnes[3]?.replace(/"/g, '').trim();
        const categoryName = colonnes[2]?.replace(/"/g, '').trim();

        if (productName) {
            console.log(`  [${i}/${lignes.length - 1}] ${productName}`);
            const suggestedName = await callOpenAI(productName, categoryName);
            console.log(`    -> ${suggestedName}`);
            newLines.push(ligne.replace(/\r$/, '') + `;"${suggestedName}"`);

            // Petite pause pour éviter le rate limiting
            await new Promise(r => setTimeout(r, 200));
        }
    }

    fs.writeFileSync(filename, newLines.join('\n'), 'utf-8');
    console.log(`${filename} mis à jour avec ${newLines.length - 1} produits`);
}

async function main() {
    const files = ['boissons.csv', 'cigarettes.csv', 'plats.csv'];

    for (const file of files) {
        await processFile(file);
    }

    console.log('\nTerminé !');
}

main().catch(console.error);
