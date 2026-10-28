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

function slug(texte) {
    return texte.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'menu';
}

function idLibre(base, pris) {
    let id = base, n = 2;
    while (pris.includes(id)) id = `${base}-${n++}`;
    return id;
}

// La première version rangeait les produits par « section » dans des groupes figés ;
// les menus deviennent des objets qu'on peut créer, renommer et vider.
function migrer(carte) {
    if (carte.menus) return carte;
    const NOMS = { 'Tabac': 'Tabac et chicha' };
    const AUTRES = ['Tabac et chicha', 'En bas de carte'];
    carte.groupes = [];
    carte.menus = [];
    const parSection = {};
    for (const [groupe, sections] of carte.ordre) {
        const g = AUTRES.includes(groupe) ? 'Autres' : groupe;
        if (!carte.groupes.includes(g)) carte.groupes.push(g);
        for (const section of sections) {
            const nom = NOMS[section] || section;
            const id = idLibre(slug(nom), carte.menus.map(m => m.id));
            carte.menus.push({ id, nom, groupe: g });
            parSection[section] = id;
        }
    }
    for (const item of carte.items) {
        item.menu = parSection[item.section];
        delete item.section;
    }
    delete carte.ordre;
    return carte;
}

function lireCarte() {
    return migrer(JSON.parse(fs.readFileSync(CARTE, 'utf-8')));
}

function ecrireCarte(carte, changement) {
    const tmp = CARTE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(carte, null, 1), 'utf-8');
    fs.renameSync(tmp, CARTE);
    fs.appendFileSync(JOURNAL, JSON.stringify({ le: new Date().toISOString(), ...changement }) + '\n', 'utf-8');
}

const nomValide = nom => typeof nom === 'string' && nom.trim().length > 0;
const prixValide = prix => Number.isInteger(prix) && prix >= 0;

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

// ─── Les menus ───

app.post('/api/menus', (req, res) => {
    const carte = lireCarte();
    const { nom, groupe } = req.body;
    if (!nomValide(nom)) return res.status(400).json({ error: 'Nom vide' });
    if (!carte.groupes.includes(groupe)) return res.status(400).json({ error: 'Groupe inconnu' });

    const menu = { id: idLibre(slug(nom), carte.menus.map(m => m.id)), nom: nom.trim(), groupe };
    carte.menus.push(menu);
    ecrireCarte(carte, { action: 'menu ajouté', id: menu.id, apres: menu });
    res.status(201).json(menu);
});

app.patch('/api/menus/:id', (req, res) => {
    const carte = lireCarte();
    const menu = carte.menus.find(m => m.id === req.params.id);
    if (!menu) return res.status(404).json({ error: 'Menu introuvable' });
    const { nom, groupe } = req.body;
    if (nom !== undefined && !nomValide(nom)) return res.status(400).json({ error: 'Nom vide' });
    if (groupe !== undefined && !carte.groupes.includes(groupe)) return res.status(400).json({ error: 'Groupe inconnu' });

    const avant = { ...menu };
    if (nom !== undefined) menu.nom = nom.trim();
    if (groupe !== undefined) menu.groupe = groupe;
    ecrireCarte(carte, { action: 'menu modifié', id: menu.id, avant, apres: menu });
    res.json(menu);
});

app.delete('/api/menus/:id', (req, res) => {
    const carte = lireCarte();
    const menu = carte.menus.find(m => m.id === req.params.id);
    if (!menu) return res.status(404).json({ error: 'Menu introuvable' });
    if (carte.items.some(i => i.menu === menu.id)) return res.status(400).json({ error: 'Le menu n’est pas vide' });

    carte.menus = carte.menus.filter(m => m !== menu);
    ecrireCarte(carte, { action: 'menu supprimé', id: menu.id, avant: menu });
    res.status(204).end();
});

// ─── Les produits ───

