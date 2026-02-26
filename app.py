from flask import Flask, request, jsonify, session, send_from_directory
from flask_cors import CORS
from werkzeug.security import generate_password_hash, check_password_hash
from datetime import datetime
import json
import os
from dotenv import load_dotenv
from database import get_db, init_db, row_to_dict, rows_to_list

# Load .env file (ignored if not present — env vars already set e.g. in Docker)
load_dotenv()

app = Flask(__name__, static_folder='static', static_url_path='')
app.secret_key = os.environ.get('SECRET_KEY', 'fallback_dev_key_CHANGE_IN_PROD')
CORS(app, supports_credentials=True)

# ─────────────────────────────────────────────
# Init Database on startup
# ─────────────────────────────────────────────
with app.app_context():
    init_db()
    # Seed default admin from environment variables (only if no admin exists)
    db = get_db()
    admin = db.execute("SELECT id FROM users WHERE role='admin' LIMIT 1").fetchone()
    if not admin:
        admin_user = os.environ.get('ADMIN_USERNAME', '').strip()
        admin_pass = os.environ.get('ADMIN_PASSWORD', '').strip()
        admin_name = os.environ.get('ADMIN_FULLNAME', 'مدير النظام').strip()
        if not admin_user or not admin_pass:
            raise RuntimeError(
                "[ERROR] ADMIN_USERNAME and ADMIN_PASSWORD must be set in .env or environment variables."
            )
        db.execute(
            "INSERT INTO users (username, password, full_name, role, created_at) VALUES (?, ?, ?, ?, ?)",
            (admin_user, generate_password_hash(admin_pass), admin_name, 'admin', datetime.now().isoformat())
        )
        db.commit()
        print(f"[OK] Admin account created for user: {admin_user}")
    db.close()


# ─────────────────────────────────────────────
# Helper decorators
# ─────────────────────────────────────────────
def login_required(f):
    from functools import wraps
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'يجب تسجيل الدخول أولاً'}), 401
        return f(*args, **kwargs)
    return decorated


def admin_required(f):
    from functools import wraps
    @wraps(f)
    def decorated(*args, **kwargs):
        if 'user_id' not in session:
            return jsonify({'error': 'يجب تسجيل الدخول أولاً'}), 401
        if session.get('role') != 'admin':
            return jsonify({'error': 'هذه الصفحة للمدير فقط'}), 403
        return f(*args, **kwargs)
    return decorated


# ─────────────────────────────────────────────
# Static Files
# ─────────────────────────────────────────────
@app.route('/')
def serve_login():
    return send_from_directory('static', 'login.html')

@app.route('/tree')
@app.route('/tree.html')
def serve_tree():
    return send_from_directory('static', 'index.html')


# ─────────────────────────────────────────────
# Auth API
# ─────────────────────────────────────────────
@app.route('/api/auth/register', methods=['POST'])
def register():
    data = request.get_json()
    username = data.get('username', '').strip()
    password = data.get('password', '').strip()
    full_name = data.get('full_name', '').strip()

    if not username or not password or not full_name:
        return jsonify({'error': 'جميع الحقول مطلوبة'}), 400
    if len(password) < 6:
        return jsonify({'error': 'كلمة المرور يجب أن تكون 6 أحرف على الأقل'}), 400

    db = get_db()
    existing = db.execute("SELECT id FROM users WHERE username=?", (username,)).fetchone()
    if existing:
        db.close()
        return jsonify({'error': 'اسم المستخدم مستخدم بالفعل'}), 409

    db.execute(
        "INSERT INTO users (username, password, full_name, role, created_at) VALUES (?,?,?,?,?)",
        (username, generate_password_hash(password), full_name, 'user', datetime.now().isoformat())
    )
    db.commit()
    db.close()
    return jsonify({'message': 'تم تسجيل الحساب بنجاح'}), 201


@app.route('/api/auth/login', methods=['POST'])
def login():
    data = request.get_json()
    username = data.get('username', '').strip()
    password = data.get('password', '').strip()

    db = get_db()
    user = db.execute("SELECT * FROM users WHERE username=?", (username,)).fetchone()
    db.close()

    if not user or not check_password_hash(user['password'], password):
        return jsonify({'error': 'اسم المستخدم أو كلمة المرور غير صحيحة'}), 401

    session['user_id'] = user['id']
    session['username'] = user['username']
    session['full_name'] = user['full_name']
    session['role'] = user['role']
    # Mark super admin — the one whose username matches ADMIN_USERNAME in .env
    session['is_super'] = (user['username'] == os.environ.get('ADMIN_USERNAME', '').strip())

    return jsonify({
        'message': 'تم تسجيل الدخول بنجاح',
        'user': {
            'id': user['id'],
            'username': user['username'],
            'full_name': user['full_name'],
            'role': user['role'],
            'is_super': session['is_super']
        }
    })


