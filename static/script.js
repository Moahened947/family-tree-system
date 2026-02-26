// ─────────────────────────────────────────────
// State
// ─────────────────────────────────────────────
let currentUser = null;
let members = [];
let currentRequestType = 'new_birth';

const config = {
    nodeWidth: 210,
    nodeHeight: 145,
    siblingSpacing: 55,
    levelSpacing: 150,
    canvasCenter: 5000
};

let scale = 1, translateX = 0, translateY = 0;
let isPanning = false, startX, startY;

// DOM
const treeContainer = document.getElementById('tree-container');
const viewport = document.getElementById('tree-viewport');
const svg = document.getElementById('tree-svg');
const nodesContainer = document.getElementById('tree-nodes');
const formModal = document.getElementById('member-form-modal');
const detailsModal = document.getElementById('member-details-modal');

// ─────────────────────────────────────────────
// Bootstrap
// ─────────────────────────────────────────────
async function init() {
    const user = await checkAuth();
    if (!user) { window.location.href = '/'; return; }

    currentUser = user;
    applyRoleUI();
    setupPanZoom();
    setupModalClosers();
    setupMemberForm();
    centerView();
    await fetchAndRenderTree();

    if (user.role === 'admin') {
        startPendingPoller();
    }
}

async function checkAuth() {
    try {
        const res = await fetch('/api/auth/me', { credentials: 'include' });
        const data = await res.json();
        return data.user || null;
    } catch { return null; }
}

function applyRoleUI() {
    document.getElementById('user-fullname').textContent = currentUser.full_name;
    const roleBadge = document.getElementById('user-role-badge');
    if (currentUser.role === 'admin') {
        roleBadge.textContent = 'مدير النظام';
        roleBadge.classList.remove('user');
        document.getElementById('add-root-btn').classList.remove('hidden');
        document.getElementById('admin-divider').classList.remove('hidden');
        document.getElementById('admin-notifications-btn').classList.remove('hidden');
        // Replace user request with "my requests" view for admin
        document.getElementById('user-request-btn').innerHTML = '<i class="fa-solid fa-bell"></i> الطلبات';
        document.getElementById('user-request-btn').onclick = openAdminRequests;
    } else {
        roleBadge.textContent = 'عضو';
        roleBadge.classList.add('user');
        document.getElementById('user-request-btn').onclick = openUserRequest;
    }
}

// ─────────────────────────────────────────────
// Pan & Zoom
// ─────────────────────────────────────────────
function setupPanZoom() {
    // ── Mouse ──
    viewport.addEventListener('mousedown', e => {
        if (e.target.closest('.tree-node') || e.target.closest('.floating-toolbar')) return;
        isPanning = true;
        startX = e.clientX - translateX;
        startY = e.clientY - translateY;
        viewport.style.cursor = 'grabbing';
    });
    window.addEventListener('mousemove', e => {
        if (!isPanning) return;
        translateX = e.clientX - startX;
        translateY = e.clientY - startY;
        updateTransform();
    });
    window.addEventListener('mouseup', () => { isPanning = false; viewport.style.cursor = 'grab'; });
    window.addEventListener('mouseleave', () => { isPanning = false; });
    viewport.addEventListener('wheel', e => {
        e.preventDefault();
        const delta = -e.deltaY * 0.001;
        let ns = scale * (1 + delta);
        ns = Math.max(0.2, Math.min(ns, 3));
        const rect = viewport.getBoundingClientRect();
        const x = e.clientX - rect.left, y = e.clientY - rect.top;
        translateX = x - (x - translateX) * (ns / scale);
        translateY = y - (y - translateY) * (ns / scale);
        scale = ns;
        updateTransform();
    }, { passive: false });

    // ── Touch: single finger pan + two finger pinch-zoom ──
    let lastTouches = null;
    let touchStartX = 0, touchStartY = 0;
    let touchTransX = 0, touchTransY = 0;
    let pinchStartDist = 0, pinchStartScale = 1;
    let isTouchPanning = false;

    function getTouchDist(t) {
        const dx = t[0].clientX - t[1].clientX;
        const dy = t[0].clientY - t[1].clientY;
        return Math.hypot(dx, dy);
    }
    function getTouchMidpoint(t) {
        return {
            x: (t[0].clientX + t[1].clientX) / 2,
            y: (t[0].clientY + t[1].clientY) / 2
        };
    }

    viewport.addEventListener('touchstart', e => {
        e.preventDefault();
        lastTouches = e.touches;
        if (e.touches.length === 1) {
            // Single finger — pan
            if (e.target.closest('.tree-node')) return;
            isTouchPanning = true;
            touchStartX = e.touches[0].clientX - translateX;
            touchStartY = e.touches[0].clientY - translateY;
        } else if (e.touches.length === 2) {
            // Two fingers — pinch
            isTouchPanning = false;
            pinchStartDist = getTouchDist(e.touches);
            pinchStartScale = scale;
            touchTransX = translateX;
            touchTransY = translateY;
        }
    }, { passive: false });

    viewport.addEventListener('touchmove', e => {
        e.preventDefault();
        if (e.touches.length === 1 && isTouchPanning) {
            translateX = e.touches[0].clientX - touchStartX;
            translateY = e.touches[0].clientY - touchStartY;
            updateTransform();
        } else if (e.touches.length === 2) {
            const dist = getTouchDist(e.touches);
            let ns = pinchStartScale * (dist / pinchStartDist);
            ns = Math.max(0.2, Math.min(ns, 3));
            const mid = getTouchMidpoint(e.touches);
            const rect = viewport.getBoundingClientRect();
            const ox = mid.x - rect.left, oy = mid.y - rect.top;
            translateX = ox - (ox - touchTransX) * (ns / pinchStartScale);
            translateY = oy - (oy - touchTransY) * (ns / pinchStartScale);
            scale = ns;
            updateTransform();
        }
    }, { passive: false });

    viewport.addEventListener('touchend', e => {
        if (e.touches.length === 0) isTouchPanning = false;
        // If it was a tap on a node — handled by click
    }, { passive: true });

    document.getElementById('zoom-in-btn').onclick = () => { scale = Math.min(scale * 1.25, 3); updateTransform(); };
    document.getElementById('zoom-out-btn').onclick = () => { scale = Math.max(scale / 1.25, 0.2); updateTransform(); };
    document.getElementById('reset-view-btn').onclick = centerView;
}

