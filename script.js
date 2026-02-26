// State
let members = [];
let nextId = 1;

// Config
const config = {
    nodeWidth: 240,
    nodeHeight: 140, // Increased to account for new padding and shadow bounds
    siblingSpacing: 50,
    levelSpacing: 140,
    canvasCenter: 5000
};

// Viewport State
let scale = 1;
let translateX = 0;
let translateY = 0;
let isPanning = false;
let startX, startY;

// DOM Elements
const treeContainer = document.getElementById('tree-container');
const viewport = document.getElementById('tree-viewport');
const svg = document.getElementById('tree-svg');
const nodesContainer = document.getElementById('tree-nodes');

// Modals
const formModal = document.getElementById('member-form-modal');
const detailsModal = document.getElementById('member-details-modal');

// Init
function init() {
    loadFromStorage();
    setupPanZoom();
    setupButtons();
    setupForms();
    centerView();
    // small delay to allow CSS to load before calculating widths
    setTimeout(() => {
        renderTree();
    }, 50);
}

function loadFromStorage() {
    const storedMembers = localStorage.getItem('familyTreeMembers');
    if (storedMembers) {
        try {
            members = JSON.parse(storedMembers);
            nextId = members.length > 0 ? Math.max(...members.map(m => m.id)) + 1 : 1;
        } catch (e) { console.error("Could not parse members", e); }
    }
}

// -------------------------------------------------------------
// Core Graphics (Pan & Zoom)
// -------------------------------------------------------------

function setupPanZoom() {
    viewport.addEventListener('mousedown', (e) => {
        if (e.target.closest('.tree-node') || e.target.closest('.floating-toolbar')) return;
        isPanning = true;
        startX = e.clientX - translateX;
        startY = e.clientY - translateY;
        viewport.style.cursor = 'grabbing';
    });

    window.addEventListener('mousemove', (e) => {
        if (!isPanning) return;
        translateX = e.clientX - startX;
        translateY = e.clientY - startY;
        updateTransform();
    });

    window.addEventListener('mouseup', () => {
        isPanning = false;
        viewport.style.cursor = 'grab';
    });

    window.addEventListener('mouseleave', () => {
        isPanning = false;
        viewport.style.cursor = 'grab';
    });

    viewport.addEventListener('wheel', (e) => {
        e.preventDefault();
        const zoomSensitivity = 0.001;
        const delta = -e.deltaY * zoomSensitivity;
        let newScale = scale * (1 + delta);

        newScale = Math.max(0.2, Math.min(newScale, 3));

        const rect = viewport.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        translateX = x - (x - translateX) * (newScale / scale);
        translateY = y - (y - translateY) * (newScale / scale);
        scale = newScale;

        updateTransform();
    }, { passive: false });
}

function updateTransform() {
    treeContainer.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;
}

function centerView() {
    const vpBox = viewport.getBoundingClientRect();
    scale = 1;
    translateX = vpBox.width / 2 - config.canvasCenter;
    translateY = 100; // Top padding
    updateTransform();
}

document.getElementById('zoom-in-btn').addEventListener('click', () => { scale = Math.min(scale * 1.3, 3); updateTransform(); });
document.getElementById('zoom-out-btn').addEventListener('click', () => { scale = Math.max(scale / 1.3, 0.2); updateTransform(); });
document.getElementById('reset-view-btn').addEventListener('click', centerView);

// -------------------------------------------------------------
// Tree Layout & Rendering
// -------------------------------------------------------------

function renderTree() {
    svg.innerHTML = '';
    nodesContainer.innerHTML = '';

    const addRootBtn = document.getElementById('add-root-btn');
    const divider = document.getElementById('toolbar-divider');

    if (members.length === 0) {
        addRootBtn.style.display = 'inline-flex';
        divider.classList.add('hidden');
        return;
    } else {
        addRootBtn.style.display = 'none';
        divider.classList.remove('hidden');
    }

    const rootNodes = members.filter(m => !m.parentId);
    let currentX = config.canvasCenter;

    rootNodes.forEach(root => {
        const subtreeWidth = calculateSubtreeWidth(root);
        layoutNode(root, currentX, 150);
        currentX += subtreeWidth + config.siblingSpacing * 2;
    });

    drawLinesAndNodes();
}

function calculateSubtreeWidth(node) {
    node.children = members.filter(m => m.parentId === node.id);
    if (node.children.length === 0) {
        node.width = config.nodeWidth;
        return node.width;
    }

    let totalWidth = 0;
    node.children.forEach((child, index) => {
        totalWidth += calculateSubtreeWidth(child);
        if (index < node.children.length - 1) {
            totalWidth += config.siblingSpacing;
        }
    });

    node.width = Math.max(config.nodeWidth, totalWidth);
    return node.width;
}

