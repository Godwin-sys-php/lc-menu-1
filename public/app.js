// État de l'application
let currentCategory = null;
let products = [];
let currentIndex = 0;

// Formatage du prix en francs congolais
function formatPrice(price) {
    const num = parseInt(price) || 0;
    return num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' FC';
}

// Afficher un toast
function showToast(message, isError = false) {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = 'toast' + (isError ? ' error' : '');
    toast.classList.add('show');
    setTimeout(() => toast.classList.remove('show'), 3000);
}

// Navigation entre écrans
function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    document.getElementById(screenId).classList.add('active');
}

function goHome() {
    currentCategory = null;
    products = [];
    showScreen('home-screen');
    loadStats();
}

function goToMode() {
    showScreen('mode-screen');
}

// Charger les stats pour l'écran d'accueil
async function loadStats() {
    try {
        const res = await fetch('/api/stats');
        const stats = await res.json();

        document.querySelector('[data-category="boissons"] .category-stats').textContent =
            `${stats.boissons.total} produits`;
        document.querySelector('[data-category="cigarettes"] .category-stats').textContent =
            `${stats.cigarettes.total} produits`;
        document.querySelector('[data-category="plats"] .category-stats').textContent =
            `${stats.plats.total} produits`;
    } catch (e) {
        console.error('Erreur chargement stats:', e);
    }
}

// Sélectionner une catégorie
async function selectCategory(category) {
    currentCategory = category;
    const categoryNames = {
        boissons: 'Boissons',
        cigarettes: 'Cigarettes',
        plats: 'Plats'
    };

    document.getElementById('mode-title').textContent = categoryNames[category];
    document.getElementById('table-title').textContent = categoryNames[category] + ' - Mode Tableau';

    try {
        const res = await fetch(`/api/products/${category}`);
        products = await res.json();
        showScreen('mode-screen');
    } catch (e) {
        showToast('Erreur de chargement', true);
    }
}

// Mode Un à Un
function startOneByOne() {
    currentIndex = 0;
    showScreen('one-by-one-screen');
    displayCurrentProduct();
}

function displayCurrentProduct() {
    if (products.length === 0) return;

    const product = products[currentIndex];
    const card = document.querySelector('.product-card-large');
    const deleteBtn = document.getElementById('obo-delete-btn');

    document.getElementById('obo-name').textContent = product.name;
    document.getElementById('obo-suggested').textContent = product.suggested_name;
    document.getElementById('obo-price').textContent = formatPrice(product.price);
    document.getElementById('obo-input').value = product.last_name;

    // Mettre à jour l'état de suppression
    if (product.a_supprimer) {
        card.classList.add('is-deleted');
        deleteBtn.innerHTML = '<span class="delete-icon">↩️</span> Restaurer ce produit';
        deleteBtn.classList.add('btn-restore');
        deleteBtn.classList.remove('btn-delete');
    } else {
        card.classList.remove('is-deleted');
        deleteBtn.innerHTML = '<span class="delete-icon">🗑️</span> Supprimer ce produit';
        deleteBtn.classList.remove('btn-restore');
        deleteBtn.classList.add('btn-delete');
    }

    // Mettre à jour la barre de progression
    const progress = ((currentIndex + 1) / products.length) * 100;
    document.getElementById('progress-fill').style.width = progress + '%';
    document.getElementById('progress-text').textContent = `${currentIndex + 1}/${products.length}`;
}

function useSuggested() {
    const product = products[currentIndex];
    document.getElementById('obo-input').value = product.suggested_name;
}