function updateTransform() {
    treeContainer.style.transform = `translate(${translateX}px, ${translateY}px) scale(${scale})`;
}
function centerView() {
    const vp = viewport.getBoundingClientRect();
    scale = 1;
    translateX = vp.width / 2 - config.canvasCenter;
    translateY = 80;
    updateTransform();
}

// ─────────────────────────────────────────────
// Tree Layout & Render
// ─────────────────────────────────────────────
async function fetchAndRenderTree() {
    try {
        const res = await fetch('/api/tree', { credentials: 'include' });
        if (res.status === 401) { window.location.href = '/'; return; }
        members = await res.json();
        renderTree();
    } catch { showToast('تعذر تحميل الشجرة', 'error'); }
}

function renderTree() {
    svg.innerHTML = '';
    nodesContainer.innerHTML = '';

    const addRootBtn = document.getElementById('add-root-btn');
    if (members.length === 0) {
        if (currentUser.role === 'admin') addRootBtn.classList.remove('hidden');
        return;
    }
    addRootBtn.classList.add('hidden');

    const roots = members.filter(m => !m.parent_id);
    let curX = config.canvasCenter;
    roots.forEach(root => {
        const w = calcWidth(root);
        layoutNode(root, curX, 150);
        curX += w + config.siblingSpacing * 2;
    });
    drawAll();
}

function calcWidth(node) {
    node.children = members.filter(m => m.parent_id === node.id);
    if (!node.children.length) { node.width = config.nodeWidth; return node.width; }
    let total = 0;
    node.children.forEach((c, i) => {
        total += calcWidth(c);
        if (i < node.children.length - 1) total += config.siblingSpacing;
    });
    node.width = Math.max(config.nodeWidth, total);
    return node.width;
}

function layoutNode(node, x, y) {
    node.x = x; node.y = y;
    if (node.children && node.children.length) {
        let cx = x - node.width / 2;
        node.children.forEach(c => {
            layoutNode(c, cx + c.width / 2, y + config.nodeHeight + config.levelSpacing);
            cx += c.width + config.siblingSpacing;
        });
    }
}

function getIcon(node) {
    const t = (node.title || '').toLowerCase();
    if (node.gender === 'female') return 'fa-user';
    if (t.includes('دكتور') || t.includes('طبيب')) return 'fa-user-doctor';
    if (t.includes('مهندس')) return 'fa-hard-hat';
    if (t.includes('شيخ') || t.includes('إمام') || t.includes('امام')) return 'fa-book-quran';
    return 'fa-user-tie';
}

function drawAll() {
    members.forEach((node, idx) => {
        const delay = (idx % 12) * 0.05;
        // Line
        if (node.parent_id) {
            const p = members.find(m => m.id === node.parent_id);
            if (p) {
                const sx = p.x, sy = p.y + config.nodeHeight / 2 - 18;
                const ex = node.x, ey = node.y - config.nodeHeight / 2 + 18;
                const my = (sy + ey) / 2;
                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                path.setAttribute('d', `M ${sx} ${sy} C ${sx} ${my}, ${ex} ${my}, ${ex} ${ey}`);
                path.style.animationDelay = `${delay}s`;
                svg.appendChild(path);
            }
        }

        // Node
        const isDead = node.death_year;
        const isFemale = node.gender === 'female';
        const avatarCls = `node-avatar ${isFemale ? 'female' : ''} ${isDead ? 'dead' : ''}`;
        let dates = node.birth_year ? `مواليد ${node.birth_year}` : 'غير معروف';
        if (isDead) dates = `${node.birth_year || '؟'} - ${node.death_year}`;

        const div = document.createElement('div');
        div.className = 'tree-node';
        div.style.left = `${node.x}px`;
        div.style.top = `${node.y}px`;
        div.style.animationDelay = `${delay}s`;
        div.innerHTML = `
            <div class="${avatarCls}"><i class="fa-solid ${getIcon(node)}"></i></div>
            <div class="node-name">${node.name}</div>
            ${node.title ? `<div class="node-title">${node.title}</div>` : ''}
            <div class="node-dates">${dates}</div>
        `;
        div.addEventListener('click', () => openDetails(node));
        nodesContainer.appendChild(div);
    });
}