@app.route('/api/auth/logout', methods=['POST'])
def logout():
    session.clear()
    return jsonify({'message': 'تم تسجيل الخروج'})


@app.route('/api/auth/me', methods=['GET'])
def me():
    if 'user_id' not in session:
        return jsonify({'user': None}), 200
    return jsonify({
        'user': {
            'id': session['user_id'],
            'username': session['username'],
            'full_name': session['full_name'],
            'role': session['role'],
            'is_super': session.get('is_super', False)
        }
    })


@app.route('/api/auth/verify-password', methods=['POST'])
@login_required
def verify_password():
    data = request.get_json()
    password = data.get('password', '')
    db = get_db()
    user = db.execute("SELECT password FROM users WHERE id=?", (session['user_id'],)).fetchone()
    db.close()
    if not user or not check_password_hash(user['password'], password):
        return jsonify({'valid': False}), 401
    return jsonify({'valid': True})


# ─────────────────────────────────────────────
# Tree / Members API
# ─────────────────────────────────────────────
@app.route('/api/tree', methods=['GET'])
@login_required
def get_tree():
    db = get_db()
    members = db.execute("SELECT * FROM members ORDER BY id").fetchall()
    db.close()
    return jsonify(rows_to_list(members))


@app.route('/api/members/search', methods=['GET'])
@login_required
def search_members():
    q          = request.args.get('q', '').strip()
    gender     = request.args.get('gender', '')      # male | female | ''
    status     = request.args.get('status', '')      # alive | dead   | ''
    birth_from = request.args.get('birth_from', '')  # year int
    birth_to   = request.args.get('birth_to', '')    # year int

    sql    = "SELECT * FROM members WHERE 1=1"
    params = []

    if q:
        sql += " AND (name LIKE ? OR title LIKE ? OR bio LIKE ?)"
        like = f"%{q}%"
        params += [like, like, like]

    if gender in ('male', 'female'):
        sql += " AND gender = ?"
        params.append(gender)

    if status == 'alive':
        sql += " AND (death_year IS NULL OR death_year = '')"
    elif status == 'dead':
        sql += " AND death_year IS NOT NULL AND death_year != ''"

    if birth_from.isdigit():
        sql += " AND CAST(birth_year AS INTEGER) >= ?"
        params.append(int(birth_from))

    if birth_to.isdigit():
        sql += " AND CAST(birth_year AS INTEGER) <= ?"
        params.append(int(birth_to))

    sql += " ORDER BY name"
    db = get_db()
    members = db.execute(sql, params).fetchall()
    db.close()
    return jsonify(rows_to_list(members))


@app.route('/api/members', methods=['POST'])
@admin_required
def add_member():
    data = request.get_json()
    if not data.get('name'):
        return jsonify({'error': 'الاسم مطلوب'}), 400

    db = get_db()
    cursor = db.execute(
        "INSERT INTO members (name, title, birth_year, death_year, gender, bio, parent_id) VALUES (?,?,?,?,?,?,?)",
        (data.get('name'), data.get('title'), data.get('birth_year'), data.get('death_year'),
         data.get('gender', 'male'), data.get('bio'), data.get('parent_id'))
    )
    new_id = cursor.lastrowid
    member = db.execute("SELECT * FROM members WHERE id=?", (new_id,)).fetchone()
    db.commit()
    db.close()
    return jsonify(row_to_dict(member)), 201


@app.route('/api/members/<int:member_id>', methods=['PUT'])
@admin_required
def update_member(member_id):
    data = request.get_json()
    db = get_db()
    db.execute(
        "UPDATE members SET name=?, title=?, birth_year=?, death_year=?, gender=?, bio=? WHERE id=?",
        (data.get('name'), data.get('title'), data.get('birth_year'), data.get('death_year'),
         data.get('gender', 'male'), data.get('bio'), member_id)
    )
    member = db.execute("SELECT * FROM members WHERE id=?", (member_id,)).fetchone()
    db.commit()
    db.close()
    return jsonify(row_to_dict(member))


