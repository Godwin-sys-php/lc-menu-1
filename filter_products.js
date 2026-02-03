const fs = require('fs');

// Lire les fichiers
const produitsContent = fs.readFileSync('produits.csv', 'utf-8');
const aSuppimerContent = fs.readFileSync('a_supprimer.csv', 'utf-8');

// Extraire les IDs à supprimer (colonne id dans a_supprimer.csv)
const lignesASupprimer = aSuppimerContent.split('\n').slice(2); // Skip header lines
const idsASupprimer = new Set();

for (const ligne of lignesASupprimer) {
    if (ligne.trim()) {
        const id = ligne.split(';')[0].trim();
        if (id && !isNaN(id)) {
            idsASupprimer.add(id);
        }
    }
}

console.log(`IDs à supprimer: ${idsASupprimer.size}`);

// Filtrer les produits
const lignesProduits = produitsContent.split('\n');
const header = lignesProduits[0]; // Garder le header
const produitsFiltrés = [header];

for (let i = 1; i < lignesProduits.length; i++) {
    const ligne = lignesProduits[i];
    if (ligne.trim()) {
        const id = ligne.split(';')[0].replace(/"/g, '').trim();
        if (!idsASupprimer.has(id)) {
            produitsFiltrés.push(ligne);
        }
    }
}

console.log(`Produits originaux: ${lignesProduits.length - 1}`);
console.log(`Produits après filtrage: ${produitsFiltrés.length - 1}`);
console.log(`Produits supprimés: ${lignesProduits.length - produitsFiltrés.length}`);

// Écrire le fichier final
fs.writeFileSync('produit_definitif.csv', produitsFiltrés.join('\n'), 'utf-8');
console.log('Fichier produit_definitif.csv créé avec succès!');