// ─────────────────────────────────────────────
// Member Details Modal
// ─────────────────────────────────────────────
function openDetails(node) {
    document.getElementById('detail-name').textContent = node.name;
    document.getElementById('detail-title').textContent = node.title || 'فرد من العائلة';
    let dates = node.birth_year || 'غير معروف';
    if (node.death_year) dates += ` - ${node.death_year}`;
    document.getElementById('detail-dates').textContent = dates;
    document.getElementById('detail-bio').textContent = node.bio || 'لا توجد تفاصيل إضافية.';

    const iconEl = document.getElementById('detail-icon');
    iconEl.className = `fa-solid ${getIcon(node)}`;
    const avatarEl = document.getElementById('detail-avatar');
    avatarEl.className = `details-avatar ${node.gender === 'female' ? 'female' : ''} ${node.death_year ? 'dead' : ''}`;

    const adminActions = document.getElementById('admin-member-actions');
    if (currentUser.role === 'admin') {
        adminActions.classList.remove('hidden');
        replaceBtn('btn-add-child', () => {
            requireAdminPassword('تأكيد إضافة ابن لـ ' + node.name, () => {
                closeAll();
                openMemberForm(node.id, null);
            });
        });
        replaceBtn('btn-edit-member', () => {
            requireAdminPassword('تأكيد تعديل بيانات ' + node.name, () => {
                closeAll();
                openMemberForm(node.parent_id, node);
            });
        });
        // Delete: super admin only
        const deleteBtn = document.getElementById('btn-delete-member');
        if (currentUser.is_super) {
            deleteBtn.classList.remove('hidden');
            replaceBtn('btn-delete-member', () => confirmDeleteMember(node.id, node.name));
        } else {
            deleteBtn.classList.add('hidden');
        }
    } else {
        adminActions.classList.add('hidden');
    }

    openModal(detailsModal);
}

// ─────────────────────────────────────────────
// Admin: Member Form (Add / Edit)
// ─────────────────────────────────────────────
function setupMemberForm() {
    document.getElementById('member-form').addEventListener('submit', async e => {
        e.preventDefault();
        await saveMember();
    });
    document.getElementById('add-root-btn').addEventListener('click', () => openMemberForm(null, null));
}

function openMemberForm(parentId, editNode) {
    document.getElementById('member-form').reset();
    document.getElementById('member-parent-id').value = parentId ?? '';
    document.getElementById('member-id').value = '';

    if (editNode) {
        document.getElementById('form-modal-title').textContent = 'تعديل بيانات الفرد';
        document.getElementById('member-id').value = editNode.id;
        document.getElementById('member-name').value = editNode.name || '';
        document.getElementById('member-title').value = editNode.title || '';
        document.getElementById('member-birth').value = editNode.birth_year || '';
        document.getElementById('member-death').value = editNode.death_year || '';
        document.getElementById('member-gender').value = editNode.gender || 'male';
        document.getElementById('member-bio').value = editNode.bio || '';
    } else {
        document.getElementById('form-modal-title').textContent = parentId ? 'إضافة ابن' : 'تأسيس الشجرة';
    }
    openModal(formModal);
}