@app.route('/api/members/<int:member_id>', methods=['DELETE'])
@admin_required
def delete_member(member_id):
    # Only the super admin can delete members
    if not session.get('is_super'):
        return jsonify({'error': 'حذف الأفراد مخصص للمدير العام فقط'}), 403
    db = get_db()
    # Recursively collect descendants
    def collect_ids(pid):
        ids = [pid]
        children = db.execute("SELECT id FROM members WHERE parent_id=?", (pid,)).fetchall()
        for child in children:
            ids.extend(collect_ids(child['id']))
        return ids

    ids_to_delete = collect_ids(member_id)
    for mid in ids_to_delete:
        db.execute("DELETE FROM members WHERE id=?", (mid,))
    db.commit()
    db.close()
    return jsonify({'deleted': ids_to_delete})


# ─────────────────────────────────────────────
# Requests API
# ─────────────────────────────────────────────
@app.route('/api/requests', methods=['POST'])
@login_required
def submit_request():
    data = request.get_json()
    req_type = data.get('type')
    if req_type not in ('new_birth', 'death_report'):
        return jsonify({'error': 'نوع الطلب غير صحيح'}), 400

    db = get_db()
    cursor = db.execute(
        '''INSERT INTO requests 
           (user_id, user_name, type, status, member_name, related_member_id, details, created_at)
           VALUES (?,?,?,?,?,?,?,?)''',
        (
            session['user_id'],
            session['full_name'],
            req_type,
            'pending',
            data.get('member_name'),
            data.get('related_member_id'),
            json.dumps(data.get('details', {}), ensure_ascii=False),
            datetime.now().isoformat()
        )
    )
    new_id = cursor.lastrowid
    db.commit()
    req = db.execute("SELECT * FROM requests WHERE id=?", (new_id,)).fetchone()
    db.close()
    return jsonify(row_to_dict(req)), 201


@app.route('/api/requests/mine', methods=['GET'])
@login_required
def my_requests():
    db = get_db()
    reqs = db.execute(
        "SELECT * FROM requests WHERE user_id=? ORDER BY created_at DESC",
        (session['user_id'],)
    ).fetchall()
    db.close()
    return jsonify(rows_to_list(reqs))


@app.route('/api/requests', methods=['GET'])
@admin_required
def get_all_requests():
    status_filter = request.args.get('status', 'all')
    db = get_db()
    if status_filter == 'all':
        reqs = db.execute("SELECT * FROM requests ORDER BY created_at DESC").fetchall()
    else:
        reqs = db.execute(
            "SELECT * FROM requests WHERE status=? ORDER BY created_at DESC",
            (status_filter,)
        ).fetchall()
    db.close()
    return jsonify(rows_to_list(reqs))


@app.route('/api/requests/<int:req_id>', methods=['PATCH'])
@admin_required
def handle_request(req_id):
    data = request.get_json()
    action = data.get('action')  # 'approve' or 'reject'
    admin_note = data.get('admin_note', '')

    if action not in ('approve', 'reject'):
        return jsonify({'error': 'الإجراء غير صحيح'}), 400

    db = get_db()
    req = db.execute("SELECT * FROM requests WHERE id=?", (req_id,)).fetchone()
    if not req:
        db.close()
        return jsonify({'error': 'الطلب غير موجود'}), 404

    new_status = 'approved' if action == 'approve' else 'rejected'
    db.execute(
        "UPDATE requests SET status=?, admin_note=? WHERE id=?",
        (new_status, admin_note, req_id)
    )

    # If approved, auto-act on it
    if action == 'approve':
        req_dict = row_to_dict(req)
        req_type = req_dict['type']
        details = json.loads(req_dict['details'] or '{}')

        if req_type == 'new_birth':
            db.execute(
                "INSERT INTO members (name, title, birth_year, gender, bio, parent_id) VALUES (?,?,?,?,?,?)",
                (
                    req_dict['member_name'],
                    details.get('title', ''),
                    details.get('birth_year'),
                    details.get('gender', 'male'),
                    details.get('bio', ''),
                    req_dict['related_member_id']
                )
            )
        elif req_type == 'death_report':
            if req_dict['related_member_id']:
                death_year = details.get('death_year')
                if death_year:
                    db.execute(
                        "UPDATE members SET death_year=? WHERE id=?",
                        (death_year, req_dict['related_member_id'])
                    )

    db.commit()
    updated_req = db.execute("SELECT * FROM requests WHERE id=?", (req_id,)).fetchone()
    db.close()
    return jsonify(row_to_dict(updated_req))


@app.route('/api/requests/pending-count', methods=['GET'])
@admin_required
def pending_count():
    db = get_db()
    count = db.execute("SELECT COUNT(*) as c FROM requests WHERE status='pending'").fetchone()
    db.close()
    return jsonify({'count': count['c']})