function layoutNode(node, xCenter, yTop) {
    node.x = xCenter;
    node.y = yTop;

    if (node.children && node.children.length > 0) {
        let childXStart = xCenter - (node.width / 2);

        node.children.forEach(child => {
            let childCenter = childXStart + (child.width / 2);
            layoutNode(child, childCenter, yTop + config.nodeHeight + config.levelSpacing);
            childXStart += child.width + config.siblingSpacing;
        });
    }
}

function drawLinesAndNodes() {
    members.forEach((node, index) => {
        // Delay animation slightly based on node index or depth for a cascading effect
        const animDelay = (index % 10) * 0.05;

        // Draw Line from parent
        if (node.parentId) {
            const parent = members.find(m => m.id === node.parentId);
            if (parent) {
                const startX = parent.x;
                const startY = parent.y + (config.nodeHeight / 2) - 20;
                const endX = node.x;
                const endY = node.y - (config.nodeHeight / 2) + 20;

                const midY = (startY + endY) / 2;
                const pathData = `M ${startX} ${startY} C ${startX} ${midY}, ${endX} ${midY}, ${endX} ${endY}`;

                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                path.setAttribute('d', pathData);
                path.style.animationDelay = `${animDelay}s`;
                svg.appendChild(path);
            }
        }

        // Draw Node
        const div = document.createElement('div');
        div.className = 'tree-node';
        div.style.left = `${node.x}px`;
        div.style.top = `${node.y}px`;
        div.style.animationDelay = `${animDelay}s`;

        const isDead = node.deathYear && node.deathYear !== "";
        const isFemale = node.gender === 'female';

        let iconClass = 'fa-user-tie';
        if (isFemale) iconClass = 'fa-user';
        if (node.title && node.title.includes('دكتور')) iconClass = 'fa-user-doctor';
        if (node.title && node.title.includes('مهندس')) iconClass = 'fa-hard-hat';
        if (node.title && node.title.includes('الشيخ')) iconClass = 'fa-book-quran';

        let avatarClass = `node-avatar ${isFemale ? 'female' : ''} ${isDead ? 'dead' : ''}`;

        let datesStr = node.birthYear ? node.birthYear : 'غير معروف';
        if (isDead) datesStr += ` - ${node.deathYear}`;
        else if (node.birthYear) datesStr = `مواليد ${datesStr}`;

        div.innerHTML = `
            <div class="${avatarClass}"><i class="fa-solid ${iconClass}"></i></div>
            <div class="node-name">${node.name}</div>
            ${node.title ? `<div class="node-title">${node.title}</div>` : ''}
            <div class="node-dates">${datesStr}</div>
        `;

        div.addEventListener('click', () => openDetails(node));

        nodesContainer.appendChild(div);
    });
}

// -------------------------------------------------------------
// Forms and Interactions
// -------------------------------------------------------------

function setupButtons() {
    document.getElementById('add-root-btn').addEventListener('click', () => {
        openForm(null);
    });

    document.querySelectorAll('.close-btn, .cancel-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            formModal.classList.add('hidden');
            detailsModal.classList.add('hidden');
        });
    });
}

function setupForms() {
    const form = document.getElementById('member-form');
    form.addEventListener('submit', (e) => {
        e.preventDefault();
        saveMember();
    });
}

function openForm(parentId = null, editMember = null) {
    detailsModal.classList.add('hidden');
    formModal.classList.remove('hidden');

    document.getElementById('member-form').reset();
    document.getElementById('member-parent-id').value = parentId || "";

    if (editMember) {
        document.getElementById('form-modal-title').innerText = "تعديل بيانات الفرد";
        document.getElementById('member-id').value = editMember.id;
        document.getElementById('member-name').value = editMember.name || "";
        document.getElementById('member-title').value = editMember.title || "";
        document.getElementById('member-birth').value = editMember.birthYear || "";
        document.getElementById('member-death').value = editMember.deathYear || "";
        document.getElementById('member-gender').value = editMember.gender || "male";
        document.getElementById('member-bio').value = editMember.bio || "";
    } else {
        document.getElementById('form-modal-title').innerText = "إضافة مسجل جديد";
        document.getElementById('member-id').value = "";
    }
}

function saveMember() {
    const idVal = document.getElementById('member-id').value;
    const parentIdVal = document.getElementById('member-parent-id').value;

    const data = {
        name: document.getElementById('member-name').value,
        title: document.getElementById('member-title').value,
        birthYear: document.getElementById('member-birth').value,
        deathYear: document.getElementById('member-death').value,
        gender: document.getElementById('member-gender').value,
        bio: document.getElementById('member-bio').value,
    };

    if (idVal) {
        const member = members.find(m => m.id == idVal);
        Object.assign(member, data);
    } else {
        data.id = nextId++;
        data.parentId = parentIdVal === "" ? null : parseInt(parentIdVal);
        members.push(data);
    }

    saveToStorage();
    formModal.classList.add('hidden');
    renderTree();
    showToast(idVal ? "تم تحديث بيانات الفرد بنجاح" : "تمت إضافة سجل جديد بنجاح", "success");
}