async function confirmAndNext() {
    const newName = document.getElementById('obo-input').value.trim();
    if (!newName) {
        showToast('Veuillez entrer un nom', true);
        return;
    }

    try {
        await fetch(`/api/products/${currentCategory}/${currentIndex}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ last_name: newName })
        });

        products[currentIndex].last_name = newName;
        showToast('Enregistré !');

        if (currentIndex < products.length - 1) {
            currentIndex++;
            displayCurrentProduct();
        } else {
            showToast('Tous les produits ont été traités !');
        }
    } catch (e) {
        showToast('Erreur de sauvegarde', true);
    }
}

function prevProduct() {
    if (currentIndex > 0) {
        currentIndex--;
        displayCurrentProduct();
    }
}

function nextProduct() {
    if (currentIndex < products.length - 1) {
        currentIndex++;
        displayCurrentProduct();
    }
}

// Soft delete - Mode Un à Un
async function toggleDeleteOneByOne() {
    try {
        const res = await fetch(`/api/products/${currentCategory}/${currentIndex}`, {
            method: 'DELETE'
        });
        const data = await res.json();

        products[currentIndex].a_supprimer = data.deleted;
        displayCurrentProduct();

        if (data.deleted) {
            showToast('Produit marqué pour suppression');
        } else {
            showToast('Produit restauré');
        }
    } catch (e) {
        showToast('Erreur', true);
    }
}

// Soft delete - Mode Tableau
async function toggleDeleteFromTable(idx) {
    try {
        const res = await fetch(`/api/products/${currentCategory}/${idx}`, {
            method: 'DELETE'
        });
        const data = await res.json();

        products[idx].a_supprimer = data.deleted;
        renderTable();

        if (data.deleted) {
            showToast('Produit marqué pour suppression');
        } else {
            showToast('Produit restauré');
        }
    } catch (e) {
        showToast('Erreur', true);
    }
}

// Mode Tableau
function startTable() {
    showScreen('table-screen');
    renderTable();
}

function renderTable() {
    const tbody = document.getElementById('table-body');
    tbody.innerHTML = '';

    products.forEach((product, idx) => {
        const tr = document.createElement('tr');
        if (product.a_supprimer) {
            tr.classList.add('deleted');
        }

        const deleteBtn = product.a_supprimer
            ? `<button class="btn btn-small btn-restore" onclick="toggleDeleteFromTable(${idx})">↩️</button>`
            : `<button class="btn btn-small btn-delete" onclick="toggleDeleteFromTable(${idx})">🗑️</button>`;

        tr.innerHTML = `
            <td class="name-col">${escapeHtml(product.name)}</td>
            <td class="suggested-col">${escapeHtml(product.suggested_name)}</td>
            <td>
                <input type="text"
                       id="table-input-${idx}"
                       value="${escapeHtml(product.last_name)}"
                       onchange="saveFromTable(${idx})"
                       ${product.a_supprimer ? 'disabled' : ''}>
            </td>
            <td class="price-col">${formatPrice(product.price)}</td>
            <td class="actions-cell">
                <button class="btn btn-small btn-save" onclick="saveFromTable(${idx})" ${product.a_supprimer ? 'disabled' : ''}>
                    Sauver
                </button>
                ${deleteBtn}
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text || '';
    return div.innerHTML;
}

async function saveFromTable(idx) {
    const input = document.getElementById(`table-input-${idx}`);
    const newName = input.value.trim();

    if (!newName) {
        showToast('Le nom ne peut pas être vide', true);
        return;
    }

    try {
        await fetch(`/api/products/${currentCategory}/${idx}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ last_name: newName })
        });

        products[idx].last_name = newName;
        showToast('Enregistré !');
    } catch (e) {
        showToast('Erreur de sauvegarde', true);
    }
}

// Initialisation
document.addEventListener('DOMContentLoaded', () => {
    // Event listeners pour les cartes de catégories
    document.querySelectorAll('.category-card').forEach(card => {
        card.addEventListener('click', () => {
            selectCategory(card.dataset.category);
        });
    });

    // Raccourci clavier pour le mode un à un
    document.addEventListener('keydown', (e) => {
        if (document.getElementById('one-by-one-screen').classList.contains('active')) {
            if (e.key === 'Enter' && !e.shiftKey) {
                confirmAndNext();
            } else if (e.key === 'ArrowLeft') {
                prevProduct();
            } else if (e.key === 'ArrowRight') {
                nextProduct();
            }
        }
    });

    loadStats();
});