// Modifier un produit : sur la carte ou non, nom, prix, menu.
app.patch('/api/items/:id', (req, res) => {
    const carte = lireCarte();
    const item = carte.items.find(i => String(i.id) === req.params.id);
    if (!item) return res.status(404).json({ error: 'Produit introuvable' });

    const { on, nom, prix, menu } = req.body;
    if (on !== undefined && typeof on !== 'boolean') return res.status(400).json({ error: 'on doit être vrai ou faux' });
    if (nom !== undefined && !nomValide(nom)) return res.status(400).json({ error: 'Nom vide' });
    if (prix !== undefined && !prixValide(prix)) return res.status(400).json({ error: 'Prix invalide' });
    if (menu !== undefined && !carte.menus.some(m => m.id === menu)) return res.status(400).json({ error: 'Menu inconnu' });

    const avant = { on: item.on, nom: item.nom, prix: item.prix, menu: item.menu };
    if (on !== undefined) item.on = on;
    if (nom !== undefined) item.nom = nom.trim();
    if (prix !== undefined) item.prix = prix;
    if (menu !== undefined) item.menu = menu;

    ecrireCarte(carte, { action: 'modification', id: item.id, avant, apres: { on: item.on, nom: item.nom, prix: item.prix, menu: item.menu } });
    res.json(item);
});

// Ajouter un produit qui n'est pas dans la proposition.
app.post('/api/items', (req, res) => {
    const carte = lireCarte();
    const { menu, nom, prix } = req.body;
    if (!carte.menus.some(m => m.id === menu)) return res.status(400).json({ error: 'Menu inconnu' });
    if (!nomValide(nom)) return res.status(400).json({ error: 'Nom vide' });
    if (!prixValide(prix)) return res.status(400).json({ error: 'Prix invalide' });

    const numero = Math.max(0, ...carte.items.filter(i => i.decision === 'ajout').map(i => Number(i.id.split('-')[1]))) + 1;
    const item = {
        id: `ajout-${numero}`, decision: 'ajout', menu, nom_carte: nom.trim(), nom_base: '', prix_cdf: prix,
        jours_vendus_12m: null, derniere_vente: '', raison: '', remarque: '',
        on: true, nom: nom.trim(), prix,
    };
    carte.items.push(item);
    ecrireCarte(carte, { action: 'ajout', id: item.id, apres: { nom: item.nom, prix, menu } });
    res.status(201).json(item);
});

// Supprimer un produit ajouté (les produits de la caisse se retirent de la carte, ils ne se suppriment pas).
app.delete('/api/items/:id', (req, res) => {
    const carte = lireCarte();
    const item = carte.items.find(i => String(i.id) === req.params.id);
    if (!item) return res.status(404).json({ error: 'Produit introuvable' });
    if (item.decision !== 'ajout') return res.status(400).json({ error: 'Seuls les produits ajoutés se suppriment' });

    carte.items = carte.items.filter(i => i !== item);
    ecrireCarte(carte, { action: 'suppression', id: item.id, avant: { nom: item.nom, prix: item.prix, menu: item.menu } });
    res.status(204).end();
});

// La carte retenue, menu par menu, à ouvrir dans un tableur.
app.get('/carte.csv', (req, res) => {
    const carte = lireCarte();
    const csv = s => `"${String(s).replace(/"/g, '""')}"`;
    const lignes = ['groupe;menu;produit;prix_cdf;fiche'];
    for (const groupe of carte.groupes) {
        for (const menu of carte.menus.filter(m => m.groupe === groupe)) {
            for (const i of carte.items.filter(i => i.menu === menu.id && i.on)) {
                lignes.push([csv(groupe), csv(menu.nom), csv(i.nom), i.prix, i.decision === 'ajout' ? '' : i.id].join(';'));
            }
        }
    }
    res.type('text/csv; charset=utf-8').attachment('carte.csv').send('﻿' + lignes.join('\n'));
});

app.listen(PORT, HOST, () => {
    console.log(`Carte : http://${HOST}:${PORT} (données dans ${DATA_DIR})`);
});