# ─────────────────────────────────────────────
# Profile API
# ─────────────────────────────────────────────
@app.route('/api/auth/profile', methods=['GET'])
@login_required
def get_profile():
    db = get_db()
    user = db.execute(
        "SELECT id, username, full_name, role, created_at FROM users WHERE id=?",
        (session['user_id'],)
    ).fetchone()
    db.close()
    if not user:
        return jsonify({'error': 'المستخدم غير موجود'}), 404
    return jsonify(row_to_dict(user))


@app.route('/api/auth/profile', methods=['PUT'])
@login_required
def update_profile():
    data = request.get_json()
    full_name = data.get('full_name', '').strip()
    if not full_name:
        return jsonify({'error': 'الاسم لا يمكن أن يكون فارغاً'}), 400

    db = get_db()
    db.execute("UPDATE users SET full_name=? WHERE id=?", (full_name, session['user_id']))
    db.commit()
    # Update session too
    session['full_name'] = full_name
    user = db.execute(
        "SELECT id, username, full_name, role, created_at FROM users WHERE id=?",
        (session['user_id'],)
    ).fetchone()
    db.close()
    return jsonify(row_to_dict(user))


@app.route('/api/auth/change-password', methods=['PUT'])
@login_required
def change_password():
    data = request.get_json()
    current_pw = data.get('current_password', '')
    new_pw = data.get('new_password', '').strip()
    confirm_pw = data.get('confirm_password', '').strip()

    if not current_pw or not new_pw or not confirm_pw:
        return jsonify({'error': 'جميع الحقول مطلوبة'}), 400
    if len(new_pw) < 6:
        return jsonify({'error': 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل'}), 400
    if new_pw != confirm_pw:
        return jsonify({'error': 'كلمتا المرور غير متطابقتين'}), 400

    db = get_db()
    user = db.execute("SELECT password FROM users WHERE id=?", (session['user_id'],)).fetchone()
    if not user or not check_password_hash(user['password'], current_pw):
        db.close()
        return jsonify({'error': 'كلمة المرور الحالية غير صحيحة'}), 401

    db.execute("UPDATE users SET password=? WHERE id=?",
               (generate_password_hash(new_pw), session['user_id']))
    db.commit()
    db.close()
    return jsonify({'message': 'تم تغيير كلمة المرور بنجاح'})


# ─────────────────────────────────────────────
# Admin — User Management API
# ─────────────────────────────────────────────
@app.route('/api/admin/users', methods=['GET'])
@admin_required
def list_users():
    super_username = os.environ.get('ADMIN_USERNAME', '').strip()
    db = get_db()
    users = db.execute(
        "SELECT id, username, full_name, role, created_at FROM users ORDER BY created_at DESC"
    ).fetchall()
    db.close()
    result = []
    for u in users:
        d = row_to_dict(u)
        d['is_super'] = (u['username'] == super_username)
        result.append(d)
    return jsonify(result)


@app.route('/api/admin/users/<int:user_id>', methods=['DELETE'])
@admin_required
def delete_user(user_id):
    # ONLY the super admin (from .env) can delete users
    if not session.get('is_super'):
        return jsonify({'error': 'عملية الحذف مخصصة للمدير الرئيسي فقط'}), 403
    if user_id == session['user_id']:
        return jsonify({'error': 'لا يمكنك حذف حسابك الخاص'}), 400
    db = get_db()
    db.execute("DELETE FROM users WHERE id=?", (user_id,))
    db.commit()
    db.close()
    return jsonify({'message': 'تم حذف المستخدم'})


@app.route('/api/admin/users/<int:user_id>/role', methods=['PATCH'])
@admin_required
def change_user_role(user_id):
    if user_id == session['user_id']:
        return jsonify({'error': 'لا يمكنك تغيير دورك الخاص'}), 400
    # Protect the super admin account — no one can change its role
    super_username = os.environ.get('ADMIN_USERNAME', '').strip()
    db = get_db()
    target = db.execute("SELECT username FROM users WHERE id=?", (user_id,)).fetchone()
    if target and target['username'] == super_username:
        db.close()
        return jsonify({'error': 'لا يمكن تغيير صلاحيات المدير العام — حسابه محمي بشكل دائم'}), 403
    data = request.get_json()
    new_role = data.get('role')
    if new_role not in ('admin', 'user'):
        db.close()
        return jsonify({'error': 'الدور غير صحيح'}), 400
    db.execute("UPDATE users SET role=? WHERE id=?", (new_role, user_id))
    db.commit()
    db.close()
    return jsonify({'message': 'تم تحديث الدور'})


# ─────────────────────────────────────────────
# Run
# ─────────────────────────────────────────────
if __name__ == '__main__':
    app.run(debug=True, port=5000)
