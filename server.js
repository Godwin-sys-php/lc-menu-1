const express = require('express');
const fs = require('fs');
const path = require('path');

// En prod, vpsctl lie le .env de l'app dans le dossier de la release.
try { process.loadEnvFile(path.join(__dirname, '.env')); } catch {}

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOSTNAME || '127.0.0.1';
// Les données vivent hors du code, pour survivre aux déploiements.
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const CARTE = path.join(DATA_DIR, 'carte.json');
const JOURNAL = path.join(DATA_DIR, 'journal.jsonl');

function lireCarte() {
    return JSON.parse(fs.readFileSync(CARTE, 'utf-8'));
}

function ecrireCarte(carte, changement) {
    const tmp = CARTE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(carte, null, 1), 'utf-8');
    fs.renameSync(tmp, CARTE);
    fs.appendFileSync(JOURNAL, JSON.stringify({ le: new Date().toISOString(), ...changement }) + '\n', 'utf-8');
}

const app = express();
app.use(express.json());

// Mot de passe facultatif : actif seulement si MENU_PASSWORD est posé.
app.use((req, res, next) => {
    const motDePasse = process.env.MENU_PASSWORD;
    if (!motDePasse) return next();
    const [, encode] = (req.headers.authorization || '').split(' ');
    const identifiants = Buffer.from(encode || '', 'base64').toString();
    if (identifiants.slice(identifiants.indexOf(':') + 1) === motDePasse) return next();
    res.set('WWW-Authenticate', 'Basic realm="Carte"').status(401).send('Accès protégé');
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/carte', (req, res) => {
    res.json(lireCarte());
});

// Modifier un produit : cocher / décocher, nom, prix, rubrique.
app.patch('/api/items/:id', (req, res) => {
    const carte = lireCarte();
    const item = carte.items.find(i => String(i.id) === req.params.id);
    if (!item) return res.status(404).json({ error: 'Produit introuvable' });

    const { on, nom, prix, section } = req.body;
    if (on !== undefined && typeof on !== 'boolean') return res.status(400).json({ error: 'on doit être vrai ou faux' });
    if (nom !== undefined && (typeof nom !== 'string' || !nom.trim())) return res.status(400).json({ error: 'Nom vide' });
    if (prix !== undefined && !(Number.isInteger(prix) && prix >= 0)) return res.status(400).json({ error: 'Prix invalide' });
    if (section !== undefined && !carte.ordre.some(([, sections]) => sections.includes(section))) return res.status(400).json({ error: 'Rubrique inconnue' });

    const avant = { on: item.on, nom: item.nom, prix: item.prix, section: item.section };
    if (on !== undefined) item.on = on;
    if (nom !== undefined) item.nom = nom.trim();
    if (prix !== undefined) item.prix = prix;
    if (section !== undefined) item.section = section;

    ecrireCarte(carte, { action: 'modification', id: item.id, avant, apres: { on: item.on, nom: item.nom, prix: item.prix, section: item.section } });
    res.json(item);
});

// Ajouter un produit qui n'est pas dans la proposition.
app.post('/api/items', (req, res) => {
    const carte = lireCarte();
    const { section, nom, prix } = req.body;
    if (!carte.ordre.some(([, sections]) => sections.includes(section))) return res.status(400).json({ error: 'Rubrique inconnue' });
    if (typeof nom !== 'string' || !nom.trim()) return res.status(400).json({ error: 'Nom vide' });
    if (!(Number.isInteger(prix) && prix >= 0)) return res.status(400).json({ error: 'Prix invalide' });

    const numero = Math.max(0, ...carte.items.filter(i => i.decision === 'ajout').map(i => Number(i.id.split('-')[1]))) + 1;
    const item = {
        id: `ajout-${numero}`, decision: 'ajout', section, nom_carte: nom.trim(), nom_base: '', prix_cdf: prix,
        jours_vendus_12m: null, derniere_vente: '', raison: '', remarque: '',
        on: true, nom: nom.trim(), prix,
    };
    carte.items.push(item);
    ecrireCarte(carte, { action: 'ajout', id: item.id, apres: { nom: item.nom, prix, section } });
    res.status(201).json(item);
});

// Supprimer un produit ajouté (les produits de la base se décochent, ils ne se suppriment pas).
app.delete('/api/items/:id', (req, res) => {
    const carte = lireCarte();
    const item = carte.items.find(i => String(i.id) === req.params.id);
    if (!item) return res.status(404).json({ error: 'Produit introuvable' });
    if (item.decision !== 'ajout') return res.status(400).json({ error: 'Seuls les produits ajoutés se suppriment' });

    carte.items = carte.items.filter(i => i !== item);
    ecrireCarte(carte, { action: 'suppression', id: item.id, avant: { nom: item.nom, prix: item.prix, section: item.section } });
    res.status(204).end();
});

// La carte retenue, rubrique par rubrique, à ouvrir dans un tableur.
app.get('/carte.csv', (req, res) => {
    const carte = lireCarte();
    const lignes = ['rubrique;produit;prix_cdf;fiche'];
    for (const [, sections] of carte.ordre) {
        for (const section of sections) {
            for (const i of carte.items.filter(i => i.section === section && i.on)) {
                lignes.push([section, `"${i.nom.replace(/"/g, '""')}"`, i.prix, i.decision === 'ajout' ? '' : i.id].join(';'));
            }
        }
    }
    res.type('text/csv; charset=utf-8').attachment('carte.csv').send('﻿' + lignes.join('\n'));
});

app.listen(PORT, HOST, () => {
    console.log(`Carte : http://${HOST}:${PORT} (données dans ${DATA_DIR})`);
});
