const fs = require('fs');

// Lire le fichier produit_definitif.csv
const content = fs.readFileSync('produit_definitif.csv', 'utf-8');
const lignes = content.split('\n');
const header = lignes[0];

// Initialiser les tableaux pour chaque catégorie
const boissons = [header];
const cigarettes = [header];
const plats = [header];

// Parcourir les lignes et filtrer par categoryName (colonne 3)
for (let i = 1; i < lignes.length; i++) {
    const ligne = lignes[i];
    if (!ligne.trim()) continue;

    const colonnes = ligne.split(';');
    const categoryName = colonnes[2]?.replace(/"/g, '').trim().toLowerCase();

    if (categoryName === 'boissons') {
        boissons.push(ligne);
    } else if (categoryName === 'cigarettes') {
        cigarettes.push(ligne);
    } else if (categoryName === 'plat' || categoryName === 'plats') {
        plats.push(ligne);
    }
}

// Écrire les fichiers
fs.writeFileSync('boissons.csv', boissons.join('\n'), 'utf-8');
fs.writeFileSync('cigarettes.csv', cigarettes.join('\n'), 'utf-8');
fs.writeFileSync('plats.csv', plats.join('\n'), 'utf-8');

console.log(`Boissons: ${boissons.length - 1} produits`);
console.log(`Cigarettes: ${cigarettes.length - 1} produits`);
console.log(`Plats: ${plats.length - 1} produits`);
console.log('\nFichiers créés: boissons.csv, cigarettes.csv, plats.csv');
