// La carte : l'accueil montre une tuile par menu, un menu montre ses produits.
// Tout se modifie dans un tiroir qui monte du bas et s'enregistre tout de suite.

// Les icônes, au trait (dessins de Lucide).
const ICONES = {
  retour: '<path d="m15 18-6-6 6-6"/>',
  crayon: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  croix: '<path d="M18 6 6 18M6 6l12 12"/>',
};
const icone = nom => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[nom]}</svg>`;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const lirePrix = s => { const n = parseInt(String(s).replace(/\D/g, ''), 10); return Number.isNaN(n) ? null : n; };
const dateFr = d => d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '';
const sansCasse = s => s.toLowerCase().replace(/['’]/g, '');

const app = document.getElementById('app');
const fenetre = document.getElementById('fenetre');
let carte = null;
let filtre = 'carte';

// ─── Serveur ───

let minuteurToast;
function toast(message, erreur = false) {
  const t = document.getElementById('toast');
  t.textContent = message;
  t.className = 'toast show' + (erreur ? ' erreur' : '');
  clearTimeout(minuteurToast);
  minuteurToast = setTimeout(() => t.classList.remove('show'), 2200);
}

async function api(method, url, body) {
  const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!res.ok) {
    const message = (await res.json().catch(() => ({}))).error || `Erreur ${res.status}`;
    toast(message, true);
    throw new Error(message);
  }
  return res.status === 204 ? null : res.json();
}

// ─── Les vues ───

const menuDe = id => carte.menus.find(m => m.id === id);
const produitsDe = id => carte.items.filter(i => i.menu === id);
const RANG = { carte: 0, ajout: 0, 'à confirmer': 1, retirer: 2 };
const ordre = (a, b) => RANG[a.decision] - RANG[b.decision] || (b.jours_vendus_12m ?? -1) - (a.jours_vendus_12m ?? -1);

function afficher() {
  const m = location.hash.match(/^#\/m\/(.+)$/);
  if (m && menuDe(decodeURIComponent(m[1]))) vueMenu(menuDe(decodeURIComponent(m[1])));
  else vueAccueil();
}

function vueAccueil() {
  const total = carte.items.filter(i => i.on).length;
  let html = `<div class="tete-page"><h1>La carte</h1><span class="total num">${total} produits</span></div>`;
  for (const groupe of carte.groupes) {
    html += `<section class="groupe"><span class="label">${esc(groupe)}</span><div class="menus">`;
    for (const menu of carte.menus.filter(m => m.groupe === groupe)) {
      const produits = produitsDe(menu.id);
      html += `<a class="tuile" href="#/m/${encodeURIComponent(menu.id)}">
        <b>${esc(menu.nom)}</b>
        <span class="compte"><strong>${produits.filter(i => i.on).length}<small>/ ${produits.length}</small></strong></span>
      </a>`;
    }
    html += `<button class="tuile ajouter" data-action="nouveau-menu" data-groupe="${esc(groupe)}">${icone('plus')}Menu</button></div></section>`;
  }
  html += `<a class="propulse" href="https://corporus-software.com" target="_blank" rel="noreferrer"><span>Propulsé par</span><img src="/img/corporus-logo.png" alt="Corporus" /></a>`;
  app.innerHTML = html;
}

function vueMenu(menu) {
  const produits = produitsDe(menu.id).sort(ordre);
  const sur = produits.filter(i => i.on), hors = produits.filter(i => !i.on);
  const liste = filtre === 'carte' ? sur : hors;
  app.innerHTML = `
    <div class="retour">
      <a class="icone-btn nu" href="#/" aria-label="Retour">${icone('retour')}</a>
      <h1>${esc(menu.nom)}</h1>
      <button class="icone-btn" data-action="modifier-menu" aria-label="Modifier le menu">${icone('crayon')}</button>
    </div>
    <div class="seg" role="tablist">
      <button class="${filtre === 'carte' ? 'on' : ''}" data-filtre="carte">Sur la carte <span class="n">${sur.length}</span></button>
      <button class="${filtre === 'hors' ? 'on' : ''}" data-filtre="hors">Hors carte <span class="n">${hors.length}</span></button>
    </div>
    <div class="carte lignes">
      ${liste.length ? liste.map(ligne).join('') : '<p class="vide">Aucun produit</p>'}
    </div>
    <button class="btn ghost bloc ajouter-produit" data-action="nouveau-produit">${icone('plus')}Produit</button>`;
}

function ligne(i) {
  const badges = [];
  if (i.decision === 'à confirmer') badges.push('<span class="badge confirmer">À confirmer</span>');
  if (i.decision === 'retirer') badges.push('<span class="badge">Retiré</span>');
  if (i.decision === 'ajout') badges.push('<span class="badge ajout">Ajouté</span>');
  if (i.raison.startsWith('nouveau')) badges.push('<span class="badge nouveau">Nouveau</span>');
  return `<div class="ligne ${i.on ? '' : 'off'}" data-item="${esc(i.id)}">
    <div class="quoi"><b>${esc(i.nom)}</b>${badges.length ? `<span class="badges">${badges.join('')}</span>` : ''}</div>
    <span class="prix">${fmt(i.prix)}<small>CDF</small></span>
    <label class="interrupteur" aria-label="Sur la carte"><input type="checkbox" data-bascule="${esc(i.id)}" ${i.on ? 'checked' : ''}><i></i></label>
  </div>`;
}

// ─── Le tiroir ───

function ouvrir(titre, corps, surEnvoi, surSupprimer) {
  fenetre.innerHTML = `<div class="voile"><div class="fenetre" role="dialog" aria-modal="true" aria-label="${esc(titre)}">
    <div class="tete"><h2>${esc(titre)}</h2><button type="button" class="icone-btn nu" data-fermer aria-label="Fermer">${icone('croix')}</button></div>
    <form novalidate>${corps}</form>
  </div></div>`;
  const form = fenetre.querySelector('form');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const bouton = form.querySelector('button[type=submit], button:not([type])');
    bouton.disabled = true;
    try { await surEnvoi(form); } catch { bouton.disabled = false; }
  });
  form.querySelector('[data-supprimer]')?.addEventListener('click', async e => {
    e.target.disabled = true;
    try { await surSupprimer(); } catch { e.target.disabled = false; }
  });
  fenetre.querySelector('.voile').addEventListener('mousedown', e => { if (e.target.classList.contains('voile')) fermer(); });
  fenetre.querySelector('[data-fermer]').addEventListener('click', fermer);
}

function fermer() { fenetre.innerHTML = ''; }

// Une création : le curseur va dans le nom. Pas pour une fiche, le clavier du téléphone cacherait tout.
function ouvrirEtSaisir(titre, corps, surEnvoi) {
  ouvrir(titre, corps, surEnvoi);
  fenetre.querySelector('input[name=nom]').focus({ preventScroll: true });
}

function choixMenus(choisi) {
  return carte.groupes.map(g => `<optgroup label="${esc(g)}">${carte.menus.filter(m => m.groupe === g)
    .map(m => `<option value="${esc(m.id)}" ${m.id === choisi ? 'selected' : ''}>${esc(m.nom)}</option>`).join('')}</optgroup>`).join('');
}

function choixGroupes(choisi) {
  return carte.groupes.map(g => `<option ${g === choisi ? 'selected' : ''}>${esc(g)}</option>`).join('');
}

function champsProduit(nom, menu, prix) {
  return `<label class="champ"><span>Nom</span><input class="input" name="nom" value="${esc(nom)}" autocomplete="off" required></label>
    <div class="grille-champs">
      <label class="champ"><span>Menu</span><select class="select" name="menu">${choixMenus(menu)}</select></label>
      <label class="champ"><span>Prix</span><span class="prix-champ"><input class="input num" name="prix" value="${prix === '' ? '' : fmt(prix)}" inputmode="numeric" autocomplete="off" required><i>CDF</i></span></label>
    </div>`;
}

function lireProduit(form) {
  const nom = form.nom.value.trim(), prix = lirePrix(form.prix.value);
  if (!nom) { toast('Nom vide', true); throw new Error('nom'); }
  if (prix === null) { toast('Prix invalide', true); throw new Error('prix'); }
  return { nom, prix, menu: form.menu.value };
}

function ouvrirProduit(i) {
  const infos = [];
  if (i.decision !== 'ajout') {
    infos.push(`Vendu ${i.jours_vendus_12m} jour${i.jours_vendus_12m > 1 ? 's' : ''} sur 364${i.derniere_vente ? ` · dernière vente le ${dateFr(i.derniere_vente)}` : ''}`);
    infos.push(`Fiche ${esc(i.id)}${sansCasse(i.nom_base) !== sansCasse(i.nom) ? ` · « ${esc(i.nom_base)} » en caisse` : ''}`);
  }
  const avis = [i.decision !== 'carte' || i.raison.startsWith('taille') ? i.raison : '', i.remarque].filter(Boolean).join(' ; ');
  ouvrir(i.nom, `
    ${champsProduit(i.nom, i.menu, i.prix)}
    <label class="interrupteur"><input type="checkbox" name="on" ${i.on ? 'checked' : ''}><i></i>Sur la carte</label>
    ${infos.length ? `<div class="infos">${infos.map(t => `<span>${t}</span>`).join('')}</div>` : ''}
    ${avis ? `<p class="avis jaune">${esc(avis.charAt(0).toUpperCase() + avis.slice(1))}</p>` : ''}
    <div class="bas">
      ${i.decision === 'ajout' ? '<button type="button" class="btn danger" data-supprimer>Supprimer</button>' : ''}
      <button class="btn">Enregistrer</button>
    </div>`, async form => {
    const saisie = { ...lireProduit(form), on: form.on.checked };
    const patch = Object.fromEntries(Object.entries(saisie).filter(([k, v]) => v !== i[k]));
    if (!Object.keys(patch).length) { fermer(); return; }
    Object.assign(i, await api('PATCH', `/api/items/${encodeURIComponent(i.id)}`, patch));
    fermer(); afficher();
    toast(patch.menu ? `Déplacé vers ${menuDe(patch.menu).nom}` : 'Enregistré');
  }, async () => {
    await api('DELETE', `/api/items/${encodeURIComponent(i.id)}`);
    carte.items = carte.items.filter(x => x !== i);
    fermer(); afficher(); toast('Supprimé');
  });
}

function ouvrirNouveauProduit(menu) {
  ouvrirEtSaisir('Nouveau produit', `${champsProduit('', menu, '')}<div class="bas"><button class="btn">Ajouter</button></div>`, async form => {
    const item = await api('POST', '/api/items', lireProduit(form));
    carte.items.push(item);
    filtre = 'carte';
    fermer();
    if (item.menu !== menu) location.hash = `#/m/${encodeURIComponent(item.menu)}`; else afficher();
    toast('Ajouté');
  });
}