async function deleteMember(id) {
    const idsToDelete = [id];

    function findChildren(parentId) {
        const children = members.filter(m => m.parentId === parentId);
        children.forEach(c => {
            idsToDelete.push(c.id);
            findChildren(c.id);
        });
    }
    findChildren(id);

    const msg = idsToDelete.length > 1
        ? `هل أنت متأكد من حذف هذا السجل وحذف ${idsToDelete.length - 1} من المرتبطين به؟ لا يمكن التراجع.`
        : `هل أنت متأكد من حذف هذا السجل بشكل نهائي؟`;

    const confirmed = await showConfirm("تأكيد الحذف", msg);

    if (confirmed) {
        members = members.filter(m => !idsToDelete.includes(m.id));

        if (members.length === 0) {
            nextId = 1;
            centerView();
        }

        saveToStorage();
        detailsModal.classList.add('hidden');
        renderTree();
        showToast("تم حذف السجل بنجاح", "info");
    }
}

function openDetails(node) {
    detailsModal.classList.remove('hidden');

    document.getElementById('detail-name').innerText = node.name;
    document.getElementById('detail-title').innerText = node.title || "فرد من العائلة";

    let datesStr = node.birthYear ? node.birthYear : 'سنة الميلاد غير معروفة';
    if (node.deathYear) datesStr += ` - ${node.deathYear}`;
    document.getElementById('detail-dates').innerText = datesStr;

    document.getElementById('detail-bio').innerText = node.bio || "لا توجد تفاصيل إضافية مسجلة.";

    const isFemale = node.gender === 'female';
    const isDead = node.deathYear && node.deathYear !== "";

    let iconClass = 'fa-user-tie';
    if (isFemale) iconClass = 'fa-user';
    if (node.title && node.title.includes('دكتور')) iconClass = 'fa-user-doctor';
    if (node.title && node.title.includes('مهندس')) iconClass = 'fa-hard-hat';
    if (node.title && node.title.includes('الشيخ')) iconClass = 'fa-book-quran';
    document.getElementById('detail-icon').className = `fa-solid ${iconClass}`;

    const avatarEl = document.getElementById('detail-avatar');
    avatarEl.className = `details-avatar ${isFemale ? 'female' : ''} ${isDead ? 'dead' : ''}`;

    const btnAdd = document.getElementById('btn-add-child');
    const btnEdit = document.getElementById('btn-edit-member');
    const btnDelete = document.getElementById('btn-delete-member');

    replaceButton(btnAdd, () => openForm(node.id, null));
    replaceButton(btnEdit, () => openForm(node.parentId, node));
    replaceButton(btnDelete, () => deleteMember(node.id));
}

function replaceButton(oldBtn, clickHandler) {
    const newBtn = oldBtn.cloneNode(true);
    oldBtn.parentNode.replaceChild(newBtn, oldBtn);
    newBtn.addEventListener('click', clickHandler);
}

function saveToStorage() {
    localStorage.setItem('familyTreeMembers', JSON.stringify(members));
}

// -------------------------------------------------------------
// UI Helpers (Toast & Confirm)
// -------------------------------------------------------------

function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    let icon = 'fa-check-circle';
    if (type === 'error') icon = 'fa-circle-xmark';
    if (type === 'info') icon = 'fa-circle-info';

    toast.innerHTML = `<i class="fa-solid ${icon}"></i> <span>${message}</span>`;
    container.appendChild(toast);

    // Trigger reflow & show
    setTimeout(() => toast.classList.add('show'), 10);

    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 400); // Wait for transition
    }, 3000);
}

function showConfirm(title, message) {
    return new Promise((resolve) => {
        const modal = document.getElementById('confirm-modal');
        document.getElementById('confirm-title').innerText = title;
        document.getElementById('confirm-message').innerText = message;

        const btnYes = document.getElementById('btn-confirm-yes');
        const btnNo = document.getElementById('btn-confirm-no');

        modal.classList.remove('hidden');

        const cleanup = () => {
            modal.classList.add('hidden');
            btnYes.removeEventListener('click', onYes);
            btnNo.removeEventListener('click', onNo);
        };

        const onYes = () => { cleanup(); resolve(true); };
        const onNo = () => { cleanup(); resolve(false); };

        btnYes.addEventListener('click', onYes);
        btnNo.addEventListener('click', onNo);
    });
}

// Start
init();