async function saveMember() {
    const idVal = document.getElementById('member-id').value;
    const parentIdVal = document.getElementById('member-parent-id').value;

    const body = {
        name: document.getElementById('member-name').value,
        title: document.getElementById('member-title').value,
        birth_year: document.getElementById('member-birth').value || null,
        death_year: document.getElementById('member-death').value || null,
        gender: document.getElementById('member-gender').value,
        bio: document.getElementById('member-bio').value,
        parent_id: parentIdVal ? parseInt(parentIdVal) : null
    };

    try {
        const url = idVal ? `/api/members/${idVal}` : '/api/members';
        const method = idVal ? 'PUT' : 'POST';
        const res = await fetch(url, {
            method, credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        if (!res.ok) { const d = await res.json(); showToast(d.error || 'حدث خطأ', 'error'); return; }
        showToast(idVal ? 'تم تحديث السجل' : 'تمت الإضافة بنجاح', 'success');
        closeAll();
        await fetchAndRenderTree();
    } catch { showToast('خطأ في الاتصال', 'error'); }
}

async function confirmDeleteMember(id, name) {
    const descendants = countDescendants(id);
    const desc = descendants > 0
        ? `سيتم حذف "${name}" وعدد ${descendants} من أفراد ذريته نهائياً.`
        : `سيتم حذف "${name}" بشكل نهائي لا يمكن التراجع عنه.`;

    requireAdminPassword('تأكيد الحذف — ' + name, async () => {
        try {
            const res = await fetch(`/api/members/${id}`, { method: 'DELETE', credentials: 'include' });
            if (!res.ok) { showToast('فشل الحذف', 'error'); return; }
            showToast('تم الحذف بنجاح', 'info');
            closeAll();
            await fetchAndRenderTree();
        } catch { showToast('خطأ في الاتصال', 'error'); }
    }, desc);
}

function countDescendants(id) {
    const kids = members.filter(m => m.parent_id === id);
    return kids.reduce((acc, k) => acc + 1 + countDescendants(k.id), 0);
}

// ─────────────────────────────────────────────
// User: Request Submission
// ─────────────────────────────────────────────
function openUserRequest() {
    // Populate member select dropdowns
    const parentSel = document.getElementById('req-parent');
    const deceasedSel = document.getElementById('req-deceased');
    parentSel.innerHTML = '<option value="">-- اختر الأب أو القريب --</option>';
    deceasedSel.innerHTML = '<option value="">-- اختر الشخص --</option>';
    members.forEach(m => {
        const opt1 = new Option(m.name + (m.title ? ` (${m.title})` : ''), m.id);
        const opt2 = new Option(m.name + (m.title ? ` (${m.title})` : ''), m.id);
        parentSel.appendChild(opt1);
        deceasedSel.appendChild(opt2);
    });
    selectReqType('new_birth', document.querySelector('.req-type-btn[data-type="new_birth"]'));
    openModal(document.getElementById('user-request-modal'));
}

function selectReqType(type, btn) {
    currentRequestType = type;
    document.querySelectorAll('.req-type-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    document.getElementById('birth-fields').classList.toggle('hidden', type !== 'new_birth');
    document.getElementById('death-fields').classList.toggle('hidden', type !== 'death_report');
}

async function submitRequest() {
    let body = { type: currentRequestType };

    if (currentRequestType === 'new_birth') {
        const name = document.getElementById('req-name').value.trim();
        const parentId = document.getElementById('req-parent').value;
        if (!name || !parentId) { showToast('يرجى ملء اسم المولود واختيار الأب', 'error'); return; }
        body.member_name = name;
        body.related_member_id = parseInt(parentId);
        body.details = {
            birth_year: document.getElementById('req-birth').value || null,
            gender: document.getElementById('req-gender').value,
            bio: document.getElementById('req-bio').value
        };
    } else {
        const deceasedId = document.getElementById('req-deceased').value;
        const deathYear = document.getElementById('req-death-year').value;
        if (!deceasedId || !deathYear) { showToast('يرجى اختيار الشخص وإدخال سنة الوفاة', 'error'); return; }
        const person = members.find(m => m.id == deceasedId);
        body.member_name = person ? person.name : '';
        body.related_member_id = parseInt(deceasedId);
        body.details = {
            death_year: deathYear,
            note: document.getElementById('req-death-note').value
        };
    }

    try {
        const res = await fetch('/api/requests', {
            method: 'POST', credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        if (!res.ok) { const d = await res.json(); showToast(d.error, 'error'); return; }
        showToast('تم إرسال طلبك بنجاح وسيتم مراجعته من قِبل المدير', 'success');
        closeAll();
    } catch { showToast('خطأ في الاتصال', 'error'); }
}

// ─────────────────────────────────────────────
// Admin: Requests Panel
// ─────────────────────────────────────────────
function openAdminRequests() {
    openModal(document.getElementById('admin-requests-modal'));
    loadRequests('pending', document.querySelector('.filter-btn'));
}

async function loadRequests(status, btn) {
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    if (btn) btn.classList.add('active');

    const listEl = document.getElementById('requests-list');
    listEl.innerHTML = '<div style="text-align:center;padding:30px;color:var(--muted)"><i class="fa-solid fa-circle-notch fa-spin"></i></div>';

    try {
        const res = await fetch(`/api/requests?status=${status}`, { credentials: 'include' });
        const reqs = await res.json();
        renderRequestCards(reqs, listEl);
    } catch { listEl.innerHTML = '<div class="empty-state"><i class="fa-solid fa-circle-exclamation"></i><p>خطأ في التحميل</p></div>'; }
}

function renderRequestCards(reqs, container) {
    if (!reqs.length) {
        container.innerHTML = '<div class="empty-state"><i class="fa-solid fa-inbox"></i><p>لا توجد طلبات</p></div>';
        return;
    }
    container.innerHTML = reqs.map(r => {
        const typeLabel = r.type === 'new_birth' ? '🍼 إضافة مولود' : '🌙 تبليغ وفاة';
        const statusMap = { pending: 'معلق', approved: 'مقبول', rejected: 'مرفوض' };
        const details = tryParseJSON(r.details);
        let detailsHtml = `<strong>الشخص:</strong> ${r.member_name || '—'}<br>`;
        if (r.type === 'new_birth' && details.birth_year) detailsHtml += `<strong>سنة الميلاد:</strong> ${details.birth_year}<br>`;
        if (r.type === 'death_report' && details.death_year) detailsHtml += `<strong>سنة الوفاة:</strong> ${details.death_year}<br>`;
        if (details.bio || details.note) detailsHtml += `<strong>ملاحظة:</strong> ${details.bio || details.note}<br>`;
        detailsHtml += `<strong>مقدم الطلب:</strong> ${r.user_name}`;
        if (r.admin_note) detailsHtml += `<br><strong>ملاحظة الإدارة:</strong> <em>${r.admin_note}</em>`;

        const isPending = r.status === 'pending';
        const actionsHtml = isPending ? `
            <div style="margin-top:10px">
                <input class="admin-note-input" id="note-${r.id}" placeholder="أضف ملاحظة (اختياري)...">
                <div class="req-actions" style="margin-top:8px">
                    <button onclick="handleRequest(${r.id}, 'approve')" class="btn btn-emerald" style="font-size:13px;padding:7px 14px;border-radius:8px">
                        <i class="fa-solid fa-check"></i> قبول
                    </button>
                    <button onclick="handleRequest(${r.id}, 'reject')" class="btn btn-transparent" style="font-size:13px;padding:7px 14px;border-radius:8px;border-color:var(--danger);color:var(--danger)">
                        <i class="fa-solid fa-x"></i> رفض
                    </button>
                </div>
            </div>` : '';

        return `<div class="req-card ${r.status}">
            <div class="req-card-header">
                <span class="req-type-label">${typeLabel}</span>
                <span class="status-chip ${r.status}">${statusMap[r.status]}</span>
            </div>
            <div class="req-body">${detailsHtml}</div>
            ${actionsHtml}
        </div>`;
    }).join('');
}

async function handleRequest(id, action) {
    const noteEl = document.getElementById(`note-${id}`);
    const admin_note = noteEl ? noteEl.value : '';
    try {
        const res = await fetch(`/api/requests/${id}`, {
            method: 'PATCH', credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action, admin_note })
        });
        if (!res.ok) { showToast('فشل تنفيذ الإجراء', 'error'); return; }
        showToast(action === 'approve' ? 'تم قبول الطلب وتحديث الشجرة' : 'تم رفض الطلب', action === 'approve' ? 'success' : 'info');
        // Reload both the table and the tree
        loadRequests('pending', null);
        await fetchAndRenderTree();
        updatePendingBadge();
    } catch { showToast('خطأ في الاتصال', 'error'); }
}

// ─────────────────────────────────────────────
// Pending badge poller (admin only)
// ─────────────────────────────────────────────
async function updatePendingBadge() {
    try {
        const res = await fetch('/api/requests/pending-count', { credentials: 'include' });
        const data = await res.json();
        const badge = document.getElementById('pending-badge');
        badge.textContent = data.count;
        badge.style.display = data.count > 0 ? 'flex' : 'none';
        // Also update the bottom toolbar button
        const notifBtn = document.getElementById('admin-notifications-btn');
        if (data.count > 0) {
            notifBtn.style.animation = 'pulse 2s infinite';
        }
    } catch { /* silent */ }
}

function startPendingPoller() {
    updatePendingBadge();
    setInterval(updatePendingBadge, 30000); // poll every 30s
    document.getElementById('admin-notifications-btn').onclick = openAdminRequests;
}

// ─────────────────────────────────────────────
// Auth
// ─────────────────────────────────────────────
async function doLogout() {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    window.location.href = '/';
}

// ─────────────────────────────────────────────
// Modal Helpers
// ─────────────────────────────────────────────
function setupModalClosers() {
    document.querySelectorAll('.modal-close').forEach(btn => {
        btn.addEventListener('click', closeAll);
    });
    document.querySelectorAll('.modal').forEach(modal => {
        modal.addEventListener('click', e => {
            if (e.target === modal) closeAll();
        });
    });
}

function openModal(el) { el.classList.remove('hidden'); }
function closeAll() {
    document.querySelectorAll('.modal').forEach(m => m.classList.add('hidden'));
}
function replaceBtn(id, handler) {
    const old = document.getElementById(id);
    const neo = old.cloneNode(true);
    old.parentNode.replaceChild(neo, old);
    neo.addEventListener('click', handler);
}

// ─────────────────────────────────────────────
// Admin Password Verification
// ─────────────────────────────────────────────
function requireAdminPassword(actionTitle, onConfirmed, description = '') {
    const modal = document.getElementById('admin-pw-modal');
    const input = document.getElementById('pw-modal-input');
    const errEl = document.getElementById('pw-modal-error');
    const confirmBtn = document.getElementById('pw-modal-confirm-btn');
    const cancelBtn = document.getElementById('pw-modal-cancel-btn');

    document.getElementById('pw-modal-title').textContent = actionTitle;
    document.getElementById('pw-modal-desc').textContent = description;

    // Reset state
    input.value = '';
    errEl.style.display = 'none';
    confirmBtn.disabled = false;
    modal.classList.remove('hidden');
    setTimeout(() => input.focus(), 100);

    const cleanup = () => {
        modal.classList.add('hidden');
        input.value = '';
        errEl.style.display = 'none';
        confirmBtn.removeEventListener('click', onConfirm);
        cancelBtn.removeEventListener('click', onCancel);
    };

    const onConfirm = async () => {
        const pw = input.value;
        if (!pw) { errEl.style.display = 'block'; return; }
        confirmBtn.disabled = true;
        confirmBtn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>';

        try {
            const res = await fetch('/api/auth/verify-password', {
                method: 'POST', credentials: 'include',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ password: pw })
            });
            if (!res.ok) {
                errEl.style.display = 'block';
                confirmBtn.disabled = false;
                confirmBtn.innerHTML = '<i class="fa-solid fa-check"></i> تأكيد';
                input.value = ''; input.focus();
                return;
            }
            cleanup();
            onConfirmed();
        } catch {
            errEl.textContent = 'خطأ في الاتصال';
            errEl.style.display = 'block';
            confirmBtn.disabled = false;
            confirmBtn.innerHTML = '<i class="fa-solid fa-check"></i> تأكيد';
        }
    };

    const onCancel = () => cleanup();
    confirmBtn.addEventListener('click', onConfirm);
    cancelBtn.addEventListener('click', onCancel);
    // Close on backdrop click
    modal.onclick = e => { if (e.target === modal) cleanup(); };
}

// ─────────────────────────────────────────────
// Toast & Confirm
// ─────────────────────────────────────────────
function showToast(message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    const icons = { success: 'fa-check-circle', error: 'fa-circle-xmark', info: 'fa-circle-info' };
    toast.innerHTML = `<i class="fa-solid ${icons[type] || icons.info}"></i> <span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => toast.classList.add('show'), 10);
    setTimeout(() => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 400);
    }, 3500);
}

function showConfirm(title, message) {
    return new Promise(resolve => {
        const modal = document.getElementById('confirm-modal');
        document.getElementById('confirm-title').textContent = title;
        document.getElementById('confirm-message').textContent = message;
        modal.classList.remove('hidden');
        const yes = document.getElementById('btn-confirm-yes');
        const no = document.getElementById('btn-confirm-no');
        const cleanup = () => {
            modal.classList.add('hidden');
            yes.removeEventListener('click', onYes);
            no.removeEventListener('click', onNo);
        };
        const onYes = () => { cleanup(); resolve(true); };
        const onNo = () => { cleanup(); resolve(false); };
        yes.addEventListener('click', onYes);
        no.addEventListener('click', onNo);
    });
}

// ─────────────────────────────────────────────
// Search & Filter
// ─────────────────────────────────────────────
let _searchDebounce = null;
const _searchFilters = { gender: '', status: '' };

function openSearch() {
    openModal(document.getElementById('search-modal'));
    setTimeout(() => document.getElementById('search-q').focus(), 100);
    // Run empty search to show all members immediately
    runSearch();
}

function setChip(el) {
    const filter = el.dataset.filter;
    const val = el.dataset.val;
    // Deactivate siblings
    document.querySelectorAll(`.filter-chip[data-filter="${filter}"]`)
        .forEach(c => c.classList.remove('active'));
    el.classList.add('active');
    _searchFilters[filter] = val;
    triggerSearch();
}

function clearYearFilter() {
    document.getElementById('filter-birth-from').value = '';
    document.getElementById('filter-birth-to').value = '';
    triggerSearch();
}

function triggerSearch() {
    clearTimeout(_searchDebounce);
    _searchDebounce = setTimeout(runSearch, 250);
}

async function runSearch() {
    const q = document.getElementById('search-q').value.trim();
    const birth_from = document.getElementById('filter-birth-from').value;
    const birth_to = document.getElementById('filter-birth-to').value;
    const gender = _searchFilters.gender;
    const status = _searchFilters.status;

    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (gender) params.set('gender', gender);
    if (status) params.set('status', status);
    if (birth_from) params.set('birth_from', birth_from);
    if (birth_to) params.set('birth_to', birth_to);

    const statsEl = document.getElementById('search-stats');
    const resultsEl = document.getElementById('search-results');
    resultsEl.innerHTML = '<div style="text-align:center;padding:20px;color:var(--muted)"><i class="fa-solid fa-circle-notch fa-spin"></i></div>';

    try {
        const res = await fetch(`/api/members/search?${params}`, { credentials: 'include' });
        const results = await res.json();
        statsEl.textContent = results.length
            ? `${results.length} نتيجة`
            : '';
        renderSearchResults(results, resultsEl);
    } catch {
        resultsEl.innerHTML = '<div class="empty-state"><i class="fa-solid fa-circle-exclamation"></i><p>خطأ في الاتصال</p></div>';
    }
}

function renderSearchResults(results, container) {
    if (!results.length) {
        container.innerHTML = `
            <div class="empty-state" style="padding:24px 0;">
                <i class="fa-solid fa-person-circle-question" style="font-size:28px;"></i>
                <p>لا توجد نتائج مطابقة</p>
            </div>`;
        return;
    }

    container.innerHTML = results.map((m, i) => {
        const isDead = !!m.death_year;
        const isFemale = m.gender === 'female';
        const avatarCls = `src-avatar ${isFemale ? 'female' : ''} ${isDead ? 'dead' : ''}`;
        const iconCls = getIcon(m);

        let meta = [];
        if (m.title) meta.push(m.title);
        if (m.birth_year) meta.push(isDead ? `${m.birth_year} - ${m.death_year}` : `مواليد ${m.birth_year}`);
        if (!meta.length) meta.push(isFemale ? 'أنثى' : 'ذكر');

        return `
        <div class="search-result-card" onclick="navigateToNode(${m.id})"
            style="animation: fadeSlideIn 0.3s ease both; animation-delay:${i * 0.04}s;">
            <div class="${avatarCls}">
                <i class="fa-solid ${iconCls}"></i>
            </div>
            <div class="src-info">
                <div class="src-name">${m.name}</div>
                <div class="src-meta">${meta.join(' · ')}</div>
            </div>
            <div class="src-navigate"><i class="fa-solid fa-location-crosshairs"></i></div>
        </div>`;
    }).join('');
}

function navigateToNode(memberId) {
    const node = members.find(m => m.id === memberId);
    if (!node) { showToast('الفرد غير موجود في الشجرة الحالية', 'error'); return; }

    // Close search panel
    closeAll();

    // Calculate target position to center the node in the viewport
    const vp = viewport.getBoundingClientRect();
    const targetScale = 1.2;
    const targetX = vp.width / 2 - node.x * targetScale;
    const targetY = vp.height / 2 - node.y * targetScale - 60;

    // Smooth animated pan & zoom
    const startScale = scale;
    const startX = translateX, startY = translateY;
    const duration = 600;
    const start = performance.now();

    function animate(now) {
        const t = Math.min((now - start) / duration, 1);
        const ease = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; // ease-in-out
        scale = startScale + (targetScale - startScale) * ease;
        translateX = startX + (targetX - startX) * ease;
        translateY = startY + (targetY - startY) * ease;
        updateTransform();
        if (t < 1) requestAnimationFrame(animate);
        else highlightNode(memberId);
    }
    requestAnimationFrame(animate);
}

function highlightNode(memberId) {
    // Find the matching DOM node and pulse it
    const allNodes = document.querySelectorAll('.tree-node');
    const node = members.find(m => m.id === memberId);
    if (!node) return;

    allNodes.forEach(el => {
        const rect = el.getBoundingClientRect();
        // Match by style.left/top since we don't have IDs on nodes
        const lv = parseFloat(el.style.left);
        if (Math.abs(lv - node.x) < 5) {
            el.style.boxShadow = '0 0 0 3px var(--gold), 0 0 30px rgba(212,175,55,0.6)';
            el.style.zIndex = '100';
            setTimeout(() => {
                el.style.boxShadow = '';
                el.style.zIndex = '';
            }, 2500);
        }
    });
}

// ─────────────────────────────────────────────
// Profile Management
// ─────────────────────────────────────────────
async function openProfile() {
    const modal = document.getElementById('profile-modal');
    openModal(modal);
    switchProfileTab('info');

    // Show admin users tab if admin
    document.getElementById('ptab-users').classList.toggle('hidden', currentUser.role !== 'admin');

    try {
        const res = await fetch('/api/auth/profile', { credentials: 'include' });
        const p = await res.json();

        document.getElementById('profile-fullname-input').value = p.full_name || '';
        document.getElementById('profile-username-display').textContent = '@' + p.username;
        const roleText = p.role === 'admin' ? 'مدير النظام' : 'عضو';
        document.getElementById('profile-role-display').innerHTML =
            `<span class="role-badge ${p.role === 'user' ? 'user' : ''}">${roleText}</span>`;
        const joined = p.created_at ? new Date(p.created_at).toLocaleDateString('ar-SA') : '';
        document.getElementById('profile-joined-display').textContent = joined ? `تاريخ الانضمام: ${joined}` : '';
    } catch { showToast('تعذر تحميل الملف الشخصي', 'error'); }
}

function switchProfileTab(tab) {
    ['info', 'pw', 'users'].forEach(t => {
        document.getElementById(`profile-tab-${t}`).style.display = (t === tab) ? 'block' : 'none';
        const btn = document.getElementById(`ptab-${t}`);
        if (btn) btn.classList.toggle('active', t === tab);
    });
    if (tab === 'users') loadUsersManagement();
}

async function saveProfile() {
    const full_name = document.getElementById('profile-fullname-input').value.trim();
    const errEl = document.getElementById('profile-info-err');
    const okEl = document.getElementById('profile-info-ok');
    errEl.style.display = 'none'; okEl.style.display = 'none';

    if (!full_name) { errEl.textContent = 'الاسم لا يمكن أن يكون فارغاً'; errEl.style.display = 'block'; return; }

    try {
        const res = await fetch('/api/auth/profile', {
            method: 'PUT', credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ full_name })
        });
        const data = await res.json();
        if (!res.ok) { errEl.textContent = data.error; errEl.style.display = 'block'; return; }
        // Update header name live
        currentUser.full_name = data.full_name;
        document.getElementById('user-fullname').textContent = data.full_name;
        okEl.textContent = 'تم حفظ الاسم بنجاح';
        okEl.style.display = 'block';
        setTimeout(() => { okEl.style.display = 'none'; }, 3000);
    } catch { errEl.textContent = 'خطأ في الاتصال'; errEl.style.display = 'block'; }
}

async function savePassword() {
    const current_password = document.getElementById('pw-current').value;
    const new_password = document.getElementById('pw-new').value;
    const confirm_password = document.getElementById('pw-confirm').value;
    const errEl = document.getElementById('profile-pw-err');
    const okEl = document.getElementById('profile-pw-ok');
    errEl.style.display = 'none'; okEl.style.display = 'none';

    if (!current_password || !new_password || !confirm_password) {
        errEl.textContent = 'جميع الحقول مطلوبة'; errEl.style.display = 'block'; return;
    }
    if (new_password !== confirm_password) {
        errEl.textContent = 'كلمتا المرور غير متطابقتين'; errEl.style.display = 'block'; return;
    }
    if (new_password.length < 6) {
        errEl.textContent = 'كلمة المرور يجب أن تكون 6 أحرف على الأقل'; errEl.style.display = 'block'; return;
    }

    try {
        const res = await fetch('/api/auth/change-password', {
            method: 'PUT', credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ current_password, new_password, confirm_password })
        });
        const data = await res.json();
        if (!res.ok) { errEl.textContent = data.error; errEl.style.display = 'block'; return; }
        // Clear all fields
        ['pw-current', 'pw-new', 'pw-confirm'].forEach(id => document.getElementById(id).value = '');
        okEl.textContent = 'تم تغيير كلمة المرور بنجاح';
        okEl.style.display = 'block';
        setTimeout(() => { okEl.style.display = 'none'; }, 4000);
    } catch { errEl.textContent = 'خطأ في الاتصال'; errEl.style.display = 'block'; }
}

// ─────────────────────────────────────────────
// Admin: User Management
// ─────────────────────────────────────────────
async function loadUsersManagement() {
    const container = document.getElementById('users-list-container');
    container.innerHTML = '<div style="text-align:center;padding:20px;color:var(--muted)"><i class="fa-solid fa-circle-notch fa-spin"></i></div>';
    try {
        const res = await fetch('/api/admin/users', { credentials: 'include' });
        const users = await res.json();
        renderUsersList(users, container);
    } catch {
        container.innerHTML = '<div class="empty-state"><i class="fa-solid fa-circle-exclamation"></i><p>خطأ في التحميل</p></div>';
    }
}

// Defined roles hierarchy
const ROLES = [
    { value: 'user', label: 'عضو' },
    { value: 'admin', label: 'مدير' }
];

function renderUsersList(users, container) {
    if (!users.length) {
        container.innerHTML = '<div class="empty-state"><i class="fa-solid fa-users"></i><p>لا يوجد مستخدمون</p></div>';
        return;
    }
    container.innerHTML = users.map(u => {
        const isMe = u.id === currentUser.id;
        const roleLabel = u.role === 'admin' ? 'مدير' : 'عضو';
        const roleBadgeCls = u.role === 'user' ? 'user' : '';
        const joined = u.created_at ? new Date(u.created_at).toLocaleDateString('ar-SA') : '';

        // Role dropdown options (all defined roles)
        const roleOptions = ROLES.map(r =>
            `<option value="${r.value}" ${r.value === u.role ? 'selected' : ''}>${r.label}</option>`
        ).join('');

        // Only super admin can delete; no one can delete themselves
        const canDelete = currentUser.is_super && !isMe;

        // Determine if this user is the super admin (immutable)
        const isSuperTarget = !!u.is_super;

        const actionsHtml = isMe ? `
            <div style="font-size:12px;color:var(--muted);margin-top:6px;font-style:italic;">
                <i class="fa-solid fa-circle-user"></i> حسابك الحالي
            </div>` : isSuperTarget ? `
            <div style="font-size:12px;color:var(--gold);margin-top:6px;">
                <i class="fa-solid fa-crown"></i> مدير النظام الرئيسي — الصلاحيات محمية ولا تُعدَّل
            </div>` : `
            <div class="req-actions" style="margin-top:8px; gap:6px; align-items:center;">
                <div style="display:flex;align-items:center;gap:6px;">
                    <label style="font-size:12px;color:var(--muted);white-space:nowrap;">الدور:</label>
                    <div class="custom-select" style="min-width:110px;">
                        <select onchange="toggleUserRole(${u.id}, this.value)"
                            style="font-size:12px;padding:5px 28px 5px 10px;border-radius:8px;background:rgba(0,0,0,0.3);">
                            ${roleOptions}
                        </select>
                        <i class="fa-solid fa-chevron-down select-icon" style="font-size:11px;"></i>
                    </div>
                </div>
                ${canDelete ? `
                <button onclick="deleteUser(${u.id})" class="btn"
                    style="font-size:12px;padding:5px 11px;border-radius:8px;border:1px solid var(--danger);color:var(--danger);background:transparent;">
                    <i class="fa-solid fa-trash"></i> حذف
                </button>` : ''}
            </div>`;

        return `
        <div class="req-card" style="margin-bottom:10px;">
            <div class="req-card-header">
                <span style="font-family:'Amiri',serif;font-size:15px;">${u.full_name}</span>
                <span class="role-badge ${roleBadgeCls}">${roleLabel}</span>
            </div>
            <div class="req-body" style="color:var(--muted);font-size:13px;">
                <i class="fa-solid fa-at" style="margin-left:4px;"></i>${u.username}
                ${joined ? `&nbsp;·&nbsp;<i class="fa-solid fa-calendar-days" style="margin-left:4px;"></i>${joined}` : ''}
            </div>
            ${actionsHtml}
        </div>`;
    }).join('');
}

async function toggleUserRole(userId, newRole) {
    try {
        const res = await fetch(`/api/admin/users/${userId}/role`, {
            method: 'PATCH', credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: newRole })
        });
        if (!res.ok) { showToast('فشل تغيير الدور', 'error'); return; }
        showToast('تم تحديث صلاحيات المستخدم', 'success');
        loadUsersManagement();
    } catch { showToast('خطأ في الاتصال', 'error'); }
}

async function deleteUser(userId) {
    requireAdminPassword('تأكيد حذف المستخدم', async () => {
        try {
            const res = await fetch(`/api/admin/users/${userId}`, { method: 'DELETE', credentials: 'include' });
            if (!res.ok) { const d = await res.json(); showToast(d.error, 'error'); return; }
            showToast('تم حذف المستخدم', 'info');
            loadUsersManagement();
        } catch { showToast('خطأ في الاتصال', 'error'); }
    }, 'سيتم حذف المستخدم وجميع بياناته نهائياً.');
}

// ─────────────────────────────────────────────
// Utilities
// ─────────────────────────────────────────────
function tryParseJSON(str) {
    try { return JSON.parse(str || '{}'); } catch { return {}; }
}

// ─────────────────────────────────────────────
// Start
// ─────────────────────────────────────────────
init();