function champsMenu(nom, groupe) {
  return `<label class="champ"><span>Nom</span><input class="input" name="nom" value="${esc(nom)}" autocomplete="off" required></label>
    <label class="champ"><span>Groupe</span><select class="select" name="groupe">${choixGroupes(groupe)}</select></label>`;
}

function ouvrirMenu(menu) {
  const vide = produitsDe(menu.id).length === 0;
  ouvrir('Menu', `${champsMenu(menu.nom, menu.groupe)}
    <div class="bas">
      ${vide ? '<button type="button" class="btn danger" data-supprimer>Supprimer</button>' : ''}
      <button class="btn">Enregistrer</button>
    </div>`, async form => {
    const nom = form.nom.value.trim();
    if (!nom) { toast('Nom vide', true); throw new Error('nom'); }
    Object.assign(menu, await api('PATCH', `/api/menus/${encodeURIComponent(menu.id)}`, { nom, groupe: form.groupe.value }));
    fermer(); afficher(); toast('Enregistré');
  }, async () => {
    await api('DELETE', `/api/menus/${encodeURIComponent(menu.id)}`);
    carte.menus = carte.menus.filter(m => m !== menu);
    fermer(); location.hash = '#/'; toast('Menu supprimé');
  });
}

function ouvrirNouveauMenu(groupe) {
  ouvrirEtSaisir('Nouveau menu', `${champsMenu('', groupe)}<div class="bas"><button class="btn">Créer</button></div>`, async form => {
    const nom = form.nom.value.trim();
    if (!nom) { toast('Nom vide', true); throw new Error('nom'); }
    const menu = await api('POST', '/api/menus', { nom, groupe: form.groupe.value });
    carte.menus.push(menu);
    fermer(); filtre = 'carte'; location.hash = `#/m/${encodeURIComponent(menu.id)}`;
  });
}

