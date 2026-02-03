const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static('public'));

// Fonction pour parser un CSV
function parseCSV(filename) {
    const content = fs.readFileSync(filename, 'utf-8');
    const lines = content.split('\n').filter(l => l.trim());
    const headers = lines[0].split(';').map(h => h.replace(/"/g, '').replace(/^\uFEFF/, ''));

    const products = [];
    for (let i = 1; i < lines.length; i++) {
        const values = lines[i].split(';').map(v => v.replace(/"/g, ''));
        const product = {};
        headers.forEach((h, idx) => {
            product[h] = values[idx] || '';
        });
        product._lineIndex = i;
        products.push(product);
    }

    return { headers, products };
}

// Fonction pour sauvegarder un CSV
function saveCSV(filename, headers, products) {
    const headerLine = headers.map(h => `"${h}"`).join(';');
    const lines = [headerLine];

    for (const product of products) {
        const values = headers.map(h => `"${product[h] || ''}"`);
        lines.push(values.join(';'));
    }

    fs.writeFileSync(filename, lines.join('\n'), 'utf-8');
}

// API: Liste des catégories
app.get('/api/categories', (req, res) => {
    res.json([
        { id: 'boissons', name: 'Boissons', file: 'boissons.csv' },
        { id: 'cigarettes', name: 'Cigarettes', file: 'cigarettes.csv' },
        { id: 'plats', name: 'Plats', file: 'plats.csv' }
    ]);
});

// API: Récupérer les produits d'une catégorie
app.get('/api/products/:category', (req, res) => {
    const category = req.params.category;
    const files = {
        boissons: 'boissons.csv',
        cigarettes: 'cigarettes.csv',
        plats: 'plats.csv'
    };

    if (!files[category]) {
        return res.status(404).json({ error: 'Catégorie non trouvée' });
    }

    try {
        const { headers, products } = parseCSV(files[category]);

        // Ajouter la colonne last_name si elle n'existe pas
        if (!headers.includes('last_name')) {
            headers.push('last_name');
            products.forEach(p => {
                p.last_name = p.suggested_name || p.name;
            });
        }

        // Ajouter la colonne a_supprimer si elle n'existe pas
        if (!headers.includes('a_supprimer')) {
            headers.push('a_supprimer');
            products.forEach(p => {
                p.a_supprimer = '';
            });
        }

        saveCSV(files[category], headers, products);

        // Retourner uniquement les champs nécessaires
        const simplified = products.map((p, idx) => ({
            index: idx,
            id: p.id,
            name: p.name,
            price: p.price,
            suggested_name: p.suggested_name,
            last_name: p.last_name || p.suggested_name || p.name,
            a_supprimer: p.a_supprimer === 'oui'
        }));

        res.json(simplified);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// API: Mettre à jour le last_name d'un produit
app.put('/api/products/:category/:index', (req, res) => {
    const { category, index } = req.params;
    const { last_name } = req.body;

    const files = {
        boissons: 'boissons.csv',
        cigarettes: 'cigarettes.csv',
        plats: 'plats.csv'
    };

    if (!files[category]) {
        return res.status(404).json({ error: 'Catégorie non trouvée' });
    }

    try {
        const { headers, products } = parseCSV(files[category]);

        if (!headers.includes('last_name')) {
            headers.push('last_name');
            products.forEach(p => {
                p.last_name = p.suggested_name || p.name;
            });
        }

        const idx = parseInt(index);
        if (idx < 0 || idx >= products.length) {
            return res.status(404).json({ error: 'Produit non trouvé' });
        }

        products[idx].last_name = last_name;
        saveCSV(files[category], headers, products);

        res.json({ success: true, product: products[idx] });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// API: Soft delete d'un produit
app.delete('/api/products/:category/:index', (req, res) => {
    const { category, index } = req.params;

    const files = {
        boissons: 'boissons.csv',
        cigarettes: 'cigarettes.csv',
        plats: 'plats.csv'
    };

    if (!files[category]) {
        return res.status(404).json({ error: 'Catégorie non trouvée' });
    }

    try {
        const { headers, products } = parseCSV(files[category]);

        if (!headers.includes('a_supprimer')) {
            headers.push('a_supprimer');
            products.forEach(p => {
                p.a_supprimer = '';
            });
        }

        const idx = parseInt(index);
        if (idx < 0 || idx >= products.length) {
            return res.status(404).json({ error: 'Produit non trouvé' });
        }

        // Toggle: si déjà supprimé, on restaure
        products[idx].a_supprimer = products[idx].a_supprimer === 'oui' ? '' : 'oui';
        saveCSV(files[category], headers, products);

        res.json({
            success: true,
            deleted: products[idx].a_supprimer === 'oui',
            product: products[idx]
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// API: Stats des catégories
app.get('/api/stats', (req, res) => {
    const files = {
        boissons: 'boissons.csv',
        cigarettes: 'cigarettes.csv',
        plats: 'plats.csv'
    };

    const stats = {};
    for (const [key, file] of Object.entries(files)) {
        try {
            const { products } = parseCSV(file);
            const completed = products.filter(p => p.last_name && p.last_name !== p.suggested_name).length;
            stats[key] = { total: products.length, completed };
        } catch (e) {
            stats[key] = { total: 0, completed: 0 };
        }
    }

    res.json(stats);
});

app.listen(PORT, () => {
    console.log(`Serveur démarré sur http://localhost:${PORT}`);
});