// ─── Les gestes ───

app.addEventListener('click', e => {
  const cible = e.target.closest('[data-action], [data-filtre], .ligne');
  if (!cible || e.target.closest('.interrupteur')) return;
  const menu = menuDe(decodeURIComponent((location.hash.match(/^#\/m\/(.+)$/) || [])[1] || ''));
  if (cible.dataset.filtre) { filtre = cible.dataset.filtre; afficher(); return; }
  if (cible.dataset.action === 'nouveau-menu') ouvrirNouveauMenu(cible.dataset.groupe);
  if (cible.dataset.action === 'modifier-menu') ouvrirMenu(menu);
  if (cible.dataset.action === 'nouveau-produit') ouvrirNouveauProduit(menu.id);
  if (cible.classList.contains('ligne')) ouvrirProduit(carte.items.find(i => String(i.id) === cible.dataset.item));
});

app.addEventListener('change', async e => {
  const id = e.target.dataset.bascule;
  if (!id) return;
  const i = carte.items.find(x => String(x.id) === id);
  try {
    Object.assign(i, await api('PATCH', `/api/items/${encodeURIComponent(id)}`, { on: e.target.checked }));
    toast(i.on ? 'Sur la carte' : 'Hors carte');
  } catch { e.target.checked = i.on; return; }
  afficher();
});

document.addEventListener('keydown', e => { if (e.key === 'Escape' && fenetre.innerHTML) fermer(); });
window.addEventListener('hashchange', () => { filtre = 'carte'; fermer(); afficher(); window.scrollTo(0, 0); });

fetch('/api/carte')
  .then(res => res.json())
  .then(donnees => { carte = donnees; afficher(); })
  .catch(() => { app.innerHTML = '<p class="vide">Impossible de charger la carte</p>'; });
